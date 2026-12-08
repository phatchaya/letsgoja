'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { AppState, Badge, Field, Icon, date, money, statusText } from './ui';
import { FilePreviewModal } from './file-preview';
import { daysUntil, shortLotRef, shortOrderRef } from './admin-helpers';

type StockItem = {
    id: string;
    number: string;
    status: string;
    hasFile: boolean;
    reviewed: boolean;
    offerId: string;
    storeId?: string;
    storeName?: string;
    hotel: string;
    room: string;
    type: string;
    price?: number;
    cost?: number | null;
    offerStatus?: string;
    expires: string;
    orderId: string | null;
    orderStatus: string | null;
    buyerName: string | null;
    buyerEmail: string | null;
    deliveredAt: string | null;
};

type DeliveryItem = {
    id: string;
    orderId: string;
    createdAt: string;
    tracking: string;
    carrier: string;
    shippingStatus: string | null;
    quantity: number;
    orderStatus: string;
    room: string;
    type: string;
    hotel: string;
    buyerName: string | null;
    buyerEmail: string | null;
    resend: boolean;
    dispatchedBy: string | null;
    numbers: string[];
};

const unitStatus: Record<string, string> = {
    pending: 'รอตรวจ',
    available: 'พร้อมขาย',
    reserved: 'ถูกจอง',
    sold: 'ขายแล้ว รอส่ง',
    delivered: 'ขายแล้ว (ส่งมอบ)',
    quarantined: 'กักตรวจหลังคืนเงิน',
    expired: 'หมดอายุ',
    blocked: 'ระงับ',
    void: 'ยกเลิกไฟล์',
};

