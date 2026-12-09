import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { query, tx } from './db';
import {
  decryptBankAccountNumber,
  encryptBankAccountNumber,
  maskBankAccountNumber,
  normalizeBankAccountNumber,
  signPayoutDocumentUrl,
} from './payout-crypto';
import { getPayoutProvider, THAI_BANK_OPTIONS, type PayoutProviderMode } from './payout-provider';
import { calculateCommission, type CommissionType } from './pricing';
import { AppError } from './security';
import type { User } from './types';

const id = (prefix: string) => `${prefix}-${randomUUID()}`;

function fail(message: string, status = 400): never {
  throw new AppError(message, status);
}

function str(value: unknown, label: string, max = 500, required = true): string {
  if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) {
    fail(`กรุณาระบุ${label}`);
  }
  return value.trim();
}

function int(value: unknown, label: string, min = 0, max = 2147483647): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
    fail(`${label}ไม่ถูกต้อง`);
  }
  return value;
}

function requireAdmin(user: User) {
  if (user.role !== 'admin') fail('เฉพาะผู้ดูแลระบบที่มีสิทธิ์การเงิน', 403);
}

async function getApprovedAgencyStore(c: PoolClient, userId: string, forUpdate = false) {
  const lock = forUpdate ? ' for update' : '';
  const row = (
    await c.query(
      `select id, owner_id, name from stores where owner_id=$1 and type='agency' and status='approved'${lock}`,
      [userId],
    )
  ).rows[0];
  if (!row) fail('เข้าถึงได้เฉพาะเอเจนซี่ที่แอดมินอนุญาต', 403);
  return row as { id: string; owner_id: string; name: string };
}

export const BALANCE_BUCKETS = [
  'pending_balance',
  'available_balance',
  'reserved_balance',
  'on_hold_balance',
  'clawback_balance',
] as const;

export type BalanceBucket = (typeof BALANCE_BUCKETS)[number];
export type LedgerEndpoint =
  | BalanceBucket
  | 'external_payment'
  | 'buyer_refund'
  | 'bank_payout'
  | 'external_clawback'
  | 'platform_adjustment';

export type LedgerTransactionType =
  | 'order_paid_pending'
  | 'settlement_released'
  | 'settlement_held'
  | 'settlement_unheld'
  | 'withdrawal_reserved'
  | 'withdrawal_cancelled'
  | 'withdrawal_rejected'
  | 'withdrawal_failed_reverted'
  | 'withdrawal_paid'
  | 'refund_pending_reversed'
  | 'refund_available_reversed'
  | 'refund_clawback_created'
  | 'clawback_recovered'
  | 'manual_adjustment';

export type WithdrawalStatus =
  | 'requested'
  | 'approved'
  | 'processing'
  | 'paid'
  | 'rejected'
  | 'failed'
  | 'cancelled';

const WITHDRAWAL_TRANSITIONS: Record<WithdrawalStatus, WithdrawalStatus[]> = {
  requested: ['approved', 'rejected', 'cancelled'],
  approved: ['processing', 'rejected'],
  processing: ['paid', 'failed'],
  paid: [],
  rejected: [],
  failed: [],
  cancelled: [],
};

export function canTransitionWithdrawalStatus(from: WithdrawalStatus, to: WithdrawalStatus): boolean {
  return WITHDRAWAL_TRANSITIONS[from]?.includes(to) ?? false;
}

export async function ensureAgencyBalance(c: PoolClient, storeId: string) {
  await c.query(
    'insert into agency_balances(store_id) values($1) on conflict(store_id) do nothing',
    [storeId],
  );
  const row = (
    await c.query('select * from agency_balances where store_id=$1 for update', [storeId])
  ).rows[0];
  return row;
}

async function getPayoutSettingsTx(c: PoolClient) {
  await c.query('insert into payout_settings(id) values(1) on conflict do nothing');
  return (await c.query('select * from payout_settings where id=1')).rows[0];
}

export async function getAgencyCommissionConfig(c: PoolClient, storeId: string): Promise<{
  commissionType: CommissionType;
  rateBps: number;
  fixedFeeSatang: number;
  withdrawalsEnabled: boolean;
}> {
  const custom = (
    await c.query('select * from commission_settings where store_id=$1', [storeId])
  ).rows[0];
  if (custom) {
    return {
      commissionType: custom.commission_type as CommissionType,
      rateBps: Number(custom.rate_bps),
      fixedFeeSatang: Number(custom.fixed_fee_satang),
      withdrawalsEnabled: Boolean(custom.withdrawals_enabled),
    };
  }
  const globalRow = (await c.query('select fee_bps from settings where id=1')).rows[0];
  return {
    commissionType: 'percentage_of_profit',
    rateBps: Number(globalRow?.fee_bps ?? 1000),
    fixedFeeSatang: 0,
    withdrawalsEnabled: true,
  };
}

