'use client';
import { useEffect, useMemo, useState } from 'react';
import { AppState, Badge, Field, Icon, Mutate, Store, money, safeExternal, storeTypeText } from './ui';

export function AdminAgencies({
    state,
    mutate,
    initialStatus = 'all',
    initialTargetId,
}: {
    state: AppState;
    mutate: Mutate;
    initialStatus?: string;
    initialTargetId?: string;
}) {
    const [statusFilter, setStatusFilter] = useState(initialStatus);
    const [search, setSearch] = useState('');
    const [selectedId, setSelectedId] = useState(initialTargetId || '');
    const [busy, setBusy] = useState(false);

    useEffect(() => { setStatusFilter(initialStatus); }, [initialStatus]);
    useEffect(() => { if (initialTargetId) setSelectedId(initialTargetId); }, [initialTargetId]);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        return state.stores.filter(s => {
            if (statusFilter === 'pending' && s.status === 'approved') return false;
            if (statusFilter !== 'all' && statusFilter !== 'pending' && s.status !== statusFilter) return false;
            if (q && ![s.name, s.coordinator, s.reviewOwner, s.id].join(' ').toLowerCase().includes(q)) return false;
            return true;
        });
    }, [state.stores, statusFilter, search]);

    const selected: Store | undefined = state.stores.find(s => s.id === selectedId);
    const agencyMetrics = useMemo(() => {
        if (!selected) return null;
        const offers = state.offers.filter(o => o.storeId === selected.id);
        const orders = state.orders.filter(o => o.storeId === selected.id);
        const valid = orders.filter(o => !['reserved', 'cancelled', 'expired', 'refunded'].includes(o.status));
        const sales = valid.reduce((sum, o) => sum + o.total, 0);
        const net = orders.filter(o => o.status === 'received').reduce((sum, o) => sum + o.net, 0);
        const stockReady = offers.filter(o => o.status === 'approved').reduce((sum, o) => sum + Math.max(0, o.available), 0);
        const disputes = state.cases.filter(c => orders.some(o => o.id === c.orderId));
        return { offers, orders, sales, net, stockReady, disputes };
    }, [selected, state.offers, state.orders, state.cases]);

    return (
        <div className="admin-stack">
            <div className="admin-page-head">
                <div>
                    <h1>จัดการเอเจนซี่พาร์ตเนอร์</h1>
                    <p>ตรวจสอบตัวตน เอกสาร แหล่งที่มาวอยเชอร์ ยอดขาย รายได้ และอนุมัติ/ระงับบัญชีเอเจนซี่ (รองรับหลายเอเจนซี่)</p>
                </div>
            </div>

            <div className="admin-filter-pills">
                {[
                    ['all', 'ทั้งหมด'],
                    ['pending', 'รอตรวจ / ขอแก้ไข'],
                    ['approved', 'เปิดใช้งาน'],
                    ['paused', 'ระงับ'],
                ].map(([key, label]) => {
                    const count = key === 'all'
                        ? state.stores.length
                        : key === 'pending'
                            ? state.stores.filter(s => ['pending', 'changes'].includes(s.status)).length
                            : state.stores.filter(s => s.status === key).length;
                    return (
                        <button key={key} type="button" className={`admin-pill ${statusFilter === key ? 'is-active' : ''}`} onClick={() => setStatusFilter(key)}>
                            {label} ({count})
                        </button>
                    );
                })}
            </div>

            <div className="admin-toolbar">
                <div className="admin-search-box">
                    <Icon name="search" size={16} />
                    <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="ค้นหาชื่อเอเจนซี่ ผู้ประสานงาน..." />
                </div>
            </div>

            <div className="admin-card admin-table-card">
                <div className="admin-table-wrap">
                    <table className="admin-table">
                        <thead>
                            <tr>
                                <th>ชื่อเอเจนซี่</th>
                                <th>ประเภท</th>
                                <th>ผู้ประสานงาน / แหล่งที่มา</th>
                                <th>รายการวอยเชอร์</th>
                                <th>ยอดขายสะสม</th>
                                <th>สถานะ</th>
                                <th>จัดการ</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filtered.map(s => {
                                const offers = state.offers.filter(o => o.storeId === s.id);
                                const orders = state.orders.filter(o => o.storeId === s.id && !['reserved', 'cancelled', 'expired', 'refunded'].includes(o.status));
                                return (
                                    <tr key={s.id}>
                                        <td><strong>{s.name}</strong><small className="admin-muted admin-block">{s.id}</small></td>
                                        <td>{storeTypeText(s.type)}</td>
                                        <td>
                                            <span>{s.coordinator || '—'}</span>
                                            <small className="admin-muted admin-block">{s.source || '—'}</small>
                                        </td>
                                        <td>{offers.length} รายการ</td>
                                        <td><strong>{money(orders.reduce((sum, o) => sum + o.total, 0))}</strong></td>
                                        <td><Badge status={s.status} /></td>
                                        <td>
                                            <button type="button" className="admin-btn-secondary" onClick={() => setSelectedId(s.id)}>
                                                ตรวจสอบ / จัดการ
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                {!filtered.length && <div className="admin-empty">ไม่พบเอเจนซี่ตามเงื่อนไข</div>}
            </div>

            {selected && agencyMetrics && (
                <div className="admin-drawer-backdrop" onClick={() => setSelectedId('')}>
                    <aside className="admin-drawer" onClick={e => e.stopPropagation()} aria-label="รายละเอียดเอเจนซี่">
                        <div className="admin-drawer-head">
                            <div>
                                <h3>{selected.name}</h3>
                                <small className="admin-muted">{storeTypeText(selected.type)} · {selected.id}</small>
                            </div>
                            <button type="button" className="admin-icon-btn" onClick={() => setSelectedId('')}><Icon name="close" size={18} /></button>
                        </div>

                        <div className="admin-drawer-body admin-stack">
                            <div className="admin-row-between"><Badge status={selected.status} /><span>เจ้าของบัญชี: {selected.ownerId}</span></div>

                            <div className="admin-kpi-grid-2">
                                <div className="admin-stat-box"><small>ยอดขายรวม</small><strong>{money(agencyMetrics.sales)}</strong></div>
                                <div className="admin-stat-box"><small>ยอดสุทธิรับแล้ว</small><strong>{money(agencyMetrics.net)}</strong></div>
                                <div className="admin-stat-box"><small>สต็อกพร้อมขาย</small><strong>{agencyMetrics.stockReady} ใบ</strong></div>
                                <div className="admin-stat-box"><small>คำสั่งซื้อ / เคส</small><strong>{agencyMetrics.orders.length} / {agencyMetrics.disputes.length}</strong></div>
                            </div>

                            <section className="admin-subpanel admin-stack">
                                <h4>ข้อมูลยืนยันตัวตนและเอกสาร</h4>
                                <p><b>ผู้ประสานงาน:</b> {selected.coordinator || '—'}</p>
                                <p><b>เจ้าของรีวิว:</b> {selected.reviewOwner || '—'}</p>
                                <p><b>ที่มาวอยเชอร์:</b> {selected.source || '—'}</p>
                                <p><b>แนะนำร้าน:</b> {selected.bio || '—'}</p>
                                {safeExternal(selected.reviewUrl) && (
                                    <a href={safeExternal(selected.reviewUrl)} target="_blank" rel="noreferrer" className="admin-link-btn">
                                        เปิดช่องทาง / เอกสารอ้างอิง &nearr;
                                    </a>
                                )}
                                <p className="admin-muted">อัตราค่าธรรมเนียมเป็นไปตามเงื่อนไขระบบ ({(state.settings.feeBps || 0) / 100}% ของกำไรต่อใบ) และการเปลี่ยนบัญชีรับเงินต้องตรวจสอบใหม่ทุกครั้ง</p>
                            </section>

                            <form className="admin-subpanel admin-stack" onSubmit={async e => {
                                e.preventDefault();
                                if (busy) return;
                                const f = new FormData(e.currentTarget);
                                const nextStatus = String(f.get('status') || '');
                                const reason = String(f.get('reason') || '');
                                if (nextStatus === 'paused' && !window.confirm(`ยืนยันการระงับเอเจนซี่ "${selected.name}" ชั่วคราวหรือไม่?`)) return;
                                setBusy(true);
                                try {
                                    await mutate('store.review', { storeId: selected.id, status: nextStatus, reason });
                                } finally { setBusy(false); }
                            }}>
                                <h4>พิจารณาอนุมัติ / ระงับเอเจนซี่</h4>
                                <Field label="คำสั่ง">
                                    <select name="status" defaultValue={selected.status === 'approved' ? 'paused' : 'approved'}>
                                        <option value="approved">อนุมัติ / เปิดใช้งานอีกครั้ง</option>
                                        <option value="changes">ขอข้อมูลเพิ่มเติม / ส่งกลับแก้ไข</option>
                                        <option value="paused">ระงับบัญชีเอเจนซี่</option>
                                    </select>
                                </Field>
                                <Field label="เหตุผลและผลการตรวจเอกสาร">
                                    <textarea name="reason" rows={3} required maxLength={1000} placeholder="บันทึกผลการตรวจสอบเอกสาร ตัวตน หรือเหตุผลประกอบการตัดสินใจ" />
                                </Field>
                                <button className="admin-btn-primary" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'บันทึกผลการพิจารณา'}</button>
                            </form>
                        </div>
                    </aside>
                </div>
            )}
        </div>
    );
}
