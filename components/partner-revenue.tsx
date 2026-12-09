'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { THAI_BANK_OPTIONS } from '../lib/payout-provider';
import { date, Field, Icon, money, type AppState, type Mutate, type Offer, type Order } from './ui';
import {
  addDaysIso,
  bangkokToday,
  formatTimeBangkok,
  isoBangkokDate,
  shortOrderRef,
  type PartnerLedgerEntry,
} from './partner-helpers';

type PartnerPayoutPayload = {
  storeId: string;
  balance: {
    pending: number;
    available: number;
    reserved: number;
    onHold: number;
    clawback: number;
    totalSales: number;
    totalCommission: number;
    totalNetEarned: number;
    totalWithdrawn: number;
    currency: string;
  };
  settings: {
    minWithdrawal: number;
    withdrawalFee: number;
    processingTimeText: string;
    autoReleaseDays: number;
    bankChangeLockHours: number;
    payoutMode: string;
    withdrawalsEnabled: boolean;
    livePayoutEnabled: boolean;
  };
  commission: {
    commissionType: 'percentage_of_profit' | 'percentage_of_sale' | 'fixed_per_voucher';
    rateBps: number;
    fixedFeeSatang: number;
    withdrawalsEnabled: boolean;
  };
  bankAccount: {
    id: string;
    bankCode: string;
    bankName: string;
    accountName: string;
    accountNumberMasked: string;
    last4: string;
    status: 'pending_verification' | 'verified' | 'rejected';
    rejectionReason: string;
    verifiedAt: string | null;
    withdrawalLockedUntil: string | null;
    hasProof: boolean;
    proofUrl: string | null;
    updatedAt: string;
  } | null;
  settlements: Array<{
    orderId: string;
    orderStatus: string;
    hotelId: string;
    room: string;
    voucherType: string;
    status: 'pending' | 'available' | 'on_hold' | 'refunded';
    salePrice: number;
    subtotal: number;
    shippingFee: number;
    voucherCost: number;
    quantity: number;
    commissionType: string;
    commissionRate: number;
    commissionAmount: number;
    agencyNetAmount: number;
    refundedAmount: number;
    holdReason: string;
    releasedAt: string | null;
    releaseMode: string | null;
    paidAt: string | null;
    sentAt: string | null;
    createdAt: string;
  }>;
  withdrawals: Array<{
    id: string;
    referenceNo: string;
    amount: number;
    fee: number;
    netAmount: number;
    status: 'requested' | 'approved' | 'processing' | 'paid' | 'rejected' | 'failed' | 'cancelled';
    holdForDispute: boolean;
    holdReason: string;
    rejectionReason: string;
    adminNote: string;
    bankSnapshot: {
      bankCode?: string;
      bankName?: string;
      accountName?: string;
      accountNumberMasked?: string;
    };
    payoutMode: string;
    isLive: boolean;
    bankReference: string | null;
    transferredAt: string | null;
    proofUrl: string | null;
    payoutNote: string;
    approvedAt: string | null;
    processingAt: string | null;
    paidAt: string | null;
    cancelledAt: string | null;
    createdAt: string;
  }>;
  ledger: Array<{
    transactionId: string;
    orderId: string | null;
    withdrawalId: string | null;
    type: string;
    amount: number;
    sourceBalance: string;
    destinationBalance: string;
    referenceId: string;
    note: string;
    createdAt: string;
  }>;
};

const SETTLEMENT_STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  pending: { label: 'รอปล่อยยอด (Pending)', cls: 'status-sent' },
  available: { label: 'พร้อมถอน (Available)', cls: 'status-received' },
  on_hold: { label: 'ถูกระงับ (On Hold)', cls: 'status-disputed' },
  refunded: { label: 'คืนเงินแล้ว', cls: 'status-cancelled' },
};

const WITHDRAWAL_STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  requested: { label: 'รอตรวจสอบ', cls: 'status-pending' },
  approved: { label: 'อนุมัติแล้ว · รอโอน', cls: 'status-paid' },
  processing: { label: 'กำลังดำเนินการโอน', cls: 'status-sent' },
  paid: { label: 'โอนเงินสำเร็จ', cls: 'status-received' },
  rejected: { label: 'ถูกปฏิเสธ', cls: 'status-rejected' },
  failed: { label: 'โอนไม่สำเร็จ', cls: 'status-disputed' },
  cancelled: { label: 'ยกเลิกแล้ว', cls: 'status-cancelled' },
};

const BANK_STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  pending_verification: { label: 'รอแอดมินตรวจสอบ', cls: 'status-pending' },
  verified: { label: 'ยืนยันบัญชีแล้ว', cls: 'status-received' },
  rejected: { label: 'ไม่ผ่านการตรวจสอบ', cls: 'status-rejected' },
};

const LEDGER_TYPE_LABEL: Record<string, string> = {
  order_paid_pending: 'รับเงินคำสั่งซื้อ (Pending)',
  settlement_released: 'ปล่อยยอดพร้อมถอน',
  settlement_held: 'ระงับยอดจากข้อพิพาท',
  settlement_unheld: 'ปลดระงับยอด',
  withdrawal_reserved: 'ล็อกยอดสำหรับคำขอถอน',
  withdrawal_cancelled: 'คืนยอดจากการยกเลิกคำขอถอน',
  withdrawal_rejected: 'คืนยอดจากการปฏิเสธคำขอถอน',
  withdrawal_failed_reverted: 'คืนยอดเนื่องจากโอนไม่สำเร็จ',
  withdrawal_paid: 'โอนเงินออกจากระบบสำเร็จ',
  refund_pending_reversed: 'หักยอดคืนเงิน (Pending/Hold)',
  refund_available_reversed: 'หักยอดคืนเงิน (Available)',
  refund_clawback_created: 'บันทึกยอดเรียกคืน (Clawback)',
  clawback_recovered: 'หักชดเชยยอดเรียกคืน',
  manual_adjustment: 'ปรับปรุงยอดโดยแอดมิน',
};