async function financialAudit(
  c: PoolClient,
  params: {
    actorId: string;
    actorRole: string;
    agencyId?: string | null;
    entityType: string;
    entityId: string;
    action: string;
    beforeState?: unknown;
    afterState?: unknown;
    reason?: string;
  },
) {
  await c.query(
    `insert into financial_audit_logs
     (id, actor_id, actor_role, agency_id, entity_type, entity_id, action, before_state, after_state, reason)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      id('faudit'),
      params.actorId,
      params.actorRole,
      params.agencyId ?? null,
      params.entityType,
      params.entityId,
      params.action,
      params.beforeState === undefined ? null : JSON.stringify(params.beforeState),
      params.afterState === undefined ? null : JSON.stringify(params.afterState),
      params.reason ?? '',
    ],
  );
}

async function notifyUser(
  c: PoolClient,
  userId: string,
  kind: string,
  message: string,
  dedupeKey?: string,
  orderId?: string | null,
) {
  await c.query(
    `insert into notifications(id, user_id, order_id, kind, message, dedupe_key)
     values ($1, $2, $3, $4, $5, $6)
     on conflict do nothing`,
    [id('notice'), userId, orderId ?? null, kind, message, dedupeKey ?? null],
  );
}

async function notifyAdmins(
  c: PoolClient,
  kind: string,
  message: string,
  dedupeKeyBase?: string,
  orderId?: string | null,
) {
  const admins = (await c.query("select id from users where role='admin'")).rows;
  for (const a of admins) {
    await notifyUser(
      c,
      a.id,
      kind,
      message,
      dedupeKeyBase ? `${a.id}:${dedupeKeyBase}` : undefined,
      orderId,
    );
  }
}

export async function postLedgerEntry(
  c: PoolClient,
  params: {
    agencyId: string;
    orderId?: string | null;
    withdrawalId?: string | null;
    type: LedgerTransactionType;
    amount: number;
    sourceBalance: LedgerEndpoint;
    destinationBalance: LedgerEndpoint;
    referenceId: string;
    idempotencyKey: string;
    createdBy: string;
    note?: string;
    metadata?: Record<string, unknown>;
    /** Extra cumulative counter deltas on agency_balances */
    totalsDelta?: {
      totalSales?: number;
      totalCommission?: number;
      totalNetEarned?: number;
      totalWithdrawn?: number;
    };
  },
): Promise<{ applied: boolean; transactionId?: string }> {
  if (!Number.isSafeInteger(params.amount) || params.amount <= 0) {
    fail('จำนวนเงินรายการบัญชีไม่ถูกต้อง');
  }
  const existing = (
    await c.query(
      'select transaction_id from financial_ledger where idempotency_key=$1',
      [params.idempotencyKey],
    )
  ).rows[0];
  if (existing) {
    return { applied: false, transactionId: existing.transaction_id };
  }

  const bal = await ensureAgencyBalance(c, params.agencyId);
  const next: Record<string, number> = {
    pending_balance: Number(bal.pending_balance),
    available_balance: Number(bal.available_balance),
    reserved_balance: Number(bal.reserved_balance),
    on_hold_balance: Number(bal.on_hold_balance),
    clawback_balance: Number(bal.clawback_balance),
    total_sales: Number(bal.total_sales),
    total_commission: Number(bal.total_commission),
    total_net_earned: Number(bal.total_net_earned),
    total_withdrawn: Number(bal.total_withdrawn),
  };

  const isBucket = (v: LedgerEndpoint): v is BalanceBucket =>
    (BALANCE_BUCKETS as readonly string[]).includes(v);

  if (params.type === 'clawback_recovered') {
    if (next.available_balance < params.amount || next.clawback_balance < params.amount) {
      fail('ยอดคงเหลือไม่พอสำหรับหักคืนยอดเรียกคืน', 409);
    }
    next.available_balance -= params.amount;
    next.clawback_balance -= params.amount;
  } else {
    if (isBucket(params.sourceBalance)) {
      if (next[params.sourceBalance] < params.amount) {
        fail(`ยอดเงินใน ${params.sourceBalance} ไม่เพียงพอ`, 409);
      }
      next[params.sourceBalance] -= params.amount;
    }
    if (isBucket(params.destinationBalance)) {
      next[params.destinationBalance] += params.amount;
    }
  }

  if (params.totalsDelta) {
    next.total_sales = Math.max(0, next.total_sales + (params.totalsDelta.totalSales ?? 0));
    next.total_commission = Math.max(0, next.total_commission + (params.totalsDelta.totalCommission ?? 0));
    next.total_net_earned = Math.max(0, next.total_net_earned + (params.totalsDelta.totalNetEarned ?? 0));
    next.total_withdrawn = Math.max(0, next.total_withdrawn + (params.totalsDelta.totalWithdrawn ?? 0));
  }

  const txId = id('ftx');
  await c.query(
    `insert into financial_ledger
     (transaction_id, agency_id, order_id, withdrawal_id, transaction_type, amount, currency,
      source_balance, destination_balance, reference_id, idempotency_key, note, metadata, created_by)
     values ($1, $2, $3, $4, $5, $6, 'THB', $7, $8, $9, $10, $11, $12, $13)`,
    [
      txId,
      params.agencyId,
      params.orderId ?? null,
      params.withdrawalId ?? null,
      params.type,
      params.amount,
      params.sourceBalance,
      params.destinationBalance,
      params.referenceId,
      params.idempotencyKey,
      params.note ?? '',
      JSON.stringify(params.metadata ?? {}),
      params.createdBy,
    ],
  );

  await c.query(
    `update agency_balances
     set pending_balance=$2, available_balance=$3, reserved_balance=$4, on_hold_balance=$5,
         clawback_balance=$6, total_sales=$7, total_commission=$8, total_net_earned=$9,
         total_withdrawn=$10, updated_at=now()
     where store_id=$1`,
    [
      params.agencyId,
      next.pending_balance,
      next.available_balance,
      next.reserved_balance,
      next.on_hold_balance,
      next.clawback_balance,
      next.total_sales,
      next.total_commission,
      next.total_net_earned,
      next.total_withdrawn,
    ],
  );

  return { applied: true, transactionId: txId };
}

/** Called atomically when payment for an order is verified. */
export async function recordOrderPaymentPending(c: PoolClient, orderRow: any, actorId: string) {
  const existing = (
    await c.query('select order_id from order_settlements where order_id=$1', [orderRow.id])
  ).rows[0];
  if (existing) return;

  const snap = orderRow.snapshot || {};
  const costUnit = Number.isSafeInteger(snap.cost) ? Number(snap.cost) : 0;
  const commissionType: CommissionType =
    ['percentage_of_profit', 'percentage_of_sale', 'fixed_per_voucher'].includes(snap.commissionType)
      ? snap.commissionType
      : 'percentage_of_profit';
  const commissionRate = Number.isSafeInteger(snap.commissionRate)
    ? Number(snap.commissionRate)
    : Number(orderRow.fee_bps ?? 1000);
  const commissionAmount = Number(orderRow.fee ?? 0);
  const agencyNet = Number(orderRow.net ?? 0);
  const subtotal = Number(orderRow.subtotal ?? 0);
  const shippingFee = Number(orderRow.shipping_fee ?? 0);
  const total = Number(orderRow.total ?? 0);

  await c.query(
    `insert into order_settlements
     (order_id, store_id, status, sale_price, subtotal, shipping_fee, voucher_cost, quantity,
      commission_type, commission_rate, commission_amount, applicable_fees, agency_net_amount)
     values ($1, $2, 'pending', $3, $4, $5, $6, $7, $8, $9, $10, 0, $11)`,
    [
      orderRow.id,
      orderRow.store_id,
      Number(orderRow.unit_price),
      subtotal,
      shippingFee,
      costUnit,
      Number(orderRow.quantity),
      commissionType,
      commissionRate,
      commissionAmount,
      agencyNet,
    ],
  );

  if (agencyNet > 0) {
    await postLedgerEntry(c, {
      agencyId: orderRow.store_id,
      orderId: orderRow.id,
      type: 'order_paid_pending',
      amount: agencyNet,
      sourceBalance: 'external_payment',
      destinationBalance: 'pending_balance',
      referenceId: orderRow.id,
      idempotencyKey: `order-paid:${orderRow.id}`,
      createdBy: actorId,
      note: 'รับชำระเงินคำสั่งซื้อ บันทึกรายได้รอปล่อย (Pending)',
      totalsDelta: {
        totalSales: total,
        totalCommission: commissionAmount,
        totalNetEarned: agencyNet,
      },
    });
  }
}

/** Moves an eligible order's settlement from pending/on_hold -> available once delivered with no dispute. */
export async function releaseOrderSettlement(
  c: PoolClient,
  orderId: string,
  actorId: string,
  mode: 'buyer_confirm' | 'auto_release' | 'admin_release',
  actorRole = 'system',
) {
  const o = (
    await c.query(
      `select o.id, o.store_id, o.status, o.paid_at, o.snapshot, s.owner_id
       from orders o join stores s on s.id=o.store_id
       where o.id=$1 for update of o`,
      [orderId],
    )
  ).rows[0];
  if (!o) return { released: false, reason: 'ไม่พบคำสั่งซื้อ' };
  if (!o.paid_at) fail('ห้ามปล่อยยอดเงินก่อนยืนยันการชำระเงินสำเร็จ', 409);

  const openCase = (
    await c.query("select id from cases where order_id=$1 and status='open' limit 1", [orderId])
  ).rows[0];
  if (openCase) fail('ห้ามปล่อยยอดเงินเนื่องจากมีข้อพิพาทค้างอยู่', 409);

  const delivery = (
    await c.query(
      'select id, shipping_status from deliveries where order_id=$1 order by created_at desc, id desc limit 1',
      [orderId],
    )
  ).rows[0];
  if (!delivery || !['sent', 'received'].includes(o.status)) {
    fail('ห้ามปล่อยยอดเงินก่อนส่งมอบวอยเชอร์พร้อมหลักฐาน', 409);
  }
  if (o.snapshot?.type === 'paper' && ['delivery_failed', 'returned'].includes(delivery.shipping_status)) {
    fail('พัสดุยังจัดส่งไม่สำเร็จ ห้ามปล่อยยอดเงิน', 409);
  }

  const settlement = (
    await c.query('select * from order_settlements where order_id=$1 for update', [orderId])
  ).rows[0];
  if (!settlement) return { released: false, reason: 'ไม่มีรายการ Settlement' };
  if (settlement.status === 'available') return { released: false, alreadyReleased: true };
  if (settlement.status === 'refunded') fail('คำสั่งซื้อนี้คืนเงินแล้ว', 409);
  if (settlement.status === 'on_hold' && mode !== 'admin_release') {
    fail('รายการนี้ถูกระงับยอดไว้ กรุณาให้แอดมินตรวจสอบ', 409);
  }

  const releasable = Number(settlement.agency_net_amount) - Number(settlement.refunded_amount);
  const sourceBucket: BalanceBucket =
    settlement.status === 'on_hold' ? 'on_hold_balance' : 'pending_balance';

  if (releasable > 0) {
    const ledgerRes = await postLedgerEntry(c, {
      agencyId: settlement.store_id,
      orderId,
      type: 'settlement_released',
      amount: releasable,
      sourceBalance: sourceBucket,
      destinationBalance: 'available_balance',
      referenceId: orderId,
      idempotencyKey: `settlement-release:${orderId}`,
      createdBy: actorId,
      note:
        mode === 'auto_release'
          ? 'ปล่อยเงินอัตโนมัติหลังครบกำหนดส่งมอบและไม่มีข้อพิพาท'
          : mode === 'admin_release'
            ? 'แอดมินอนุมัติปลดระงับและปล่อยเงินพร้อมถอน'
            : 'ผู้ซื้อยืนยันรับวอยเชอร์ ปล่อยยอดพร้อมถอน',
    });

    if (ledgerRes.applied) {
      // Automatically offset any outstanding post-payout clawback balance first.
      const bal = (
        await c.query('select available_balance, clawback_balance from agency_balances where store_id=$1 for update', [
          settlement.store_id,
        ])
      ).rows[0];
      const deduct = Math.min(Number(bal?.available_balance ?? 0), Number(bal?.clawback_balance ?? 0));
      if (deduct > 0) {
        await postLedgerEntry(c, {
          agencyId: settlement.store_id,
          orderId,
          type: 'clawback_recovered',
          amount: deduct,
          sourceBalance: 'available_balance',
          destinationBalance: 'clawback_balance',
          referenceId: orderId,
          idempotencyKey: `clawback-recover:${orderId}:${Date.now()}`,
          createdBy: actorId,
          note: 'หักชดเชยยอดเรียกคืนค้างชำระอัตโนมัติ',
        });
      }
    }
  }

  await c.query(
    `update order_settlements
     set status='available', released_at=now(), released_by=$2, release_mode=$3, hold_reason='', updated_at=now()
     where order_id=$1`,
    [orderId, actorId, mode],
  );

  await financialAudit(c, {
    actorId,
    actorRole,
    agencyId: settlement.store_id,
    entityType: 'order_settlement',
    entityId: orderId,
    action: `settlement.release.${mode}`,
    beforeState: { status: settlement.status },
    afterState: { status: 'available', amount: releasable },
  });

  await notifyUser(
    c,
    o.owner_id,
    'settlement-available',
    `ยอดเงินพร้อมถอน ${Math.round(releasable / 100).toLocaleString('th-TH')} บาท จากคำสั่งซื้อ ${orderId}`,
    `settlement-available:${orderId}`,
    orderId,
  );

  return { released: true, amount: releasable };
}

export async function holdOrderSettlementForDispute(
  c: PoolClient,
  orderId: string,
  actorId: string,
  actorRole: string,
  reason: string,
) {
  const settlement = (
    await c.query('select * from order_settlements where order_id=$1 for update', [orderId])
  ).rows[0];
  if (!settlement || ['on_hold', 'refunded'].includes(settlement.status)) return;

  const o = (
    await c.query('select s.owner_id from orders o join stores s on s.id=o.store_id where o.id=$1', [orderId])
  ).rows[0];
  const amount = Number(settlement.agency_net_amount) - Number(settlement.refunded_amount);

  if (settlement.status === 'pending' && amount > 0) {
    await postLedgerEntry(c, {
      agencyId: settlement.store_id,
      orderId,
      type: 'settlement_held',
      amount,
      sourceBalance: 'pending_balance',
      destinationBalance: 'on_hold_balance',
      referenceId: orderId,
      idempotencyKey: `settlement-hold:${orderId}:${Date.now()}`,
      createdBy: actorId,
      note: `ระงับยอดจากข้อพิพาท: ${reason}`,
    });
  } else if (settlement.status === 'available' && amount > 0) {
    const bal = await ensureAgencyBalance(c, settlement.store_id);
    if (Number(bal.available_balance) >= amount) {
      await postLedgerEntry(c, {
        agencyId: settlement.store_id,
        orderId,
        type: 'settlement_held',
        amount,
        sourceBalance: 'available_balance',
        destinationBalance: 'on_hold_balance',
        referenceId: orderId,
        idempotencyKey: `settlement-hold:${orderId}:${Date.now()}`,
        createdBy: actorId,
        note: `ระงับยอดพร้อมถอนจากข้อพิพาท: ${reason}`,
      });
    } else {
      // Funds may already sit inside an active withdrawal; freeze active withdrawals for review.
      await c.query(
        `update withdrawal_requests
         set hold_for_dispute=true,
             hold_reason=case when hold_reason='' then $2 else hold_reason end,
             updated_at=now()
         where store_id=$1 and status in ('requested','approved','processing')`,
        [settlement.store_id, `ระงับตรวจสอบข้อพิพาทคำสั่งซื้อ ${orderId}: ${reason}`],
      );
    }
  }

  await c.query(
    `update order_settlements set status='on_hold', hold_reason=$2, updated_at=now() where order_id=$1`,
    [orderId, reason],
  );

  await financialAudit(c, {
    actorId,
    actorRole,
    agencyId: settlement.store_id,
    entityType: 'order_settlement',
    entityId: orderId,
    action: 'settlement.hold',
    beforeState: { status: settlement.status },
    afterState: { status: 'on_hold', reason },
    reason,
  });

  if (o?.owner_id) {
    await notifyUser(
      c,
      o.owner_id,
      'settlement-held',
      `ยอดเงินคำสั่งซื้อ ${orderId} ถูกระงับชั่วคราวเนื่องจากมีข้อพิพาท: ${reason}`,
      `settlement-held:${orderId}:${settlement.status}`,
      orderId,
    );
  }
  await notifyAdmins(
    c,
    'admin-dispute-impact',
    `มีข้อพิพาทกระทบยอดเงินคำสั่งซื้อ ${orderId}: ${reason}`,
    `dispute-impact:${orderId}`,
    orderId,
  );
}

export async function unholdOrderSettlementAfterResend(
  c: PoolClient,
  orderId: string,
  actorId: string,
  actorRole: string,
  reason: string,
) {
  const settlement = (
    await c.query('select * from order_settlements where order_id=$1 for update', [orderId])
  ).rows[0];
  if (!settlement || settlement.status !== 'on_hold') return;

  const amount = Number(settlement.agency_net_amount) - Number(settlement.refunded_amount);
  if (amount > 0) {
    const bal = await ensureAgencyBalance(c, settlement.store_id);
    if (Number(bal.on_hold_balance) >= amount) {
      await postLedgerEntry(c, {
        agencyId: settlement.store_id,
        orderId,
        type: 'settlement_unheld',
        amount,
        sourceBalance: 'on_hold_balance',
        destinationBalance: 'pending_balance',
        referenceId: orderId,
        idempotencyKey: `settlement-unhold:${orderId}:${Date.now()}`,
        createdBy: actorId,
        note: `ปลดระงับหลังแอดมินสั่งส่งมอบใหม่: ${reason}`,
      });
    }
  }
  await c.query(
    `update order_settlements set status='pending', hold_reason='', updated_at=now() where order_id=$1`,
    [orderId],
  );
  await financialAudit(c, {
    actorId,
    actorRole,
    agencyId: settlement.store_id,
    entityType: 'order_settlement',
    entityId: orderId,
    action: 'settlement.unhold',
    beforeState: { status: 'on_hold' },
    afterState: { status: 'pending' },
    reason,
  });
}

export async function refundOrderSettlement(
  c: PoolClient,
  orderId: string,
  actorId: string,
  actorRole: string,
  reason: string,
  partialRefundAmount?: number,
) {
  const o = (
    await c.query('select o.*, s.owner_id from orders o join stores s on s.id=o.store_id where o.id=$1 for update of o', [
      orderId,
    ])
  ).rows[0];
  if (!o) fail('ไม่พบคำสั่งซื้อ', 404);

  const settlement = (
    await c.query('select * from order_settlements where order_id=$1 for update', [orderId])
  ).rows[0];
  if (!settlement) return { refunded: false };
  if (settlement.status === 'refunded') return { refunded: false, alreadyRefunded: true };

  const remainingNet = Number(settlement.agency_net_amount) - Number(settlement.refunded_amount);
  const refundOrderSatang = partialRefundAmount ?? Number(o.total);
  if (refundOrderSatang <= 0 || refundOrderSatang > Number(o.total)) {
    fail('จำนวนเงินคืนไม่ถูกต้อง');
  }

  // Exact proportional agency net deduction based on order total.
  const agencyRefund =
    partialRefundAmount === undefined
      ? remainingNet
      : Math.min(remainingNet, Math.round((Number(settlement.agency_net_amount) * refundOrderSatang) / Number(o.total)));

  const isFull = partialRefundAmount === undefined || Number(settlement.refunded_amount) + agencyRefund >= Number(settlement.agency_net_amount);
  const bal = await ensureAgencyBalance(c, settlement.store_id);

  if (agencyRefund > 0) {
    if (settlement.status === 'on_hold' && Number(bal.on_hold_balance) >= agencyRefund) {
      await postLedgerEntry(c, {
        agencyId: settlement.store_id,
        orderId,
        type: 'refund_pending_reversed',
        amount: agencyRefund,
        sourceBalance: 'on_hold_balance',
        destinationBalance: 'buyer_refund',
        referenceId: orderId,
        idempotencyKey: `refund:${orderId}:${settlement.refunded_amount}:${agencyRefund}`,
        createdBy: actorId,
        note: `คืนเงินผู้ซื้อ (หักจากยอดระงับ): ${reason}`,
      });
    } else if (settlement.status === 'pending' && Number(bal.pending_balance) >= agencyRefund) {
      await postLedgerEntry(c, {
        agencyId: settlement.store_id,
        orderId,
        type: 'refund_pending_reversed',
        amount: agencyRefund,
        sourceBalance: 'pending_balance',
        destinationBalance: 'buyer_refund',
        referenceId: orderId,
        idempotencyKey: `refund:${orderId}:${settlement.refunded_amount}:${agencyRefund}`,
        createdBy: actorId,
        note: `คืนเงินผู้ซื้อ (หักจากยอดรอปล่อย): ${reason}`,
      });
    } else {
      // Either already available, partially held across buckets, or already paid out (clawback).
      let stillNeeded = agencyRefund;
      if (settlement.status === 'on_hold' && Number(bal.on_hold_balance) > 0) {
        const takeHold = Math.min(stillNeeded, Number(bal.on_hold_balance));
        if (takeHold > 0) {
          await postLedgerEntry(c, {
            agencyId: settlement.store_id,
            orderId,
            type: 'refund_pending_reversed',
            amount: takeHold,
            sourceBalance: 'on_hold_balance',
            destinationBalance: 'buyer_refund',
            referenceId: orderId,
            idempotencyKey: `refund-hold:${orderId}:${settlement.refunded_amount}:${takeHold}`,
            createdBy: actorId,
            note: `คืนเงินผู้ซื้อ (บางส่วนจากยอดระงับ): ${reason}`,
          });
          stillNeeded -= takeHold;
        }
      }
      const freshBal = await ensureAgencyBalance(c, settlement.store_id);
      const takeAvailable = Math.min(stillNeeded, Number(freshBal.available_balance));
      if (takeAvailable > 0) {
        await postLedgerEntry(c, {
          agencyId: settlement.store_id,
          orderId,
          type: 'refund_available_reversed',
          amount: takeAvailable,
          sourceBalance: 'available_balance',
          destinationBalance: 'buyer_refund',
          referenceId: orderId,
          idempotencyKey: `refund-avail:${orderId}:${settlement.refunded_amount}:${takeAvailable}`,
          createdBy: actorId,
          note: `คืนเงินผู้ซื้อ (หักจากยอดพร้อมถอน): ${reason}`,
        });
        stillNeeded -= takeAvailable;
      }
      if (stillNeeded > 0) {
        await postLedgerEntry(c, {
          agencyId: settlement.store_id,
          orderId,
          type: 'refund_clawback_created',
          amount: stillNeeded,
          sourceBalance: 'external_clawback',
          destinationBalance: 'clawback_balance',
          referenceId: orderId,
          idempotencyKey: `refund-clawback:${orderId}:${settlement.refunded_amount}:${stillNeeded}`,
          createdBy: actorId,
          note: `ยอดเรียกคืนหลังโอนเงินแล้ว (สำหรับหักจากรายได้ถัดไป): ${reason}`,
        });
        // Hold any pending withdrawals for admin inspection.
        await c.query(
          `update withdrawal_requests
           set hold_for_dispute=true,
               hold_reason=case when hold_reason='' then $2 else hold_reason end,
               updated_at=now()
           where store_id=$1 and status in ('requested','approved','processing')`,
          [settlement.store_id, `มียอดเรียกคืนจากการคืนเงินคำสั่งซื้อ ${orderId}`],
        );
      }
    }
  }

  await c.query(
    `update order_settlements
     set refunded_amount = refunded_amount + $2,
         status = case when $3::boolean then 'refunded' else status end,
         hold_reason = case when $3::boolean then '' else hold_reason end,
         updated_at = now()
     where order_id = $1`,
    [orderId, Math.min(agencyRefund, remainingNet), isFull],
  );

  await financialAudit(c, {
    actorId,
    actorRole,
    agencyId: settlement.store_id,
    entityType: 'order_settlement',
    entityId: orderId,
    action: isFull ? 'settlement.refund.full' : 'settlement.refund.partial',
    beforeState: { status: settlement.status, refundedAmount: Number(settlement.refunded_amount) },
    afterState: { status: isFull ? 'refunded' : settlement.status, agencyRefund },
    reason,
  });

  if (o.owner_id) {
    await notifyUser(
      c,
      o.owner_id,
      'settlement-refunded',
      `ปรับยอดคืนเงินคำสั่งซื้อ ${orderId} จำนวน ${Math.round(agencyRefund / 100).toLocaleString('th-TH')} บาท`,
      undefined,
      orderId,
    );
  }
  return { refunded: true, agencyRefund };
}

/** Auto-release delivered orders past auto_release_days and raise SLA alerts for overdue withdrawals. */
export async function runPayoutScheduledJobs() {
  const settings = (await query('select * from payout_settings where id=1')).rows[0];
  const autoReleaseDays = Number(settings?.auto_release_days ?? 7);

  const candidates = (
    await query(
      `select os.order_id
       from order_settlements os
       join orders o on o.id=os.order_id
       where os.status='pending'
         and o.status='sent'
         and o.paid_at is not null
         and not exists (select 1 from cases c where c.order_id=o.id and c.status='open')
         and exists (
           select 1 from deliveries d
           where d.order_id=o.id
             and d.created_at <= now() - make_interval(days => $1)
         )
         and (
           coalesce(o.snapshot->>'type', 'digital') <> 'paper'
           or coalesce(
             (select d2.shipping_status from deliveries d2 where d2.order_id=o.id order by d2.created_at desc, d2.id desc limit 1),
             'shipped'
           ) not in ('delivery_failed', 'returned')
         )
       order by os.created_at asc
       limit 100`,
      [autoReleaseDays],
    )
  ).rows;

  let releasedCount = 0;
  for (const row of candidates) {
    try {
      const res = await tx(c =>
        releaseOrderSettlement(c, row.order_id, 'admin', 'auto_release', 'system'),
      );
      if (res.released) releasedCount++;
    } catch {
      // Skip locked or ineligible orders cleanly; retry on next cron run.
    }
  }

  const overdueCount = await tx(async c => {
    const overdue = (
      await c.query(
        `select id, reference_no, store_id, amount
         from withdrawal_requests
         where status in ('requested','approved','processing')
           and created_at <= now() - interval '48 hours'`,
      )
    ).rows;
    for (const w of overdue) {
      await notifyAdmins(
        c,
        'withdrawal-overdue',
        `คำขอถอนเงิน ${w.reference_no} เกินกำหนดระยะเวลาดำเนินการ กรุณาตรวจสอบ`,
        `withdrawal-overdue:${w.id}`,
      );
    }
    return overdue.length;
  });

  return { autoReleased: releasedCount, overdueWithdrawals: overdueCount };
}

async function saveAgencyBankAccount(c: PoolClient, user: User, input: any) {
  const store = await getApprovedAgencyStore(c, user.id, true);
  const bankCode = str(input.bankCode, 'ธนาคาร', 30);
  const bankOption = THAI_BANK_OPTIONS.find(b => b.code === bankCode);
  const bankName = bankOption?.name || str(input.bankName ?? bankCode, 'ชื่อธนาคาร', 120);
  const accountName = str(input.accountName, 'ชื่อบัญชี', 200);
  const rawNumber = str(input.accountNumber, 'เลขที่บัญชี', 30);
  const cleanNumber = normalizeBankAccountNumber(rawNumber);
  const encrypted = encryptBankAccountNumber(cleanNumber);
  const { last4, masked } = maskBankAccountNumber(cleanNumber);
  const proofKey = str(input.proofKey ?? '', 'หลักฐานยืนยันบัญชีธนาคาร', 500, false);
  const proofDriver = input.proofDriver === 'supabase' ? 'supabase' : 'r2';

  const existingPrimary = (
    await c.query(
      'select * from agency_bank_accounts where store_id=$1 and is_primary=true for update',
      [store.id],
    )
  ).rows[0];

  const settings = await getPayoutSettingsTx(c);
  const lockHours = Number(settings?.bank_change_lock_hours ?? 24);
  const shouldLock = Boolean(existingPrimary && existingPrimary.status === 'verified' && lockHours > 0);
  const lockedUntil = shouldLock ? new Date(Date.now() + lockHours * 3600000).toISOString() : null;

  if (existingPrimary) {
    await c.query(
      'update agency_bank_accounts set is_primary=false, updated_at=now() where id=$1',
      [existingPrimary.id],
    );
  }

  const bankId = id('bank');
  const finalProofKey = proofKey || existingPrimary?.proof_key || '';
  if (!finalProofKey) {
    fail('กรุณาอัปโหลดหลักฐานหน้าสมุดบัญชีธนาคารเพื่อยืนยันตัวตน');
  }

  await c.query(
    `insert into agency_bank_accounts
     (id, store_id, bank_code, bank_name, account_name, account_number_encrypted, account_number_last4,
      account_number_masked, proof_key, proof_driver, status, is_primary, withdrawal_locked_until)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'pending_verification', true, $11)`,
    [
      bankId,
      store.id,
      bankCode,
      bankName,
      accountName,
      encrypted,
      last4,
      masked,
      finalProofKey,
      proofDriver,
      lockedUntil,
    ],
  );

  await financialAudit(c, {
    actorId: user.id,
    actorRole: user.role,
    agencyId: store.id,
    entityType: 'agency_bank_account',
    entityId: bankId,
    action: 'partner.bank.save',
    beforeState: existingPrimary
      ? { id: existingPrimary.id, status: existingPrimary.status, masked: existingPrimary.account_number_masked }
      : null,
    afterState: { id: bankId, status: 'pending_verification', bankCode, masked, lockedUntil },
  });

  await notifyAdmins(
    c,
    'bank-pending',
    `เอเจนซี่ ${store.name} ส่งข้อมูลบัญชีธนาคาร (${bankCode} ${masked}) รอตรวจสอบ`,
    `bank-pending:${bankId}`,
  );

  return { bankAccountId: bankId, status: 'pending_verification', withdrawalLockedUntil: lockedUntil };
}

async function reviewAgencyBankAccount(c: PoolClient, user: User, input: any) {
  requireAdmin(user);
  const bankId = str(input.bankAccountId, 'รหัสบัญชีธนาคาร', 120);
  const decision = str(input.decision, 'ผลการตรวจสอบ', 30);
  if (!['approve', 'reject'].includes(decision)) fail('ผลการตรวจสอบไม่ถูกต้อง');
  const reason = str(input.reason ?? '', 'เหตุผล', 1000, decision === 'reject');

  const account = (
    await c.query(
      `select b.*, s.owner_id from agency_bank_accounts b join stores s on s.id=b.store_id where b.id=$1 for update of b`,
      [bankId],
    )
  ).rows[0];
  if (!account) fail('ไม่พบบัญชีธนาคาร', 404);

  const nextStatus = decision === 'approve' ? 'verified' : 'rejected';
  await c.query(
    `update agency_bank_accounts
     set status=$2, verified_by=$3, verified_at=now(), rejection_reason=$4, updated_at=now()
     where id=$1`,
    [bankId, nextStatus, user.id, decision === 'reject' ? reason : ''],
  );

  await financialAudit(c, {
    actorId: user.id,
    actorRole: user.role,
    agencyId: account.store_id,
    entityType: 'agency_bank_account',
    entityId: bankId,
    action: `admin.bank.${decision}`,
    beforeState: { status: account.status },
    afterState: { status: nextStatus, reason },
    reason,
  });

  await notifyUser(
    c,
    account.owner_id,
    `bank-${nextStatus}`,
    decision === 'approve'
      ? `บัญชีธนาคาร ${account.bank_code} ${account.account_number_masked} ได้รับการยืนยันแล้ว`
      : `บัญชีธนาคาร ${account.bank_code} ${account.account_number_masked} ไม่ผ่านการตรวจสอบ: ${reason}`,
  );

  return { bankAccountId: bankId, status: nextStatus };
}

async function createWithdrawalRequest(c: PoolClient, user: User, input: any) {
  const store = await getApprovedAgencyStore(c, user.id, true);
  // Per-agency advisory lock prevents concurrent double-clicks creating parallel requests.
  await c.query('select pg_advisory_xact_lock(hashtext($1))', [`withdraw:${store.id}`]);

  const idempotencyKey = str(input.idempotencyKey ?? '', 'รหัสอ้างอิงคำขอ', 120, false) || id('wdkey');
  const dup = (
    await c.query('select * from withdrawal_requests where idempotency_key=$1', [idempotencyKey])
  ).rows[0];
  if (dup) {
    if (dup.store_id !== store.id) fail('รหัสอ้างอิงคำขอไม่ถูกต้อง', 403);
    return { withdrawalId: dup.id, referenceNo: dup.reference_no, status: dup.status, deduplicated: true };
  }

  const settings = await getPayoutSettingsTx(c);
  if (!settings.withdrawals_enabled) {
    fail('ระบบระงับการรับคำขอถอนเงินชั่วคราว', 409);
  }
  const comm = await getAgencyCommissionConfig(c, store.id);
  if (!comm.withdrawalsEnabled) {
    fail('บัญชีเอเจนซี่ของคุณถูกระงับสิทธิ์การถอนเงินชั่วคราว กรุณาติดต่อแอดมิน', 403);
  }

  const bank = (
    await c.query(
      'select * from agency_bank_accounts where store_id=$1 and is_primary=true for update',
      [store.id],
    )
  ).rows[0];
  if (!bank || bank.status !== 'verified') {
    fail('กรุณาผูกและรอแอดมินยืนยันบัญชีธนาคารรับเงินก่อนทำรายการถอน', 409);
  }
  if (bank.withdrawal_locked_until && new Date(bank.withdrawal_locked_until).getTime() > Date.now()) {
    fail('บัญชีธนาคารเพิ่งเปลี่ยนแปลงและยังอยู่ในช่วงระงับการถอนชั่วคราว', 409);
  }

  const bal = await ensureAgencyBalance(c, store.id);
  if (Number(bal.clawback_balance) > 0) {
    fail('มียอดเรียกคืนค้างชำระ กรุณาติดต่อแอดมินก่อนถอนเงิน', 409);
  }

  const amount = int(input.amount, 'จำนวนเงินถอน', 1);
  const minWithdrawal = Number(settings.min_withdrawal);
  const fee = Number(settings.withdrawal_fee);
  if (amount < minWithdrawal) {
    fail(`จำนวนเงินถอนขั้นต่ำ ${Math.round(minWithdrawal / 100).toLocaleString('th-TH')} บาท`);
  }
  if (amount > Number(bal.available_balance)) {
    fail('จำนวนเงินถอนเกินกว่ายอดเงินที่สามารถถอนได้', 409);
  }
  if (amount <= fee) {
    fail('จำนวนเงินถอนต้องมากกว่าค่าธรรมเนียมถอนเงิน');
  }
  const netAmount = amount - fee;

  const withdrawalId = id('wd');
  const dayCode = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10).replace(/-/g, '');
  const refNo = `WD-${dayCode}-${randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase()}`;
  const bankSnapshot = {
    bankAccountId: bank.id,
    bankCode: bank.bank_code,
    bankName: bank.bank_name,
    accountName: bank.account_name,
    accountNumberMasked: bank.account_number_masked,
    last4: bank.account_number_last4,
    verifiedAt: bank.verified_at,
  };

  const mode = settings.payout_mode as PayoutProviderMode;
  const isLive = Boolean(settings.live_payout_enabled);

  await c.query(
    `insert into withdrawal_requests
     (id, reference_no, store_id, bank_account_id, bank_snapshot, amount, fee, net_amount,
      status, payout_mode, is_live, provider_name, idempotency_key, requested_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8, 'requested', $9, $10, $11, $12, $13)`,
    [
      withdrawalId,
      refNo,
      store.id,
      bank.id,
      JSON.stringify(bankSnapshot),
      amount,
      fee,
      netAmount,
      mode,
      isLive,
      mode,
      idempotencyKey,
      user.id,
    ],
  );

  await postLedgerEntry(c, {
    agencyId: store.id,
    withdrawalId,
    type: 'withdrawal_reserved',
    amount,
    sourceBalance: 'available_balance',
    destinationBalance: 'reserved_balance',
    referenceId: refNo,
    idempotencyKey: `wd-reserve:${withdrawalId}`,
    createdBy: user.id,
    note: `ส่งคำขอถอนเงิน ${refNo}`,
  });

  await financialAudit(c, {
    actorId: user.id,
    actorRole: user.role,
    agencyId: store.id,
    entityType: 'withdrawal_request',
    entityId: withdrawalId,
    action: 'partner.withdrawal.create',
    afterState: { referenceNo: refNo, amount, fee, netAmount, status: 'requested', bankSnapshot },
  });

  await notifyUser(
    c,
    user.id,
    'withdrawal-requested',
    `ส่งคำขอถอนเงิน ${refNo} จำนวน ${Math.round(amount / 100).toLocaleString('th-TH')} บาทแล้ว`,
    `wd-req:${withdrawalId}`,
  );
  await notifyAdmins(
    c,
    'withdrawal-new',
    `มีคำขอถอนเงินใหม่ ${refNo} จาก ${store.name} (${Math.round(amount / 100).toLocaleString('th-TH')} บาท)`,
    `wd-new:${withdrawalId}`,
  );

  return { withdrawalId, referenceNo: refNo, status: 'requested', amount, fee, netAmount };
}

async function cancelWithdrawalRequest(c: PoolClient, user: User, input: any) {
  const store = await getApprovedAgencyStore(c, user.id, true);
  const withdrawalId = str(input.withdrawalId, 'รหัสคำขอถอนเงิน', 120);
  const w = (
    await c.query('select * from withdrawal_requests where id=$1 for update', [withdrawalId])
  ).rows[0];
  if (!w || w.store_id !== store.id) fail('ไม่พบคำขอถอนเงิน', 404);
  if (!canTransitionWithdrawalStatus(w.status as WithdrawalStatus, 'cancelled')) {
    fail('ยกเลิกได้เฉพาะคำขอที่ยังรอแอดมินอนุมัติเท่านั้น', 409);
  }

  const targetBucket: BalanceBucket = w.hold_for_dispute ? 'on_hold_balance' : 'available_balance';
  await c.query(
    `update withdrawal_requests set status='cancelled', cancelled_at=now(), updated_at=now() where id=$1`,
    [withdrawalId],
  );
  await postLedgerEntry(c, {
    agencyId: store.id,
    withdrawalId,
    type: 'withdrawal_cancelled',
    amount: Number(w.amount),
    sourceBalance: 'reserved_balance',
    destinationBalance: targetBucket,
    referenceId: w.reference_no,
    idempotencyKey: `wd-cancel:${withdrawalId}`,
    createdBy: user.id,
    note: `เอเจนซี่ยกเลิกคำขอถอนเงิน ${w.reference_no}`,
  });

  await financialAudit(c, {
    actorId: user.id,
    actorRole: user.role,
    agencyId: store.id,
    entityType: 'withdrawal_request',
    entityId: withdrawalId,
    action: 'partner.withdrawal.cancel',
    beforeState: { status: w.status },
    afterState: { status: 'cancelled', returnedTo: targetBucket },
  });

  return { withdrawalId, status: 'cancelled' };
}

async function approveWithdrawalRequest(c: PoolClient, user: User, input: any) {
  requireAdmin(user);
  const withdrawalId = str(input.withdrawalId, 'รหัสคำขอถอนเงิน', 120);
  const note = str(input.note ?? '', 'หมายเหตุ', 1000, false);
  const w = (
    await c.query(
      `select w.*, s.owner_id from withdrawal_requests w join stores s on s.id=w.store_id where w.id=$1 for update of w`,
      [withdrawalId],
    )
  ).rows[0];
  if (!w) fail('ไม่พบคำขอถอนเงิน', 404);
  if (!canTransitionWithdrawalStatus(w.status as WithdrawalStatus, 'approved')) {
    fail('สถานะคำขอถอนเงินไม่อนุญาตให้อนุมัติในขั้นตอนนี้', 409);
  }
  if (w.hold_for_dispute) {
    fail('คำขอนี้ถูกระงับเนื่องจากข้อพิพาทหรือยอดเรียกคืน กรุณาตรวจสอบก่อนอนุมัติ', 409);
  }
  const bal = await ensureAgencyBalance(c, w.store_id);
  if (Number(bal.clawback_balance) > 0) {
    fail('เอเจนซี่มียอดเรียกคืนค้างชำระ กรุณาจัดการก่อนอนุมัติถอนเงิน', 409);
  }

  await c.query(
    `update withdrawal_requests
     set status='approved', approved_by=$2, approved_at=now(),
         admin_note=case when $3<>'' then $3 else admin_note end, updated_at=now()
     where id=$1`,
    [withdrawalId, user.id, note],
  );

  await financialAudit(c, {
    actorId: user.id,
    actorRole: user.role,
    agencyId: w.store_id,
    entityType: 'withdrawal_request',
    entityId: withdrawalId,
    action: 'admin.withdrawal.approve',
    beforeState: { status: w.status },
    afterState: { status: 'approved' },
    reason: note,
  });

  await notifyUser(
    c,
    w.owner_id,
    'withdrawal-approved',
    `คำขอถอนเงิน ${w.reference_no} ได้รับการอนุมัติแล้ว รอดำเนินการโอนเงิน`,
    `wd-app:${withdrawalId}`,
  );

  return { withdrawalId, status: 'approved' };
}

async function markWithdrawalProcessing(c: PoolClient, user: User, input: any) {
  requireAdmin(user);
  const withdrawalId = str(input.withdrawalId, 'รหัสคำขอถอนเงิน', 120);
  const note = str(input.note ?? '', 'หมายเหตุ', 1000, false);
  const w = (
    await c.query(
      `select w.*, s.owner_id from withdrawal_requests w join stores s on s.id=w.store_id where w.id=$1 for update of w`,
      [withdrawalId],
    )
  ).rows[0];
  if (!w) fail('ไม่พบคำขอถอนเงิน', 404);
  if (!canTransitionWithdrawalStatus(w.status as WithdrawalStatus, 'processing')) {
    fail('ต้องอนุมัติคำขอก่อนเปลี่ยนเป็นกำลังดำเนินการโอน', 409);
  }
  if (w.hold_for_dispute) {
    fail('คำขอนี้ถูกระงับเนื่องจากข้อพิพาท กรุณาตรวจสอบก่อนดำเนินการโอน', 409);
  }

  const provider = getPayoutProvider((w.payout_mode || 'manual') as PayoutProviderMode);
  const snap = w.bank_snapshot || {};
  const execution = await provider.initiatePayout({
    withdrawalId: w.id,
    referenceNo: w.reference_no,
    storeId: w.store_id,
    amountSatang: Number(w.amount),
    netAmountSatang: Number(w.net_amount),
    bankCode: snap.bankCode || '',
    bankName: snap.bankName || '',
    accountName: snap.accountName || '',
    accountNumberMasked: snap.accountNumberMasked || '',
    isLive: Boolean(w.is_live),
  });

  await c.query(
    `update withdrawal_requests
     set status='processing', processing_at=now(), provider_name=$2,
         admin_note=case when $3<>'' then $3 else admin_note end, updated_at=now()
     where id=$1`,
    [withdrawalId, execution.providerName, note],
  );

  await financialAudit(c, {
    actorId: user.id,
    actorRole: user.role,
    agencyId: w.store_id,
    entityType: 'withdrawal_request',
    entityId: withdrawalId,
    action: 'admin.withdrawal.process',
    beforeState: { status: w.status },
    afterState: { status: 'processing', providerName: execution.providerName },
    reason: note,
  });

  await notifyUser(
    c,
    w.owner_id,
    'withdrawal-processing',
    `คำขอถอนเงิน ${w.reference_no} กำลังดำเนินการโอนเงินไปยังบัญชีธนาคารของคุณ`,
    `wd-proc:${withdrawalId}`,
  );

  return { withdrawalId, status: 'processing' };
}

async function confirmWithdrawalPaid(c: PoolClient, user: User, input: any) {
  requireAdmin(user);
  const withdrawalId = str(input.withdrawalId, 'รหัสคำขอถอนเงิน', 120);
  const bankReference = str(input.bankReference, 'เลขอ้างอิงธนาคาร', 200);
  const transferredAtRaw = str(input.transferredAt, 'วันเวลาที่โอนเงิน', 80);
  const transferredAtDate = new Date(transferredAtRaw);
  if (Number.isNaN(transferredAtDate.getTime())) fail('วันเวลาที่โอนเงินไม่ถูกต้อง');
  const proofKey = str(input.proofKey, 'หลักฐานการโอนเงิน', 500);
  const proofDriver = input.proofDriver === 'supabase' ? 'supabase' : 'r2';
  const note = str(input.note ?? '', 'หมายเหตุ', 1000, false);

  const w = (
    await c.query(
      `select w.*, s.owner_id from withdrawal_requests w join stores s on s.id=w.store_id where w.id=$1 for update of w`,
      [withdrawalId],
    )
  ).rows[0];
  if (!w) fail('ไม่พบคำขอถอนเงิน', 404);
  if (w.status === 'paid') fail('คำขอถอนเงินนี้จ่ายเงินสำเร็จแล้ว ห้ามจ่ายซ้ำ', 409);
  if (!canTransitionWithdrawalStatus(w.status as WithdrawalStatus, 'paid')) {
    fail('ต้องอยู่ในสถานะกำลังดำเนินการ (processing) ก่อนยืนยันการโอนสำเร็จ', 409);
  }
  if (w.hold_for_dispute) {
    fail('คำขอนี้ถูกระงับเนื่องจากข้อพิพาท ห้ามยืนยันการจ่ายเงิน', 409);
  }

  const confirmedAmount = input.amount === undefined ? Number(w.net_amount) : int(input.amount, 'จำนวนเงินที่โอน', 1);
  if (confirmedAmount !== Number(w.net_amount)) {
    fail('จำนวนเงินที่ยืนยันไม่ตรงกับยอดสุทธิของคำขอถอนเงิน', 409);
  }
  const expectedBankCode = input.bankCode ? str(input.bankCode, 'ธนาคารปลายทาง', 30) : null;
  if (expectedBankCode && expectedBankCode !== w.bank_snapshot?.bankCode) {
    fail('บัญชีธนาคารปลายทางไม่ตรงกับ Snapshot ของคำขอถอนเงิน', 409);
  }

  const dupRef = (
    await c.query('select id from payout_transactions where bank_reference=$1', [bankReference])
  ).rows[0];
  if (dupRef) fail('เลขอ้างอิงธนาคารนี้ถูกใช้บันทึกการโอนไปแล้ว ป้องกันการจ่ายซ้ำ', 409);

  const txId = id('ptx');
  await c.query(
    `insert into payout_transactions
     (id, withdrawal_id, store_id, provider_name, bank_reference, amount, transferred_at, proof_key, proof_driver, note, recorded_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      txId,
      withdrawalId,
      w.store_id,
      w.provider_name || 'manual',
      bankReference,
      Number(w.net_amount),
      transferredAtDate.toISOString(),
      proofKey,
      proofDriver,
      note,
      user.id,
    ],
  );

  await c.query(
    `update withdrawal_requests
     set status='paid', paid_by=$2, paid_at=now(),
         admin_note=case when $3<>'' then $3 else admin_note end, updated_at=now()
     where id=$1`,
    [withdrawalId, user.id, note],
  );

  await postLedgerEntry(c, {
    agencyId: w.store_id,
    withdrawalId,
    type: 'withdrawal_paid',
    amount: Number(w.amount),
    sourceBalance: 'reserved_balance',
    destinationBalance: 'bank_payout',
    referenceId: bankReference,
    idempotencyKey: `wd-paid:${withdrawalId}`,
    createdBy: user.id,
    note: `โอนเงินสำเร็จ ${w.reference_no} (Ref: ${bankReference})`,
    metadata: { netAmount: Number(w.net_amount), fee: Number(w.fee), payoutTransactionId: txId },
    totalsDelta: { totalWithdrawn: Number(w.amount) },
  });

  await financialAudit(c, {
    actorId: user.id,
    actorRole: user.role,
    agencyId: w.store_id,
    entityType: 'withdrawal_request',
    entityId: withdrawalId,
    action: 'admin.withdrawal.paid',
    beforeState: { status: w.status },
    afterState: { status: 'paid', bankReference, payoutTransactionId: txId, netAmount: Number(w.net_amount) },
    reason: note || bankReference,
  });

  await notifyUser(
    c,
    w.owner_id,
    'withdrawal-paid',
    `โอนเงินถอน ${w.reference_no} ยอด ${Math.round(Number(w.net_amount) / 100).toLocaleString('th-TH')} บาท สำเร็จแล้ว (อ้างอิง ${bankReference})`,
    `wd-paid:${withdrawalId}`,
  );

  return { withdrawalId, payoutTransactionId: txId, status: 'paid' };
}

