'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { AppState, Badge, Icon, date, money } from './ui';
import { maskEmail, maskPhone, paginate, shortOrderRef } from './admin-helpers';

export function AdminBuyers({ state }: { state: AppState }) {
    const [search, setSearch] = useState('');
    const [revealPii, setRevealPii] = useState(false);
    const [page, setPage] = useState(1);
    const [selectedUserId, setSelectedUserId] = useState('');

    const buyers = useMemo(() => {
        const users = (state.admin?.users || []).filter(u => u.role === 'buyer');
        const q = search.trim().toLowerCase();
        return users
            .map(u => {
                const orders = state.orders.filter(o => o.buyerId === u.id);
                const valid = orders.filter(o => !['reserved', 'cancelled', 'expired', 'refunded'].includes(o.status));
                const totalSpend = valid.reduce((sum, o) => sum + o.total, 0);
                const refunds = orders.filter(o => o.status === 'refunded').length;
                const disputes = state.cases.filter(c => orders.some(o => o.id === c.orderId)).length;
                const cancelled = orders.filter(o => o.status === 'cancelled').length;
                const anomaly = (refunds + disputes >= 2) || (orders.length >= 3 && cancelled / orders.length >= 0.5);
                return { user: u, orders, totalSpend, refunds, disputes, anomaly };
            })
            .filter(row => {
                if (!q) return true;
                return [row.user.name, row.user.email, row.user.id, row.user.phone].join(' ').toLowerCase().includes(q);
            });
    }, [state.admin?.users, state.orders, state.cases, search]);

    const paged = useMemo(() => paginate(buyers, page, 15), [buyers, page]);
    const selected = buyers.find(b => b.user.id === selectedUserId);

    return (
        <div className="admin-stack">
            <div className="admin-page-head">
                <div>
                    <h1>จัดการผู้ซื้อ</h1>
                    <p>รายชื่อบัญชีผู้ซื้อ ประวัติคำสั่งซื้อ ยอดซื้อสะสม และการตรวจจับพฤติกรรมผิดปกติ (ผู้ซื้อทั่วไปซื้อได้โดยไม่ต้องรออนุมัติ)</p>
                </div>
                <button type="button" className="admin-btn-secondary" onClick={() => setRevealPii(v => !v)}>
                    <Icon name="eye" size={15} /> {revealPii ? 'ซ่อนข้อมูลส่วนบุคคล (Mask)' : 'แสดงข้อมูลติดต่อเต็ม'}
                </button>
            </div>

            <div className="admin-toolbar">
                <div className="admin-search-box">
                    <Icon name="search" size={16} />
                    <input type="search" value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} placeholder="ค้นหาชื่อ อีเมล รหัสผู้ซื้อ..." />
                </div>
            </div>

            <div className="admin-card admin-table-card">
                <div className="admin-table-wrap">
                    <table className="admin-table">
                        <thead>
                            <tr>
                                <th>ผู้ซื้อ</th>
                                <th>อีเมล / โทรศัพท์</th>
                                <th>คำสั่งซื้อ</th>
                                <th>ยอดซื้อสะสม</th>
                                <th>คืนเงิน / ข้อร้องเรียน</th>
                                <th>พฤติกรรม</th>
                                <th>รายละเอียด</th>
                            </tr>
                        </thead>
                        <tbody>
                            {paged.items.map(row => (
                                <tr key={row.user.id}>
                                    <td><strong>{row.user.name}</strong><small className="admin-muted admin-block">{row.user.id}</small></td>
                                    <td>
                                        <span>{revealPii ? row.user.email : maskEmail(row.user.email)}</span>
                                        <small className="admin-muted admin-block">{revealPii ? (row.user.phone || '—') : maskPhone(row.user.phone)}</small>
                                    </td>
                                    <td>{row.orders.length} รายการ</td>
                                    <td><strong>{money(row.totalSpend)}</strong></td>
                                    <td>{row.refunds} คืนเงิน / {row.disputes} เคส</td>
                                    <td>{row.anomaly ? <span className="admin-chip is-warn">ควรตรวจสอบ</span> : <span className="admin-chip is-ok">ปกติ</span>}</td>
                                    <td>
                                        <button type="button" className="admin-btn-secondary" onClick={() => setSelectedUserId(row.user.id)}>ดูประวัติ</button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                {!paged.items.length && <div className="admin-empty">ไม่พบข้อมูลผู้ซื้อ</div>}
                {paged.totalPages > 1 && (
                    <div className="admin-pagination">
                        <button type="button" disabled={paged.currentPage <= 1} onClick={() => setPage(p => p - 1)}>ก่อนหน้า</button>
                        <span>หน้า {paged.currentPage} / {paged.totalPages}</span>
                        <button type="button" disabled={paged.currentPage >= paged.totalPages} onClick={() => setPage(p => p + 1)}>ถัดไป</button>
                    </div>
                )}
            </div>

            {selected && (
                <div className="admin-drawer-backdrop" onClick={() => setSelectedUserId('')}>
                    <aside className="admin-drawer" onClick={e => e.stopPropagation()} aria-label="ประวัติผู้ซื้อ">
                        <div className="admin-drawer-head">
                            <div>
                                <h3>{selected.user.name}</h3>
                                <small className="admin-muted">{revealPii ? selected.user.email : maskEmail(selected.user.email)}</small>
                            </div>
                            <button type="button" className="admin-icon-btn" onClick={() => setSelectedUserId('')}><Icon name="close" size={18} /></button>
                        </div>
                        <div className="admin-drawer-body admin-stack">
                            <div className="admin-kpi-grid-2">
                                <div className="admin-stat-box"><small>ยอดซื้อสะสม</small><strong>{money(selected.totalSpend)}</strong></div>
                                <div className="admin-stat-box"><small>จำนวนคำสั่งซื้อ</small><strong>{selected.orders.length} รายการ</strong></div>
                            </div>
                            <div className="admin-subpanel">
                                <h4>ข้อมูลบัญชี</h4>
                                <p><b>โทรศัพท์:</b> {revealPii ? (selected.user.phone || '—') : maskPhone(selected.user.phone)}</p>
                                <p><b>สมัครเมื่อ:</b> {date(selected.user.created_at)}</p>
                                <p><b>สถานะ:</b> บัญชีผู้ซื้อใช้งานได้ปกติ</p>
                            </div>
                            <div className="admin-subpanel admin-stack">
                                <h4>ประวัติคำสั่งซื้อล่าสุด</h4>
                                {selected.orders.map(o => (
                                    <div key={o.id} className="admin-row-between">
                                        <div>
                                            <Link href={'/orders/' + o.id} className="admin-link-btn">{shortOrderRef(o.id, o.createdAt)}</Link>
                                            <small className="admin-muted admin-block">{o.snapshot.room} · {date(o.createdAt)}</small>
                                        </div>
                                        <div style={{ textAlign: 'right' }}>
                                            <strong>{money(o.total)}</strong>
                                            <div style={{ marginTop: 4 }}><Badge status={o.status} /></div>
                                        </div>
                                    </div>
                                ))}
                                {!selected.orders.length && <p className="admin-muted">ยังไม่มีประวัติคำสั่งซื้อ</p>}
                            </div>
                        </div>
                    </aside>
                </div>
            )}
        </div>
    );
}