async function load<T>(params: Record<string, string>): Promise<T> {
    const search = new URLSearchParams(Object.entries(params).filter(([, value]) => value));
    const response = await fetch('/api/admin/voucher-stock?' + search, { cache: 'no-store' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'โหลดข้อมูลไม่สำเร็จ');
    return data as T;
}

export function AdminStock({ state }: { state?: AppState }) {
    const [tab, setTab] = useState<'inventory' | 'deliveries'>('inventory');
    const [items, setItems] = useState<StockItem[] | null>(null);
    const [summary, setSummary] = useState<Record<string, number>>({});
    const [no, setNo] = useState('');
    const [q, setQ] = useState('');
    const [status, setStatus] = useState('');
    const [storeId, setStoreId] = useState('');
    const [groupView, setGroupView] = useState<'grouped' | 'table'>('grouped');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [preview, setPreview] = useState<{ src: string; title: string; subtitle?: string } | null>(null);

    async function fetchStock(next = { no, q, status, storeId }) {
        setBusy(true);
        setError('');
        try {
            const data = await load<{ items: StockItem[]; summary: Record<string, number> }>(next);
            setItems(data.items);
            setSummary(data.summary);
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'โหลดข้อมูลไม่สำเร็จ');
        } finally {
            setBusy(false);
        }
    }

    useEffect(() => {
        void fetchStock({ no: '', q: '', status: '', storeId: '' });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const extraSummary = useMemo(() => {
        const offers = state?.offers || [];
        const expiringSoon = offers.filter(o => {
            const d = daysUntil(o.expires);
            return d !== null && d >= 0 && d <= 30 && o.available > 0;
        }).reduce((sum, o) => sum + o.available, 0);
        const archived = offers.filter(o => o.status === 'archived').reduce((sum, o) => sum + Math.max(0, o.available), 0);
        const total = Object.values(summary).reduce((a, b) => a + b, 0);
        const soldTotal = (summary.sold || 0) + (summary.delivered || 0);
        const lowStockLots = offers.filter(o => o.status === 'approved' && o.available > 0 && o.available <= 3);
        const mismatchLots = offers.filter(o => o.status === 'approved' && o.available < 0);
        return { expiringSoon, archived, total, soldTotal, lowStockLots, mismatchLots };
    }, [state?.offers, summary]);

    const groupedTree = useMemo(() => {
        if (!items) return [];
        const byAgency = new Map<string, { storeName: string; hotels: Map<string, { hotel: string; rooms: Map<string, { room: string; lots: Map<string, StockItem[]> }> }> }>();
        for (const item of items) {
            const agencyKey = item.storeId || 'unknown';
            if (!byAgency.has(agencyKey)) byAgency.set(agencyKey, { storeName: item.storeName || agencyKey, hotels: new Map() });
            const ag = byAgency.get(agencyKey)!;
            const hKey = item.hotel || 'ไม่ระบุโรงแรม';
            if (!ag.hotels.has(hKey)) ag.hotels.set(hKey, { hotel: hKey, rooms: new Map() });
            const ht = ag.hotels.get(hKey)!;
            const rKey = item.room || 'ไม่ระบุห้อง';
            if (!ht.rooms.has(rKey)) ht.rooms.set(rKey, { room: rKey, lots: new Map() });
            const rm = ht.rooms.get(rKey)!;
            if (!rm.lots.has(item.offerId)) rm.lots.set(item.offerId, []);
            rm.lots.get(item.offerId)!.push(item);
        }
        return Array.from(byAgency.entries());
    }, [items]);

    return (
        <div className="admin-stack">
            <div className="admin-page-head">
                <div>
                    <h1>สต็อกและคลังวอยเชอร์</h1>
                    <p>ตรวจสอบโครงสร้างสต็อก Agency &gt; Hotel &gt; Room Type &gt; Lot &gt; Voucher No. และประวัติการส่งมอบ</p>
                </div>
                <div className="admin-restriction-banner">
                    <Icon name="shieldAlert" size={18} />
                    <span><b>สิทธิ์แอดมิน:</b> ตรวจสอบสต็อกและเลขซ้ำเท่านั้น <b>ห้ามเพิ่ม แก้ไข หรือตัดสต็อกแทนเอเจนซี่</b></span>
                </div>
            </div>

            <div className="admin-kpi-grid-4">
                <div className="admin-kpi-card"><span className="admin-kpi-icon is-navy"><Icon name="layers" size={18} /></span><div><small>ทั้งหมด</small><strong>{extraSummary.total} ใบ</strong></div></div>
                <div className="admin-kpi-card"><span className="admin-kpi-icon is-green"><Icon name="checkCircle" size={18} /></span><div><small>พร้อมขาย</small><strong>{summary.available || 0} ใบ</strong></div></div>
                <div className="admin-kpi-card"><span className="admin-kpi-icon is-orange"><Icon name="clock" size={18} /></span><div><small>ถูกจอง</small><strong>{summary.reserved || 0} ใบ</strong></div></div>
                <div className="admin-kpi-card"><span className="admin-kpi-icon is-blue"><Icon name="ticket" size={18} /></span><div><small>ขายแล้ว</small><strong>{extraSummary.soldTotal} ใบ</strong></div></div>
                <div className="admin-kpi-card"><span className="admin-kpi-icon is-orange"><Icon name="alert" size={18} /></span><div><small>ใกล้หมดอายุ (&le;30 วัน)</small><strong>{extraSummary.expiringSoon} ใบ</strong></div></div>
                <div className="admin-kpi-card"><span className="admin-kpi-icon is-red"><Icon name="xCircle" size={18} /></span><div><small>หมดอายุ</small><strong>{summary.expired || 0} ใบ</strong></div></div>
                <div className="admin-kpi-card"><span className="admin-kpi-icon is-navy"><Icon name="archive" size={18} /></span><div><small>ในคลัง (Archived)</small><strong>{extraSummary.archived} ใบ</strong></div></div>
            </div>

            {(extraSummary.lowStockLots.length > 0 || extraSummary.mismatchLots.length > 0) && (
                <section className="admin-card admin-stack">
                    <h3><Icon name="alert" size={16} /> การแจ้งเตือนสต็อกและวันหมดอายุ</h3>
                    <div className="admin-chips">
                        {extraSummary.lowStockLots.map(o => (
                            <span key={o.id} className="admin-chip is-warn">
                                {o.storeName} · {o.room} เหลือ {o.available} ใบ (หมด {date(o.expires)})
                            </span>
                        ))}
                    </div>
                </section>
            )}

            <div className="admin-filter-pills">
                <button type="button" className={`admin-pill ${tab === 'inventory' ? 'is-active' : ''}`} onClick={() => setTab('inventory')}>คลังและล็อตวอยเชอร์</button>
                <button type="button" className={`admin-pill ${tab === 'deliveries' ? 'is-active' : ''}`} onClick={() => setTab('deliveries')}>ประวัติการส่งมอบ Voucher No.</button>
            </div>

            {tab === 'inventory' ? (
                <section className="admin-card admin-stack">
                    <form className="admin-toolbar admin-stock-form" onSubmit={e => { e.preventDefault(); if (!busy) void fetchStock(); }}>
                        <input value={no} onChange={e => setNo(e.target.value)} maxLength={200} placeholder="ค้นหาเลข Voucher No. (ตรงทั้งหมด)" />
                        <input value={q} onChange={e => setQ(e.target.value)} maxLength={100} type="search" placeholder="โรงแรม, ห้องพัก, รหัสล็อต, Order ID..." />
                        {state?.stores && (
                            <select value={storeId} onChange={e => setStoreId(e.target.value)} aria-label="กรองเอเจนซี่">
                                <option value="">ทุกเอเจนซี่</option>
                                {state.stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                            </select>
                        )}
                        <select value={status} onChange={e => setStatus(e.target.value)} aria-label="กรองสถานะ">
                            <option value="">ทุกสถานะ</option>
                            {Object.entries(unitStatus).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                        </select>
                        <button className="admin-btn-primary" disabled={busy}>{busy ? 'กำลังค้นหา…' : 'ค้นหา'}</button>
                        <button type="button" className="admin-btn-secondary" onClick={() => setGroupView(v => v === 'grouped' ? 'table' : 'grouped')}>
                            {groupView === 'grouped' ? 'ดูแบบตาราง' : 'จัดกลุ่มตามโครงสร้าง'}
                        </button>
                    </form>

                    {error && <p className="error" role="alert">{error}</p>}

                    {items && groupView === 'grouped' ? (
                        <div className="admin-stack">
                            {groupedTree.map(([agId, ag]) => (
                                <div key={agId} className="admin-tree-agency">
                                    <h3><Icon name="shop" size={16} /> {ag.storeName}</h3>
                                    {Array.from(ag.hotels.values()).map(ht => (
                                        <div key={ht.hotel} className="admin-tree-hotel">
                                            <h4><Icon name="building" size={15} /> {ht.hotel}</h4>
                                            {Array.from(ht.rooms.values()).map(rm => (
                                                <div key={rm.room} className="admin-tree-room">
                                                    <b><Icon name="bed" size={14} /> {rm.room}</b>
                                                    {Array.from(rm.lots.entries()).map(([lotId, units]) => {
                                                        const first = units[0];
                                                        return (
                                                            <details key={lotId} className="admin-tree-lot" open>
                                                                <summary>
                                                                    <span>ล็อต <code>{shortLotRef(lotId)}</code> · {first.type === 'paper' ? 'ฉบับกระดาษ' : 'E-Voucher'} · หมดอายุ {date(first.expires)}</span>
                                                                    <span className="admin-muted">
                                                                        {first.price ? `ขาย ${money(first.price)}` : ''}{first.cost != null ? ` / ทุน ${money(first.cost)}` : ''} · {units.length} ใบ
                                                                    </span>
                                                                </summary>
                                                                <div className="admin-unit-chips">
                                                                    {units.map(u => (
                                                                        <div key={u.id} className="admin-unit-pill">
                                                                            <code>{u.number || u.id}</code>
                                                                            <Badge status={u.status} />
                                                                            {u.orderId && (
                                                                                <Link href={'/orders/' + u.orderId} className="admin-link-btn">
                                                                                    {shortOrderRef(u.orderId)}
                                                                                </Link>
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            </details>
                                                        );
                                                    })}
                                                </div>
                                            ))}
                                        </div>
                                    ))}
                                </div>
                            ))}
                            {!groupedTree.length && <div className="admin-empty">ไม่พบข้อมูลสต็อกตามเงื่อนไข</div>}
                        </div>
                    ) : items ? (
                        <div className="admin-table-wrap">
                            <table className="admin-table">
                                <thead>
                                    <tr><th>Voucher No.</th><th>เอเจนซี่ / โรงแรม / ห้อง</th><th>ประเภท</th><th>สถานะ</th><th>หมดอายุ</th><th>เชื่อมกับออเดอร์</th></tr>
                                </thead>
                                <tbody>
                                    {items.map(item => (
                                        <tr key={item.id}>
                                            <td><code>{item.number || '—'}</code>{item.hasFile ? <> · <button type="button" className="admin-link-btn" onClick={() => setPreview({ src: `/api/voucher-files/${encodeURIComponent(item.offerId)}/${encodeURIComponent(item.id)}`, title: `ไฟล์วอยเชอร์ ${item.number || item.id}`, subtitle: `${item.hotel} · ${item.room}` })}>ดูไฟล์</button></> : null}</td>
                                            <td>
                                                <b>{item.storeName || '—'}</b>
                                                <small className="admin-muted admin-block">{item.hotel} · {item.room}</small>
                                            </td>
                                            <td>{item.type === 'paper' ? 'ฉบับกระดาษ' : 'E-Voucher'}</td>
                                            <td>{unitStatus[item.status] || item.status}</td>
                                            <td>{date(item.expires)}</td>
                                            <td>
                                                {item.orderId ? (
                                                    <Link href={'/orders/' + item.orderId} className="admin-link-btn">
                                                        {shortOrderRef(item.orderId)} ({statusText[item.orderStatus || ''] || item.orderStatus})
                                                    </Link>
                                                ) : '—'}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ) : null}
                </section>
            ) : (
                <AdminDeliveries />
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

export function AdminDeliveries() {
    const [items, setItems] = useState<DeliveryItem[] | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [preview, setPreview] = useState<{ src: string; title: string; subtitle?: string } | null>(null);

    async function search(form?: HTMLFormElement) {
        const f = form ? new FormData(form) : null;
        setBusy(true);
        setError('');
        try {
            setItems((await load<{ items: DeliveryItem[] }>({ view: 'deliveries', no: String(f?.get('no') || ''), q: String(f?.get('q') || '') })).items);
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'โหลดข้อมูลไม่สำเร็จ');
        } finally {
            setBusy(false);
        }
    }

    useEffect(() => {
        void search();
    }, []);

    return (
        <section className="admin-card admin-stack">
            <h2>ประวัติการส่งมอบ Voucher No.</h2>
            <p className="admin-muted">ตรวจสอบทุกครั้งที่ผู้ขายส่งวอยเชอร์ พร้อมเลข No. และรหัสพัสดุที่ผูกกับแต่ละ Order</p>
            <form className="admin-toolbar" onSubmit={e => { e.preventDefault(); if (!busy) void search(e.currentTarget); }}>
                <Field label="เลข Voucher No. (ตรงทั้งหมด)"><input name="no" maxLength={200} autoComplete="off" /></Field>
                <Field label="รหัสออเดอร์ อีเมลผู้ซื้อ หรือโรงแรม"><input name="q" maxLength={100} type="search" /></Field>
                <button className="admin-btn-primary" disabled={busy}>{busy ? 'กำลังโหลด…' : 'ค้นหาประวัติ'}</button>
            </form>
            {error && <p className="error" role="alert">{error}</p>}
            {items && (items.length ? (
                <div className="admin-table-wrap">
                    <table className="admin-table">
                        <thead><tr><th>เวลา</th><th>ออเดอร์</th><th>โรงแรม / ห้อง</th><th>Voucher No. / พัสดุ</th><th>ผู้ซื้อ</th><th>ผู้ส่ง</th></tr></thead>
                        <tbody>
                            {items.map(item => (
                                <tr key={item.id}>
                                    <td>{date(item.createdAt)} {new Date(item.createdAt).toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok' })}{item.resend ? <small className="admin-muted admin-block">ส่งซ้ำหลังเคส</small> : null}</td>
                                    <td><Link className="admin-link-btn" href={'/orders/' + item.orderId}>{shortOrderRef(item.orderId, item.createdAt)}</Link><small className="admin-muted admin-block">{statusText[item.orderStatus] || item.orderStatus} · {item.quantity} ใบ</small></td>
                                    <td>{item.hotel}<small className="admin-muted admin-block">{item.room}</small></td>
                                    <td>{item.type === 'paper' ? `${item.carrier} ${item.tracking}`.trim() || '—' : item.numbers.length ? item.numbers.map(n => <code key={n}>{n} </code>) : '—'}</td>
                                    <td>{item.buyerName}<small className="admin-muted admin-block">{item.buyerEmail}</small></td>
                                    <td>{item.dispatchedBy || <span className="admin-muted">ผู้ขาย / ระบบ</span>}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : <div className="admin-empty">ยังไม่มีประวัติการส่งมอบ</div>)}
        </section>
    );
}