async function rejectOrFailWithdrawal(
  c: PoolClient,
  user: User,
  input: any,
  targetStatus: 'rejected' | 'failed',
) {
  requireAdmin(user);
  const withdrawalId = str(input.withdrawalId, 'รหัสคำขอถอนเงิน', 120);
  const reason = str(input.reason, 'เหตุผล', 1000);
  const w = (
    await c.query(
      `select w.*, s.owner_id from withdrawal_requests w join stores s on s.id=w.store_id where w.id=$1 for update of w`,
      [withdrawalId],
    )
  ).rows[0];
  if (!w) fail('ไม่พบคำขอถอนเงิน', 404);
  if (!canTransitionWithdrawalStatus(w.status as WithdrawalStatus, targetStatus)) {
    fail(
      targetStatus === 'failed'
        ? 'บันทึกโอนไม่สำเร็จได้เฉพาะคำขอที่อยู่ในสถานะกำลังดำเนินการ (processing)'
        : 'ปฏิเสธคำขอได้เฉพาะก่อนเริ่มดำเนินการโอน (requested / approved)',
      409,
    );
  }

  const returnBucket: BalanceBucket = w.hold_for_dispute ? 'on_hold_balance' : 'available_balance';
  await c.query(
    `update withdrawal_requests set status=$2, rejection_reason=$3, updated_at=now() where id=$1`,
    [withdrawalId, targetStatus, reason],
  );

  await postLedgerEntry(c, {
    agencyId: w.store_id,
    withdrawalId,
    type: targetStatus === 'rejected' ? 'withdrawal_rejected' : 'withdrawal_failed_reverted',
    amount: Number(w.amount),
    sourceBalance: 'reserved_balance',
    destinationBalance: returnBucket,
    referenceId: w.reference_no,
    idempotencyKey: `wd-${targetStatus}:${withdrawalId}`,
    createdBy: user.id,
    note: `${targetStatus === 'rejected' ? 'แอดมินปฏิเสธคำขอ' : 'โอนไม่สำเร็จ คืนยอดเงิน'}: ${reason}`,
  });

  await financialAudit(c, {
    actorId: user.id,
    actorRole: user.role,
    agencyId: w.store_id,
    entityType: 'withdrawal_request',
    entityId: withdrawalId,
    action: `admin.withdrawal.${targetStatus}`,
    beforeState: { status: w.status },
    afterState: { status: targetStatus, returnBucket },
    reason,
  });

  await notifyUser(
    c,
    w.owner_id,
    `withdrawal-${targetStatus}`,
    targetStatus === 'rejected'
      ? `คำขอถอนเงิน ${w.reference_no} ถูกปฏิเสธ: ${reason}`
      : `การโอนเงินถอน ${w.reference_no} ไม่สำเร็จและคืนยอดแล้ว: ${reason}`,
    `wd-${targetStatus}:${withdrawalId}`,
  );

  return { withdrawalId, status: targetStatus, returnedTo: returnBucket };
}