function commissionSummaryText(c?: PartnerPayoutPayload['commission']) {
  if (!c) return '10% ของกำไร';
  if (c.commissionType === 'percentage_of_sale') return `${(c.rateBps / 100).toFixed(2).replace(/\.00$/, '')}% ของยอดขาย`;
  if (c.commissionType === 'fixed_per_voucher') return `${money(c.fixedFeeSatang)} / ใบ`;
  return `${(c.rateBps / 100).toFixed(2).replace(/\.00$/, '')}% ของกำไร`;
}

export function PartnerRevenue({
  state,
  offers: _offers,
  orders,
  ledger: _legacyLedger,
  mutate,
}: {
  state: AppState;
  offers: Offer[];
  orders: Order[];
  ledger: PartnerLedgerEntry[];
  mutate?: Mutate;
}) {
  const today = bangkokToday();
  const [preset, setPreset] = useState<'all' | '7d' | '30d' | 'custom'>('30d');
  const [startDate, setStartDate] = useState(() => addDaysIso(today, -29));
  const [endDate, setEndDate] = useState(() => today);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [subTab, setSubTab] = useState<'settlements' | 'withdrawals' | 'ledger' | 'chart'>('settlements');

  const [payoutData, setPayoutData] = useState<PartnerPayoutPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [withdrawBaht, setWithdrawBaht] = useState('');
  const [withdrawIdemKey, setWithdrawIdemKey] = useState('');
  const [withdrawConfirm, setWithdrawConfirm] = useState(false);
  const [withdrawBusy, setWithdrawBusy] = useState(false);

  const [bankOpen, setBankOpen] = useState(false);
  const [bankCode, setBankCode] = useState('KBANK');
  const [bankAccountName, setBankAccountName] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankProofFile, setBankProofFile] = useState<File | null>(null);
  const [bankBusy, setBankBusy] = useState(false);

  const [detailWithdrawal, setDetailWithdrawal] = useState<PartnerPayoutPayload['withdrawals'][number] | null>(null);
  const [detailSettlement, setDetailSettlement] = useState<PartnerPayoutPayload['settlements'][number] | null>(null);

  const hotelMap = useMemo(() => new Map(state.hotels.map(h => [h.id, h])), [state.hotels]);

  const fetchPayouts = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await fetch('/api/partner/payouts', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'โหลดข้อมูลรายได้และการถอนเงินไม่สำเร็จ');
      setPayoutData(data);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'โหลดข้อมูลรายได้ไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPayouts();
  }, [fetchPayouts]);

  const effectiveRange = useMemo(() => {
    if (preset === 'all') return { start: '0000-01-01', end: '9999-12-31' };
    if (preset === '7d') return { start: addDaysIso(today, -6), end: today };
    if (preset === '30d') return { start: addDaysIso(today, -29), end: today };
    return startDate <= endDate ? { start: startDate, end: endDate } : { start: endDate, end: startDate };
  }, [preset, today, startDate, endDate]);

  const filteredSettlements = useMemo(() => {
    return (payoutData?.settlements ?? []).filter(s => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      const day = isoBangkokDate(s.paidAt || s.createdAt);
      return day >= effectiveRange.start && day <= effectiveRange.end;
    });
  }, [payoutData?.settlements, statusFilter, effectiveRange]);

  const filteredWithdrawals = useMemo(() => {
    return (payoutData?.withdrawals ?? []).filter(w => {
      if (statusFilter !== 'all' && w.status !== statusFilter) return false;
      const day = isoBangkokDate(w.createdAt);
      return day >= effectiveRange.start && day <= effectiveRange.end;
    });
  }, [payoutData?.withdrawals, statusFilter, effectiveRange]);

  const filteredLedger = useMemo(() => {
    return (payoutData?.ledger ?? []).filter(l => {
      const day = isoBangkokDate(l.createdAt);
      return day >= effectiveRange.start && day <= effectiveRange.end;
    });
  }, [payoutData?.ledger, effectiveRange]);

  const chartDays = useMemo(() => {
    const days: string[] = [];
    let cursor = effectiveRange.start === '0000-01-01' ? addDaysIso(today, -29) : effectiveRange.start;
    const end = effectiveRange.end === '9999-12-31' ? today : effectiveRange.end;
    let guard = 0;
    while (cursor <= end && guard < 45) {
      days.push(cursor);
      cursor = addDaysIso(cursor, 1);
      guard++;
    }
    if (!days.length) days.push(today);
    return days;
  }, [effectiveRange, today]);

  const dailySeries = useMemo(() => {
    const byDay = new Map<string, number>();
    for (const d of chartDays) byDay.set(d, 0);
    for (const o of orders) {
      if (!['paid', 'sent', 'received'].includes(o.status)) continue;
      const d = isoBangkokDate(o.paidAt || o.createdAt);
      if (byDay.has(d)) byDay.set(d, (byDay.get(d) || 0) + o.net);
    }
    return chartDays.map(d => ({ day: d, value: byDay.get(d) || 0 }));
  }, [chartDays, orders]);

  const maxVal = Math.max(...dailySeries.map(d => d.value / 100), 100);
  const points = dailySeries.map((d, i) => ({
    x: 18 + (dailySeries.length === 1 ? 242 : (i / (dailySeries.length - 1)) * 484),
    y: 16 + 134 - ((d.value / 100) / maxVal) * 134,
    label: `${date(d.day)}: ${money(d.value)}`,
  }));
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const area = points.length
    ? `${line} L${points[points.length - 1].x.toFixed(1)},150 L${points[0].x.toFixed(1)},150 Z`
    : '';

  const bal = payoutData?.balance;
  const settings = payoutData?.settings;
  const bank = payoutData?.bankAccount;
  const isBankLocked = Boolean(bank?.withdrawalLockedUntil && new Date(bank.withdrawalLockedUntil).getTime() > Date.now());
  const canWithdraw = Boolean(
    settings?.withdrawalsEnabled &&
      bank?.status === 'verified' &&
      !isBankLocked &&
      (bal?.available ?? 0) >= (settings?.minWithdrawal ?? 50000) &&
      (bal?.clawback ?? 0) === 0,
  );

  const withdrawAmountSatang = Math.round((Number(withdrawBaht) || 0) * 100);
  const withdrawFee = settings?.withdrawalFee ?? 0;
  const withdrawNetSatang = Math.max(0, withdrawAmountSatang - withdrawFee);
  const remainingAfterWithdraw = Math.max(0, (bal?.available ?? 0) - withdrawAmountSatang);
  const withdrawValidationError = useMemo(() => {
    if (!withdrawBaht) return '';
    if (!Number.isFinite(Number(withdrawBaht)) || withdrawAmountSatang <= 0) return 'กรุณาระบุจำนวนเงินที่ถูกต้อง';
    if (withdrawAmountSatang < (settings?.minWithdrawal ?? 50000)) {
      return `ถอนขั้นต่ำ ${money(settings?.minWithdrawal ?? 50000)}`;
    }
    if (withdrawAmountSatang > (bal?.available ?? 0)) {
      return 'จำนวนเงินเกินกว่ายอดที่สามารถถอนได้';
    }
    return '';
  }, [withdrawBaht, withdrawAmountSatang, settings?.minWithdrawal, bal?.available]);

  function openWithdrawModal() {
    setFeedback(null);
    setWithdrawBaht('');
    setWithdrawConfirm(false);
    setWithdrawIdemKey(`wd-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    setWithdrawOpen(true);
  }

  function openBankModal() {
    setFeedback(null);
    setBankCode(bank?.bankCode || 'KBANK');
    setBankAccountName(bank?.accountName || '');
    setBankAccountNumber('');
    setBankProofFile(null);
    setBankOpen(true);
  }

  async function submitWithdrawal() {
    if (!mutate || withdrawBusy || withdrawValidationError || !withdrawAmountSatang) return;
    setWithdrawBusy(true);
    setFeedback(null);
    try {
      const res = await mutate('partner.withdrawal.create', {
        amount: withdrawAmountSatang,
        idempotencyKey: withdrawIdemKey,
      });
      if (res) {
        setWithdrawOpen(false);
        setFeedback({ kind: 'ok', text: `ส่งคำขอถอนเงิน ${res.referenceNo} สำเร็จแล้ว` });
        await fetchPayouts();
        setSubTab('withdrawals');
      }
    } catch (e) {
      setFeedback({ kind: 'err', text: e instanceof Error ? e.message : 'ส่งคำขอถอนเงินไม่สำเร็จ' });
    } finally {
      setWithdrawBusy(false);
    }
  }

  async function handleCancelWithdrawal(withdrawalId: string, referenceNo: string) {
    if (!mutate || !window.confirm(`ยืนยันยกเลิกคำขอถอนเงิน ${referenceNo} และคืนยอดเข้ายอดพร้อมถอน?`)) return;
    setFeedback(null);
    try {
      await mutate('partner.withdrawal.cancel', { withdrawalId });
      setFeedback({ kind: 'ok', text: `ยกเลิกคำขอถอนเงิน ${referenceNo} และคืนยอดเรียบร้อยแล้ว` });
      await fetchPayouts();
    } catch (e) {
      setFeedback({ kind: 'err', text: e instanceof Error ? e.message : 'ยกเลิกคำขอไม่สำเร็จ' });
    }
  }

  async function submitBankAccount(e: React.FormEvent) {
    e.preventDefault();
    if (!mutate || bankBusy) return;
    setBankBusy(true);
    setFeedback(null);
    try {
      let proofKey = '';
      let proofDriver: 'r2' | 'supabase' = 'r2';
      if (bankProofFile) {
        const res = await fetch('/api/payout-documents/bank-proof/primary', {
          method: 'PUT',
          headers: {
            'content-type': bankProofFile.type,
            ...(state.csrf ? { 'x-csrf-token': state.csrf } : {}),
          },
          body: bankProofFile,
        });
        const uploaded = await res.json();
        if (!res.ok) throw new Error(uploaded?.error || 'อัปโหลดหลักฐานบัญชีธนาคารไม่สำเร็จ');
        proofKey = uploaded.key;
        proofDriver = uploaded.driver;
      }
      await mutate('partner.bank.save', {
        bankCode,
        accountName: bankAccountName,
        accountNumber: bankAccountNumber,
        proofKey,
        proofDriver,
      });
      setBankOpen(false);
      setFeedback({ kind: 'ok', text: 'ส่งข้อมูลบัญชีธนาคารเรียบร้อยแล้ว รอแอดมินตรวจสอบ' });
      await fetchPayouts();
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'บันทึกบัญชีธนาคารไม่สำเร็จ' });
    } finally {
      setBankBusy(false);
    }
  }

  return (
    <div className="partner-stack">
      <div className="partner-page-head">
        <div>
          <h1>รายได้และการถอนเงิน</h1>
          <p>
            ยอดเงินจริงจากบัญชีแยกประเภท (Ledger) · ส่วนแบ่งแพลตฟอร์มปัจจุบัน:{' '}
            <b>{commissionSummaryText(payoutData?.commission)}</b> ·{' '}
            {settings?.livePayoutEnabled ? 'โหมดโอนจริง (Live)' : 'โหมด Manual Payout'}
          </p>
        </div>
        <div className="partner-date-bar">
          <div className="partner-segmented" role="group" aria-label="ช่วงวันที่">
            {([['all', 'ทั้งหมด'], ['7d', '7 วัน'], ['30d', '30 วัน'], ['custom', 'กำหนดเอง']] as const).map(([key, label]) => (
              <button key={key} type="button" className={preset === key ? 'active' : ''} onClick={() => setPreset(key)}>
                {label}
              </button>
            ))}
          </div>
          {preset === 'custom' && (
            <div className="partner-custom-dates">
              <input aria-label="วันที่เริ่มต้น" type="date" value={startDate} onChange={e => setStartDate(e.target.value)} />
              <span>–</span>
              <input aria-label="วันที่สิ้นสุด" type="date" value={endDate} onChange={e => setEndDate(e.target.value)} />
            </div>
          )}
        </div>
      </div>

      {feedback && (
        <div className={feedback.kind === 'ok' ? 'notice' : 'error'} role="status">
          {feedback.text}
        </div>
      )}
      {loadError && (
        <div className="error">
          {loadError} <button type="button" className="text-link" onClick={fetchPayouts}>ลองใหม่</button>
        </div>
      )}

      {/* Primary Balances + Withdraw Action */}
      <section className="payout-hero-grid" aria-label="สถานะยอดเงินหลัก">
        <div className="payout-balance-hero">
          <div className="payout-hero-top">
            <span className="payout-hero-label">ยอดเงินที่สามารถถอนได้ (Available Balance)</span>
            <span className="payout-mode-chip">{settings?.processingTimeText || '1 วันทำการ'}</span>
          </div>
          <strong className="payout-hero-amount">{loading ? '…' : money(bal?.available ?? 0)}</strong>
          <div className="payout-hero-actions">
            <button
              type="button"
              className="primary-button"
              disabled={loading || !canWithdraw}
              onClick={openWithdrawModal}
            >
              <Icon name="wallet" size={16} /> ถอนเงิน
            </button>
            <small>ขั้นต่ำ {money(settings?.minWithdrawal ?? 50000)} · ค่าธรรมเนียม {money(settings?.withdrawalFee ?? 0)}</small>
          </div>
          {!loading && !canWithdraw && (
            <small className="payout-hero-hint">
              {!settings?.withdrawalsEnabled
                ? 'ระบบหรือบัญชีถูกระงับการถอนชั่วคราว'
                : (bal?.clawback ?? 0) > 0
                  ? `มียอดเรียกคืนค้าง ${money(bal?.clawback ?? 0)}`
                  : !bank
                    ? 'กรุณาเพิ่มและยืนยันบัญชีธนาคารก่อนถอนเงิน'
                    : bank.status !== 'verified'
                      ? 'บัญชีธนาคารกำลังรอแอดมินตรวจสอบ'
                      : isBankLocked
                        ? `เปลี่ยนบัญชีใหม่: ระงับการถอนถึง ${formatTimeBangkok(bank.withdrawalLockedUntil)}`
                        : `ยอดเงินพร้อมถอนยังไม่ถึงขั้นต่ำ ${money(settings?.minWithdrawal ?? 50000)}`}
            </small>
          )}
        </div>

        <div className="payout-sub-balances">
          <div className="partner-kpi-card static">
            <span className="partner-kpi-icon orange"><Icon name="clock" size={20} /></span>
            <div><small>ยอดเงินรอปล่อย (Pending)</small><strong>{money(bal?.pending ?? 0)}</strong></div>
          </div>
          <div className="partner-kpi-card static">
            <span className="partner-kpi-icon blue"><Icon name="creditCard" size={20} /></span>
            <div><small>ยอดเงินกำลังถอน (Reserved)</small><strong>{money(bal?.reserved ?? 0)}</strong></div>
          </div>
          <div className="partner-kpi-card static">
            <span className="partner-kpi-icon amber"><Icon name="shieldAlert" size={20} /></span>
            <div><small>ยอดเงินถูกระงับ (On Hold)</small><strong>{money(bal?.onHold ?? 0)}</strong></div>
          </div>
          <div className="partner-kpi-card static">
            <span className="partner-kpi-icon purple"><Icon name="checkCircle" size={20} /></span>
            <div><small>ถอนเงินสำเร็จสะสม</small><strong className="green-num">{money(bal?.totalWithdrawn ?? 0)}</strong></div>
          </div>
        </div>
      </section>

      {/* Cumulative Financials */}
      <section className="partner-revenue-grid" aria-label="สรุปสะสมและบัญชีรับเงิน">
        <div className="partner-kpi-card static"><span className="partner-kpi-icon blue"><Icon name="bag" size={20} /></span><div><small>ยอดขายสะสม</small><strong>{money(bal?.totalSales ?? 0)}</strong></div></div>
        <div className="partner-kpi-card static"><span className="partner-kpi-icon amber"><Icon name="shield" size={20} /></span><div><small>ส่วนแบ่งที่แพลตฟอร์มหัก</small><strong>{money(bal?.totalCommission ?? 0)}</strong></div></div>
        <div className="partner-kpi-card static"><span className="partner-kpi-icon green"><Icon name="trophy" size={20} /></span><div><small>รายได้สุทธิสะสม</small><strong className="green-num">{money(bal?.totalNetEarned ?? 0)}</strong></div></div>
      </section>

      {/* Bank Account Card */}
      <section className="partner-card payout-bank-card" aria-label="บัญชีธนาคารรับเงิน">
        <div className="row">
          <div>
            <h2><Icon name="building" size={18} /> บัญชีธนาคารรับเงินหลัก</h2>
            {bank ? (
              <div className="payout-bank-meta">
                <b>{bank.bankName}</b> · <span>{bank.accountNumberMasked}</span> · <span>{bank.accountName}</span>
                <span className={`badge ${BANK_STATUS_LABEL[bank.status]?.cls || 'status-pending'}`}>
                  {BANK_STATUS_LABEL[bank.status]?.label || bank.status}
                </span>
                {isBankLocked && (
                  <small className="danger-text"> · ระงับการถอนชั่วคราวถึง {formatTimeBangkok(bank.withdrawalLockedUntil)}</small>
                )}
                {bank.rejectionReason && (
                  <small className="danger-text"> · เหตุผล: {bank.rejectionReason}</small>
                )}
              </div>
            ) : (
              <p className="muted">ยังไม่มีบัญชีธนาคารรับเงิน กรุณาเพิ่มบัญชีและแนบหลักฐานเพื่อให้แอดมินตรวจสอบก่อนถอนเงิน</p>
            )}
          </div>
          <div className="partner-row-actions">
            {bank?.proofUrl && (
              <a className="partner-act-btn" href={bank.proofUrl} target="_blank" rel="noreferrer">ดูหลักฐานบัญชี</a>
            )}
            <button type="button" className="partner-act-primary" onClick={openBankModal}>
              {bank ? 'เปลี่ยนบัญชีธนาคาร' : '+ เพิ่มบัญชีธนาคาร'}
            </button>
          </div>
        </div>
      </section>

      {/* Sub Tabs & Status Filter */}
      <section className="partner-card partner-stack">
        <div className="partner-card-head">
          <div className="partner-segmented" role="tablist" aria-label="มุมมองรายการเงิน">
            <button type="button" className={subTab === 'settlements' ? 'active' : ''} onClick={() => { setSubTab('settlements'); setStatusFilter('all'); }}>
              ประวัติรายได้ ({payoutData?.settlements.length ?? 0})
            </button>
            <button type="button" className={subTab === 'withdrawals' ? 'active' : ''} onClick={() => { setSubTab('withdrawals'); setStatusFilter('all'); }}>
              ประวัติถอนเงิน ({payoutData?.withdrawals.length ?? 0})
            </button>
            <button type="button" className={subTab === 'ledger' ? 'active' : ''} onClick={() => setSubTab('ledger')}>
              บัญชีแยกประเภท Ledger ({payoutData?.ledger.length ?? 0})
            </button>
            <button type="button" className={subTab === 'chart' ? 'active' : ''} onClick={() => setSubTab('chart')}>
              กราฟรายได้
            </button>
          </div>

          {subTab === 'settlements' && (
            <select aria-label="กรองสถานะรายได้" value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="partner-compact-select">
              <option value="all">ทุกสถานะ</option>
              <option value="pending">รอปล่อย (Pending)</option>
              <option value="available">พร้อมถอน (Available)</option>
              <option value="on_hold">ถูกระงับ (On Hold)</option>
              <option value="refunded">คืนเงินแล้ว</option>
            </select>
          )}
          {subTab === 'withdrawals' && (
            <select aria-label="กรองสถานะถอนเงิน" value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="partner-compact-select">
              <option value="all">ทุกสถานะ</option>
              <option value="requested">รอตรวจสอบ</option>
              <option value="approved">อนุมัติแล้ว</option>
              <option value="processing">กำลังโอน</option>
              <option value="paid">โอนสำเร็จ</option>
              <option value="rejected">ถูกปฏิเสธ</option>
              <option value="failed">โอนไม่สำเร็จ</option>
              <option value="cancelled">ยกเลิกแล้ว</option>
            </select>
          )}
        </div>

        {subTab === 'settlements' && (
          filteredSettlements.length ? (
            <div className="seller-list-table">
              <table className="partner-table">
                <thead>
                  <tr><th>วันที่</th><th>คำสั่งซื้อ</th><th>โรงแรม / ห้อง</th><th>ยอดขาย</th><th>ส่วนแบ่ง</th><th>สุทธิ Agency</th><th>สถานะ</th><th>รายละเอียด</th></tr>
                </thead>
                <tbody>
                  {filteredSettlements.map(s => {
                    const hotel = hotelMap.get(s.hotelId);
                    const st = SETTLEMENT_STATUS_LABEL[s.status] || { label: s.status, cls: 'status-pending' };
                    return (
                      <tr key={s.orderId}>
                        <td>{date(s.paidAt || s.createdAt)}</td>
                        <td><Link className="text-link" href={`/orders/${s.orderId}`}>{shortOrderRef(s.orderId)}</Link></td>
                        <td><b>{hotel?.thai || hotel?.name || s.hotelId}</b><small className="partner-sub-meta">{s.room} · {s.quantity} ใบ</small></td>
                        <td>{money(s.subtotal + s.shippingFee)}</td>
                        <td>{money(s.commissionAmount)}</td>
                        <td><b className="green-num">{money(s.agencyNetAmount - s.refundedAmount)}</b></td>
                        <td><span className={`badge ${st.cls}`}>{st.label}</span></td>
                        <td><button type="button" className="partner-act-btn" onClick={() => setDetailSettlement(s)}>ดูรายละเอียด</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">ยังไม่มีประวัติรายได้ในช่วงเวลาที่เลือก</p>
          )
        )}

        {subTab === 'withdrawals' && (
          filteredWithdrawals.length ? (
            <div className="seller-list-table">
              <table className="partner-table">
                <thead>
                  <tr><th>เลขอ้างอิง</th><th>วันที่ส่งคำขอ</th><th>บัญชีปลายทาง</th><th>ยอดถอน</th><th>สุทธิรับ</th><th>สถานะ</th><th>จัดการ</th></tr>
                </thead>
                <tbody>
                  {filteredWithdrawals.map(w => {
                    const st = WITHDRAWAL_STATUS_LABEL[w.status] || { label: w.status, cls: 'status-pending' };
                    return (
                      <tr key={w.id}>
                        <td><b>{w.referenceNo}</b>{w.bankReference && <small className="partner-sub-meta">Ref: {w.bankReference}</small>}</td>
                        <td>{formatTimeBangkok(w.createdAt)}</td>
                        <td>{w.bankSnapshot.bankCode} · {w.bankSnapshot.accountNumberMasked}</td>
                        <td>{money(w.amount)}</td>
                        <td><b>{money(w.netAmount)}</b></td>
                        <td>
                          <span className={`badge ${st.cls}`}>{st.label}</span>
                          {w.holdForDispute && <small className="danger-text"> · ระงับตรวจ</small>}
                        </td>
                        <td>
                          <div className="partner-row-actions">
                            <button type="button" className="partner-act-btn" onClick={() => setDetailWithdrawal(w)}>รายละเอียด</button>
                            {w.status === 'requested' && (
                              <button type="button" className="partner-act-btn danger-text" onClick={() => handleCancelWithdrawal(w.id, w.referenceNo)}>ยกเลิก</button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">ยังไม่มีประวัติการถอนเงินในช่วงเวลาที่เลือก</p>
          )
        )}

        {subTab === 'ledger' && (
          filteredLedger.length ? (
            <div className="seller-list-table">
              <table className="partner-table">
                <thead>
                  <tr><th>วันเวลา</th><th>รหัส Ledger</th><th>ประเภท</th><th>ต้นทาง → ปลายทาง</th><th>อ้างอิง</th><th>จำนวนเงิน</th></tr>
                </thead>
                <tbody>
                  {filteredLedger.map(l => (
                    <tr key={l.transactionId}>
                      <td>{formatTimeBangkok(l.createdAt)}</td>
                      <td><code>{l.transactionId.slice(0, 14)}</code></td>
                      <td>{LEDGER_TYPE_LABEL[l.type] || l.type}</td>
                      <td><small>{l.sourceBalance} → {l.destinationBalance}</small></td>
                      <td>{l.orderId ? <Link className="text-link" href={`/orders/${l.orderId}`}>{shortOrderRef(l.orderId)}</Link> : l.referenceId}</td>
                      <td><b>{money(l.amount)}</b></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">ยังไม่มีรายการบัญชีแยกประเภท</p>
          )
        )}

        {subTab === 'chart' && (
          <div className="partner-chart-wrap">
            <svg viewBox="0 0 520 170" className="partner-svg-chart">
              <defs>
                <linearGradient id="partnerRevFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#ff6b00" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#ff6b00" stopOpacity="0.01" />
                </linearGradient>
              </defs>
              {area && <path d={area} fill="url(#partnerRevFill)" />}
              {line && <path d={line} fill="none" stroke="#ff6b00" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />}
              {points.map((pt, i) => (
                <circle key={i} cx={pt.x} cy={pt.y} r="3.5" fill="#ffffff" stroke="#ff6b00" strokeWidth="2">
                  <title>{pt.label}</title>
                </circle>
              ))}
            </svg>
            <div className="partner-chart-axis">
              <span>{date(chartDays[0])}</span>
              <span>{date(chartDays[chartDays.length - 1])}</span>
            </div>
          </div>
        )}
      </section>

      {/* Withdrawal Modal (Mobile-first) */}
      {withdrawOpen && (
        <div className="payout-modal-backdrop" onClick={() => setWithdrawOpen(false)}>
          <div className="payout-modal" role="dialog" aria-label="ถอนเงินเข้าบัญชีธนาคาร" onClick={e => e.stopPropagation()}>
            <div className="row">
              <h3>ถอนเงินเข้าบัญชีธนาคาร</h3>
              <button type="button" className="partner-icon-btn" onClick={() => setWithdrawOpen(false)}><Icon name="close" size={18} /></button>
            </div>
            <div className="payout-modal-summary">
              <div><small>ยอดเงินที่ถอนได้</small><strong>{money(bal?.available ?? 0)}</strong></div>
              <div><small>บัญชีปลายทาง</small><b>{bank?.bankCode} · {bank?.accountNumberMasked}</b><small>{bank?.accountName}</small></div>
            </div>
            <Field label="จำนวนเงินที่ต้องการถอน (บาท)">
              <input
                type="number"
                inputMode="decimal"
                min={(settings?.minWithdrawal ?? 50000) / 100}
                max={(bal?.available ?? 0) / 100}
                step="1"
                placeholder={`ขั้นต่ำ ${((settings?.minWithdrawal ?? 50000) / 100).toLocaleString('th-TH')}`}
                value={withdrawBaht}
                onChange={e => { setWithdrawBaht(e.target.value); setWithdrawConfirm(false); }}
              />
            </Field>
            <div className="payout-quick-row">
              {[1000, 5000, 10000].map(val => (
                <button
                  key={val}
                  type="button"
                  className="partner-act-btn"
                  disabled={(bal?.available ?? 0) < val * 100}
                  onClick={() => { setWithdrawBaht(String(val)); setWithdrawConfirm(false); }}
                >
                  ฿{val.toLocaleString('th-TH')}
                </button>
              ))}
              <button
                type="button"
                className="partner-act-primary"
                disabled={(bal?.available ?? 0) <= 0}
                onClick={() => { setWithdrawBaht(String((bal?.available ?? 0) / 100)); setWithdrawConfirm(false); }}
              >
                ทั้งหมด
              </button>
            </div>
            {withdrawValidationError && <p className="error">{withdrawValidationError}</p>}
            <div className="payout-calc-box">
              <div><span>ค่าธรรมเนียมถอนเงิน</span><span>{money(withdrawFee)}</span></div>
              <div><span>ยอดเงินที่จะได้รับสุทธิ</span><strong className="green-num">{money(withdrawNetSatang)}</strong></div>
              <div><span>ยอดคงเหลือหลังถอน</span><span>{money(remainingAfterWithdraw)}</span></div>
              <div><span>ระยะเวลาดำเนินการ</span><span>{settings?.processingTimeText || '1 วันทำการ'}</span></div>
            </div>
            {!withdrawConfirm ? (
              <button
                type="button"
                className="primary-button payout-submit-btn"
                disabled={!withdrawBaht || Boolean(withdrawValidationError)}
                onClick={() => setWithdrawConfirm(true)}
              >
                ตรวจสอบและยืนยันการถอนเงิน
              </button>
            ) : (
              <div className="notice payout-confirm-box">
                <p>ยืนยันถอนเงิน <b>{money(withdrawAmountSatang)}</b> เข้าบัญชี <b>{bank?.bankCode} {bank?.accountNumberMasked}</b> ใช่หรือไม่? ระบบจะล็อกยอดเงินทันที</p>
                <div className="partner-row-actions">
                  <button type="button" className="partner-act-btn" onClick={() => setWithdrawConfirm(false)} disabled={withdrawBusy}>แก้ไข</button>
                  <button type="button" className="primary-button" onClick={submitWithdrawal} disabled={withdrawBusy}>
                    {withdrawBusy ? 'กำลังส่งคำขอ…' : 'ยืนยันถอนเงินทันที'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bank Account Modal */}
      {bankOpen && (
        <div className="payout-modal-backdrop" onClick={() => setBankOpen(false)}>
          <div className="payout-modal" role="dialog" aria-label="ตั้งค่าบัญชีธนาคารรับเงิน" onClick={e => e.stopPropagation()}>
            <div className="row">
              <h3>{bank ? 'เปลี่ยนบัญชีธนาคารรับเงิน' : 'เพิ่มบัญชีธนาคารรับเงิน'}</h3>
              <button type="button" className="partner-icon-btn" onClick={() => setBankOpen(false)}><Icon name="close" size={18} /></button>
            </div>
            {bank?.status === 'verified' && (
              <p className="notice">การเปลี่ยนบัญชีธนาคารใหม่จะต้องรอแอดมินตรวจสอบอีกครั้ง และระงับการถอนชั่วคราว {settings?.bankChangeLockHours ?? 24} ชั่วโมง</p>
            )}
            <form className="partner-stack" onSubmit={submitBankAccount}>
              <Field label="ธนาคาร *">
                <select value={bankCode} onChange={e => setBankCode(e.target.value)} required>
                  {THAI_BANK_OPTIONS.map(opt => (
                    <option key={opt.code} value={opt.code}>{opt.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="ชื่อเจ้าของบัญชี (ตรงกับชื่อเอเจนซี่/นิติบุคคล) *">
                <input value={bankAccountName} onChange={e => setBankAccountName(e.target.value)} required maxLength={200} placeholder="เช่น บริษัท เล็ทส์โกจา จำกัด" />
              </Field>
              <Field label="เลขที่บัญชีธนาคาร (ตัวเลข 8–20 หลัก) *">
                <input value={bankAccountNumber} onChange={e => setBankAccountNumber(e.target.value)} required maxLength={30} placeholder="เช่น 0123456789" />
              </Field>
              <Field label={`แนบหลักฐานหน้าสมุดบัญชี / เอกสารธนาคาร ${bank?.hasProof ? '(อัปโหลดใหม่เพื่อเปลี่ยน)' : '*'}`}>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  required={!bank?.hasProof}
                  onChange={e => setBankProofFile(e.target.files?.[0] || null)}
                />
              </Field>
              <button type="submit" className="primary-button" disabled={bankBusy}>
                {bankBusy ? 'กำลังบันทึกและอัปโหลด…' : 'บันทึกและส่งให้แอดมินตรวจสอบ'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Withdrawal Detail Modal */}
      {detailWithdrawal && (
        <div className="payout-modal-backdrop" onClick={() => setDetailWithdrawal(null)}>
          <div className="payout-modal" role="dialog" aria-label="รายละเอียดคำขอถอนเงิน" onClick={e => e.stopPropagation()}>
            <div className="row">
              <h3>{detailWithdrawal.referenceNo}</h3>
              <button type="button" className="partner-icon-btn" onClick={() => setDetailWithdrawal(null)}><Icon name="close" size={18} /></button>
            </div>
            <div className="payout-calc-box">
              <div><span>สถานะ</span><span className={`badge ${WITHDRAWAL_STATUS_LABEL[detailWithdrawal.status]?.cls || ''}`}>{WITHDRAWAL_STATUS_LABEL[detailWithdrawal.status]?.label || detailWithdrawal.status}</span></div>
              <div><span>จำนวนเงินที่ขอถอน</span><b>{money(detailWithdrawal.amount)}</b></div>
              <div><span>ค่าธรรมเนียม</span><span>{money(detailWithdrawal.fee)}</span></div>
              <div><span>ยอดสุทธิโอนเข้าบัญชี</span><strong className="green-num">{money(detailWithdrawal.netAmount)}</strong></div>
              <div><span>บัญชีปลายทาง (Snapshot)</span><span>{detailWithdrawal.bankSnapshot.bankCode} · {detailWithdrawal.bankSnapshot.accountNumberMasked}</span></div>
              <div><span>ชื่อบัญชี</span><span>{detailWithdrawal.bankSnapshot.accountName}</span></div>
              <div><span>วันที่ส่งคำขอ</span><span>{formatTimeBangkok(detailWithdrawal.createdAt)}</span></div>
              {detailWithdrawal.approvedAt && <div><span>วันที่อนุมัติ</span><span>{formatTimeBangkok(detailWithdrawal.approvedAt)}</span></div>}
              {detailWithdrawal.paidAt && <div><span>วันที่โอนสำเร็จ</span><span>{formatTimeBangkok(detailWithdrawal.paidAt)}</span></div>}
              {detailWithdrawal.bankReference && <div><span>เลขอ้างอิงธนาคาร</span><code>{detailWithdrawal.bankReference}</code></div>}
              {detailWithdrawal.rejectionReason && <div><span>เหตุผลปฏิเสธ / ไม่สำเร็จ</span><span className="danger-text">{detailWithdrawal.rejectionReason}</span></div>}
              {detailWithdrawal.holdReason && <div><span>หมายเหตุระงับตรวจสอบ</span><span className="danger-text">{detailWithdrawal.holdReason}</span></div>}
            </div>
            {detailWithdrawal.proofUrl && (
              <a className="primary-button payout-submit-btn" href={detailWithdrawal.proofUrl} target="_blank" rel="noreferrer">
                เปิดดูหลักฐานสลิปโอนเงิน
              </a>
            )}
          </div>
        </div>
      )}

      {/* Settlement Detail Modal */}
      {detailSettlement && (
        <div className="payout-modal-backdrop" onClick={() => setDetailSettlement(null)}>
          <div className="payout-modal" role="dialog" aria-label="รายละเอียดรายได้คำสั่งซื้อ" onClick={e => e.stopPropagation()}>
            <div className="row">
              <h3>รายละเอียดรายได้ {shortOrderRef(detailSettlement.orderId)}</h3>
              <button type="button" className="partner-icon-btn" onClick={() => setDetailSettlement(null)}><Icon name="close" size={18} /></button>
            </div>
            <div className="payout-calc-box">
              <div><span>สถานะ Settlement</span><span>{SETTLEMENT_STATUS_LABEL[detailSettlement.status]?.label || detailSettlement.status}</span></div>
              <div><span>ราคาขายรวมค่าส่ง ({detailSettlement.quantity} ใบ)</span><b>{money(detailSettlement.subtotal + detailSettlement.shippingFee)}</b></div>
              <div><span>ต้นทุนที่บันทึก (Snapshot)</span><span>{money(detailSettlement.voucherCost * detailSettlement.quantity)}</span></div>
              <div><span>ประเภทส่วนแบ่ง</span><span>{detailSettlement.commissionType}</span></div>
              <div><span>หักส่วนแบ่งแพลตฟอร์ม</span><span>{money(detailSettlement.commissionAmount)}</span></div>
              <div><span>ยอดรับสุทธิ Agency</span><strong className="green-num">{money(detailSettlement.agencyNetAmount)}</strong></div>
              {detailSettlement.refundedAmount > 0 && <div><span>ยอดหักคืนเงิน</span><span className="danger-text">-{money(detailSettlement.refundedAmount)}</span></div>}
              {detailSettlement.holdReason && <div><span>เหตุผลระงับยอด</span><span className="danger-text">{detailSettlement.holdReason}</span></div>}
              {detailSettlement.releasedAt && <div><span>ปล่อยยอดเมื่อ</span><span>{formatTimeBangkok(detailSettlement.releasedAt)} ({detailSettlement.releaseMode})</span></div>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
