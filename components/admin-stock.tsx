'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Field, date, statusText } from './ui';

type StockItem = { id: string; number: string; status: string; hasFile: boolean; reviewed: boolean; offerId: string; hotel: string; room: string; type: string; expires: string; orderId: string | null; orderStatus: string | null; buyerName: string | null; buyerEmail: string | null; deliveredAt: string | null };
type DeliveryItem = { id: string; orderId: string; createdAt: string; tracking: string; carrier: string; shippingStatus: string | null; quantity: number; orderStatus: string; room: string; type: string; hotel: string; buyerName: string | null; buyerEmail: string | null; resend: boolean; dispatchedBy: string | null; numbers: string[] };

const unitStatus: Record<string, string> = { pending: 'รอตรวจ', available: 'พร้อมขาย', reserved: 'กันไว้', sold: 'ขายแล้ว รอส่ง', delivered: 'ส่งมอบแล้ว', quarantined: 'กักตรวจหลังคืนเงิน', expired: 'หมดอายุ', blocked: 'ระงับ', void: 'ยกเลิกไฟล์' };

async function load<T>(params: Record<string, string>): Promise<T> {
    const search = new URLSearchParams(Object.entries(params).filter(([, value]) => value));
    const response = await fetch('/api/admin/voucher-stock?' + search, { cache: 'no-store' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'โหลดข้อมูลไม่สำเร็จ');
    return data as T;
}

export function AdminStock() {
    const [items, setItems] = useState<StockItem[] | null>(null), [summary, setSummary] = useState<Record<string, number>>({});
    const [busy, setBusy] = useState(false), [error, setError] = useState('');
    return <section className="panel stack">
        <h2>ค้นหาคลังวอยเชอร์</h2>
        <p className="muted">ค้นด้วยเลข No. แบบตรงทั้งหมด หรือชื่อโรงแรม ห้อง รหัสประกาศ รหัสออเดอร์ และอีเมลผู้ซื้อ</p>
        <form className="form-grid" onSubmit={async e => {
            e.preventDefault(); if (busy) return;
            const f = new FormData(e.currentTarget);
            setBusy(true); setError('');
            try {
                const data = await load<{ items: StockItem[]; summary: Record<string, number> }>({ no: String(f.get('no') || ''), q: String(f.get('q') || ''), status: String(f.get('status') || '') });
                setItems(data.items); setSummary(data.summary);
            } catch (cause) { setError(cause instanceof Error ? cause.message : 'โหลดข้อมูลไม่สำเร็จ'); }
            finally { setBusy(false); }
        }}>
            <Field label="เลข No. (ตรงทั้งหมด)"><input name="no" maxLength={200} autoComplete="off"/></Field>
            <Field label="คำค้น"><input name="q" maxLength={100} type="search"/></Field>
            <Field label="สถานะ"><select name="status" defaultValue=""><option value="">ทั้งหมด (ยกเว้นยกเลิกไฟล์)</option>{Object.entries(unitStatus).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></Field>
            <button className="blue-button" disabled={busy}>{busy ? 'กำลังค้นหา…' : 'ค้นหา'}</button>
        </form>
        {error && <p className="error" role="alert">{error}</p>}
        {items && <>
            <p className="muted">{Object.entries(summary).map(([key, n]) => `${unitStatus[key] || key} ${n}`).join(' · ') || 'ยังไม่มีวอยเชอร์ในคลัง'}</p>
            <div className="table-wrap"><table className="compact-table stock-table">
                <thead><tr><th>เลข No.</th><th>โรงแรม / ห้อง</th><th>สถานะ</th><th>หมดอายุ</th><th>ออเดอร์ / ผู้ซื้อ</th></tr></thead>
                <tbody>{items.map(item => <tr key={item.id}>
                    <td><code>{item.number || '—'}</code>{item.hasFile ? <> · <a className="text-link" href={`/api/voucher-files/${encodeURIComponent(item.offerId)}/${encodeURIComponent(item.id)}`}>ไฟล์</a></> : null}</td>
                    <td>{item.hotel}<br/><small className="muted">{item.room} · {item.type === 'paper' ? 'ฉบับกระดาษ' : 'E-Voucher'}</small></td>
                    <td>{unitStatus[item.status] || item.status}{item.status === 'pending' ? (item.reviewed ? ' · ตรวจแล้ว' : ' · ยังไม่ตรวจ') : ''}</td>
                    <td>{date(item.expires)}</td>
                    <td>{item.orderId ? <><Link className="text-link" href={'/orders/' + item.orderId}>{item.orderId}</Link><br/><small className="muted">{statusText[item.orderStatus || ''] || item.orderStatus} · {item.buyerName} {item.buyerEmail}{item.deliveredAt ? ` · ส่ง ${date(item.deliveredAt)}` : ''}</small></> : '—'}</td>
                </tr>)}</tbody>
            </table></div>
            {!items.length && <p className="muted">ไม่พบวอยเชอร์ที่ตรงกับเงื่อนไข</p>}
            {items.length >= 200 && <p className="muted">แสดง 200 รายการแรก กรุณาระบุคำค้นเพิ่ม</p>}
        </>}
    </section>;
}

export function AdminDeliveries() {
    const [items, setItems] = useState<DeliveryItem[] | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
    async function search(form?: HTMLFormElement) {
        const f = form ? new FormData(form) : null;
        setBusy(true); setError('');
        try { setItems((await load<{ items: DeliveryItem[] }>({ view: 'deliveries', no: String(f?.get('no') || ''), q: String(f?.get('q') || '') })).items); }
        catch (cause) { setError(cause instanceof Error ? cause.message : 'โหลดข้อมูลไม่สำเร็จ'); }
        finally { setBusy(false); }
    }
    return <section className="panel stack">
        <h2>ประวัติการส่งมอบ</h2>
        <p className="muted">ทุกครั้งที่ส่งวอยเชอร์ รวมการส่งซ้ำหลังเคส พร้อมเลข No. ที่ผูกกับออเดอร์และผู้ดำเนินการ</p>
        <form className="form-grid" onSubmit={e => { e.preventDefault(); if (!busy) void search(e.currentTarget); }}>
            <Field label="เลข No. (ตรงทั้งหมด)"><input name="no" maxLength={200} autoComplete="off"/></Field>
            <Field label="รหัสออเดอร์ อีเมลผู้ซื้อ หรือโรงแรม"><input name="q" maxLength={100} type="search"/></Field>
            <button className="blue-button" disabled={busy}>{busy ? 'กำลังโหลด…' : 'แสดงประวัติ'}</button>
        </form>
        {error && <p className="error" role="alert">{error}</p>}
        {items && (items.length ? <div className="table-wrap"><table className="compact-table stock-table">
            <thead><tr><th>เวลา</th><th>ออเดอร์</th><th>โรงแรม / ห้อง</th><th>เลข No.</th><th>ผู้ซื้อ</th><th>ผู้ส่ง</th></tr></thead>
            <tbody>{items.map(item => <tr key={item.id}>
                <td>{date(item.createdAt)} {new Date(item.createdAt).toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok' })}{item.resend ? <><br/><small className="muted">ส่งซ้ำ</small></> : null}</td>
                <td><Link className="text-link" href={'/orders/' + item.orderId}>{item.orderId}</Link><br/><small className="muted">{statusText[item.orderStatus] || item.orderStatus} · {item.quantity} ใบ</small></td>
                <td>{item.hotel}<br/><small className="muted">{item.room}</small></td>
                <td>{item.type === 'paper' ? `${item.carrier} ${item.tracking}`.trim() || '—' : item.numbers.length ? item.numbers.map(n => <code key={n}>{n} </code>) : '—'}</td>
                <td>{item.buyerName}<br/><small className="muted">{item.buyerEmail}</small></td>
                <td>{item.dispatchedBy || <span className="muted">ส่งอัตโนมัติ</span>}</td>
            </tr>)}</tbody>
        </table></div> : <p className="muted">ยังไม่มีประวัติการส่งมอบ</p>)}
    </section>;
}