async function setWithdrawalHold(c: PoolClient, user: User, input: any) {
  requireAdmin(user);
  const withdrawalId = str(input.withdrawalId, 'รหัสคำขอถอนเงิน', 120);
  const hold = Boolean(input.hold);
  const reason = str(input.reason ?? '', 'เหตุผล', 1000, hold);
  const w = (
    await c.query(
      `select w.*, s.owner_id from withdrawal_requests w join stores s on s.id=w.store_id where w.id=$1 for update of w`,
      [withdrawalId],
    )
  ).rows[0];
  if (!w) fail('ไม่พบคำขอถอนเงิน', 404);
  if (['paid', 'cancelled', 'rejected', 'failed'].includes(w.status)) {
    fail('ไม่สามารถเปลี่ยนการระงับของรายการที่ปิดไปแล้ว', 409);
  }
  await c.query(
    `update withdrawal_requests set hold_for_dispute=$2, hold_reason=$3, updated_at=now() where id=$1`,
    [withdrawalId, hold, hold ? reason : ''],
  );
  await financialAudit(c, {
    actorId: user.id,
    actorRole: user.role,
    agencyId: w.store_id,
    entityType: 'withdrawal_request',
    entityId: withdrawalId,
    action: hold ? 'admin.withdrawal.hold' : 'admin.withdrawal.unhold',
    beforeState: { holdForDispute: w.hold_for_dispute },
    afterState: { holdForDispute: hold, reason },
    reason,
  });
  if (hold && w.owner_id) {
    await notifyUser(
      c,
      w.owner_id,
      'withdrawal-held',
      `คำขอถอนเงิน ${w.reference_no} ถูกระงับตรวจสอบชั่วคราว: ${reason}`,
    );
  }
  return { withdrawalId, holdForDispute: hold };
}

