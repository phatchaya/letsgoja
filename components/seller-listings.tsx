'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Badge, Field, date, money, statusText, typeText, type Hotel, type Mutate, type Offer } from './ui';

function displayStatus(offer: Offer) {
    if (!['approved','ready','paused'].includes(offer.status)) return offer.status;
    const today = new Date().toLocaleDateString('en-CA', {timeZone:'Asia/Bangkok'});
    if (offer.expires < today) return 'listing-expired';
    return offer.status === 'approved' ? (offer.available ? 'active' : 'sold-out') : offer.status;
}

export function SellerListings({ offers, hotels, mutate, onEdit, onNewBatch, onCopyBatch, canChangePrice }: {
    canChangePrice?: boolean;
    offers: Offer[];
    hotels: Hotel[];
    mutate: Mutate;
    onEdit: (offer: Offer) => void;
    onNewBatch: (offer: Offer) => void;
    onCopyBatch: (offer: Offer) => void;
}) {
    const [query,setQuery] = useState('');
    const [hotelId,setHotel] = useState('');
    const [kind,setKind] = useState('');
    const [status,setStatus] = useState('');
    const [expiry,setExpiry] = useState('');
    const [sort,setSort] = useState('recent');
    const [page,setPage] = useState(1);
    const [busy,setBusy] = useState(false);
    const hotelMap = new Map(hotels.map(h => [h.id,h]));
    const found = offers.filter(offer =>
        (!hotelId || offer.hotelId === hotelId) && (!kind || offer.type === kind)
        && (!status || displayStatus(offer) === status)
        && (!expiry || Boolean(offer.expires && offer.expires <= expiry))
        && [hotelMap.get(offer.hotelId)?.name,hotelMap.get(offer.hotelId)?.thai,offer.room]
            .join(' ').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
    ).sort((a,b) => sort === 'price' ? a.price-b.price :
        sort === 'expiry' ? (a.expires || '9999').localeCompare(b.expires || '9999') :
            (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
    const pages = Math.max(1,Math.ceil(found.length/10));
    const current = Math.min(page,pages);
    const shown = found.slice((current-1)*10,current*10);
    const statuses = ['draft','pending','changes','ready','active','paused','sold-out','listing-expired','suspended','rejected','archived'];

    async function action(name:string, offer:Offer) {
        if (busy) return;
        if (name === 'price') {
            const value=window.prompt('ราคาขายต่อใบ (บาท)',String(offer.price/100));
            if (value===null || !/^\d+(\.\d{1,2})?$/.test(value.trim())) return;
            setBusy(true);
            try {await mutate('offer.price',{offerId:offer.id,price:Math.round(Number(value)*100)});}
            finally {setBusy(false);}
            return;
        }
        if (name === 'archive' && !window.confirm('เก็บประกาศเข้าคลังและปิดการขาย?')) return;
        setBusy(true);
        try { await mutate('offer.'+name,{offerId:offer.id}); }
        finally {setBusy(false);}
    }

    function actions(offer:Offer) {
        return <div className="actions">
            {['active','sold-out'].includes(displayStatus(offer)) && <Link href={'/offers/'+offer.id}>ดูประกาศ</Link>}
            {!['archived','suspended'].includes(offer.status) && <button type="button" className="text-link" onClick={()=>onEdit(offer)}>{offer.status==='draft'?'แก้ไขและส่งตรวจ':'แก้ไข'}</button>}
            {!['archived','suspended'].includes(offer.status) && <button type="button" className="text-link" onClick={()=>onEdit(offer)}>เติมล็อตเดิม</button>}
            <button type="button" className="text-link" onClick={()=>onCopyBatch(offer)}>คัดลอกล็อต</button>
            <button type="button" className="text-link" onClick={()=>onNewBatch(offer)}>Add Voucher Stock</button>
            {canChangePrice&&['approved','paused','ready'].includes(offer.status)&&
                <button type="button" disabled={busy} className="text-link" onClick={()=>action('price',offer)}>เปลี่ยนราคา</button>}
            {offer.status==='approved' && <button type="button" disabled={busy} className="text-link" onClick={()=>action('pause',offer)}>หยุดขาย</button>}
            {['paused','ready'].includes(offer.status) && <button type="button" disabled={busy} className="text-link" onClick={()=>action('resume',offer)}>เปิดขาย</button>}
            {['draft','paused','ready','changes','rejected','approved'].includes(offer.status) &&
                <button type="button" disabled={busy} className="text-link" onClick={()=>action('archive',offer)}>เก็บเข้าคลัง</button>}
        </div>;
    }

    function hotelCell(offer:Offer) {
        const hotel=hotelMap.get(offer.hotelId);
        return <div className="seller-hotel">
            {hotel?.img && <img src={hotel.img} alt="" loading="lazy"/>}
            <div><b>{hotel?.thai || hotel?.name || 'ยังไม่ได้เลือกโรงแรม'}</b><br/>{offer.room || 'ยังไม่ได้ระบุห้อง'}</div>
        </div>;
    }

    function inventory(offer:Offer) {
        return <><span>พร้อมขาย {offer.status==='approved'?offer.available:0}</span><br/><span>จอง {offer.reservedCount??0} · ขายแล้ว {offer.soldCount??0} · หมดอายุ {offer.expiredCount??0}</span>
            {Boolean(offer.verificationCount) && <><br/><span>รอตรวจ {offer.verificationCount}</span></>}</>;
    }

    return <div className="stack">
        <section className="panel form-grid" aria-label="ค้นหาและกรองประกาศ">
            <Field label="ค้นหาประกาศ"><input type="search" value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}} placeholder="โรงแรมหรือประเภทห้อง"/></Field>
            <Field label="โรงแรม"><select value={hotelId} onChange={e=>{setHotel(e.target.value);setPage(1);}}><option value="">ทุกโรงแรม</option>{hotels.filter(h=>offers.some(o=>o.hotelId===h.id)).map(h=><option value={h.id} key={h.id}>{h.name}</option>)}</select></Field>
            <Field label="ประเภท"><select value={kind} onChange={e=>{setKind(e.target.value);setPage(1);}}><option value="">ทุกประเภท</option><option value="digital">E-Voucher</option><option value="paper">ฉบับกระดาษ</option></select></Field>
            <Field label="สถานะ"><select value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}><option value="">ทุกสถานะ</option>{statuses.map(s=><option value={s} key={s}>{statusText[s]}</option>)}</select></Field>
            <Field label="หมดอายุภายในวันที่"><input type="date" value={expiry} onChange={e=>{setExpiry(e.target.value);setPage(1);}}/></Field>
            <Field label="เรียงตาม"><select value={sort} onChange={e=>{setSort(e.target.value);setPage(1);}}><option value="recent">เพิ่มล่าสุด</option><option value="price">ราคาต่ำก่อน</option><option value="expiry">ใกล้หมดอายุก่อน</option></select></Field>
        </section>
        {shown.length ? <>
            <div className="panel seller-list-table"><table>
                <thead><tr><th>โรงแรมและห้อง</th><th>ประเภทและราคา</th><th>สต๊อก (ใบ)</th><th>หมดอายุ</th><th>สถานะ</th><th>จัดการ</th></tr></thead>
                <tbody>{shown.map(offer=><tr key={offer.id}><td>{hotelCell(offer)}</td><td>{typeText(offer)}<br/>{offer.price?money(offer.price):'—'}</td><td>{inventory(offer)}</td><td>{date(offer.expires)}</td><td><Badge status={displayStatus(offer)}/>{offer.reason&&<p>{offer.reason}</p>}</td><td>{actions(offer)}</td></tr>)}</tbody>
            </table></div>
            <div className="stack seller-list-cards">{shown.map(offer=><article className="panel stack" key={offer.id}>
                <div className="row">{hotelCell(offer)}<Badge status={displayStatus(offer)}/></div>
                <p>{typeText(offer)} · {offer.price?money(offer.price):'—'} · หมดอายุ {date(offer.expires)}</p>
                <div>{inventory(offer)}</div>{offer.reason&&<p>{offer.reason}</p>}{actions(offer)}
            </article>)}</div>
            <div className="row"><button className="secondary button" disabled={current<=1} onClick={()=>setPage(current-1)}>ก่อนหน้า</button>
                <span aria-live="polite">หน้า {current} / {pages} · {found.length} รายการ</span>
                <button className="secondary button" disabled={current>=pages} onClick={()=>setPage(current+1)}>ถัดไป</button></div>
        </> : <p className="panel" role="status">{offers.length?'ไม่พบประกาศตามตัวกรอง':'ยังไม่มีประกาศของร้าน'}</p>}
    </div>;
}
