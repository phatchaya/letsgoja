'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Badge, Field, Icon, Mutate, Order, date, money } from './ui';
import { isDemoOrder, orderCostTotal, paginate, shortOrderRef } from './admin-helpers';

type MainTab = 'withdrawals' | 'banks' | 'commissions' | 'reconciliation' | 'orders';
type OrderSubTab = 'overview' | 'received' | 'payable' | 'paid' | 'refunds' | 'fees';

type AdminPayoutPayload = {
  kpis: {
    pending: number;
    available: number;
    requested: number;
    processing: number;
    onHold: number;
    payable: number;
    paidOut: number;
    platformRevenue: number;
    clawback: number;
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
  withdrawals: Array<{
    id: string;
    referenceNo: string;
    storeId: string;
    storeName: string;
    amount: number;
    fee: number;
    netAmount: number;
    status: 'requested' | 'approved' | 'processing' | 'paid' | 'rejected' | 'failed' | 'cancelled';
    payoutMode: string;
    isLive: boolean;
    holdForDispute: boolean;
    holdReason: string;
    adminNote: string;
    rejectionReason: string;
    bankSnapshot: {
      bankCode?: string;
      bankName?: string;
      accountName?: string;
      accountNumberMasked?: string;
    };
    accountNumberForTransfer: string;
    bankReference: string | null;
    transferredAt: string | null;
    proofUrl: string | null;
    payoutNote: string;
    createdAt: string;
    approvedAt: string | null;
    processingAt: string | null;
    paidAt: string | null;
  }>;
  bankAccounts: Array<{
    id: string;
    storeId: string;
    storeName: string;
    bankCode: string;
    bankName: string;
    accountName: string;
    accountNumberMasked: string;
    status: 'pending_verification' | 'verified' | 'rejected';
    rejectionReason: string;
    verifiedAt: string | null;
    withdrawalLockedUntil: string | null;
    proofUrl: string | null;
    updatedAt: string;
  }>;
  commissions: Array<{
    storeId: string;
    storeName: string;
    storeStatus: string;
    commissionType: 'percentage_of_profit' | 'percentage_of_sale' | 'fixed_per_voucher';
    rateBps: number;
    fixedFeeSatang: number;
    withdrawalsEnabled: boolean;
  }>;
  settlements: Array<{
    orderId: string;
    storeId: string;
    storeName: string;
    orderStatus: string;
    hotelId: string;
    room: string;
    status: string;
    subtotal: number;
    shippingFee: number;
    commissionType: string;
    commissionRate: number;
    commissionAmount: number;
    agencyNetAmount: number;
    refundedAmount: number;
    holdReason: string;
    releaseMode: string | null;
    releasedAt: string | null;
    createdAt: string;
  }>;
  reconciliation: {
    checkedAt: string;
    balanced: boolean;
    discrepancies: Array<{
      storeId: string;
      storeName: string;
      bucket: string;
      stored: number;
      ledger: number;
      diff: number;
    }>;
    orphanPaidWithdrawals: unknown[];
    legacyOrdersWithoutSettlement: number;
  };
  auditLogs: Array<{
    id: string;
    actorId: string;
    actorRole: string;
    agencyId: string | null;
    entityType: string;
    entityId: string;
    action: string;
    reason: string;
    createdAt: string;
  }>;
};

const WD_STATUS: Record<string, { label: string; cls: string }> = {
  requested: { label: 'รอตรวจสอบ', cls: 'status-pending' },
  approved: { label: 'อนุมัติแล้ว', cls: 'status-paid' },
  processing: { label: 'กำลังดำเนินการโอน', cls: 'status-sent' },
  paid: { label: 'โอนสำเร็จ', cls: 'status-received' },
  rejected: { label: 'ปฏิเสธแล้ว', cls: 'status-rejected' },
  failed: { label: 'โอนไม่สำเร็จ', cls: 'status-disputed' },
  cancelled: { label: 'เอเจนซี่ยกเลิก', cls: 'status-cancelled' },
};

export function AdminFinance({
  state,
  mutate,
  initialStatus = 'overview',
  initialTargetId,
}: {
  state: AppState;
  mutate: Mutate;
  initialStatus?: string;
  initialTargetId?: string;
}) {
  const [mainTab, setMainTab] = useState<MainTab>(
    (['withdrawals', 'banks', 'commissions', 'reconciliation', 'orders'].includes(initialStatus)
      ? initialStatus
      : ['received', 'payable', 'paid', 'refunds', 'fees'].includes(initialStatus)
        ? 'orders'
        : 'withdrawals') as MainTab,
  );
  const [wdFilter, setWdFilter] = useState<string>('all');
  const [wdSearch, setWdSearch] = useState('');
  const [selectedWd, setSelectedWd] = useState<AdminPayoutPayload['withdrawals'][number] | null>(null);
  const [actionNote, setActionNote] = useState('');
  const [actionReason, setActionReason] = useState('');
  const [bankRef, setBankRef] = useState('');
  const [transferTime, setTransferTime] = useState(() => new Date().toISOString().slice(0, 16));
  const [slipFile, setSlipFile] = useState<File | null>(null);

  const [reviewBank, setReviewBank] = useState<AdminPayoutPayload['bankAccounts'][number] | null>(null);
  const [bankRejectReason, setBankRejectReason] = useState('');

  const [editComm, setEditComm] = useState<AdminPayoutPayload['commissions'][number] | null>(null);
  const [commType, setCommType] = useState<'percentage_of_profit' | 'percentage_of_sale' | 'fixed_per_voucher'>('percentage_of_profit');
  const [commPct, setCommPct] = useState(10);
  const [commFixedBaht, setCommFixedBaht] = useState(0);
  const [commWdEnabled, setCommWdEnabled] = useState(true);

  const [data, setData] = useState<AdminPayoutPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Legacy order-finance state
  const [orderTab, setOrderTab] = useState<OrderSubTab>(
    (['overview', 'received', 'payable', 'paid', 'refunds', 'fees'].includes(initialStatus) ? initialStatus : 'overview') as OrderSubTab,
  );
  const [txFilter, setTxFilter] = useState<'all' | 'real' | 'demo'>('all');
  const [payoutOrder, setPayoutOrder] = useState<Order | null>(null);
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (['withdrawals', 'banks', 'commissions', 'reconciliation', 'orders'].includes(initialStatus)) {
      setMainTab(initialStatus as MainTab);
      return;
    }
    if (['received', 'payable', 'paid', 'refunds', 'fees'].includes(initialStatus)) {
      setMainTab('orders');
      setOrderTab(initialStatus as OrderSubTab);
    }
  }, [initialStatus]);

  useEffect(() => {
    if (!initialTargetId || !data) return;
    if (initialStatus === 'banks') {
      const matchBank = data.bankAccounts.find(b => b.id === initialTargetId || b.storeId === initialTargetId);
      if (matchBank) {
        setReviewBank(matchBank);
        setBankRejectReason('');
      }
      return;
    }
    const matchWd = data.withdrawals.find(w => w.id === initialTargetId || w.referenceNo === initialTargetId);
    if (matchWd) {
      setSelectedWd(matchWd);
      setActionNote(matchWd.adminNote || '');
    }
  }, [initialTargetId, initialStatus, data]);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/payouts', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'โหลดข้อมูล Payouts ไม่สำเร็จ');
      setData(json);
    } catch (e) {
      setFeedback({ kind: 'err', text: e instanceof Error ? e.message : 'โหลดข้อมูลการเงินไม่สำเร็จ' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const filteredWithdrawals = useMemo(() => {
    const q = wdSearch.trim().toLowerCase();
    return (data?.withdrawals ?? []).filter(w => {
      if (wdFilter !== 'all' && w.status !== wdFilter) return false;
      if (!q) return true;
      return (
        w.referenceNo.toLowerCase().includes(q) ||
        w.storeName.toLowerCase().includes(q) ||
        (w.bankReference || '').toLowerCase().includes(q)
      );
    });
  }, [data?.withdrawals, wdFilter, wdSearch]);

  const agencySettlements = useMemo(() => {
    if (!selectedWd || !data) return [];
    return data.settlements.filter(s => s.storeId === selectedWd.storeId).slice(0, 15);
  }, [selectedWd, data]);

  // Legacy order finance computations
  const recordedMap = useMemo(() => {
    const map = new Map<string, { transferRef: string; transferredAt: string }>();
    for (const a of state.admin?.audit || []) {
      if (a.action === 'admin.payout.record' && typeof a.targetId === 'string') {
        const d = (a.data || {}) as Record<string, unknown>;
        map.set(a.targetId, {
          transferRef: String(d.transferRef || a.reason || '—'),
          transferredAt: String(d.transferredAt || a.createdAt || ''),
        });
      }
    }
    return map;
  }, [state.admin?.audit]);

  const openDisputeOrderIds = useMemo(
    () => new Set(state.cases.filter(c => c.status === 'open').map(c => c.orderId)),
    [state.cases],
  );

  const scopedOrders = useMemo(() => {
    return state.orders.filter(o => {
      const demo = isDemoOrder(o, state.stores);
      if (txFilter === 'real' && demo) return false;
      if (txFilter === 'demo' && !demo) return false;
      return true;
    });
  }, [state.orders, state.stores, txFilter]);

  const orderSummary = useMemo(() => {
    const paidOrders = scopedOrders.filter(o => Boolean(o.paidAt) && !['cancelled', 'expired'].includes(o.status));
    const gross = paidOrders.filter(o => o.status !== 'refunded').reduce((s, o) => s + o.total, 0);
    const receivedOrders = scopedOrders.filter(o => o.status === 'received');
    const payableOrders = receivedOrders.filter(o => !recordedMap.has(o.id) && !openDisputeOrderIds.has(o.id));
    const paidOutOrders = receivedOrders.filter(o => recordedMap.has(o.id));
    const refundedOrders = scopedOrders.filter(o => o.status === 'refunded');
    return { gross, payableOrders, paidOutOrders, refundedOrders, receivedOrders };
  }, [scopedOrders, recordedMap, openDisputeOrderIds]);

  const orderRows = useMemo(() => {
    if (orderTab === 'received') return scopedOrders.filter(o => Boolean(o.paidAt));
    if (orderTab === 'payable') return orderSummary.payableOrders;
    if (orderTab === 'paid') return orderSummary.paidOutOrders;
    if (orderTab === 'refunds') return orderSummary.refundedOrders;
    if (orderTab === 'fees') return orderSummary.receivedOrders;
    return scopedOrders.filter(o => !['reserved', 'cancelled', 'expired'].includes(o.status));
  }, [orderTab, scopedOrders, orderSummary]);

  const pagedOrders = useMemo(() => paginate(orderRows, page, 15), [orderRows, page]);

  async function runWdAction(
    confirmMsg: string,
    action: string,
    payload: Record<string, unknown>,
    successMsg: string,
  ) {
    if (busy || !window.confirm(confirmMsg)) return;
    setBusy(true);
    setFeedback(null);
    try {
      await mutate(action, payload);
      setFeedback({ kind: 'ok', text: successMsg });
      setSelectedWd(null);
      setActionNote('');
      setActionReason('');
      setBankRef('');
      setSlipFile(null);
      await loadDashboard();
    } catch (e) {
      setFeedback({ kind: 'err', text: e instanceof Error ? e.message : 'ดำเนินการไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  }

  async function submitPaidConfirmation(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedWd || busy) return;
    if (!slipFile) {
      setFeedback({ kind: 'err', text: 'กรุณาแนบหลักฐานการโอนเงิน (สลิปธนาคาร)' });
      return;
    }
    if (!window.confirm(`ยืนยันจ่ายเงินสำเร็จ ${money(selectedWd.netAmount)} สำหรับคำขอ ${selectedWd.referenceNo}? (สถานะ Paid ย้อนกลับไม่ได้)`)) {
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/payout-documents/payout-proof/${encodeURIComponent(selectedWd.id)}`, {
        method: 'PUT',
        headers: {
          'content-type': slipFile.type,
          ...(state.csrf ? { 'x-csrf-token': state.csrf } : {}),
        },
        body: slipFile,
      });
      const uploaded = await res.json();
      if (!res.ok) throw new Error(uploaded?.error || 'อัปโหลดสลิปไม่สำเร็จ');

      await mutate('admin.withdrawal.paid', {
        withdrawalId: selectedWd.id,
        bankReference: bankRef,
        transferredAt: new Date(transferTime).toISOString(),
        proofKey: uploaded.key,
        proofDriver: uploaded.driver,
        amount: selectedWd.netAmount,
        bankCode: selectedWd.bankSnapshot.bankCode,
        note: actionNote,
      });
      setFeedback({ kind: 'ok', text: `ยืนยันจ่ายเงิน ${selectedWd.referenceNo} สำเร็จแล้ว` });
      setSelectedWd(null);
      setBankRef('');
      setSlipFile(null);
      await loadDashboard();
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'ยืนยันการโอนเงินไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  }

  const k = data?.kpis;
  const pendingBanksCount = (data?.bankAccounts ?? []).filter(b => b.status === 'pending_verification').length;
  const openRequestsCount = (data?.withdrawals ?? []).filter(w => ['requested', 'approved', 'processing'].includes(w.status)).length;

  return (
    <div className="admin-stack">
      <div className="admin-page-head">
        <div>
          <h1>การเงินและการจ่ายเงิน Agency (Payouts)</h1>
          <p>
            บริหารยอดเงินรอปล่อย คำขอถอนเงิน บัญชีธนาคาร ส่วนแบ่งแพลตฟอร์ม และ Reconciliation ·{' '}
            <span className={`admin-chip ${data?.settings.livePayoutEnabled ? 'is-ok' : 'is-warn'}`}>
              {data?.settings.livePayoutEnabled ? 'LIVE PAYOUT ON' : 'TEST / MANUAL PAYOUT'}
            </span>
          </p>
        </div>
        <button type="button" className="admin-pill" onClick={loadDashboard} disabled={loading}>
          {loading ? 'กำลังโหลด…' : 'รีเฟรชข้อมูล'}
        </button>
      </div>

      {feedback && <div className={feedback.kind === 'ok' ? 'notice' : 'error'}>{feedback.text}</div>}

      {/* 8 Dashboard KPIs */}
      <div className="admin-kpi-grid-4">
        <div className="admin-kpi-card"><span className="admin-kpi-icon is-orange"><Icon name="clock" size={18} /></span><div><small>ยอดเงินรอปล่อยทั้งหมด (Pending)</small><strong>{money(k?.pending ?? 0)}</strong></div></div>
        <div className="admin-kpi-card"><span className="admin-kpi-icon is-green"><Icon name="wallet" size={18} /></span><div><small>ยอดเงินพร้อมถอนทั้งหมด (Available)</small><strong>{money(k?.available ?? 0)}</strong></div></div>
        <div className="admin-kpi-card"><span className="admin-kpi-icon is-navy"><Icon name="creditCard" size={18} /></span><div><small>ยอดรอตรวจสอบการถอน</small><strong>{money(k?.requested ?? 0)}</strong></div></div>
        <div className="admin-kpi-card"><span className="admin-kpi-icon is-blue"><Icon name="send" size={18} /></span><div><small>ยอดกำลังดำเนินการโอน</small><strong>{money(k?.processing ?? 0)}</strong></div></div>
        <div className="admin-kpi-card"><span className="admin-kpi-icon is-red"><Icon name="shieldAlert" size={18} /></span><div><small>ยอดเงินถูกระงับ (On Hold)</small><strong>{money(k?.onHold ?? 0)}</strong></div></div>
        <div className="admin-kpi-card"><span className="admin-kpi-icon is-orange"><Icon name="trendingUp" size={18} /></span><div><small>ยอดค้างจ่าย Agency รวม</small><strong>{money(k?.payable ?? 0)}</strong></div></div>
        <div className="admin-kpi-card"><span className="admin-kpi-icon is-blue"><Icon name="checkCircle" size={18} /></span><div><small>ยอดจ่ายสำเร็จสะสม</small><strong>{money(k?.paidOut ?? 0)}</strong></div></div>
        <div className="admin-kpi-card"><span className="admin-kpi-icon is-green"><Icon name="chart" size={18} /></span><div><small>รายได้ส่วนแบ่งแพลตฟอร์ม</small><strong>{money(k?.platformRevenue ?? 0)}</strong></div></div>
      </div>

      {/* Main Finance Tabs */}
      <div className="admin-filter-pills">
        {[
          ['withdrawals', `คำขอถอนเงิน (${openRequestsCount} ค้างดำเนินการ)`],
          ['banks', `บัญชีธนาคาร Agency (${pendingBanksCount} รอตรวจ)`],
          ['commissions', 'ส่วนแบ่งราย Agency'],
          ['reconciliation', `Reconciliation ${data?.reconciliation.balanced === false ? '⚠️' : '✓'}`],
          ['orders', 'ภาพรวมตามคำสั่งซื้อ (Order Level)'],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`admin-pill ${mainTab === key ? 'is-active' : ''}`}
            onClick={() => setMainTab(key as MainTab)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: Withdrawals */}
      {mainTab === 'withdrawals' && (
        <section className="admin-card admin-table-card admin-stack">
          <div className="admin-toolbar-row">
            <input
              type="search"
              placeholder="ค้นหาเลขอ้างอิง WD-..., ชื่อ Agency หรือ Bank Ref"
              value={wdSearch}
              onChange={e => setWdSearch(e.target.value)}
              className="admin-search-input"
            />
            <select value={wdFilter} onChange={e => setWdFilter(e.target.value)}>
              <option value="all">ทุกสถานะ ({data?.withdrawals.length ?? 0})</option>
              <option value="requested">รอตรวจสอบ</option>
              <option value="approved">อนุมัติแล้ว</option>
              <option value="processing">กำลังดำเนินการ</option>
              <option value="paid">โอนสำเร็จ</option>
              <option value="rejected">ถูกปฏิเสธ</option>
              <option value="failed">โอนไม่สำเร็จ</option>
              <option value="cancelled">ยกเลิกแล้ว</option>
            </select>
          </div>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>เลขอ้างอิง</th>
                  <th>Agency</th>
                  <th>จำนวนเงิน</th>
                  <th>บัญชีปลายทาง</th>
                  <th>วันที่ส่งคำขอ</th>
                  <th>สถานะ</th>
                  <th>จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {filteredWithdrawals.map(w => {
                  const st = WD_STATUS[w.status] || { label: w.status, cls: 'status-pending' };
                  return (
                    <tr key={w.id}>
                      <td>
                        <strong>{w.referenceNo}</strong>
                        {w.bankReference && <small className="admin-muted admin-block">Ref: {w.bankReference}</small>}
                      </td>
                      <td>{w.storeName}</td>
                      <td>
                        <strong>{money(w.netAmount)}</strong>
                        {w.fee > 0 && <small className="admin-muted admin-block">ขอถอน {money(w.amount)} (หัก {money(w.fee)})</small>}
                      </td>
                      <td>
                        {w.bankSnapshot.bankCode} · {w.bankSnapshot.accountNumberMasked}
                        <small className="admin-muted admin-block">{w.bankSnapshot.accountName}</small>
                      </td>
                      <td>{date(w.createdAt)}</td>
                      <td>
                        <span className={`badge ${st.cls}`}>{st.label}</span>
                        {w.holdForDispute && <span className="admin-chip is-warn"> ระงับข้อพิพาท</span>}
                      </td>
                      <td>
                        <button type="button" className="admin-btn-primary" onClick={() => { setSelectedWd(w); setActionNote(w.adminNote || ''); }}>
                          ตรวจสอบ / จัดการ
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!filteredWithdrawals.length && <div className="admin-empty">ไม่มีคำขอถอนเงินในตัวกรองนี้</div>}
        </section>
      )}

      {/* TAB 2: Bank Accounts */}
      {mainTab === 'banks' && (
        <section className="admin-card admin-table-card">
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Agency</th>
                  <th>ธนาคาร</th>
                  <th>ชื่อบัญชี</th>
                  <th>เลขบัญชี</th>
                  <th>หลักฐาน</th>
                  <th>สถานะ</th>
                  <th>จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {(data?.bankAccounts ?? []).map(b => (
                  <tr key={b.id}>
                    <td><strong>{b.storeName}</strong></td>
                    <td>{b.bankName}</td>
                    <td>{b.accountName}</td>
                    <td><code>{b.accountNumberMasked}</code></td>
                    <td>
                      {b.proofUrl ? <a className="text-link" href={b.proofUrl} target="_blank" rel="noreferrer">เปิดดูเอกสาร</a> : '—'}
                    </td>
                    <td>
                      <Badge status={b.status === 'verified' ? 'approved' : b.status === 'rejected' ? 'rejected' : 'pending'} />
                      {b.rejectionReason && <small className="admin-muted admin-block">{b.rejectionReason}</small>}
                    </td>
                    <td>
                      <button type="button" className="admin-btn-primary" onClick={() => { setReviewBank(b); setBankRejectReason(''); }}>
                        ตรวจสอบบัญชี
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!(data?.bankAccounts.length) && <div className="admin-empty">ยังไม่มีบัญชีธนาคารของเอเจนซี่</div>}
        </section>
      )}

      {/* TAB 3: Commission Settings */}
      {mainTab === 'commissions' && (
        <section className="admin-card admin-table-card">
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Agency</th>
                  <th>รูปแบบ Commission</th>
                  <th>อัตรา / ค่าธรรมเนียม</th>
                  <th>สิทธิ์ถอนเงิน</th>
                  <th>จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {(data?.commissions ?? []).map(c => (
                  <tr key={c.storeId}>
                    <td><strong>{c.storeName}</strong><small className="admin-muted admin-block">{c.storeId}</small></td>
                    <td>
                      {c.commissionType === 'percentage_of_profit' ? 'Percentage of Profit' : c.commissionType === 'percentage_of_sale' ? 'Percentage of Sale' : 'Fixed Fee per Voucher'}
                    </td>
                    <td>
                      {c.commissionType === 'fixed_per_voucher' ? `${money(c.fixedFeeSatang)} / ใบ` : `${(c.rateBps / 100).toFixed(2)}%`}
                    </td>
                    <td>
                      <span className={`admin-chip ${c.withdrawalsEnabled ? 'is-ok' : 'is-warn'}`}>
                        {c.withdrawalsEnabled ? 'เปิดให้ถอนได้' : 'ระงับการถอน'}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="admin-btn-primary"
                        onClick={() => {
                          setEditComm(c);
                          setCommType(c.commissionType);
                          setCommPct(c.rateBps / 100);
                          setCommFixedBaht(c.fixedFeeSatang / 100);
                          setCommWdEnabled(c.withdrawalsEnabled);
                        }}
                      >
                        ตั้งค่าส่วนแบ่ง
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 4: Reconciliation & Audit */}
      {mainTab === 'reconciliation' && (
        <div className="admin-stack">
          <section className="admin-card admin-stack">
            <div className="row">
              <div>
                <h3>ตรวจสอบความถูกต้องบัญชี (Ledger Reconciliation)</h3>
                <p className="admin-muted">ตรวจล่าสุด: {data?.reconciliation.checkedAt ? date(data.reconciliation.checkedAt) : '—'}</p>
              </div>
              <button
                type="button"
                className="admin-btn-primary"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await mutate('admin.reconciliation.run', {});
                    await loadDashboard();
                    setFeedback({ kind: 'ok', text: 'รัน Reconciliation เรียบร้อยแล้ว' });
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                รัน Reconciliation ตอนนี้
              </button>
            </div>
            {data?.reconciliation.balanced ? (
              <div className="notice">ยอดเงิน Agency Balances และ Payout Transactions ตรงกับ Financial Ledger 100% ไม่พบความคลาดเคลื่อน</div>
            ) : (
              <div className="error">พบความคลาดเคลื่อน {data?.reconciliation.discrepancies.length ?? 0} รายการ กรุณาตรวจสอบ!</div>
            )}
          </section>

          <section className="admin-card admin-table-card">
            <h3>ประวัติ Financial Audit Log ล่าสุด</h3>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th>เวลา</th><th>Actor</th><th>Action</th><th>Entity</th><th>เหตุผล</th></tr></thead>
                <tbody>
                  {(data?.auditLogs ?? []).map(a => (
                    <tr key={a.id}>
                      <td>{date(a.createdAt)}</td>
                      <td>{a.actorId} ({a.actorRole})</td>
                      <td><code>{a.action}</code></td>
                      <td>{a.entityType}:{a.entityId.slice(0, 14)}</td>
                      <td>{a.reason || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 5: Order-level Finance (Preserved) */}
      {mainTab === 'orders' && (
        <div className="admin-stack">
          <div className="admin-filter-pills">
            {[['all', 'ทั้งหมด'], ['real', 'โอนจริง'], ['demo', 'ทดสอบ / Demo']].map(([k, label]) => (
              <button key={k} type="button" className={`admin-pill ${txFilter === k ? 'is-active' : ''}`} onClick={() => { setTxFilter(k as typeof txFilter); setPage(1); }}>{label}</button>
            ))}
          </div>
          <div className="admin-filter-pills">
            {[
              ['overview', 'ภาพรวม'],
              ['received', 'เงินรับ'],
              ['payable', `รอโอนรายออเดอร์ (${orderSummary.payableOrders.length})`],
              ['paid', `จ่ายแล้ว (${orderSummary.paidOutOrders.length})`],
              ['refunds', `คืนเงิน (${orderSummary.refundedOrders.length})`],
              ['fees', 'ค่าธรรมเนียม'],
            ].map(([key, label]) => (
              <button key={key} type="button" className={`admin-pill ${orderTab === key ? 'is-active' : ''}`} onClick={() => { setOrderTab(key as OrderSubTab); setPage(1); }}>{label}</button>
            ))}
          </div>
          <section className="admin-card admin-table-card">
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th>Order ID</th><th>เอเจนซี่</th><th>ยอดขาย / ทุน</th><th>ค่าธรรมเนียม</th><th>ยอดสุทธิ</th><th>สถานะ</th><th>จัดการ</th></tr></thead>
                <tbody>
                  {pagedOrders.items.map(o => {
                    const st = state.stores.find(s => s.id === o.storeId);
                    const cost = orderCostTotal(o);
                    const payoutRec = recordedMap.get(o.id);
                    const hasDispute = openDisputeOrderIds.has(o.id) || o.status === 'disputed';
                    return (
                      <tr key={o.id}>
                        <td><strong>{shortOrderRef(o.id, o.createdAt)}</strong><small className="admin-muted admin-block">{date(o.createdAt)}</small></td>
                        <td>{st?.name || o.storeId}</td>
                        <td><strong>{money(o.total)}</strong><small className="admin-muted admin-block">ทุน {cost ? money(cost) : '—'}</small></td>
                        <td><strong>{money(o.fee)}</strong></td>
                        <td><strong>{money(o.net)}</strong></td>
                        <td>{payoutRec ? <span className="admin-ok-text">โอนแล้ว · {payoutRec.transferRef}</span> : hasDispute ? <span className="admin-chip is-warn">ระงับ (มีเคสค้าง)</span> : <Badge status={o.status} />}</td>
                        <td>
                          {o.status === 'received' && !payoutRec && !hasDispute ? (
                            <button type="button" className="admin-btn-primary" onClick={() => setPayoutOrder(o)}>บันทึกการโอน (Legacy)</button>
                          ) : payoutRec ? <small className="admin-muted">{date(payoutRec.transferredAt)}</small> : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {pagedOrders.totalPages > 1 && (
              <div className="admin-pagination">
                <button type="button" disabled={pagedOrders.currentPage <= 1} onClick={() => setPage(p => p - 1)}>ก่อนหน้า</button>
                <span>หน้า {pagedOrders.currentPage} / {pagedOrders.totalPages}</span>
                <button type="button" disabled={pagedOrders.currentPage >= pagedOrders.totalPages} onClick={() => setPage(p => p + 1)}>ถัดไป</button>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Withdrawal Action Drawer */}
      {selectedWd && (
        <div className="admin-drawer-backdrop" onClick={() => setSelectedWd(null)}>
          <aside className="admin-drawer" onClick={e => e.stopPropagation()} aria-label="จัดการคำขอถอนเงิน">
            <div className="admin-drawer-head">
              <div>
                <h3>{selectedWd.referenceNo}</h3>
                <small className="admin-muted">{selectedWd.storeName} · <span className={`badge ${WD_STATUS[selectedWd.status]?.cls || ''}`}>{WD_STATUS[selectedWd.status]?.label}</span></small>
              </div>
              <button type="button" className="admin-icon-btn" onClick={() => setSelectedWd(null)}><Icon name="close" size={18} /></button>
            </div>
            <div className="admin-drawer-body admin-stack">
              <div className="admin-info-box">
                <p><b>ยอดสุทธิที่ต้องโอน:</b> <strong>{money(selectedWd.netAmount)}</strong> (ขอถอน {money(selectedWd.amount)})</p>
                <p><b>ธนาคารปลายทาง:</b> {selectedWd.bankSnapshot.bankName}</p>
                <p><b>ชื่อบัญชี:</b> {selectedWd.bankSnapshot.accountName}</p>
                <p><b>เลขบัญชีสำหรับโอน:</b> <code>{selectedWd.accountNumberForTransfer || selectedWd.bankSnapshot.accountNumberMasked}</code></p>
                {selectedWd.holdForDispute && <p className="danger-text"><b>ระงับเนื่องจากข้อพิพาท:</b> {selectedWd.holdReason}</p>}
              </div>

              <Field label="หมายเหตุแอดมิน (ถ้ามี)">
                <textarea rows={2} value={actionNote} onChange={e => setActionNote(e.target.value)} maxLength={1000} />
              </Field>

              {selectedWd.status === 'requested' && !selectedWd.holdForDispute && (
                <button
                  type="button"
                  className="admin-btn-primary"
                  disabled={busy}
                  onClick={() => runWdAction(`อนุมัติคำขอถอนเงิน ${selectedWd.referenceNo}?`, 'admin.withdrawal.approve', { withdrawalId: selectedWd.id, note: actionNote }, 'อนุมัติคำขอถอนเงินเรียบร้อยแล้ว')}
                >
                  อนุมัติคำขอถอนเงิน
                </button>
              )}

              {selectedWd.status === 'approved' && !selectedWd.holdForDispute && (
                <button
                  type="button"
                  className="admin-btn-primary"
                  disabled={busy}
                  onClick={() => runWdAction(`เปลี่ยนคำขอ ${selectedWd.referenceNo} เป็น "กำลังดำเนินการโอน"?`, 'admin.withdrawal.process', { withdrawalId: selectedWd.id, note: actionNote }, 'เปลี่ยนสถานะเป็นกำลังดำเนินการโอนแล้ว')}
                >
                  เริ่มดำเนินการโอน (Processing)
                </button>
              )}

              {selectedWd.status === 'processing' && !selectedWd.holdForDispute && (
                <form className="admin-stack payout-paid-form" onSubmit={submitPaidConfirmation}>
                  <h4>ยืนยันการโอนเงินสำเร็จ (Manual Payout)</h4>
                  <Field label="เลขอ้างอิงธนาคาร (ห้ามซ้ำ) *">
                    <input required value={bankRef} onChange={e => setBankRef(e.target.value)} placeholder="เช่น KBANK-20261209-999" maxLength={200} />
                  </Field>
                  <Field label="วันเวลาที่โอนเงิน *">
                    <input type="datetime-local" required value={transferTime} onChange={e => setTransferTime(e.target.value)} />
                  </Field>
                  <Field label="แนบสลิปหลักฐานการโอนเงิน *">
                    <input type="file" required accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e => setSlipFile(e.target.files?.[0] || null)} />
                  </Field>
                  <button type="submit" className="admin-btn-primary" disabled={busy}>
                    {busy ? 'กำลังบันทึก…' : `ยืนยันโอนเงินสำเร็จ ${money(selectedWd.netAmount)}`}
                  </button>
                </form>
              )}

              {['requested', 'approved'].includes(selectedWd.status) && (
                <div className="admin-stack">
                  <Field label="เหตุผลปฏิเสธ / ล้มเหลว (จำเป็นเมื่อปฏิเสธ)">
                    <input value={actionReason} onChange={e => setActionReason(e.target.value)} placeholder="ระบุเหตุผลที่ชัดเจน" />
                  </Field>
                  <button
                    type="button"
                    className="admin-pill"
                    disabled={busy || !actionReason.trim()}
                    onClick={() => runWdAction(`ปฏิเสธคำขอ ${selectedWd.referenceNo} และคืนยอดกลับ Available?`, 'admin.withdrawal.reject', { withdrawalId: selectedWd.id, reason: actionReason }, 'ปฏิเสธคำขอและคืนยอดแล้ว')}
                  >
                    ปฏิเสธคำขอ (คืนยอด Available)
                  </button>
                </div>
              )}

              {selectedWd.status === 'processing' && (
                <div className="admin-stack">
                  <Field label="เหตุผลเมื่อโอนไม่สำเร็จ">
                    <input value={actionReason} onChange={e => setActionReason(e.target.value)} placeholder="เช่น บัญชีปลายทางปิด / โอนไม่เข้า" />
                  </Field>
                  <button
                    type="button"
                    className="admin-pill"
                    disabled={busy || !actionReason.trim()}
                    onClick={() => runWdAction(`ยืนยันว่าคำขอ ${selectedWd.referenceNo} โอนไม่สำเร็จ และคืนยอดให้ Agency?`, 'admin.withdrawal.fail', { withdrawalId: selectedWd.id, reason: actionReason }, 'บันทึกโอนไม่สำเร็จและคืนยอดแล้ว')}
                  >
                    ยืนยันโอนไม่สำเร็จ (คืนยอด)
                  </button>
                </div>
              )}

              {['requested', 'approved', 'processing'].includes(selectedWd.status) && (
                <button
                  type="button"
                  className="admin-pill"
                  disabled={busy}
                  onClick={() => runWdAction(
                    selectedWd.holdForDispute ? 'ปลดระงับคำขอถอนเงินนี้?' : 'ระงับคำขอถอนเงินนี้เพื่อรอตรวจข้อพิพาท?',
                    'admin.withdrawal.hold',
                    { withdrawalId: selectedWd.id, hold: !selectedWd.holdForDispute, reason: actionReason || 'ตรวจสอบข้อพิพาท/ความผิดปกติ' },
                    selectedWd.holdForDispute ? 'ปลดระงับแล้ว' : 'ระงับคำขอแล้ว',
                  )}
                >
                  {selectedWd.holdForDispute ? 'ปลดระงับข้อพิพาท' : 'ระงับการจ่าย (Dispute Hold)'}
                </button>
              )}

              {selectedWd.proofUrl && (
                <a className="text-link" href={selectedWd.proofUrl} target="_blank" rel="noreferrer">เปิดดูหลักฐานการโอนที่บันทึกไว้</a>
              )}

              <div className="admin-stack">
                <h4>แหล่งที่มาของรายได้ล่าสุด ({selectedWd.storeName})</h4>
                {agencySettlements.length ? agencySettlements.map(s => (
                  <div key={s.orderId} className="admin-info-box">
                    <small>{shortOrderRef(s.orderId)} · {s.room} · สุทธิ {money(s.agencyNetAmount)} ({s.status})</small>
                  </div>
                )) : <small className="admin-muted">ยังไม่มีประวัติ Settlement</small>}
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Bank Verification Drawer */}
      {reviewBank && (
        <div className="admin-drawer-backdrop" onClick={() => setReviewBank(null)}>
          <aside className="admin-drawer" onClick={e => e.stopPropagation()} aria-label="ตรวจสอบบัญชีธนาคาร">
            <div className="admin-drawer-head">
              <h3>ตรวจสอบบัญชี {reviewBank.storeName}</h3>
              <button type="button" className="admin-icon-btn" onClick={() => setReviewBank(null)}><Icon name="close" size={18} /></button>
            </div>
            <div className="admin-drawer-body admin-stack">
              <div className="admin-info-box">
                <p><b>ธนาคาร:</b> {reviewBank.bankName}</p>
                <p><b>ชื่อบัญชี:</b> {reviewBank.accountName}</p>
                <p><b>เลขบัญชี:</b> <code>{reviewBank.accountNumberMasked}</code></p>
                {reviewBank.proofUrl && <p><a className="text-link" href={reviewBank.proofUrl} target="_blank" rel="noreferrer">เปิดเอกสารหน้าสมุดบัญชี</a></p>}
              </div>
              <button
                type="button"
                className="admin-btn-primary"
                disabled={busy}
                onClick={async () => {
                  if (!window.confirm(`ยืนยันอนุมัติบัญชีธนาคารของ ${reviewBank.storeName}?`)) return;
                  setBusy(true);
                  try {
                    await mutate('admin.bank.review', { bankAccountId: reviewBank.id, decision: 'approve' });
                    setReviewBank(null);
                    await loadDashboard();
                    setFeedback({ kind: 'ok', text: 'ยืนยันบัญชีธนาคารเรียบร้อยแล้ว' });
                  } finally { setBusy(false); }
                }}
              >
                อนุมัติบัญชี (Verified)
              </button>
              <Field label="เหตุผลหากไม่อนุมัติ">
                <input value={bankRejectReason} onChange={e => setBankRejectReason(e.target.value)} placeholder="เช่น ชื่อบัญชีไม่ตรงกับนิติบุคคล" />
              </Field>
              <button
                type="button"
                className="admin-pill"
                disabled={busy || !bankRejectReason.trim()}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await mutate('admin.bank.review', { bankAccountId: reviewBank.id, decision: 'reject', reason: bankRejectReason });
                    setReviewBank(null);
                    await loadDashboard();
                    setFeedback({ kind: 'ok', text: 'ปฏิเสธบัญชีธนาคารแล้ว' });
                  } finally { setBusy(false); }
                }}
              >
                ปฏิเสธ (Rejected)
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Commission Setting Drawer */}
      {editComm && (
        <div className="admin-drawer-backdrop" onClick={() => setEditComm(null)}>
          <aside className="admin-drawer" onClick={e => e.stopPropagation()} aria-label="ตั้งค่าส่วนแบ่งราย Agency">
            <div className="admin-drawer-head">
              <h3>ส่วนแบ่ง: {editComm.storeName}</h3>
              <button type="button" className="admin-icon-btn" onClick={() => setEditComm(null)}><Icon name="close" size={18} /></button>
            </div>
            <form
              className="admin-drawer-body admin-stack"
              onSubmit={async e => {
                e.preventDefault();
                if (busy) return;
                setBusy(true);
                try {
                  await mutate('admin.commission.save', {
                    storeId: editComm.storeId,
                    commissionType: commType,
                    rateBps: Math.round(commPct * 100),
                    fixedFeeSatang: Math.round(commFixedBaht * 100),
                    withdrawalsEnabled: commWdEnabled,
                  });
                  setEditComm(null);
                  await loadDashboard();
                  setFeedback({ kind: 'ok', text: `อัปเดต Commission สำหรับ ${editComm.storeName} แล้ว (มีผลกับออเดอร์ใหม่)` });
                } finally { setBusy(false); }
              }}
            >
              <Field label="ประเภทส่วนแบ่งแพลตฟอร์ม">
                <select value={commType} onChange={e => setCommType(e.target.value as typeof commType)}>
                  <option value="percentage_of_profit">Percentage of Profit (หัก % จากกำไร)</option>
                  <option value="percentage_of_sale">Percentage of Sale (หัก % จากราคาขาย)</option>
                  <option value="fixed_per_voucher">Fixed Fee per Voucher (หักบาทคงที่ต่อใบ)</option>
                </select>
              </Field>
              {commType === 'fixed_per_voucher' ? (
                <Field label="ค่าธรรมเนียมต่อใบ (บาท)">
                  <input type="number" min={0} max={50000} step="1" value={commFixedBaht} onChange={e => setCommFixedBaht(Number(e.target.value))} />
                </Field>
              ) : (
                <Field label="อัตราส่วนแบ่ง (%)">
                  <input type="number" min={0} max={50} step="0.01" value={commPct} onChange={e => setCommPct(Number(e.target.value))} />
                </Field>
              )}
              <label className="check-field">
                <input type="checkbox" checked={commWdEnabled} onChange={e => setCommWdEnabled(e.target.checked)} />
                อนุญาตให้ Agency นี้ส่งคำขอถอนเงินได้
              </label>
              <p className="admin-muted">หมายเหตุ: การแก้ไขจะมีผลเฉพาะคำสั่งซื้อใหม่ ไม่กระทบ Snapshot คำสั่งซื้อเดิม</p>
              <button className="admin-btn-primary" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'บันทึกการตั้งค่า Agency'}</button>
            </form>
          </aside>
        </div>
      )}

      {/* Legacy Single-Order Payout Drawer */}
      {payoutOrder && (
        <div className="admin-drawer-backdrop" onClick={() => setPayoutOrder(null)}>
          <aside className="admin-drawer" onClick={e => e.stopPropagation()} aria-label="บันทึกการโอนเงินให้เอเจนซี่">
            <div className="admin-drawer-head">
              <div><h3>บันทึกการโอนเงินให้เอเจนซี่</h3><small className="admin-muted">{shortOrderRef(payoutOrder.id, payoutOrder.createdAt)}</small></div>
              <button type="button" className="admin-icon-btn" onClick={() => setPayoutOrder(null)}><Icon name="close" size={18} /></button>
            </div>
            <form
              className="admin-drawer-body admin-stack"
              onSubmit={async e => {
                e.preventDefault();
                if (busy) return;
                const f = new FormData(e.currentTarget);
                if (!window.confirm(`ยืนยันบันทึกการโอนเงิน ${money(payoutOrder.net)} ให้ออเดอร์ ${shortOrderRef(payoutOrder.id, payoutOrder.createdAt)}?`)) return;
                setBusy(true);
                try {
                  await mutate('admin.payout.record', {
                    orderId: payoutOrder.id,
                    transferRef: f.get('transferRef'),
                    transferredAt: f.get('transferredAt'),
                    note: f.get('note'),
                  });
                  setPayoutOrder(null);
                } finally { setBusy(false); }
              }}
            >
              <Field label="เลขอ้างอิงการโอนผ่านธนาคาร (Slip Ref)"><input name="transferRef" required maxLength={200} /></Field>
              <Field label="วันเวลาที่โอนเงิน"><input name="transferredAt" type="datetime-local" required defaultValue={new Date().toISOString().slice(0, 16)} /></Field>
              <Field label="หมายเหตุเพิ่มเติม (ถ้ามี)"><textarea name="note" rows={3} maxLength={1000} /></Field>
              <button className="admin-btn-primary" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'ยืนยันบันทึกการโอนและแจ้งเอเจนซี่'}</button>
            </form>
          </aside>
        </div>
      )}
    </div>
  );
}