async function saveAgencyCommissionSetting(c: PoolClient, user: User, input: any) {
  requireAdmin(user);
  const storeId = str(input.storeId, 'เอเจนซี่', 120);
  const store = (await c.query("select id from stores where id=$1 and type='agency'", [storeId])).rows[0];
  if (!store) fail('ไม่พบเอเจนซี่', 404);

  const commissionType = str(input.commissionType, 'ประเภทส่วนแบ่ง', 50);
  if (!['percentage_of_profit', 'percentage_of_sale', 'fixed_per_voucher'].includes(commissionType)) {
    fail('ประเภทส่วนแบ่งไม่ถูกต้อง');
  }
  const rateBps = int(input.rateBps ?? 0, 'อัตราส่วนแบ่ง (bps)', 0, 5000);
  const fixedFeeSatang = int(input.fixedFeeSatang ?? 0, 'ค่าธรรมเนียมคงที่ต่อใบ (สตางค์)', 0, 10000000);
  const withdrawalsEnabled = input.withdrawalsEnabled !== false;

  const before = (await c.query('select * from commission_settings where store_id=$1', [storeId])).rows[0] ?? null;
  await c.query(
    `insert into commission_settings
     (store_id, commission_type, rate_bps, fixed_fee_satang, withdrawals_enabled, updated_at, updated_by)
     values ($1, $2, $3, $4, $5, now(), $6)
     on conflict (store_id) do update set
       commission_type=$2, rate_bps=$3, fixed_fee_satang=$4, withdrawals_enabled=$5, updated_at=now(), updated_by=$6`,
    [storeId, commissionType, rateBps, fixedFeeSatang, withdrawalsEnabled, user.id],
  );
  await financialAudit(c, {
    actorId: user.id,
    actorRole: user.role,
    agencyId: storeId,
    entityType: 'commission_settings',
    entityId: storeId,
    action: 'admin.commission.save',
    beforeState: before,
    afterState: { commissionType, rateBps, fixedFeeSatang, withdrawalsEnabled },
  });
  return { storeId, commissionType, rateBps, fixedFeeSatang, withdrawalsEnabled };
}

