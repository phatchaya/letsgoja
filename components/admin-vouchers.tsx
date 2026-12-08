'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { AppState, Badge, Field, Icon, Mutate, Offer, date, money } from './ui';
import { bangkokDayString, shortVoucherRef } from './admin-helpers';

export function AdminVouchers({
    state,
    mutate,
    initialStatus = 'pending',
    initialTargetId = '',
}: {
    state: AppState;
    mutate: Mutate;
    initialStatus?: string;
    initialTargetId?: string;
}) {
    const [tab, setTab] = useState<'pending' | 'approved' | 'changes' | 'rejected'>(
        (['pending', 'approved', 'changes', 'rejected'].includes(initialStatus) ? initialStatus : 'pending') as 'pending' | 'approved' | 'changes' | 'rejected'
    );
    const [search, setSearch] = useState('');
    const [sortBy, setSortBy] = useState<'newest' | 'price'>('newest');
    const [selectedId, setSelectedId] = useState(initialTargetId);
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [preview, setPreview] = useState<{
        unitId: string;
        slot: number;
        offerId: string;
        verified: boolean;
        url: string;
        contentType: string;
        loading: boolean;
        error: string;
    } | null>(null);

    function closePreview() {
        setPreview(prev => {
            if (prev?.url) URL.revokeObjectURL(prev.url);
            return null;
        });
    }

    useEffect(() => {
        return () => {
            if (preview?.url) URL.revokeObjectURL(preview.url);
        };
    }, [preview?.url]);

    async function openPreview(offerId: string, item: { id: string; slot: number; verified: boolean }) {
        setPreview(prev => {
            if (prev?.url) URL.revokeObjectURL(prev.url);
            return { unitId: item.id, slot: item.slot, offerId, verified: item.verified, url: '', contentType: '', loading: true, error: '' };
        });
        try {
            const response = await fetch(`/api/voucher-files/${encodeURIComponent(offerId)}/${encodeURIComponent(item.id)}?inline=1`, { cache: 'no-store' });
            if (!response.ok) throw new Error('ไม่สามารถโหลดไฟล์วอยเชอร์ได้');
            const contentType = response.headers.get('content-type') || '';
            const blob = await response.blob();
            const url = URL.createObjectURL(blob);
            setPreview(prev => prev && prev.unitId === item.id ? { ...prev, url, contentType: contentType || blob.type, loading: false } : prev);
        } catch (err) {
            setPreview(prev => prev && prev.unitId === item.id ? { ...prev, loading: false, error: err instanceof Error ? err.message : 'โหลดไฟล์ไม่สำเร็จ' } : prev);
        }
    }

    useEffect(() => {
        if (['pending', 'approved', 'changes', 'rejected'].includes(initialStatus)) {
            setTab(initialStatus as 'pending' | 'approved' | 'changes' | 'rejected');
        }
    }, [initialStatus]);
    useEffect(() => { if (initialTargetId) setSelectedId(initialTargetId); }, [initialTargetId]);

    const currentMonthPrefix = bangkokDayString().slice(0, 7);
    const hotelRequests = useMemo(
        () => state.offers.filter(o => o.status === 'draft' && (o.draftData?.requestedHotel || o.draftData?.requestedRoom)),
        [state.offers]
    );

    const queueOffers = useMemo(() => {
        const q = search.trim().toLowerCase();
        const matchesTab = (o: Offer) => {
            if (tab === 'pending') return o.status === 'pending';
            if (tab === 'approved') return ['approved', 'ready'].includes(o.status);
            if (tab === 'changes') return o.status === 'changes';
            return ['rejected', 'suspended', 'paused'].includes(o.status);
        };
        const rows = state.offers.filter(o => {
            if (!matchesTab(o)) return false;
            if (q) {
                const h = state.hotels.find(x => x.id === o.hotelId);
                const hay = [h?.name, h?.thai, o.room, o.storeName, shortVoucherRef(o.id), o.id].join(' ').toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
        return rows.sort((a, b) => sortBy === 'price'
            ? b.price - a.price
            : Date.parse(b.createdAt || '0') - Date.parse(a.createdAt || '0')
        );
    }, [state.offers, state.hotels, tab, search, sortBy]);

    const selectedOffer = queueOffers.find(o => o.id === selectedId) || queueOffers[0];
    const selectedHotel = selectedOffer ? state.hotels.find(h => h.id === selectedOffer.hotelId) : undefined;
    const selectedStore = selectedOffer ? state.stores.find(s => s.id === selectedOffer.storeId) : undefined;

    const kpis = useMemo(() => {
        const pendingCount = state.offers.filter(o => o.status === 'pending').length;
        const approvedMonth = state.offers.filter(o => ['approved', 'ready'].includes(o.status) && (!o.createdAt || o.createdAt.startsWith(currentMonthPrefix))).length;
        const rejectedMonth = state.offers.filter(o => ['rejected', 'changes'].includes(o.status) && (!o.createdAt || o.createdAt.startsWith(currentMonthPrefix))).length;
        return { pendingCount, approvedMonth, rejectedMonth, total: state.offers.filter(o => o.status !== 'draft').length };
    }, [state.offers, currentMonthPrefix]);

    const roomHistory = useMemo(() => {
        if (!selectedOffer) return { sold: 0, lots: 0 };
        const lots = state.offers.filter(o => o.hotelId === selectedOffer.hotelId && o.room === selectedOffer.room && o.status !== 'draft').length;
        const sold = state.orders
            .filter(o => o.snapshot.hotelId === selectedOffer.hotelId && o.snapshot.room === selectedOffer.room && !['reserved', 'cancelled', 'expired'].includes(o.status))
            .reduce((sum, o) => sum + o.quantity, 0);
        return { sold, lots };
    }, [selectedOffer, state.offers, state.orders]);

    async function handleReview(status: 'approved' | 'changes' | 'rejected' | 'paused') {
        if (!selectedOffer || busy) return;
        const trimmed = reason.trim();
        if (status !== 'approved' && !trimmed) {
            window.alert('กรุณาระบุเหตุผลให้ผู้ขายก่อนส่งกลับหรือไม่อนุมัติ');
            return;
        }
        if (status === 'rejected' && !window.confirm(`ยืนยันไม่อนุมัติรายการวอยเชอร์ ${shortVoucherRef(selectedOffer.id)}?`)) return;
        setBusy(true);
        try {
            await mutate('offer.review', {
                offerId: selectedOffer.id,
                status,
                reason: trimmed || 'ตรวจรายละเอียดและหลักฐานวอยเชอร์ครบถ้วนแล้ว',
            });
            setReason('');
        } finally { setBusy(false); }
    }

    return (
        <div className="admin-stack">
            <div className="admin-page-head">
                <div>
                    <h1>ตรวจสอบวอยเชอร์</h1>
                    <p>ตรวจสอบและอนุมัติรายการวอยเชอร์ที่ผู้ขาย (เอเจนซี่) ลงขาย</p>
                </div>
                <div className="admin-restriction-banner">
                    <Icon name="shieldAlert" size={18} />
                    <span><b>ขอบเขตการทำงานของแอดมิน:</b> แอดมินตรวจสอบและอนุมัติรายการลงขายเท่านั้น <b>ไม่มีสิทธิ์เพิ่มสต็อกหรือส่งวอยเชอร์แทนผู้ขาย</b></span>
                </div>
            </div>

            <div className="admin-kpi-grid-4">
                <button type="button" className="admin-kpi-card is-clickable" onClick={() => setTab('pending')}>
                    <span className="admin-kpi-icon is-orange"><Icon name="clock" size={20} /></span>
                    <div><small>รอตรวจสอบ</small><strong>{kpis.pendingCount} รายการ</strong></div>
                </button>
                <button type="button" className="admin-kpi-card is-clickable" onClick={() => setTab('approved')}>
                    <span className="admin-kpi-icon is-green"><Icon name="checkCircle" size={20} /></span>
                    <div><small>อนุมัติแล้ว (เดือนนี้)</small><strong>{kpis.approvedMonth} รายการ</strong></div>
                </button>
                <button type="button" className="admin-kpi-card is-clickable" onClick={() => setTab('rejected')}>
                    <span className="admin-kpi-icon is-red"><Icon name="xCircle" size={20} /></span>
                    <div><small>ไม่ผ่าน / ขอแก้ไข</small><strong>{kpis.rejectedMonth} รายการ</strong></div>
                </button>
                <div className="admin-kpi-card">
                    <span className="admin-kpi-icon is-navy"><Icon name="fileText" size={20} /></span>
                    <div><small>รายการทั้งหมด</small><strong>{kpis.total} รายการ</strong></div>
                </div>
            </div>

            {hotelRequests.length > 0 && (
                <section className="admin-card admin-stack">
                    <h3>คำขอเพิ่มโรงแรมหรือประเภทห้องใหม่จากผู้ขาย ({hotelRequests.length})</h3>
                    <div className="admin-two-col">
                        {hotelRequests.map(req => (
                            <form key={req.id} className="admin-subpanel admin-stack" onSubmit={async e => {
                                e.preventDefault();
                                if (busy) return;
                                const payload = Object.fromEntries(new FormData(e.currentTarget));
                                setBusy(true);
                                try { await mutate('hotel.request.resolve', { ...payload, offerId: req.id }); }
                                finally { setBusy(false); }
                            }}>
                                <p><b>{req.storeName}</b> ขอเพิ่ม: {String(req.draftData?.requestedHotel || '—')} · {String(req.draftData?.requestedRoom || '—')}</p>
                                <Field label="จับคู่โรงแรมในฐานกลาง">
                                    <select name="hotelId" required defaultValue={req.hotelId || ''}>
                                        <option value="">เลือกโรงแรม</option>
                                        {state.hotels.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
                                    </select>
                                </Field>
                                <Field label="ชื่อห้องที่ยืนยันแล้ว">
                                    <input name="room" defaultValue={String(req.draftData?.requestedRoom || '')} maxLength={200} />
                                </Field>
                                <button className="admin-btn-secondary" disabled={busy}>ยืนยันข้อมูลให้ผู้ขาย</button>
                            </form>
                        ))}
                    </div>
                </section>
            )}

            <div className="admin-filter-pills">
                {[
                    ['pending', `รอตรวจสอบ (${state.offers.filter(o => o.status === 'pending').length})`],
                    ['approved', `อนุมัติแล้ว (${state.offers.filter(o => ['approved', 'ready'].includes(o.status)).length})`],
                    ['changes', `ขอแก้ไข (${state.offers.filter(o => o.status === 'changes').length})`],
                    ['rejected', `ไม่ผ่าน / ระงับ (${state.offers.filter(o => ['rejected', 'suspended', 'paused'].includes(o.status)).length})`],
                ].map(([key, label]) => (
                    <button key={key} type="button" className={`admin-pill ${tab === key ? 'is-active' : ''}`} onClick={() => setTab(key as typeof tab)}>
                        {label}
                    </button>
                ))}
            </div>

            <div className="admin-voucher-split">
                <section className="admin-card admin-voucher-list-panel">
                    <div className="admin-toolbar admin-toolbar-tight">
                        <div className="admin-search-box">
                            <Icon name="search" size={15} />
                            <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="ค้นหาโรงแรม, ห้องพัก, เอเจนซี่..." />
                        </div>
                        <select value={sortBy} onChange={e => setSortBy(e.target.value as 'newest' | 'price')} aria-label="เรียงลำดับ">
                            <option value="newest">ล่าสุด</option>
                            <option value="price">ราคาสูงสุด</option>
                        </select>
                    </div>
                    <div className="admin-voucher-queue">
                        {queueOffers.map(o => {
                            const h = state.hotels.find(x => x.id === o.hotelId);
                            const active = selectedOffer?.id === o.id;
                            return (
                                <button
                                    key={o.id}
                                    type="button"
                                    className={`admin-queue-item ${active ? 'is-selected' : ''}`}
                                    onClick={() => setSelectedId(o.id)}
                                >
                                    <img src={h?.img || '/images/hotel-placeholder.webp'} alt="" className="admin-queue-thumb" />
                                    <div className="admin-queue-meta">
                                        <div className="admin-row-between">
                                            <strong>{h?.name || o.hotelId}</strong>
                                            <Badge status={o.status} />
                                        </div>
                                        <small className="admin-muted">{o.room}</small>
                                        <div className="admin-row-between">
                                            <strong className="admin-price-sm">{money(o.price)}</strong>
                                            <small className="admin-muted">โดย {o.storeName}</small>
                                        </div>
                                        <small className="admin-muted">{o.type === 'paper' ? 'ฉบับกระดาษ' : 'E-Voucher'} · {o.quantity} ใบ</small>
                                    </div>
                                </button>
                            );
                        })}
                        {!queueOffers.length && <div className="admin-empty">ไม่มีรายการวอยเชอร์ในคิวนี้</div>}
                    </div>
                </section>

                <section className="admin-card admin-voucher-detail-panel">
                    {selectedOffer ? (
                        <div className="admin-stack">
                            <div className="admin-vd-hero">
                                <img src={selectedHotel?.img || '/images/hotel-placeholder.webp'} alt="" className="admin-vd-photo" />
                                <div className="admin-grow">
                                    <div className="admin-row-between">
                                        <h2>{selectedHotel?.name || selectedOffer.hotelId}</h2>
                                        <span className="admin-ref-tag">
                                            รหัสรายการ: {shortVoucherRef(selectedOffer.id)}
                                            <button type="button" className="admin-icon-btn" onClick={() => navigator.clipboard?.writeText(selectedOffer.id).catch(() => {})} title="คัดลอก ID เต็ม">
                                                <Icon name="copy" size={13} />
                                            </button>
                                        </span>
                                    </div>
                                    <p className="admin-vd-room">{selectedOffer.room}</p>
                                    <div className="admin-row-between">
                                        <div className="admin-chips">
                                            <span className="admin-chip">ประเภท: {selectedOffer.type === 'paper' ? 'ฉบับกระดาษ' : 'E-Voucher'}</span>
                                            <Badge status={selectedOffer.status} />
                                        </div>
                                        <span className="admin-muted">โดย: <b>{selectedOffer.storeName}</b></span>
                                    </div>
                                </div>
                            </div>

                            <div className="admin-kpi-grid-4">
                                <div className="admin-stat-box">
                                    <small>ราคาขายต่อใบ</small>
                                    <strong>{money(selectedOffer.price)}</strong>
                                    <small className="admin-muted">ทุน {selectedOffer.cost != null ? money(selectedOffer.cost) : '—'}</small>
                                </div>
                                <div className="admin-stat-box">
                                    <small>จำนวนสต็อก</small>
                                    <strong>{selectedOffer.quantity} ใบ</strong>
                                    <small className="admin-muted">พร้อมขาย {selectedOffer.available} ใบ</small>
                                </div>
                                <div className="admin-stat-box">
                                    <small>เข้าพัก / จำนวน</small>
                                    <strong>{selectedOffer.nights} คืน · {selectedOffer.guests} คน</strong>
                                    <small className="admin-muted">{selectedOffer.breakfast ? 'รวมอาหารเช้า' : 'ไม่รวมอาหารเช้า'}</small>
                                </div>
                                <div className="admin-stat-box">
                                    <small>วันหมดอายุ</small>
                                    <strong>{date(selectedOffer.expires)}</strong>
                                    <small className="admin-muted">{selectedOffer.weekend ? 'ใช้คืนเสาร์ได้' : 'งดคืนเสาร์'}</small>
                                </div>
                            </div>

                            <div className="admin-vd-cards-3">
                                <div className="admin-subpanel admin-stack">
                                    <h4><Icon name="bed" size={16} /> รายละเอียดวอยเชอร์</h4>
                                    <p><b>ห้องพัก:</b> {selectedOffer.room}</p>
                                    <p><b>วันงดใช้ (Blackout):</b> {selectedOffer.blackouts?.length ? selectedOffer.blackouts.join(', ') : 'ไม่มีระบุ'}</p>
                                    <p><b>เงื่อนไข:</b> {selectedOffer.terms}</p>
                                    <p><b>แหล่งที่มา:</b> {selectedOffer.source || '—'}</p>
                                    <Link href={'/offers/' + selectedOffer.id} className="admin-link-btn">ดูรายละเอียดทั้งหมด &nearr;</Link>
                                </div>

                                <div className="admin-subpanel admin-stack">
                                    <h4><Icon name="fileText" size={16} /> เอกสารประกอบ / ตรวจรายใบ ({selectedOffer.itemReviews?.length || selectedOffer.voucherFileCount || 0})</h4>
                                    {selectedOffer.itemReviews?.length ? (
                                        <div className="admin-doc-list">
                                            {selectedOffer.itemReviews.map(item => (
                                                <div key={item.id} className="admin-doc-row">
                                                    <button
                                                        type="button"
                                                        className="admin-link-btn"
                                                        onClick={() => void openPreview(selectedOffer.id, item)}
                                                    >
                                                        <Icon name="eye" size={14} /> ไฟล์วอยเชอร์ใบที่ {item.slot}
                                                    </button>
                                                    {item.verified ? (
                                                        <span className="admin-ok-text">ตรวจแล้ว</span>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            className="admin-btn-secondary"
                                                            disabled={busy || selectedOffer.status !== 'pending'}
                                                            onClick={async () => {
                                                                setBusy(true);
                                                                try { await mutate('offer.verifyItem', { unitId: item.id }); }
                                                                finally { setBusy(false); }
                                                            }}
                                                        >
                                                            <Icon name="eye" size={13} /> ยืนยันใบนี้
                                                        </button>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <p className="admin-muted">{selectedOffer.voucherFileCount ? `มีไฟล์แนบ ${selectedOffer.voucherFileCount} รายการ` : 'ไม่มีไฟล์วอยเชอร์แนบรายใบ'}</p>
                                    )}
                                </div>

                                <div className="admin-stack">
                                    <div className="admin-subpanel admin-stack">
                                        <h4><Icon name="shield" size={16} /> ตรวจสอบเลขวอยเชอร์ซ้ำ</h4>
                                        <p className="admin-ok-text">ระบบตรวจ Hash เลขซ้ำอัตโนมัติก่อนบันทึกทุกใบ (Unique DB Constraint)</p>
                                    </div>
                                    <div className="admin-subpanel admin-stack">
                                        <h4><Icon name="chart" size={16} /> ประวัติการขายห้องนี้</h4>
                                        <p><b>ยอดขายรวม (เดิม):</b> {roomHistory.sold} ใบ</p>
                                        <p><b>ล็อตที่เคยลงขาย:</b> {roomHistory.lots} ล็อต</p>
                                    </div>
                                </div>
                            </div>

                            <div className="admin-two-col">
                                <div className="admin-subpanel">
                                    <h4><Icon name="shop" size={16} /> ข้อมูลผู้ขาย (เอเจนซี่)</h4>
                                    <p><b>{selectedStore?.name || selectedOffer.storeName}</b> · <Badge status={selectedStore?.status || 'approved'} /></p>
                                    <p className="admin-muted">ผู้ประสานงาน: {selectedStore?.coordinator || '—'}</p>
                                </div>
                                <div className="admin-subpanel">
                                    <h4><Icon name="creditCard" size={16} /> นโยบายการตรวจสอบ</h4>
                                    <p className="admin-muted">แอดมินตรวจความถูกต้องก่อนเปิดขาย ห้ามแก้ไขต้นทุนหรือราคาขายของผู้ขายโดยพลการ</p>
                                </div>
                            </div>

                            {['pending', 'approved', 'ready', 'paused'].includes(selectedOffer.status) && (
                                <div className="admin-review-footer">
                                    <input
                                        type="text"
                                        value={reason}
                                        onChange={e => setReason(e.target.value)}
                                        maxLength={1000}
                                        placeholder="ระบุบันทึกผลการตรวจ หรือเหตุผลกรณีขอแก้ไข/ไม่ผ่าน..."
                                    />
                                    <div className="admin-review-buttons">
                                        {selectedOffer.status === 'pending' && (
                                            <>
                                                <button type="button" className="admin-btn-danger" disabled={busy} onClick={() => handleReview('rejected')}>
                                                    <Icon name="close" size={15} /> ไม่ผ่าน
                                                </button>
                                                <button type="button" className="admin-btn-secondary" disabled={busy} onClick={() => handleReview('changes')}>
                                                    ขอแก้ไข
                                                </button>
                                                <button type="button" className="admin-btn-primary" disabled={busy} onClick={() => handleReview('approved')}>
                                                    <Icon name="check" size={15} /> อนุมัติรายการ
                                                </button>
                                            </>
                                        )}
                                        {selectedOffer.status !== 'pending' && (
                                            <button type="button" className="admin-btn-danger" disabled={busy} onClick={() => handleReview('paused')}>
                                                ระงับรายการชั่วคราว
                                            </button>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className="admin-empty">เลือกรายการวอยเชอร์จากด้านซ้ายเพื่อตรวจสอบ</div>
                    )}
                </section>
            </div>
            {preview && (
                <div className="admin-drawer-backdrop" onClick={closePreview}>
                    <div className="admin-preview-modal" onClick={e => e.stopPropagation()} role="dialog" aria-label={`พรีวิวไฟล์วอยเชอร์ใบที่ ${preview.slot}`}>
                        <div className="admin-drawer-head">
                            <div>
                                <h3>พรีวิวไฟล์วอยเชอร์ใบที่ {preview.slot}</h3>
                                <small className="admin-muted">{shortVoucherRef(preview.offerId)}</small>
                            </div>
                            <div className="admin-row-between">
                                <a
                                    className="admin-btn-secondary"
                                    href={`/api/voucher-files/${encodeURIComponent(preview.offerId)}/${encodeURIComponent(preview.unitId)}`}
                                    download
                                >
                                    <Icon name="download" size={14} /> ดาวน์โหลด
                                </a>
                                <button type="button" className="admin-icon-btn" onClick={closePreview} aria-label="ปิดพรีวิว">
                                    <Icon name="close" size={18} />
                                </button>
                            </div>
                        </div>
                        <div className="admin-preview-body">
                            {preview.loading ? (
                                <div className="admin-empty">กำลังโหลดตัวอย่างไฟล์…</div>
                            ) : preview.error ? (
                                <div className="admin-empty error">{preview.error}</div>
                            ) : preview.contentType.includes('pdf') ? (
                                <iframe src={preview.url} title={`ไฟล์วอยเชอร์ใบที่ ${preview.slot}`} className="admin-preview-pdf" />
                            ) : preview.contentType.startsWith('image/') ? (
                                <img src={preview.url} alt={`ไฟล์วอยเชอร์ใบที่ ${preview.slot}`} className="admin-preview-img" />
                            ) : (
                                <div className="admin-empty">ไม่สามารถแสดงพรีวิวไฟล์ประเภทนี้ในเบราว์เซอร์ กรุณากดดาวน์โหลด</div>
                            )}
                        </div>
                        <div className="admin-preview-foot">
                            {preview.verified ? (
                                <span className="admin-ok-text">ตรวจใบนี้เรียบร้อยแล้ว</span>
                            ) : selectedOffer?.status === 'pending' ? (
                                <button
                                    type="button"
                                    className="admin-btn-primary"
                                    disabled={busy}
                                    onClick={async () => {
                                        setBusy(true);
                                        try {
                                            await mutate('offer.verifyItem', { unitId: preview.unitId });
                                            setPreview(p => p ? { ...p, verified: true } : null);
                                        } finally { setBusy(false); }
                                    }}
                                >
                                    <Icon name="check" size={15} /> ยืนยันใบนี้
                                </button>
                            ) : <span />}
                            <button type="button" className="admin-btn-secondary" onClick={closePreview}>ปิด</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
