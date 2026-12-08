'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { AppState, Badge, Field, Icon, Mutate, date, money } from './ui';
import { daysUntil, isoToBangkokDay, shortOrderRef } from './admin-helpers';

export function AdminDisputes({
    state,
    mutate,
    initialStatus = 'all',
    initialTargetId = '',
}: {
    state: AppState;
    mutate: Mutate;
    initialStatus?: string;
    initialTargetId?: string;
}) {
    const [status, setStatus] = useState(initialStatus);
    const [priority, setPriority] = useState('all');
    const [selectedCaseId, setSelectedCaseId] = useState('');
    const [busy, setBusy] = useState(false);

    useEffect(() => { setStatus(initialStatus); }, [initialStatus]);
    useEffect(() => {
        if (initialTargetId) {
            const match = state.cases.find(c => c.orderId === initialTargetId || c.id === initialTargetId);
            if (match) setSelectedCaseId(match.id);
        }
    }, [initialTargetId, state.cases]);

    function casePriority(orderTotal: number, createdAt: string, caseStatus: string): 'urgent' | 'high' | 'normal' {
        if (caseStatus === 'resolved') return 'normal';
        const ageDays = -(daysUntil(isoToBangkokDay(createdAt)) ?? 0);
        if (ageDays >= 3 || orderTotal >= 1000000) return 'urgent';
        if (ageDays >= 1 || orderTotal >= 500000) return 'high';
        return 'normal';
    }

    const enriched = useMemo(() => {
        return state.cases.map(c => {
            const order = state.orders.find(o => o.id === c.orderId);
            const store = order ? state.stores.find(s => s.id === order.storeId) : undefined;
            const hotel = order ? state.hotels.find(h => h.id === order.snapshot.hotelId) : undefined;
            const p = casePriority(order?.total || 0, c.createdAt, c.status);
            return { c, order, store, hotel, priority: p };
        }).filter(row => {
            if (status !== 'all' && row.c.status !== status) return false;
            if (priority !== 'all' && row.priority !== priority) return false;
            return true;
        });
    }, [state.cases, state.orders, state.stores, state.hotels, status, priority]);

    const selected = enriched.find(x => x.c.id === selectedCaseId) || (selectedCaseId ? undefined : undefined);

    const priorityLabel: Record<string, string> = { urgent: 'เร่งด่วน', high: 'สูง', normal: 'ปกติ' };

    return (
        <div className="admin-stack">
            <div className="admin-page-head">
                <div>
                    <h1>ข้อร้องเรียนและปัญหา</h1>
                    <p>ตรวจสอบข้อพิพาทจากผู้ซื้อและเอเจนซี่ พร้อมระงับการจ่ายเงินให้ออเดอร์ที่มีเคสค้างตามนโยบาย</p>
                </div>
            </div>

            <div className="admin-toolbar">
                <div className="admin-filter-pills">
                    {[
                        ['all', `ทั้งหมด (${state.cases.length})`],
                        ['open', `รอตรวจสอบ (${state.cases.filter(c => c.status === 'open').length})`],
                        ['resolved', `ปิดเคสแล้ว (${state.cases.filter(c => c.status === 'resolved').length})`],
                    ].map(([k, label]) => (
                        <button key={k} type="button" className={`admin-pill ${status === k ? 'is-active' : ''}`} onClick={() => setStatus(k)}>
                            {label}
                        </button>
                    ))}
                </div>
                <select value={priority} onChange={e => setPriority(e.target.value)} aria-label="ระดับความสำคัญ">
                    <option value="all">ความสำคัญ: ทั้งหมด</option>
                    <option value="urgent">เร่งด่วน</option>
                    <option value="high">สูง</option>
                    <option value="normal">ปกติ</option>
                </select>
            </div>

            <div className="admin-card admin-table-card">
                <div className="admin-table-wrap">
                    <table className="admin-table">
                        <thead>
                            <tr>
                                <th>Case ID / Order</th>
                                <th>ระดับความสำคัญ</th>
                                <th>โรงแรม / เอเจนซี่</th>
                                <th>รายละเอียดปัญหา</th>
                                <th>สถานะ / Payout Hold</th>
                                <th>เปิดเมื่อ</th>
                                <th>จัดการ</th>
                            </tr>
                        </thead>
                        <tbody>
                            {enriched.map(({ c, order, store, hotel, priority: p }) => (
                                <tr key={c.id}>
                                    <td>
                                        <strong>#{c.id.slice(0, 12)}</strong>
                                        {order && <small className="admin-muted admin-block">{shortOrderRef(order.id, order.createdAt)} · {money(order.total)}</small>}
                                    </td>
                                    <td><span className={`admin-chip ${p === 'urgent' ? 'is-danger' : p === 'high' ? 'is-warn' : ''}`}>{priorityLabel[p]}</span></td>
                                    <td>
                                        <strong>{hotel?.name || '—'}</strong>
                                        <small className="admin-muted admin-block">{store?.name || '—'}</small>
                                    </td>
                                    <td className="admin-td-wrap">{c.reason}</td>
                                    <td>
                                        <Badge status={c.status} />
                                        {c.status === 'open' && <small className="admin-warn-text admin-block">ระงับจ่ายเงินร้าน</small>}
                                    </td>
                                    <td>{date(c.createdAt)}</td>
                                    <td>
                                        <button type="button" className="admin-btn-secondary" onClick={() => setSelectedCaseId(c.id)}>ตรวจสอบ</button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                {!enriched.length && <div className="admin-empty">ยังไม่มีข้อร้องเรียนตามเงื่อนไข</div>}
            </div>

            {selected && (
                <div className="admin-drawer-backdrop" onClick={() => setSelectedCaseId('')}>
                    <aside className="admin-drawer" onClick={e => e.stopPropagation()} aria-label="รายละเอียดข้อร้องเรียน">
                        <div className="admin-drawer-head">
                            <div>
                                <h3>เคส #{selected.c.id}</h3>
                                <small className="admin-muted">เปิดเมื่อ {date(selected.c.createdAt)}</small>
                            </div>
                            <button type="button" className="admin-icon-btn" onClick={() => setSelectedCaseId('')}><Icon name="close" size={18} /></button>
                        </div>
                        <div className="admin-drawer-body admin-stack">
                            <div className="admin-row-between">
                                <Badge status={selected.c.status} />
                                {selected.order && <Link href={'/orders/' + selected.order.id} className="admin-link-btn">ดูคำสั่งซื้อ {shortOrderRef(selected.order.id)} &nearr;</Link>}
                            </div>
                            <div className="admin-info-box">
                                <p><b>โรงแรม:</b> {selected.hotel?.name || '—'} ({selected.order?.snapshot.room || '—'})</p>
                                <p><b>เอเจนซี่:</b> {selected.store?.name || '—'}</p>
                                <p><b>ยอดเงินในคำสั่งซื้อ:</b> {selected.order ? money(selected.order.total) : '—'}</p>
                                <p><b>สาเหตุที่แจ้ง:</b> {selected.c.reason}</p>
                            </div>
                            {selected.c.status === 'open' ? (
                                <form className="admin-subpanel admin-stack" onSubmit={async e => {
                                    e.preventDefault();
                                    if (busy) return;
                                    const f = new FormData(e.currentTarget);
                                    const res = String(f.get('resolution') || '');
                                    if (!window.confirm(res === 'refund' ? 'ยืนยันปิดเคสและอนุมัติคืนเงินเต็มจำนวน?' : 'ยืนยันปิดเคสและให้ผู้ขายส่งมอบวอยเชอร์ใหม่?')) return;
                                    setBusy(true);
                                    try {
                                        await mutate('case.resolve', { caseId: selected.c.id, resolution: res, reason: f.get('reason') });
                                        setSelectedCaseId('');
                                    } finally { setBusy(false); }
                                }}>
                                    <h4>บันทึกผลการพิจารณาและปิดเคส</h4>
                                    <Field label="แนวทางแก้ไข">
                                        <select name="resolution">
                                            <option value="resend">ให้เอเจนซี่ส่งมอบวอยเชอร์ใหม่และรอผู้ซื้อตรวจสอบ</option>
                                            <option value="refund">อนุมัติคืนเงินผู้ซื้อ (กักวอยเชอร์เดิม)</option>
                                        </select>
                                    </Field>
                                    <Field label="เหตุผลและผลการตรวจหลักฐาน">
                                        <textarea name="reason" required minLength={5} maxLength={2000} rows={3} />
                                    </Field>
                                    <button className="admin-btn-primary" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'ยืนยันการแก้ไขเคส'}</button>
                                </form>
                            ) : (
                                <div className="admin-subpanel">
                                    <h4>ผลการปิดเคส</h4>
                                    <p><b>คำตัดสิน:</b> {selected.c.resolution === 'refund' ? 'คืนเงินแล้ว' : 'ให้ผู้ขายส่งใหม่'}</p>
                                    <p><b>บันทึกผู้ดูแล:</b> {selected.c.adminReason || selected.c.resolutionReason || '—'}</p>
                                </div>
                            )}
                        </div>
                    </aside>
                </div>
            )}
        </div>
    );
}