async function savePayoutSettings(c: PoolClient, user: User, input: any) {
  requireAdmin(user);
  const before = await getPayoutSettingsTx(c);
  const minWithdrawal = int(input.minWithdrawal, 'ยอดถอนขั้นต่ำ', 0, 100000000);
  const withdrawalFee = int(input.withdrawalFee ?? 0, 'ค่าธรรมเนียมถอนเงิน', 0, 10000000);
  const processingTimeText = str(input.processingTimeText ?? '1 วันทำการ', 'ระยะเวลาดำเนินการ', 120);
  const autoReleaseDays = int(input.autoReleaseDays ?? 7, 'จำนวนวันปล่อยเงินอัตโนมัติ', 1, 90);
  const bankChangeLockHours = int(input.bankChangeLockHours ?? 24, 'ชั่วโมงระงับการถอนหลังเปลี่ยนบัญชี', 0, 720);
  const payoutMode = str(input.payoutMode ?? 'manual', 'โหมดการจ่ายเงิน', 30);
  if (!['manual', 'automatic'].includes(payoutMode)) fail('โหมดการจ่ายเงินไม่ถูกต้อง');
  const withdrawalsEnabled = input.withdrawalsEnabled !== false;
  const livePayoutEnabled = Boolean(input.livePayoutEnabled);

  await c.query(
    `update payout_settings
     set min_withdrawal=$1, withdrawal_fee=$2, processing_time_text=$3, auto_release_days=$4,
         bank_change_lock_hours=$5, payout_mode=$6, withdrawals_enabled=$7, live_payout_enabled=$8,
         updated_at=now(), updated_by=$9
     where id=1`,
    [
      minWithdrawal,
      withdrawalFee,
      processingTimeText,
      autoReleaseDays,
      bankChangeLockHours,
      payoutMode,
      withdrawalsEnabled,
      livePayoutEnabled,
      user.id,
    ],
  );

  await financialAudit(c, {
    actorId: user.id,
    actorRole: user.role,
    entityType: 'payout_settings',
    entityId: '1',
    action: 'admin.payoutSettings.save',
    beforeState: before,
    afterState: {
      minWithdrawal,
      withdrawalFee,
      processingTimeText,
      autoReleaseDays,
      bankChangeLockHours,
      payoutMode,
      withdrawalsEnabled,
      livePayoutEnabled,
    },
  });

  return {
    minWithdrawal,
    withdrawalFee,
    processingTimeText,
    autoReleaseDays,
    bankChangeLockHours,
    payoutMode,
    withdrawalsEnabled,
    livePayoutEnabled,
  };
}

