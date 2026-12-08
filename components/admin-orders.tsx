'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { AppState, Badge, Field, Icon, Mutate, Order, date, money } from './ui';
import { FilePreviewModal } from './file-preview';
import { adminOrderStatusLabel, paginate, shortOrderRef } from './admin-helpers';

const STATUS_FILTERS: [string, string][] = [
    ['all', 'ทั้งหมด'],
    ['reserved', 'รอชำระ'],
    ['payment_review', 'รอตรวจสอบ'],
    ['paid', 'รอผู้ขายจัดส่ง'],
    ['sent', 'ส่งแล้ว / รอยืนยันรับ'],
    ['received', 'สำเร็จ'],
    ['cancelled', 'ยกเลิก'],
    ['refunded', 'คืนเงิน'],
    ['disputed', 'มีข้อร้องเรียน'],
];

export function AdminOrders({
    state,
    mutate,
    initialStatus = 'all',
    initialSearch = '',
    initialTargetId = '',
    onOpenCase,
}: {
    state: AppState;
    mutate: Mutate;
    initialStatus?: string;
    initialSearch?: string;
    initialTargetId?: string;
    onOpenCase?: (orderId: string) => void;
}) {
    const [status, setStatus] = useState(initialStatus);
    const [search, setSearch] = useState(initialSearch);
    const [agencyFilter, setAgencyFilter] = useState('all');
    const [page, setPage] = useState(1);
    const [selectedId, setSelectedId] = useState(initialTargetId);
    const [busy, setBusy] = useState(false);
    const [caseReason, setCaseReason] = useState('');
    const [showCaseForm, setShowCaseForm] = useState(false);
    const [copiedId, setCopiedId] = useState('');
    const [preview, setPreview] = useState<{ src: string; title: string; subtitle?: string } | null>(null);

    useEffect(() => { setStatus(initialStatus); setPage(1); }, [initialStatus]);
    useEffect(() => { if (initialSearch) { setSearch(initialSearch); setPage(1); } }, [initialSearch]);
    useEffect(() => { if (initialTargetId) setSelectedId(initialTargetId); }, [initialTargetId]);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        return state.orders.filter(o => {
            if (status !== 'all' && o.status !== status) return false;
            if (agencyFilter !== 'all' && o.storeId !== agencyFilter) return false;
            if (q) {
                const h = state.hotels.find(x => x.id === o.snapshot.hotelId);
                const s = state.stores.find(x => x.id === o.storeId);
                const hay = [
                    o.id,
                    shortOrderRef(o.id, o.createdAt),
                    o.buyerName,
                    o.buyerId,
                    s?.name,
                    h?.name,
                    o.snapshot.room,
                ].join(' ').toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
    }, [state.orders, state.hotels, state.stores, status, agencyFilter, search]);

    const paged = useMemo(() => paginate(filtered, page, 15), [filtered, page]);
    const selectedOrder: Order | undefined = state.orders.find(o => o.id === selectedId);
    const selectedHotel = selectedOrder ? state.hotels.find(h => h.id === selectedOrder.snapshot.hotelId) : undefined;
    const selectedStore = selectedOrder ? state.stores.find(s => s.id === selectedOrder.storeId) : undefined;
    const selectedBuyer = selectedOrder ? state.admin?.users?.find(u => u.id === selectedOrder.buyerId) : undefined;

    function copyOrderId(id: string) {
        navigator.clipboard?.writeText(id).catch(() => {});
        setCopiedId(id);
        setTimeout(() => setCopiedId(''), 1800);
    }

    return (
        <div className="admin-stack">
            <div className="admin-page-head">
                <div>
                    <h1>จัดการคำสั่งซื้อ</h1>
                    <p>ตรวจสอบสลิปโอนเงิน ติดตามการจัดส่ง และตรวจสอบประวัติวอยเชอร์ในคำสั่งซื้อทั้งหมด</p>
                </div>
                <div className="admin-restriction-banner">
                    <Icon name="shieldAlert" size={18} />
                    <span>แอดมินตรวจสอบและอนุมัติยอดโอนได้เท่านั้น ห้ามเลือกเลขวอยเชอร์ ส่งวอยเชอร์ หรือยืนยันรับแทนผู้ซื้อ/ผู้ขาย</span>
                </div>
            </div>

            <div className="admin-filter-pills">
                {STATUS_FILTERS.map(([key, label]) => {
                    const count = key === 'all' ? state.orders.length : state.orders.filter(o => o.status === key).length;
                    return (
                        <button
                            key={key}
                            type="button"
                            className={`admin-pill ${status === key ? 'is-active' : ''}`}
                            onClick={() => { setStatus(key); setPage(1); }}
                        >
                            {label} ({count})
                        </button>
                    );
                })}
            </div>

            <div className="admin-toolbar">
                <div className="admin-search-box">
                    <Icon name="search" size={16} />
                    <input
                        type="search"
                        value={search}
                        onChange={e => { setSearch(e.target.value); setPage(1); }}
                        placeholder="ค้นหา Order ID, ชื่อผู้ซื้อ, เอเจนซี่, โรงแรม..."
                    />
                </div>
                <select value={agencyFilter} onChange={e => { setAgencyFilter(e.target.value); setPage(1); }} aria-label="กรองตามเอเจนซี่">
                    <option value="all">ทุกเอเจนซี่</option>
                    {state.stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
            </div>

            <section className="admin-card admin-table-card">
                <div className="admin-table-wrap">
                    <table className="admin-table">
                        <thead>
                            <tr>
                                <th>Order ID</th>
                                <th>ผู้ซื้อ</th>
                                <th>เอเจนซี่</th>
                                <th>โรงแรม / ห้องพัก</th>
                                <th>ประเภท / จำนวน</th>
                                <th>ยอดชำระ</th>
                                <th>การชำระเงิน</th>
                                <th>การจัดส่ง / สถานะ</th>
                                <th>วันที่</th>
                                <th>จัดการ</th>
                            </tr>
                        </thead>
                        <tbody>
                            {paged.items.map(o => {
                                const h = state.hotels.find(x => x.id === o.snapshot.hotelId);
                                const s = state.stores.find(x => x.id === o.storeId);
                                return (
                                    <tr key={o.id} className={selectedId === o.id ? 'is-selected' : ''}>
                                        <td>
                                            <div className="admin-ref-cell">
                                                <strong>{shortOrderRef(o.id, o.createdAt)}</strong>
                                                <button type="button" className="admin-icon-btn" title="คัดลอก Order ID เต็ม" onClick={() => copyOrderId(o.id)}>
                                                    <Icon name="copy" size={13} />
                                                </button>
                                            </div>
                                            {copiedId === o.id && <small className="admin-ok-text">คัดลอกแล้ว</small>}
                                        </td>
                                        <td>{o.buyerName || o.buyerId}</td>
                                        <td>{s?.name || o.storeId}</td>
                                        <td>
                                            <strong>{h?.name || o.snapshot.hotelId}</strong>
                                            <small className="admin-muted admin-block">{o.snapshot.room}</small>
                                        </td>
                                        <td>{o.snapshot.type === 'paper' ? 'ฉบับกระดาษ' : 'E-Voucher'} · {o.quantity} ใบ</td>
                                        <td><strong>{money(o.total)}</strong></td>
                                        <td>
                                            {o.paymentMethod === 'bank_transfer' ? 'โอนผ่านธนาคาร' : 'ระบบทดสอบ'}
                                            <small className="admin-muted admin-block">{o.paidAt ? 'ยืนยันยอดแล้ว' : o.status === 'payment_review' ? 'รอตรวจสลิป' : 'ยังไม่ชำระ'}</small>
                                        </td>
                                        <td><Badge status={o.status} /><small className="admin-muted admin-block">{adminOrderStatusLabel(o.status)}</small></td>
                                        <td>{date(o.createdAt)}</td>
                                        <td>
                                            <button type="button" className="admin-btn-secondary" onClick={() => { setSelectedId(o.id); setShowCaseForm(false); }}>
                                                <Icon name="eye" size={14} /> ดูรายละเอียด
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                {!paged.items.length && <div className="admin-empty">ไม่พบคำสั่งซื้อตามเงื่อนไขที่เลือก</div>}
                {paged.totalPages > 1 && (
                    <div className="admin-pagination">
                        <button type="button" disabled={paged.currentPage <= 1} onClick={() => setPage(p => p - 1)}>ก่อนหน้า</button>
                        <span>หน้า {paged.currentPage} / {paged.totalPages} ({filtered.length} รายการ)</span>
                        <button type="button" disabled={paged.currentPage >= paged.totalPages} onClick={() => setPage(p => p + 1)}>ถัดไป</button>
                    </div>
                )}
            </section>

            {selectedOrder && (
                <div className="admin-drawer-backdrop" onClick={() => setSelectedId('')}>
                    <aside className="admin-drawer" onClick={e => e.stopPropagation()} aria-label="รายละเอียดคำสั่งซื้อ">
                        <div className="admin-drawer-head">
                            <div>
                                <h3>คำสั่งซื้อ {shortOrderRef(selectedOrder.id, selectedOrder.createdAt)}</h3>
                                <small className="admin-muted">ID เต็ม: {selectedOrder.id}</small>
                            </div>
                            <button type="button" className="admin-icon-btn" onClick={() => setSelectedId('')} aria-label="ปิด">
                                <Icon name="close" size={18} />
                            </button>
                        </div>

                        <div className="admin-drawer-body admin-stack">
                            <div className="admin-row-between">
                                <Badge status={selectedOrder.status} />
                                <strong>{money(selectedOrder.total)}</strong>
                            </div>

                            <div className="admin-info-box">
                                <p><b>โรงแรม:</b> {selectedHotel?.name || selectedOrder.snapshot.hotelId} ({selectedOrder.snapshot.room})</p>
                                <p><b>ผู้ซื้อ:</b> {selectedBuyer?.name || selectedOrder.buyerName || selectedOrder.buyerId}</p>
                                <p><b>เอเจนซี่ผู้ขาย:</b> {selectedStore?.name || selectedOrder.storeId}</p>
                                <p><b>จำนวน / ประเภท:</b> {selectedOrder.quantity} ใบ · {selectedOrder.snapshot.type === 'paper' ? 'ฉบับกระดาษ' : 'E-Voucher'}</p>
                                <p><b>ค่าธรรมเนียม / สุทธิผู้ขาย:</b> {money(selectedOrder.fee)} ({(selectedOrder.feeBps || 0) / 100}%) · สุทธิ {money(selectedOrder.net)}</p>
                            </div>

                            {selectedOrder.paymentMethod === 'bank_transfer' && selectedOrder.transferSlip && (
                                <section className="admin-subpanel admin-stack">
                                    <h4><Icon name="creditCard" size={16} /> ตรวจสอบสลิปและยอดเงินเข้าจริง</h4>
                                    <button
                                        type="button"
                                        className="admin-btn-secondary"
                                        onClick={() => setPreview({
                                            src: `/api/orders/${encodeURIComponent(selectedOrder.id)}/transfer-slip`,
                                            title: 'สลิปโอนเงิน',
                                            subtitle: shortOrderRef(selectedOrder.id, selectedOrder.createdAt),
                                        })}
                                    >
                                        <Icon name="eye" size={14} /> ดูสลิปโอนเงิน
                                    </button>
                                    {selectedOrder.status === 'payment_review' && (
                                        <form className="admin-stack" onSubmit={async e => {
                                            e.preventDefault();
                                            if (busy) return;
                                            const f = new FormData(e.currentTarget);
                                            setBusy(true);
                                            try {
                                                await mutate('bank_transfer.review', {
                                                    orderId: selectedOrder.id,
                                                    decision: f.get('decision'),
                                                    reason: f.get('reason'),
                                                });
                                            } finally { setBusy(false); }
                                        }}>
                                            <Field label="ผลการตรวจยอดธนาคาร">
                                                <select name="decision" required>
                                                    <option value="approve">พบยอดเงินเข้าตรงกัน · อนุมัติ</option>
                                                    <option value="reject">ไม่พบยอดหรือข้อมูลไม่ตรง · ปฏิเสธ</option>
                                                </select>
                                            </Field>
                                            <Field label="เลขอ้างอิงธนาคาร / เหตุผล">
                                                <input name="reason" required maxLength={1000} placeholder="ระบุเลขอ้างอิงยอดเงินเข้าหรือเหตุผลปฏิเสธ" />
                                            </Field>
                                            <button className="admin-btn-primary" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'บันทึกผลการตรวจสอบยอด'}</button>
                                        </form>
                                    )}
                                </section>
                            )}

                            <section className="admin-subpanel admin-stack">
                                <h4>Timeline และประวัติการจัดส่ง</h4>
                                <ul className="admin-timeline">
                                    <li><span>สร้างคำสั่งซื้อ</span><b>{date(selectedOrder.createdAt)}</b></li>
                                    <li><span>ชำระเงิน</span><b>{selectedOrder.paidAt ? date(selectedOrder.paidAt) : 'ยังไม่ยืนยันยอด'}</b></li>
                                    <li><span>จัดส่งวอยเชอร์</span><b>{selectedOrder.delivery?.sentAt ? date(selectedOrder.delivery.sentAt) : selectedOrder.status === 'sent' || selectedOrder.status === 'received' ? 'จัดส่งแล้ว' : 'รอผู้ขายจัดส่ง'}</b></li>
                                    <li><span>ผู้ซื้อยืนยันรับ</span><b>{selectedOrder.receivedAt ? date(selectedOrder.receivedAt) : 'รอยืนยันรับ'}</b></li>
                                </ul>
                                {selectedOrder.delivery?.carrier && <p><b>ขนส่ง:</b> {selectedOrder.delivery.carrier} · <b>เลขพัสดุ:</b> {selectedOrder.delivery.tracking || '—'}</p>}
                                {selectedOrder.delivery?.proofImage && (
                                    <button
                                        type="button"
                                        className="admin-btn-secondary"
                                        onClick={() => setPreview({
                                            src: `/api/orders/${encodeURIComponent(selectedOrder.id)}/shipment-proof`,
                                            title: 'หลักฐานจัดส่งพัสดุ',
                                            subtitle: shortOrderRef(selectedOrder.id, selectedOrder.createdAt),
                                        })}
                                    >
                                        <Icon name="eye" size={14} /> ดูหลักฐานจัดส่งพัสดุ
                                    </button>
                                )}
                                {selectedOrder.status === 'paid' && (
                                    <div className="admin-restriction-note">
                                        แอดมินไม่สามารถเลือกเลขวอยเชอร์หรือกดส่งแทนผู้ขายได้ กรุณาแจ้งเตือนผู้ขายให้จัดส่งใน Partner Center
                                    </div>
                                )}
                            </section>

                            <div className="admin-drawer-actions">
                                {selectedOrder.status === 'paid' && (
                                    <button
                                        type="button"
                                        className="admin-btn-secondary"
                                        disabled={busy}
                                        onClick={async () => {
                                            setBusy(true);
                                            try {
                                                await mutate('admin.notifySeller', {
                                                    orderId: selectedOrder.id,
                                                    message: `แอดมินแจ้งเตือน: คำสั่งซื้อ ${shortOrderRef(selectedOrder.id, selectedOrder.createdAt)} ชำระเงินแล้ว กรุณาจัดส่งวอยเชอร์โดยเร็ว`,
                                                });
                                            } finally { setBusy(false); }
                                        }}
                                    >
                                        <Icon name="bell" size={14} /> แจ้งเตือนผู้ขาย
                                    </button>
                                )}
                                {['paid', 'sent'].includes(selectedOrder.status) && (
                                    <button type="button" className="admin-btn-secondary" onClick={() => setShowCaseForm(v => !v)}>
                                        <Icon name="headphones" size={14} /> เปิดเคสร้องเรียน
                                    </button>
                                )}
                                {selectedOrder.status === 'disputed' && onOpenCase && (
                                    <button type="button" className="admin-btn-primary" onClick={() => onOpenCase(selectedOrder.id)}>
                                        พิจารณาคืนเงิน / ปิดเคส
                                    </button>
                                )}
                                <Link className="admin-btn-secondary" href={'/orders/' + selectedOrder.id}>
                                    <Icon name="externalLink" size={14} /> เปิดหน้าคำสั่งซื้อเต็ม
                                </Link>
                            </div>

                            {showCaseForm && (
                                <form className="admin-subpanel admin-stack" onSubmit={async e => {
                                    e.preventDefault();
                                    if (busy || !caseReason.trim()) return;
                                    setBusy(true);
                                    try {
                                        await mutate('case.open', { orderId: selectedOrder.id, reason: caseReason.trim() });
                                        setCaseReason('');
                                        setShowCaseForm(false);
                                    } finally { setBusy(false); }
                                }}>
                                    <Field label="เหตุผลการเปิดเคสโดยแอดมิน">
                                        <textarea value={caseReason} onChange={e => setCaseReason(e.target.value)} rows={3} minLength={5} required placeholder="ระบุรายละเอียดปัญหาเพื่อพักยอดเงินชั่วคราว" />
                                    </Field>
                                    <button className="admin-btn-primary" disabled={busy}>ยืนยันเปิดเคส</button>
                                </form>
                            )}
                        </div>
                    </aside>
                </div>
            )}
            {preview && (
                <FilePreviewModal
                    src={preview.src}
                    title={preview.title}
                    subtitle={preview.subtitle}
                    onClose={() => setPreview(null)}
                />
            )}
        </div>
    );
}
