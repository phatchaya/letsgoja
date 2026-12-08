'use client';
import { useEffect, useMemo, useState } from 'react';
import { AppState, Badge, Field, Icon, Mutate, Order, date, money } from './ui';
import { isDemoOrder, orderCostTotal, paginate, shortOrderRef } from './admin-helpers';

type FinanceTab = 'overview' | 'received' | 'payable' | 'paid' | 'refunds' | 'fees';

export function AdminFinance({
    state,
    mutate,
    initialStatus = 'overview',
}: {
    state: AppState;
    mutate: Mutate;
    initialStatus?: string;
}) {
    const [tab, setTab] = useState<FinanceTab>(
        (['overview', 'received', 'payable', 'paid', 'refunds', 'fees'].includes(initialStatus) ? initialStatus : 'overview') as FinanceTab
    );
    const [txFilter, setTxFilter] = useState<'all' | 'real' | 'demo'>('all');
    const [payoutOrder, setPayoutOrder] = useState<Order | null>(null);
    const [page, setPage] = useState(1);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (['overview', 'received', 'payable', 'paid', 'refunds', 'fees'].includes(initialStatus)) {
            setTab(initialStatus as FinanceTab);
        }
    }, [initialStatus]);

    const recordedMap = useMemo(() => {
        const map = new Map<string, { transferRef: string; transferredAt: string; createdAt: string; reason: string }>();
        for (const a of state.admin?.audit || []) {
            if (a.action === 'admin.payout.record' && typeof a.targetId === 'string') {
                const d = (a.data || {}) as Record<string, unknown>;
                map.set(a.targetId, {
                    transferRef: String(d.transferRef || a.reason || '—'),
                    transferredAt: String(d.transferredAt || a.createdAt || ''),
                    createdAt: String(a.createdAt || ''),
                    reason: String(a.reason || ''),
                });
            }
        }
        return map;
    }, [state.admin?.audit]);

    const openDisputeOrderIds = useMemo(
        () => new Set(state.cases.filter(c => c.status === 'open').map(c => c.orderId)),
        [state.cases]
    );

    const scopedOrders = useMemo(() => {
        return state.orders.filter(o => {
            const demo = isDemoOrder(o, state.stores);
            if (txFilter === 'real' && demo) return false;
            if (txFilter === 'demo' && !demo) return false;
            return true;
        });
    }, [state.orders, state.stores, txFilter]);

    const summary = useMemo(() => {
        const paidOrders = scopedOrders.filter(o => Boolean(o.paidAt) && !['cancelled', 'expired'].includes(o.status));
        const gross = paidOrders.filter(o => o.status !== 'refunded').reduce((s, o) => s + o.total, 0);
        const cashReceived = paidOrders.reduce((s, o) => s + o.total, 0);
        const held = scopedOrders.filter(o => ['paid', 'sent', 'disputed'].includes(o.status)).reduce((s, o) => s + o.total, 0);
        const receivedOrders = scopedOrders.filter(o => o.status === 'received');
        const fees = receivedOrders.reduce((s, o) => s + o.fee, 0);
        const payableOrders = receivedOrders.filter(o => !recordedMap.has(o.id) && !openDisputeOrderIds.has(o.id));
        const paidOutOrders = receivedOrders.filter(o => recordedMap.has(o.id));
        const payableAmount = payableOrders.reduce((s, o) => s + o.net, 0);
        const paidOutAmount = paidOutOrders.reduce((s, o) => s + o.net, 0);
        const refundedOrders = scopedOrders.filter(o => o.status === 'refunded');
        const refundedAmount = refundedOrders.reduce((s, o) => s + o.total, 0);
        return { gross, cashReceived, held, fees, payableOrders, paidOutOrders, payableAmount, paidOutAmount, refundedOrders, refundedAmount, receivedOrders };
    }, [scopedOrders, recordedMap, openDisputeOrderIds]);

    const rows = useMemo(() => {
        if (tab === 'received') return scopedOrders.filter(o => Boolean(o.paidAt));
        if (tab === 'payable') return summary.payableOrders;
        if (tab === 'paid') return summary.paidOutOrders;
        if (tab === 'refunds') return summary.refundedOrders;
        if (tab === 'fees') return summary.receivedOrders;
        return scopedOrders.filter(o => !['reserved', 'cancelled', 'expired'].includes(o.status));
    }, [tab, scopedOrders, summary]);

    const paged = useMemo(() => paginate(rows, page, 15), [rows, page]);

    return (
        <div className="admin-stack">
            <div className="admin-page-head">
                <div>
                    <h1>การเงินและค่าธรรมเนียม</h1>
                    <p>ติดตามยอดขาย ค่าธรรมเนียมจากกำไร การพักเงิน การโอนจ่ายให้เอเจนซี่ และการคืนเงิน</p>
                </div>
                <div className="admin-filter-pills">
                    {[
                        ['all', 'ทั้งหมด'],
                        ['real', 'เงินโอนจริง (Bank Transfer)'],
                        ['demo', 'ทดสอบ / Demo'],
                    ].map(([k, label]) => (
                        <button key={k} type="button" className={`admin-pill ${txFilter === k ? 'is-active' : ''}`} onClick={() => { setTxFilter(k as typeof txFilter); setPage(1); }}>
                            {label}
                        </button>
                    ))}
                </div>
            </div>

            <div className="admin-kpi-grid-4">
                <div className="admin-kpi-card"><span className="admin-kpi-icon is-blue"><Icon name="trendingUp" size={18} /></span><div><small>Gross Sales</small><strong>{money(summary.gross)}</strong></div></div>
                <div className="admin-kpi-card"><span className="admin-kpi-icon is-green"><Icon name="wallet" size={18} /></span><div><small>เงินรับจริงเข้าระบบ</small><strong>{money(summary.cashReceived)}</strong></div></div>
                <div className="admin-kpi-card"><span className="admin-kpi-icon is-navy"><Icon name="shield" size={18} /></span><div><small>เงินที่พักอยู่ในระบบ</small><strong>{money(summary.held)}</strong></div></div>
                <div className="admin-kpi-card"><span className="admin-kpi-icon is-green"><Icon name="chart" size={18} /></span><div><small>รายได้ค่าธรรมเนียม LetsGoJa</small><strong>{money(summary.fees)}</strong></div></div>
                <div className="admin-kpi-card"><span className="admin-kpi-icon is-orange"><Icon name="creditCard" size={18} /></span><div><small>ยอดสุทธิรอจ่ายเอเจนซี่</small><strong>{money(summary.payableAmount)}</strong></div></div>
                <div className="admin-kpi-card"><span className="admin-kpi-icon is-blue"><Icon name="checkCircle" size={18} /></span><div><small>ยอดโอนแล้ว</small><strong>{money(summary.paidOutAmount)}</strong></div></div>
                <div className="admin-kpi-card"><span className="admin-kpi-icon is-red"><Icon name="xCircle" size={18} /></span><div><small>ยอดคืนเงิน</small><strong>{money(summary.refundedAmount)}</strong></div></div>
            </div>

            <div className="admin-filter-pills">
                {[
                    ['overview', 'ภาพรวม'],
                    ['received', 'เงินรับ'],
                    ['payable', `เงินรอจ่าย (${summary.payableOrders.length})`],
                    ['paid', `จ่ายแล้ว (${summary.paidOutOrders.length})`],
                    ['refunds', `คืนเงิน (${summary.refundedOrders.length})`],
                    ['fees', 'ค่าธรรมเนียม'],
                ].map(([key, label]) => (
                    <button key={key} type="button" className={`admin-pill ${tab === key ? 'is-active' : ''}`} onClick={() => { setTab(key as FinanceTab); setPage(1); }}>
                        {label}
                    </button>
                ))}
            </div>

            <section className="admin-card admin-table-card">
                <div className="admin-table-wrap">
                    <table className="admin-table">
                        <thead>
                            <tr>
                                <th>Order ID</th>
                                <th>ประเภทธุรกรรม</th>
                                <th>เอเจนซี่</th>
                                <th>ยอดขาย / ต้นทุน</th>
                                <th>ค่าธรรมเนียม (กำไร &times; อัตรา)</th>
                                <th>ยอดสุทธิเอเจนซี่</th>
                                <th>สถานะจ่ายเงิน</th>
                                <th>จัดการ</th>
                            </tr>
                        </thead>
                        <tbody>
                            {paged.items.map(o => {
                                const st = state.stores.find(s => s.id === o.storeId);
                                const cost = orderCostTotal(o);
                                const payoutRec = recordedMap.get(o.id);
                                const hasDispute = openDisputeOrderIds.has(o.id) || o.status === 'disputed';
                                const demo = isDemoOrder(o, state.stores);
                                return (
                                    <tr key={o.id}>
                                        <td><strong>{shortOrderRef(o.id, o.createdAt)}</strong><small className="admin-muted admin-block">{date(o.createdAt)}</small></td>
                                        <td><span className={`admin-chip ${demo ? 'is-warn' : 'is-ok'}`}>{demo ? 'ทดสอบ / Demo' : 'โอนจริง'}</span></td>
                                        <td>{st?.name || o.storeId}</td>
                                        <td>
                                            <strong>{money(o.total)}</strong>
                                            <small className="admin-muted admin-block">ทุนรวม {cost ? money(cost) : '—'}</small>
                                        </td>
                                        <td>
                                            <strong>{money(o.fee)}</strong>
                                            <small className="admin-muted admin-block">อัตรา {(o.feeBps || 0) / 100}%</small>
                                        </td>
                                        <td><strong>{money(o.net)}</strong></td>
                                        <td>
                                            {payoutRec ? (
                                                <span className="admin-ok-text">โอนแล้ว · {payoutRec.transferRef}</span>
                                            ) : hasDispute ? (
                                                <span className="admin-chip is-warn">ระงับ (มีเคสค้าง)</span>
                                            ) : o.status === 'received' ? (
                                                <Badge status="paid" />
                                            ) : (
                                                <Badge status={o.status} />
                                            )}
                                        </td>
                                        <td>
                                            {o.status === 'received' && !payoutRec && !hasDispute ? (
                                                <button type="button" className="admin-btn-primary" onClick={() => setPayoutOrder(o)}>
                                                    บันทึกการโอน
                                                </button>
                                            ) : payoutRec ? (
                                                <small className="admin-muted">{date(payoutRec.transferredAt)}</small>
                                            ) : '—'}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                {!paged.items.length && <div className="admin-empty">ไม่มีรายการธุรกรรมในแท็บนี้</div>}
                {paged.totalPages > 1 && (
                    <div className="admin-pagination">
                        <button type="button" disabled={paged.currentPage <= 1} onClick={() => setPage(p => p - 1)}>ก่อนหน้า</button>
                        <span>หน้า {paged.currentPage} / {paged.totalPages}</span>
                        <button type="button" disabled={paged.currentPage >= paged.totalPages} onClick={() => setPage(p => p + 1)}>ถัดไป</button>
                    </div>
                )}
            </section>

            {payoutOrder && (
                <div className="admin-drawer-backdrop" onClick={() => setPayoutOrder(null)}>
                    <aside className="admin-drawer" onClick={e => e.stopPropagation()} aria-label="บันทึกการโอนเงินให้เอเจนซี่">
                        <div className="admin-drawer-head">
                            <div>
                                <h3>บันทึกการโอนเงินให้เอเจนซี่</h3>
                                <small className="admin-muted">{shortOrderRef(payoutOrder.id, payoutOrder.createdAt)}</small>
                            </div>
                            <button type="button" className="admin-icon-btn" onClick={() => setPayoutOrder(null)}><Icon name="close" size={18} /></button>
                        </div>
                        <form className="admin-drawer-body admin-stack" onSubmit={async e => {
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
                        }}>
                            <div className="admin-info-box">
                                <p><b>เอเจนซี่ผู้รับ:</b> {state.stores.find(s => s.id === payoutOrder.storeId)?.name || payoutOrder.storeId}</p>
                                <p><b>ยอดสุทธิที่ต้องโอน:</b> <strong>{money(payoutOrder.net)}</strong></p>
                                <p><b>ตรวจสิทธิ์:</b> ผู้ซื้อยืนยันรับแล้ว และไม่มีข้อพิพาทค้างอยู่</p>
                            </div>
                            <Field label="เลขอ้างอิงการโอนผ่านธนาคาร (Slip Ref)"><input name="transferRef" required maxLength={200} placeholder="เช่น KBNK-20261208-001" /></Field>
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
