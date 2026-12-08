'use client';
import { useMemo, useState } from 'react';
import { AppState, Icon, date } from './ui';
import { paginate } from './admin-helpers';

export function AdminAudit({ state }: { state: AppState }) {
    const [search, setSearch] = useState('');
    const [actionFilter, setActionFilter] = useState('all');
    const [page, setPage] = useState(1);

    const logs = state.admin?.audit || [];
    const actions = useMemo(() => Array.from(new Set(logs.map(l => String(l.action || '')))).filter(Boolean).sort(), [logs]);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        return logs.filter(entry => {
            if (actionFilter !== 'all' && String(entry.action) !== actionFilter) return false;
            if (q) {
                const actor = state.admin?.users?.find(u => u.id === entry.actorId);
                const hay = [
                    entry.actorId,
                    actor?.name,
                    actor?.email,
                    entry.action,
                    entry.targetId,
                    entry.reason,
                    JSON.stringify(entry.data || {}),
                ].join(' ').toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
    }, [logs, state.admin?.users, actionFilter, search]);

    const paged = useMemo(() => paginate(filtered, page, 20), [filtered, page]);

    return (
        <div className="admin-stack">
            <div className="admin-page-head">
                <div>
                    <h1>ประวัติการดำเนินการ (Audit Log)</h1>
                    <p>บันทึกการตรวจสอบ อนุมัติ การชำระเงิน คืนเงิน โอนเงิน ค่าธรรมเนียม และระงับบัญชีแบบอ่านอย่างเดียว (ห้ามแก้ไขหรือลบ)</p>
                </div>
            </div>

            <div className="admin-toolbar">
                <div className="admin-search-box">
                    <Icon name="search" size={16} />
                    <input type="search" value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} placeholder="ค้นหาผู้ดำเนินการ, Reference ID, เหตุผล..." />
                </div>
                <select value={actionFilter} onChange={e => { setActionFilter(e.target.value); setPage(1); }} aria-label="กรอง Action">
                    <option value="all">ทุกการดำเนินการ ({logs.length})</option>
                    {actions.map(a => <option key={a} value={a}>{a}</option>)}
                </select>
            </div>

            <section className="admin-card admin-table-card">
                <div className="admin-table-wrap">
                    <table className="admin-table">
                        <thead>
                            <tr>
                                <th>วันเวลา</th>
                                <th>ผู้ดำเนินการ (Actor)</th>
                                <th>Action</th>
                                <th>Reference ID</th>
                                <th>เหตุผล</th>
                                <th>ข้อมูล Before / After</th>
                            </tr>
                        </thead>
                        <tbody>
                            {paged.items.map((entry, idx) => {
                                const actor = state.admin?.users?.find(u => u.id === entry.actorId);
                                const createdAt = String(entry.createdAt || '');
                                return (
                                    <tr key={String(entry.id || idx)}>
                                        <td>{date(createdAt)}<small className="admin-muted admin-block">{createdAt ? new Date(createdAt).toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok' }) : ''}</small></td>
                                        <td><strong>{actor?.name || String(entry.actorId || '—')}</strong><small className="admin-muted admin-block">{actor?.role || ''}</small></td>
                                        <td><code>{String(entry.action || '—')}</code></td>
                                        <td><code>{String(entry.targetId || '—')}</code></td>
                                        <td className="admin-td-wrap">{String(entry.reason || '—')}</td>
                                        <td className="admin-td-wrap"><code>{entry.data ? JSON.stringify(entry.data) : '—'}</code></td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                {!paged.items.length && <div className="admin-empty">ไม่พบประวัติการดำเนินการตามเงื่อนไข</div>}
                {paged.totalPages > 1 && (
                    <div className="admin-pagination">
                        <button type="button" disabled={paged.currentPage <= 1} onClick={() => setPage(p => p - 1)}>ก่อนหน้า</button>
                        <span>หน้า {paged.currentPage} / {paged.totalPages}</span>
                        <button type="button" disabled={paged.currentPage >= paged.totalPages} onClick={() => setPage(p => p + 1)}>ถัดไป</button>
                    </div>
                )}
            </section>
        </div>
    );
}