export async function computeReconciliation(c: PoolClient) {
  const stores = (await c.query("select id, name from stores where type='agency' order by id")).rows;
  const ledgerRows = (
    await c.query(
      'select agency_id, transaction_type, amount, source_balance, destination_balance from financial_ledger',
    )
  ).rows;
  const balances = (await c.query('select * from agency_balances')).rows;
  const balMap = new Map(balances.map(b => [b.store_id, b]));

  const derived = new Map<string, Record<BalanceBucket, number>>();
  const ensure = (storeId: string) => {
    let entry = derived.get(storeId);
    if (!entry) {
      entry = {
        pending_balance: 0,
        available_balance: 0,
        reserved_balance: 0,
        on_hold_balance: 0,
        clawback_balance: 0,
      };
      derived.set(storeId, entry);
    }
    return entry;
  };
  const isBucket = (v: string): v is BalanceBucket =>
    (BALANCE_BUCKETS as readonly string[]).includes(v);

  for (const row of ledgerRows) {
    const entry = ensure(row.agency_id);
    const amt = Number(row.amount);
    if (row.transaction_type === 'clawback_recovered') {
      entry.available_balance -= amt;
      entry.clawback_balance -= amt;
      continue;
    }
    const src = String(row.source_balance);
    const dst = String(row.destination_balance);
    if (isBucket(src)) entry[src] -= amt;
    if (isBucket(dst)) entry[dst] += amt;
  }

  const discrepancies: Array<{
    storeId: string;
    storeName: string;
    bucket: string;
    stored: number;
    ledger: number;
    diff: number;
  }> = [];

  for (const st of stores) {
    const stored = balMap.get(st.id);
    const calc = ensure(st.id);
    for (const bucket of BALANCE_BUCKETS) {
      const storedVal = Number(stored?.[bucket] ?? 0);
      const calcVal = calc[bucket];
      if (storedVal !== calcVal) {
        discrepancies.push({
          storeId: st.id,
          storeName: st.name,
          bucket,
          stored: storedVal,
          ledger: calcVal,
          diff: storedVal - calcVal,
        });
      }
    }
  }

  // Also check paid withdrawal requests have matching payout_transactions of equal amount.
  const orphanPaid = (
    await c.query(
      `select w.id, w.reference_no, w.store_id, w.net_amount, pt.amount as paid_tx_amount
       from withdrawal_requests w
       left join payout_transactions pt on pt.withdrawal_id=w.id
       where w.status='paid' and (pt.id is null or pt.amount <> w.net_amount)`,
    )
  ).rows;

  // Check settlements with orders total vs paid orders missing settlements
  const missingSettlementOrders = (
    await c.query(
      `select o.id, o.store_id, o.total
       from orders o
       where o.paid_at is not null
         and o.status in ('paid','sent','received','disputed')
         and not exists (select 1 from order_settlements os where os.order_id=o.id)`,
    )
  ).rows;

  return {
    checkedAt: new Date().toISOString(),
    balanced: discrepancies.length === 0 && orphanPaid.length === 0,
    discrepancies,
    orphanPaidWithdrawals: orphanPaid,
    legacyOrdersWithoutSettlement: missingSettlementOrders.length,
  };
}

export async function handlePayoutAction(
  c: PoolClient,
  action: string,
  input: any,
  user: User,
): Promise<any> {
  switch (action) {
    case 'partner.bank.save':
      return saveAgencyBankAccount(c, user, input);
    case 'partner.withdrawal.create':
      return createWithdrawalRequest(c, user, input);
    case 'partner.withdrawal.cancel':
      return cancelWithdrawalRequest(c, user, input);
    case 'admin.bank.review':
      return reviewAgencyBankAccount(c, user, input);
    case 'admin.withdrawal.approve':
      return approveWithdrawalRequest(c, user, input);
    case 'admin.withdrawal.process':
      return markWithdrawalProcessing(c, user, input);
    case 'admin.withdrawal.paid':
      return confirmWithdrawalPaid(c, user, input);
    case 'admin.withdrawal.reject':
      return rejectOrFailWithdrawal(c, user, input, 'rejected');
    case 'admin.withdrawal.fail':
      return rejectOrFailWithdrawal(c, user, input, 'failed');
    case 'admin.withdrawal.hold':
      return setWithdrawalHold(c, user, input);
    case 'admin.commission.save':
      return saveAgencyCommissionSetting(c, user, input);
    case 'admin.payoutSettings.save':
      return savePayoutSettings(c, user, input);
    case 'admin.settlement.hold': {
      requireAdmin(user);
      const orderId = str(input.orderId, 'คำสั่งซื้อ', 120);
      const reason = str(input.reason, 'เหตุผลการระงับ', 1000);
      await holdOrderSettlementForDispute(c, orderId, user.id, user.role, reason);
      return { orderId, status: 'on_hold' };
    }
    case 'admin.settlement.release': {
      requireAdmin(user);
      const orderId = str(input.orderId, 'คำสั่งซื้อ', 120);
      return releaseOrderSettlement(c, orderId, user.id, 'admin_release', user.role);
    }
    case 'admin.settlement.refund': {
      requireAdmin(user);
      const orderId = str(input.orderId, 'คำสั่งซื้อ', 120);
      const reason = str(input.reason ?? 'คืนเงินตามคำสั่งแอดมิน', 'เหตุผลการคืนเงิน', 1000);
      const partial = input.amount === undefined ? undefined : int(input.amount, 'จำนวนเงินคืน', 1);
      const res = await refundOrderSettlement(c, orderId, user.id, user.role, reason, partial);
      if (partial === undefined) {
        await c.query("update orders set status='refunded' where id=$1", [orderId]);
        await c.query("update payments set status='refunded' where order_id=$1", [orderId]);
        await c.query("update voucher_units set status='quarantined' where order_id=$1 and status<>'available'", [orderId]);
      }
      return res;
    }
    case 'admin.reconciliation.run': {
      requireAdmin(user);
      const recon = await computeReconciliation(c);
      if (!recon.balanced) {
        await notifyAdmins(
          c,
          'reconciliation-mismatch',
          `พบยอดไม่ตรงกัน ${recon.discrepancies.length} รายการจากการ Reconciliation กรุณาตรวจสอบทันที`,
        );
      }
      await financialAudit(c, {
        actorId: user.id,
        actorRole: user.role,
        entityType: 'reconciliation',
        entityId: recon.checkedAt,
        action: 'admin.reconciliation.run',
        afterState: recon,
      });
      return recon;
    }
    default:
      return undefined;
  }
}

