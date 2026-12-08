'use client';
import { VoucherDetailsRows } from './voucher-details';
import { VoucherFileDownloads } from './voucher-files';
import Link from 'next/link';
import { useState } from 'react';
import { AppState, Mutate, type Offer, Field, Head, Badge, Demo, Product, AuthNeeded, Empty, money, date, safeExternal, storeTypeText } from './ui';
import { OrderCard } from './transactions';
import { AdminStock, AdminDeliveries } from './admin-stock';
function TransferReview({order,mutate}:{order:AppState['orders'][number];mutate:Mutate}){
    const [busy,setBusy]=useState(false);
    return <section className="panel stack"><h3>ตรวจยอดโอน · {order.id}</h3><p>ยอดตามคำสั่งซื้อ <b>{money(order.total)}</b> · ผู้ซื้อ {order.buyerId}</p>
        <a className="secondary button" href={`/api/orders/${encodeURIComponent(order.id)}/transfer-slip`}>ดาวน์โหลดสลิป</a>
        <p className="notice">ตรวจรายการเงินเข้าบัญชีธนาคารกสิกรไทย 025-3-33742-7 ว่ายอดและรายการตรงกันก่อนยืนยัน</p>
        <form className="stack" onSubmit={async e=>{e.preventDefault();if(busy)return;const f=new FormData(e.currentTarget);setBusy(true);try{await mutate('bank_transfer.review',{orderId:order.id,decision:f.get('decision'),reason:f.get('reason')});}finally{setBusy(false);}}}>
            <Field label="ผลการตรวจ"><select name="decision" required><option value="approve">พบยอดเงินเข้าตรงกัน · อนุมัติ</option><option value="reject">ไม่พบยอดหรือข้อมูลไม่ตรง · ปฏิเสธ</option></select></Field>
            <Field label="บันทึกผลตรวจ / เหตุผลปฏิเสธ"><input name="reason" maxLength={1000} placeholder="ระบุเลขอ้างอิงหรือเหตุผล" required/></Field>
            <button className="blue-button" disabled={busy}>{busy?'กำลังบันทึก…':'บันทึกผลตรวจยอด'}</button>
        </form>
    </section>;
}
export function Admin({ state, mutate }: {
    state: AppState;
    mutate: Mutate;
}) { const [tab, setTab] = useState('reviews'); if (!state.me)
    return <div className="shell inner"><AuthNeeded path="/admin"/></div>; if (state.me.role !== 'admin')
    return <div className="shell inner"><Empty title="หน้านี้สำหรับเจ้าหน้าที่" body="บัญชีของคุณไม่มีสิทธิ์เข้าถึงงานแอดมิน" href="/profile" label="กลับโปรไฟล์"/></div>; const pendingStores = state.stores.filter(s => s.status !== 'approved'), pendingOffers = state.offers.filter(o => o.status === 'pending'), cases = state.cases; return <div className="shell inner"><Head title="ศูนย์จัดการแอดมิน" body="ตรวจร้านและประกาศ ดูแลออเดอร์ เคส และราคาอ้างอิง"><Demo /></Head><div className="metrics"><div className="metric"><div><small>ร้านรอตรวจ / แก้ไข</small><strong>{pendingStores.length} ร้าน</strong></div></div><div className="metric"><div><small>ประกาศรอตรวจ</small><strong>{pendingOffers.length} ประกาศ</strong></div></div><div className="metric"><div><small>เคสที่ยังเปิดอยู่</small><strong>{cases.filter(c => c.status === 'open').length} เคส</strong></div></div></div><div className="tabs dashboard-tabs">{[['reviews', 'ตรวจร้านและประกาศ'], ['orders', 'ออเดอร์ทั้งหมด'], ['stock', 'คลังวอยเชอร์'], ['deliveries', 'ประวัติส่งมอบ'], ['cases', 'แก้ไขเคส'], ['rates', 'เรตจองตรง'], ['settings', 'ค่าฝากขาย'], ['users', 'ผู้ใช้'], ['audit', 'ประวัติการดำเนินการ']].map(([key, label]) => <button key={key} onClick={() => setTab(key)} className={tab === key ? 'active' : ''}>{label}</button>)}</div>{tab === 'reviews' ? <div className="split-grid equal"><section className="stack"><h2>ตรวจร้านค้า</h2>{state.stores.map(s => <article className="panel" key={s.id}><div className="row"><h3>{s.name}</h3><Badge status={s.status}/></div><p className="muted">{storeTypeText(s.type)} · เจ้าของ {s.ownerId}</p><p>{s.bio}</p><p>เจ้าของรีวิว: {s.reviewOwner}</p><p>ผู้ประสานงาน: {s.coordinator || '—'}</p><p>แหล่งวอยเชอร์: {s.source || '—'}</p>{safeExternal(s.reviewUrl) ? <a href={safeExternal(s.reviewUrl)} target="_blank" rel="noreferrer" className="text-link">เปิดช่องทางรีวิว ↗</a> : null}<ReviewForm action="store.review" itemId={s.id} mutate={mutate}/></article>)}</section><section className="stack"><h2>ตรวจประกาศ · รออนุมัติ {pendingOffers.length} รายการ</h2>
    {state.offers.filter(o=>o.status==='draft'&&(o.draftData?.requestedHotel||o.draftData?.requestedRoom)).map(o=>
        <article className="panel" key={o.id}><h3>คำขอเพิ่มโรงแรมหรือห้อง</h3><p>{o.storeName}</p>
            <p>{String(o.draftData?.requestedHotel??'')} · {String(o.draftData?.requestedRoom??'')}</p>
            <ResolveHotelRequest offer={o} state={state} mutate={mutate}/>
        </article>)}{state.offers.filter(o => ['pending','approved','ready','paused','suspended','changes','rejected'].includes(o.status)).sort((a,b)=>Number(b.status==='pending')-Number(a.status==='pending') || Date.parse(b.createdAt||'0')-Date.parse(a.createdAt||'0')).map(o => <article className="panel" key={o.id}><div className="row"><b>{o.storeName} · {o.room}</b><Badge status={o.status}/></div><Product offer={o} hotel={state.hotels.find(h => h.id === o.hotelId)}/><p className="voucher-terms">{o.terms}</p><div className="info-list"><VoucherDetailsRows offer={o}/></div><p className="muted">แหล่งวอยเชอร์: {o.source} · ผู้สร้างรีวิว: {o.reviewOwner}</p><div className="row"><b>{money(o.price)} · {o.quantity} ใบ</b><Link href={'/offers/' + o.id} className="text-link">รายละเอียด</Link></div>{o.voucherFileCount ? <VoucherFileDownloads offerId={o.id} count={o.voucherFileCount}/> : null}{o.itemReviews?.length ? <details className="stack"><summary>ตรวจหลักฐานรายใบ</summary><ol>
        {o.itemReviews.map(item=><li key={item.id} className="row">
            <a href={`/api/voucher-files/${encodeURIComponent(o.id)}/${item.id}`}>ไฟล์ใบที่ {item.slot}</a>
            {item.verified?<span>ตรวจแล้ว</span>:<VerifyItem unitId={item.id} mutate={mutate}/>}
        </li>)}
    </ol></details>:null}
    {['pending','approved','ready','paused'].includes(o.status) && <ReviewForm action="offer.review" itemId={o.id} status={o.status} mutate={mutate}/>}</article>)}</section></div> : tab === 'orders' ? <div className="stack"><h2>สลิปโอนเงินรอตรวจ · {state.orders.filter(o=>o.status==='payment_review').length} รายการ</h2>{state.orders.filter(o=>o.status==='payment_review'&&o.paymentMethod==='bank_transfer').map(o=><TransferReview key={o.id} order={o} mutate={mutate}/>)}<div className="order-grid">{state.orders.length ? state.orders.map(o => <OrderCard key={o.id} state={state} order={o}/>) : <p className="muted">ยังไม่มีออเดอร์</p>}</div></div> : tab === 'stock' ? <AdminStock/> : tab === 'deliveries' ? <AdminDeliveries/> : tab === 'cases' ? <div className="order-grid">{cases.length ? cases.map(c => <section className="panel" key={c.id}><div className="row"><h3>เคส #{c.id}</h3><Badge status={c.status}/></div><Link className="text-link" href={'/orders/' + c.orderId}>ออเดอร์ {c.orderId}</Link><p>{c.reason}</p><p className="muted">เปิดเมื่อ {date(c.createdAt)}</p>{c.status === 'open' ? <CaseForm caseId={c.id} mutate={mutate}/> : <p className="notice">{c.resolution === 'refund' ? 'คืนเงินจำลอง' : 'ให้ส่งใหม่'} · {c.adminReason || c.resolutionReason}</p>}</section>) : <div className="panel"><p>ยังไม่มีเคสที่ต้องตรวจสอบ</p></div>}</div> : tab === 'rates' ? <RateAdmin state={state} mutate={mutate}/> : tab === 'settings' ? <FeeForm state={state} mutate={mutate}/> : tab === 'users' ? <section className="panel table-wrap"><h2>ผู้ใช้ในระบบ</h2><table className="compact-table"><thead><tr><th>ชื่อ</th><th>อีเมล</th><th>บทบาท</th><th>รหัสสมาชิก</th></tr></thead><tbody>{state.admin?.users?.map(u => <tr key={u.id}><td>{u.name}</td><td>{u.email}</td><td>{u.role}</td><td>{u.id}</td></tr>)}</tbody></table></section> : <section className="panel"><h2>ประวัติการดำเนินการ</h2><p className="muted">ผู้ดำเนินการ เวลา เหตุผล และการเปลี่ยนแปลงที่บันทึกบนเซิร์ฟเวอร์</p><div className="stack">{state.admin?.audit?.slice(0, 100).map((entry, i) => <div className="list-row" key={i}>{Object.entries(entry).map(([key, value]) => <p key={key}><b>{key}</b>: {typeof value === 'object' ? JSON.stringify(value) : String(value)}</p>)}</div>)}</div></section>}</div>; }
function ResolveHotelRequest({offer,state,mutate}:{offer:Offer;state:AppState;mutate:Mutate}) {
    const [busy,setBusy]=useState(false);
    return <form className="stack" onSubmit={async e=>{
        e.preventDefault();
        if(busy)return;
        const payload=Object.fromEntries(new FormData(e.currentTarget));
        setBusy(true);
        try{await mutate('hotel.request.resolve',{...payload,offerId:offer.id});}finally{setBusy(false);}
    }}>
        <Field label="โรงแรมในฐานกลาง"><select name="hotelId" required defaultValue={offer.hotelId??''}>
            <option value="">เลือกโรงแรม</option>{state.hotels.map(h=><option key={h.id} value={h.id}>{h.name}</option>)}
        </select></Field>
        <Field label="ชื่อห้องที่ยืนยันแล้ว"><input name="room" defaultValue={String(offer.draftData?.requestedRoom??'')} maxLength={200}/></Field>
        <button className="secondary button" disabled={busy}>ยืนยันข้อมูลให้ร้าน</button>
    </form>;
}
function VerifyItem({unitId,mutate}:{unitId:string;mutate:Mutate}) {
    const [busy,setBusy]=useState(false);
    return <button type="button" className="secondary button" disabled={busy} onClick={async()=>{
        if(busy)return;
        setBusy(true);
        try {await mutate('offer.verifyItem',{unitId});} finally {setBusy(false);}
    }}>ยืนยันใบนี้</button>;
}
function ReviewForm({ action, itemId, status, mutate }: {
    action: string;
    itemId: string;
    status?: string;
    mutate: Mutate;
}) { const [busy, setBusy] = useState(false); return <form className="stack moderation" onSubmit={async (e) => { e.preventDefault(); setBusy(true); const f = new FormData(e.currentTarget); try {
    await mutate(action, { [action === 'store.review' ? 'storeId' : 'offerId']: itemId, status: f.get('status'), reason: f.get('reason') });
}
finally {
    setBusy(false);
} }}><Field label="ผลการตรวจ"><select name="status">{(!status||status==='pending')&&<>
    <option value="approved">อนุมัติ</option><option value="changes">ส่งกลับให้แก้ไข</option>
    {action==='offer.review'&&<option value="rejected">ไม่อนุมัติ</option>}</>}
    {action==='offer.review'&&<option value="paused">ระงับประกาศ</option>}</select></Field><Field label="เหตุผล / บันทึกการตรวจ"><input name="reason" required maxLength={1000} placeholder="ตรวจรายละเอียดและหลักฐานแล้ว…"/></Field><button className="secondary button" disabled={busy}>บันทึกผลตรวจ</button></form>; }
function CaseForm({ caseId, mutate }: {
    caseId: string;
    mutate: Mutate;
}) { const [busy, setBusy] = useState(false); return <form className="stack" onSubmit={async (e) => { e.preventDefault(); setBusy(true); const f = new FormData(e.currentTarget); try {
    await mutate('case.resolve', { caseId, resolution: f.get('resolution'), reason: f.get('reason') });
}
finally {
    setBusy(false);
} }}><Field label="แนวทางแก้ไข"><select name="resolution"><option value="resend">ให้ร้านส่งใหม่และรอผู้ซื้อตรวจสอบอีกครั้ง</option><option value="refund">อนุมัติคืนเงินจำลอง</option></select></Field><Field label="เหตุผลและผลการตรวจหลักฐาน"><textarea name="reason" required minLength={5} maxLength={2000} rows={3}/></Field><button className="blue-button" disabled={busy}>ยืนยันการแก้ไขเคส</button></form>; }
function FeeForm({ state, mutate }: {
    state: AppState;
    mutate: Mutate;
}) { const [value, setValue] = useState(state.settings.feeBps / 100), [allowPrice, setAllowPrice] = useState(Boolean(state.settings.allowSellerPriceUpdates)), [busy, setBusy] = useState(false); return <section className="panel settings-panel"><h2>อัตราค่าฝากขายจากกำไรสำหรับออเดอร์ใหม่</h2><p className="notice">คิดจากราคาขายหักต้นทุนต่อใบ (กำไรต่ำกว่าศูนย์คิดค่าฝากขาย 0 บาท) ออเดอร์เดิมรักษายอดที่บันทึกไว้ตอนซื้อ และบันทึกค่าฝากขายเมื่อผู้ซื้อยืนยันรับ</p><form className="stack" onSubmit={async (e) => { e.preventDefault(); setBusy(true); try {
    await mutate('settings.save', { feeBps: Math.round(value * 100), allowSellerPriceUpdates: allowPrice });
}
finally {
    setBusy(false);
} }}><Field label="อัตราค่าฝากขาย (%)"><input type="number" min={0} max={50} step={0.01} value={value} onChange={e => setValue(Number(e.target.value))} required/></Field><label className="check-field"><input type="checkbox" checked={allowPrice} onChange={e=>setAllowPrice(e.target.checked)}/>อนุญาตให้ผู้ขายเปลี่ยนราคาโดยไม่ส่งตรวจใหม่</label><button className="blue-button" disabled={busy}>บันทึกอัตราค่าฝากขาย</button></form></section>; }
function RateAdmin({ state, mutate }: {
    state: AppState;
    mutate: Mutate;
}) { const [busy, setBusy] = useState(false), [hotelId, setHotelId] = useState(state.hotels[0]?.id || ''); const rates = state.admin?.rates || state.rates || []; return <div className="split-grid equal"><section className="panel"><h2>เพิ่มเรตจองตรงที่อนุญาตให้เผยแพร่</h2><form className="stack" onSubmit={async (e) => { e.preventDefault(); setBusy(true); const f = new FormData(e.currentTarget); try {
    await mutate('rate.save', { hotelId, room: f.get('room'), price: Math.round(Number(f.get('price')) * 100), stayDate: f.get('stayDate'), validUntil: f.get('validUntil'), source: f.get('source'), nights: Number(f.get('nights')), guests: Number(f.get('guests')), breakfast: f.has('breakfast'), weekend: f.has('weekend'), blackouts: String(f.get('blackouts') || '').split(',').map(s => s.trim()).filter(Boolean), mandatoryComplete: f.has('mandatoryComplete'), recommendedLow: f.get('recommendedLow') ? Math.round(Number(f.get('recommendedLow'))*100) : null, recommendedHigh: f.get('recommendedHigh') ? Math.round(Number(f.get('recommendedHigh'))*100) : null,children:f.get('children'),bookingNotice:f.get('bookingNotice'),transfer:f.get('transfer') });
}
finally {
    setBusy(false);
} }}><Field label="โรงแรม"><select value={hotelId} onChange={e => setHotelId(e.target.value)}>{state.hotels.map(h => <option value={h.id} key={h.id}>{h.name}</option>)}</select></Field><Field label="รูมไทป์"><input name="room" required maxLength={100} list="admin-rooms"/><datalist id="admin-rooms">{Array.from(new Set(state.offers.filter(o => o.hotelId === hotelId).map(o => o.room))).map(room => <option key={room} value={room}/>)}</datalist></Field><div className="form-grid"><Field label="ราคารวมภาษีและค่าบังคับทั้งทริป (บาท)"><input name="price" type="number" min={1} step="0.01" required/></Field><Field label="จำนวนคืน"><input name="nights" type="number" min={1} max={30} defaultValue={1} required/></Field><Field label="จำนวนผู้ใหญ่"><input name="guests" type="number" min={1} max={12} defaultValue={2} required/></Field><Field label="ราคาแนะนำต่ำสุด (บาท)"><input name="recommendedLow" type="number" min={1} step="0.01"/></Field><Field label="ราคาแนะนำสูงสุด (บาท)"><input name="recommendedHigh" type="number" min={1} step="0.01"/></Field><Field label="วันพักที่ใช้อ้างอิง"><input name="stayDate" type="date" required/></Field><Field label="เรตใช้ได้ถึง"><input name="validUntil" type="date" required/></Field></div><div className="actions"><label className="check-field"><input name="breakfast" type="checkbox" defaultChecked/>รวมอาหารเช้า</label><label className="check-field"><input name="weekend" type="checkbox"/>ใช้คืนเสาร์ได้</label></div><Field label="วันงดใช้ (วันที่คั่นด้วยจุลภาค)"><input name="blackouts" placeholder="2027-01-01, 2027-04-13"/></Field><Field label="เงื่อนไขสิทธิ์เด็กของเรตจองตรง"><input name="children" required maxLength={2000}/></Field><Field label="เงื่อนไขจองล่วงหน้าของเรตจองตรง"><input name="bookingNotice" required maxLength={2000}/></Field><Field label="เงื่อนไขโอนสิทธิ์ของเรตจองตรง"><input name="transfer" required maxLength={2000}/></Field><Field label="แหล่งอ้างอิง / เงื่อนไขที่โรงแรมอนุญาตให้เผยแพร่"><textarea name="source" maxLength={1000} rows={3} required/></Field><label className="check-field"><input name="mandatoryComplete" type="checkbox" defaultChecked/>ราคานี้รวมภาษีและค่าบังคับทั้งหมดแล้ว</label><p className="mock-note">วันตรวจสอบบันทึกอัตโนมัติ เปรียบเทียบเมื่อห้อง คืน คน อาหารเช้า คืนเสาร์ วันงดใช้ และค่าใช้จ่ายตรงกันเท่านั้น</p><button className="blue-button" disabled={busy}>บันทึกเรตอ้างอิง</button></form></section><section className="panel"><h2>เรตที่บันทึกไว้</h2>{rates.length ? rates.map((rate, i) => <div className="list-row" key={String(rate.id || i)}><b>{state.hotels.find(h => h.id === rate.hotelId)?.name}</b><p>{String(rate.room)} · {money(Number(rate.price))}</p><p className="muted">วันพัก {date(String(rate.stayDate))} · เรตถึง {date(String(rate.validUntil))}</p><small>{String(rate.source)}</small></div>) : <p className="muted">ยังไม่มีเรตอ้างอิง</p>}</section></div>; }
