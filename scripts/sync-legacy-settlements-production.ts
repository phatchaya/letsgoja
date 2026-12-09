import { getEnv } from '../lib/env';
import { pool, tx } from '../lib/db';
import {
  computeReconciliation,
  holdOrderSettlementForDispute,
  recordOrderPaymentPending,
  releaseOrderSettlement,
} from '../lib/payouts';

async function main() {
  if (process.argv[2] !== '--confirm-letsgoja-production-sync-settlements') {
    throw new Error('Explicit production confirmation required');
  }
  const env = getEnv();
  if (
    env.appEnv !== 'production' ||
    env.appUrl !== 'https://letsgoja.app' ||
    !env.supabaseUrl.includes('nsuftclahdomrlhfkmmg.supabase.co')
  ) {
    throw new Error('Wrong production target');
  }

  const summary = await tx(async c => {
    await c.query("set local lock_timeout='5s'");
    await c.query("set local statement_timeout='30s'");
    await c.query("select pg_advisory_xact_lock(hashtext('letsgoja-legacy-settlement-sync'))");

    const candidates = (
      await c.query(
        `select o.*, s.owner_id
         from orders o
         join stores s on s.id=o.store_id
         join payments p on p.order_id=o.id and p.status='paid'
         where o.paid_at is not null
           and o.status in ('paid', 'sent', 'received', 'disputed')
           and not exists (select 1 from order_settlements os where os.order_id=o.id)
           and not exists (
             select 1 from audit_logs a
             where a.action='admin.payout.record' and a.target_id=o.id
           )
         order by o.created_at asc, o.id asc`,
      )
    ).rows;

    let synced = 0;
    let released = 0;
    let held = 0;
    const skippedRelease: string[] = [];

    for (const o of candidates) {
      await recordOrderPaymentPending(c, o, o.owner_id || o.buyer_id);
      synced++;
      if (o.status === 'received') {
        try {
          const res = await releaseOrderSettlement(c, o.id, o.buyer_id, 'buyer_confirm', 'buyer');
          if (res.released) released++;
        } catch (err) {
          skippedRelease.push(`${o.id}: ${err instanceof Error ? err.message : 'release skipped'}`);
        }
      } else if (o.status === 'disputed') {
        await holdOrderSettlementForDispute(c, o.id, o.buyer_id, 'buyer', 'ข้อพิพาทค้างอยู่จากคำสั่งซื้อเดิม');
        held++;
      }
    }

    const recon = await computeReconciliation(c);
    if (!recon.balanced) {
      throw new Error(`Reconciliation failed after sync: ${JSON.stringify(recon.discrepancies)}`);
    }

    const balances = (
      await c.query(
        `select ab.store_id, s.name, ab.pending_balance, ab.available_balance, ab.reserved_balance,
                ab.on_hold_balance, ab.total_sales, ab.total_commission, ab.total_net_earned
         from agency_balances ab
         join stores s on s.id=ab.store_id
         order by ab.available_balance desc, ab.pending_balance desc`,
      )
    ).rows;

    return {
      synced,
      released,
      held,
      skippedRelease,
      balanced: recon.balanced,
      balances: balances.map(b => ({
        storeId: b.store_id,
        storeName: b.name,
        pendingBaht: Number(b.pending_balance) / 100,
        availableBaht: Number(b.available_balance) / 100,
        reservedBaht: Number(b.reserved_balance) / 100,
        onHoldBaht: Number(b.on_hold_balance) / 100,
        totalSalesBaht: Number(b.total_sales) / 100,
        totalCommissionBaht: Number(b.total_commission) / 100,
        totalNetEarnedBaht: Number(b.total_net_earned) / 100,
      })),
    };
  });

  console.log(JSON.stringify(summary, null, 2));
}

main()
  .catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