export async function getPartnerPayoutSummary(user: User) {
  return tx(async c => {
    const store = await getApprovedAgencyStore(c, user.id);
    const bal = await ensureAgencyBalance(c, store.id);
    const settings = await getPayoutSettingsTx(c);
    const comm = await getAgencyCommissionConfig(c, store.id);
    const bankRows = (
      await c.query(
        'select * from agency_bank_accounts where store_id=$1 order by is_primary desc, created_at desc limit 10',
        [store.id],
      )
    ).rows;
    const primaryBank = bankRows.find(b => b.is_primary) ?? null;

    const settlements = (
      await c.query(
        `select os.*, o.status as order_status, o.paid_at, o.created_at as order_created_at,
                o.snapshot->>'hotelId' as hotel_id, o.snapshot->>'room' as room,
                o.snapshot->>'type' as voucher_type,
                (select max(d.created_at) from deliveries d where d.order_id=os.order_id) as sent_at
         from order_settlements os
         join orders o on o.id=os.order_id
         where os.store_id=$1
         order by os.created_at desc
         limit 200`,
        [store.id],
      )
    ).rows;

    const withdrawals = (
      await c.query(
        `select w.*, pt.bank_reference, pt.transferred_at, pt.proof_key, pt.note as payout_note
         from withdrawal_requests w
         left join payout_transactions pt on pt.withdrawal_id=w.id
         where w.store_id=$1
         order by w.created_at desc
         limit 100`,
        [store.id],
      )
    ).rows;

    const ledger = (
      await c.query(
        `select * from financial_ledger where agency_id=$1 order by created_at desc limit 200`,
        [store.id],
      )
    ).rows;

    return {
      storeId: store.id,
      balance: {
        pending: Number(bal.pending_balance),
        available: Number(bal.available_balance),
        reserved: Number(bal.reserved_balance),
        onHold: Number(bal.on_hold_balance),
        clawback: Number(bal.clawback_balance),
        totalSales: Number(bal.total_sales),
        totalCommission: Number(bal.total_commission),
        totalNetEarned: Number(bal.total_net_earned),
        totalWithdrawn: Number(bal.total_withdrawn),
        currency: bal.currency,
      },
      settings: {
        minWithdrawal: Number(settings.min_withdrawal),
        withdrawalFee: Number(settings.withdrawal_fee),
        processingTimeText: settings.processing_time_text,
        autoReleaseDays: Number(settings.auto_release_days),
        bankChangeLockHours: Number(settings.bank_change_lock_hours),
        payoutMode: settings.payout_mode,
        withdrawalsEnabled: Boolean(settings.withdrawals_enabled) && comm.withdrawalsEnabled,
        livePayoutEnabled: Boolean(settings.live_payout_enabled),
      },
      commission: comm,
      bankAccount: primaryBank
        ? {
            id: primaryBank.id,
            bankCode: primaryBank.bank_code,
            bankName: primaryBank.bank_name,
            accountName: primaryBank.account_name,
            accountNumberMasked: primaryBank.account_number_masked,
            last4: primaryBank.account_number_last4,
            status: primaryBank.status,
            rejectionReason: primaryBank.rejection_reason,
            verifiedAt: primaryBank.verified_at,
            withdrawalLockedUntil: primaryBank.withdrawal_locked_until,
            hasProof: Boolean(primaryBank.proof_key),
            proofUrl: primaryBank.proof_key ? signPayoutDocumentUrl('bank-proof', primaryBank.id) : null,
            updatedAt: primaryBank.updated_at,
          }
        : null,
      settlements: settlements.map(r => ({
        orderId: r.order_id,
        orderStatus: r.order_status,
        hotelId: r.hotel_id,
        room: r.room,
        voucherType: r.voucher_type || 'digital',
        status: r.status,
        salePrice: Number(r.sale_price),
        subtotal: Number(r.subtotal),
        shippingFee: Number(r.shipping_fee),
        voucherCost: Number(r.voucher_cost),
        quantity: Number(r.quantity),
        commissionType: r.commission_type,
        commissionRate: Number(r.commission_rate),
        commissionAmount: Number(r.commission_amount),
        agencyNetAmount: Number(r.agency_net_amount),
        refundedAmount: Number(r.refunded_amount),
        holdReason: r.hold_reason,
        releasedAt: r.released_at,
        releaseMode: r.release_mode,
        paidAt: r.paid_at,
        sentAt: r.sent_at,
        createdAt: r.created_at,
      })),
      withdrawals: withdrawals.map(w => ({
        id: w.id,
        referenceNo: w.reference_no,
        amount: Number(w.amount),
        fee: Number(w.fee),
        netAmount: Number(w.net_amount),
        status: w.status,
        holdForDispute: Boolean(w.hold_for_dispute),
        holdReason: w.hold_reason,
        rejectionReason: w.rejection_reason,
        adminNote: w.admin_note,
        bankSnapshot: w.bank_snapshot,
        payoutMode: w.payout_mode,
        isLive: Boolean(w.is_live),
        bankReference: w.bank_reference || null,
        transferredAt: w.transferred_at || null,
        proofUrl: w.proof_key ? signPayoutDocumentUrl('payout-proof', w.id) : null,
        payoutNote: w.payout_note || '',
        approvedAt: w.approved_at,
        processingAt: w.processing_at,
        paidAt: w.paid_at,
        cancelledAt: w.cancelled_at,
        createdAt: w.created_at,
      })),
      ledger: ledger.map(l => ({
        transactionId: l.transaction_id,
        orderId: l.order_id,
        withdrawalId: l.withdrawal_id,
        type: l.transaction_type,
        amount: Number(l.amount),
        sourceBalance: l.source_balance,
        destinationBalance: l.destination_balance,
        referenceId: l.reference_id,
        note: l.note,
        createdAt: l.created_at,
      })),
    };
  });
}

export async function getAdminPayoutDashboard(user: User) {
  requireAdmin(user);
  return tx(async c => {
    const settings = await getPayoutSettingsTx(c);
    const balances = (
      await c.query(
        `select ab.*, s.name as store_name, s.status as store_status
         from agency_balances ab
         join stores s on s.id=ab.store_id
         order by ab.available_balance desc, ab.pending_balance desc`,
      )
    ).rows;

    const totals = balances.reduce(
      (acc, r) => ({
        pending: acc.pending + Number(r.pending_balance),
        available: acc.available + Number(r.available_balance),
        reserved: acc.reserved + Number(r.reserved_balance),
        onHold: acc.onHold + Number(r.on_hold_balance),
        clawback: acc.clawback + Number(r.clawback_balance),
        platformCommission: acc.platformCommission + Number(r.total_commission),
        paidOut: acc.paidOut + Number(r.total_withdrawn),
      }),
      { pending: 0, available: 0, reserved: 0, onHold: 0, clawback: 0, platformCommission: 0, paidOut: 0 },
    );

    const withdrawals = (
      await c.query(
        `select w.*, s.name as store_name, b.account_number_encrypted,
                pt.bank_reference, pt.transferred_at, pt.proof_key, pt.note as payout_note
         from withdrawal_requests w
         join stores s on s.id=w.store_id
         left join agency_bank_accounts b on b.id=w.bank_account_id
         left join payout_transactions pt on pt.withdrawal_id=w.id
         order by w.created_at desc
         limit 200`,
      )
    ).rows;

    const requestedTotal = withdrawals
      .filter(w => w.status === 'requested')
      .reduce((s, w) => s + Number(w.amount), 0);
    const processingTotal = withdrawals
      .filter(w => ['approved', 'processing'].includes(w.status))
      .reduce((s, w) => s + Number(w.amount), 0);

    const bankAccounts = (
      await c.query(
        `select b.*, s.name as store_name
         from agency_bank_accounts b
         join stores s on s.id=b.store_id
         where b.is_primary=true
         order by case when b.status='pending_verification' then 0 else 1 end, b.updated_at desc`,
      )
    ).rows;

    const agencies = (
      await c.query(
        `select s.id, s.name, s.status,
                coalesce(cs.commission_type, 'percentage_of_profit') as commission_type,
                coalesce(cs.rate_bps, (select fee_bps from settings where id=1), 1000) as rate_bps,
                coalesce(cs.fixed_fee_satang, 0) as fixed_fee_satang,
                coalesce(cs.withdrawals_enabled, true) as withdrawals_enabled
         from stores s
         left join commission_settings cs on cs.store_id=s.id
         where s.type='agency'
         order by s.name`,
      )
    ).rows;

    const settlements = (
      await c.query(
        `select os.*, s.name as store_name, o.status as order_status, o.snapshot->>'hotelId' as hotel_id, o.snapshot->>'room' as room
         from order_settlements os
         join stores s on s.id=os.store_id
         join orders o on o.id=os.order_id
         order by os.created_at desc
         limit 200`,
      )
    ).rows;

    const auditLogs = (
      await c.query('select * from financial_audit_logs order by created_at desc limit 100')
    ).rows;

    const reconciliation = await computeReconciliation(c);

    return {
      kpis: {
        pending: totals.pending,
        available: totals.available,
        requested: requestedTotal,
        processing: processingTotal,
        onHold: totals.onHold,
        payable: totals.available + totals.reserved,
        paidOut: totals.paidOut,
        platformRevenue: totals.platformCommission,
        clawback: totals.clawback,
      },
      settings: {
        minWithdrawal: Number(settings.min_withdrawal),
        withdrawalFee: Number(settings.withdrawal_fee),
        processingTimeText: settings.processing_time_text,
        autoReleaseDays: Number(settings.auto_release_days),
        bankChangeLockHours: Number(settings.bank_change_lock_hours),
        payoutMode: settings.payout_mode,
        withdrawalsEnabled: Boolean(settings.withdrawals_enabled),
        livePayoutEnabled: Boolean(settings.live_payout_enabled),
      },
      withdrawals: withdrawals.map(w => {
        let plainNumber = '';
        if (w.account_number_encrypted) {
          try {
            plainNumber = decryptBankAccountNumber(w.account_number_encrypted);
          } catch {
            plainNumber = '';
          }
        }
        return {
          id: w.id,
          referenceNo: w.reference_no,
          storeId: w.store_id,
          storeName: w.store_name,
          amount: Number(w.amount),
          fee: Number(w.fee),
          netAmount: Number(w.net_amount),
          status: w.status,
          payoutMode: w.payout_mode,
          isLive: Boolean(w.is_live),
          holdForDispute: Boolean(w.hold_for_dispute),
          holdReason: w.hold_reason,
          adminNote: w.admin_note,
          rejectionReason: w.rejection_reason,
          bankSnapshot: w.bank_snapshot,
          accountNumberForTransfer: plainNumber,
          bankReference: w.bank_reference || null,
          transferredAt: w.transferred_at || null,
          proofUrl: w.proof_key ? signPayoutDocumentUrl('payout-proof', w.id) : null,
          payoutNote: w.payout_note || '',
          createdAt: w.created_at,
          approvedAt: w.approved_at,
          processingAt: w.processing_at,
          paidAt: w.paid_at,
        };
      }),
      bankAccounts: bankAccounts.map(b => ({
        id: b.id,
        storeId: b.store_id,
        storeName: b.store_name,
        bankCode: b.bank_code,
        bankName: b.bank_name,
        accountName: b.account_name,
        accountNumberMasked: b.account_number_masked,
        status: b.status,
        rejectionReason: b.rejection_reason,
        verifiedAt: b.verified_at,
        withdrawalLockedUntil: b.withdrawal_locked_until,
        proofUrl: b.proof_key ? signPayoutDocumentUrl('bank-proof', b.id) : null,
        updatedAt: b.updated_at,
      })),
      commissions: agencies.map(a => ({
        storeId: a.id,
        storeName: a.name,
        storeStatus: a.status,
        commissionType: a.commission_type,
        rateBps: Number(a.rate_bps),
        fixedFeeSatang: Number(a.fixed_fee_satang),
        withdrawalsEnabled: Boolean(a.withdrawals_enabled),
      })),
      settlements: settlements.map(r => ({
        orderId: r.order_id,
        storeId: r.store_id,
        storeName: r.store_name,
        orderStatus: r.order_status,
        hotelId: r.hotel_id,
        room: r.room,
        status: r.status,
        subtotal: Number(r.subtotal),
        shippingFee: Number(r.shipping_fee),
        commissionType: r.commission_type,
        commissionRate: Number(r.commission_rate),
        commissionAmount: Number(r.commission_amount),
        agencyNetAmount: Number(r.agency_net_amount),
        refundedAmount: Number(r.refunded_amount),
        holdReason: r.hold_reason,
        releaseMode: r.release_mode,
        releasedAt: r.released_at,
        createdAt: r.created_at,
      })),
      reconciliation,
      auditLogs: auditLogs.map(a => ({
        id: a.id,
        actorId: a.actor_id,
        actorRole: a.actor_role,
        agencyId: a.agency_id,
        entityType: a.entity_type,
        entityId: a.entity_id,
        action: a.action,
        reason: a.reason,
        createdAt: a.created_at,
      })),
    };
  });
}

export { calculateCommission };
