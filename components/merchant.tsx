'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { AppState, Mutate, Offer, Field, Head, Badge, Demo, Product, Amount, Empty, AuthNeeded, money, date, Icon } from './ui';
import { VoucherImageImport, voucherFieldLabels } from './voucher-image-import';
import { VoucherDetailsRows } from './voucher-details';
import { stayDayLabels, voucherStayDays, type VoucherStayDay } from '../lib/voucher-details';
import type { VoucherSuggestions } from '../lib/voucher-import';
import { DeliveryForm, OrderCard } from './transactions';
export function Merchant({ state, mutate }: {
    state: AppState;
    mutate: Mutate;
}) { const [tab, setTab] = useState('orders'), [edit, setEdit] = useState<Offer | null | undefined>(undefined); if (!state.me)
    return <div className="shell inner"><AuthNeeded path="/merchant"/></div>; const store = state.stores.find(s => s.ownerId === state.me?.id); const orders = state.orders.filter(o => o.storeId === store?.id), offers = state.offers.filter(o => o.storeId === store?.id), held = orders.filter(o => ['paid', 'sent', 'disputed'].includes(o.status)).reduce((n, o) => n + o.total, 0), released = orders.filter(o => o.status === 'received').reduce((n, o) => n + o.net, 0); return <div className="shell inner"><Head title="ศูนย์ผู้ขาย" body={store ? `${store.name} · ${store.type === 'agency' ? 'เอเจนซี่' : 'บล็อกเกอร์'}` : 'เริ่มขายวอยเชอร์กับ Let’s Go Ja'}>{store?.status === 'approved' ? <button className="blue-button" onClick={() => { setEdit(null); setTab('editor'); }}><Icon name="plus" size={18}/> ตั้งราคาและลงขาย</button> : null}</Head>{!store || store.status !== 'approved' ? <><p className="notice">{!store ? 'เปิดร้านบล็อกเกอร์หรือเอเจนซี่ บัญชีนี้ยังใช้ซื้อวอยเชอร์ได้ตามปกติ' : store.status === 'pending' ? 'ส่งข้อมูลแล้ว กำลังรอแอดมินตรวจสอบร้าน' : `กรุณาแก้ไขข้อมูลร้าน: ${store.reason || 'ตรวจข้อมูลให้ครบแล้วส่งอีกครั้ง'}`}</p><StoreForm state={state} mutate={mutate}/></> : <><div className="metrics"><div className="metric"><Icon name="bag"/><div><small>ออเดอร์รอจัดส่ง</small><strong>{orders.filter(o => o.status === 'paid').length} รายการ</strong></div></div><div className="metric"><Icon name="shield"/><div><small>ยอดขายจำลองที่พักในระบบ</small><strong>{money(held)}</strong></div></div><div className="metric"><Icon name="wallet"/><div><small>รับสุทธิจำลองแล้ว</small><strong>{money(released)}</strong></div></div></div>{state.notifications?.length ? <div className="notice notification-box"><Icon name="bell"/><div><b>การแจ้งเตือนร้าน</b>{state.notifications.slice(0,4).map(n => <p key={n.id}>{n.orderId ? <Link href={'/orders/' + n.orderId}>{n.message || n.title || `มีการอัปเดตคำสั่งซื้อ ${n.orderId}`}</Link> : n.message || n.title}</p>)}</div></div> : null}<div className="tabs dashboard-tabs">{[['orders', `คำสั่งซื้อ (${orders.length})`], ['listings', `ประกาศ (${offers.length})`], ['store', 'โปรไฟล์ร้าน']].map(([key, label]) => <button key={key} onClick={() => setTab(key)} className={tab === key ? 'active' : ''}>{label}</button>)}</div>{tab === 'editor' ? <OfferEditor key={edit?.id || 'new'} initial={edit || undefined} state={state} mutate={mutate} onDone={() => { setEdit(undefined); setTab('listings'); }}/> : tab === 'store' ? <StoreForm state={state} mutate={mutate}/> : tab === 'listings' ? offers.length ? <div className="order-grid">{offers.map(o => <article className="panel" key={o.id}><div className="row"><Badge status={o.status}/><span className="muted">{o.available} / {o.quantity} ใบ</span></div><Product offer={o} hotel={state.hotels.find(h => h.id === o.hotelId)}/><Amount label="ราคาต่อใบ" value={money(o.price)}/>{o.reason ? <p className="error">{o.reason}</p> : null}<div className="actions"><button className="secondary button" onClick={() => { setEdit(o); setTab('editor'); }}>แก้ไขประกาศ</button><Link className="text-link" href={'/offers/' + o.id}>เปิดหน้าประกาศ</Link></div></article>)}</div> : <Empty title="ยังไม่มีประกาศของร้าน" body="เลือกโรงแรม กรอกเงื่อนไข และส่งประกาศให้แอดมินตรวจสอบ" href="/merchant" label="ศูนย์ผู้ขาย"/> : orders.length ? <div className="order-grid">{orders.map(o => <div key={o.id} className="stack"><OrderCard state={state} order={o}/>{o.status === 'paid' ? <section className="panel"><DeliveryForm order={o} mutate={mutate}/></section> : null}</div>)}</div> : <Empty title="ยังไม่มีคำสั่งซื้อสำหรับร้าน" body="ออเดอร์ที่ชำระแล้วจะแสดงพร้อมแจ้งเตือนให้คุณจัดส่ง"/>}</>}</div>; }
function StoreForm({ state, mutate }: {
    state: AppState;
    mutate: Mutate;
}) { const store = state.stores.find(s => s.ownerId === state.me?.id), [busy, setBusy] = useState(false); return <form className="panel stack store-form" onSubmit={async (e) => { e.preventDefault(); setBusy(true); const f = new FormData(e.currentTarget); try {
    await mutate('store.save', Object.fromEntries(f.entries()));
}
finally {
    setBusy(false);
} }}><h2>{store ? 'โปรไฟล์และข้อมูลร้าน' : 'ยื่นขอเปิดร้าน'}</h2>{store ? <Badge status={store.status}/> : null}<div className="form-grid"><Field label="ชื่อร้านสาธารณะ"><input name="name" defaultValue={store?.name} maxLength={80} required/></Field><Field label="ประเภทร้าน"><select name="type" defaultValue={store?.type || 'blogger'}><option value="blogger">บล็อกเกอร์</option><option value="agency">เอเจนซี่</option></select></Field></div><Field label="แนะนำร้าน"><textarea name="bio" rows={3} defaultValue={store?.bio} maxLength={1500} required/></Field><div className="form-grid"><Field label="ลิงก์ช่องทางรีวิว"><input name="reviewUrl" type="url" defaultValue={store?.reviewUrl} placeholder="https://…" maxLength={500}/></Field><Field label="ชื่อผู้สร้างรีวิว (เครดิตสาธารณะ)"><input name="reviewOwner" defaultValue={store?.reviewOwner || state.me?.name} maxLength={100} required/></Field><Field label="ผู้ประสานงานภายใน (เฉพาะร้านและแอดมิน)"><input name="coordinator" defaultValue={store?.coordinator} maxLength={200}/></Field><Field label="แหล่งที่มาวอยเชอร์ (เฉพาะร้านและแอดมิน)"><input name="source" defaultValue={store?.source} maxLength={1000} required/></Field></div><button className="blue-button" disabled={busy}>{busy ? 'กำลังบันทึก…' : store?.status === 'approved' ? 'บันทึกโปรไฟล์ร้าน' : 'ส่งข้อมูลร้านให้แอดมินตรวจสอบ'}</button></form>; }
type Draft = {
    hotelId: string;
    room: string;
    price: number;
    quantity: number;
    type: string;
    nights: number;
    guests: number;
    breakfast: boolean | '';
    weekend: boolean | '';
    validFrom: string;
    stayDays: VoucherStayDay[];
    stayExclusions: string;
    bookingEmail: string;
    expires: string;
    terms: string;
    review: string;
    reviewOwner: string;
    source: string;
    blackouts: string;
    mandatoryFees: string;
    shippingFee: number;
    children: string;
    bookingNotice: string;
    transfer: string;
};
export function OfferEditor({ initial, state, mutate, onDone }: {
    initial?: Offer;
    state: AppState;
    mutate: Mutate;
    onDone: () => void;
}) {
    const store = state.stores.find(s => s.ownerId === state.me?.id);
    const [draft, setDraft] = useState<Draft>(() => ({
        hotelId: initial?.hotelId ?? '', room: initial?.room ?? '',
        price: (initial?.price ?? 0) / 100, quantity: initial?.quantity ?? 0,
        type: initial?.type ?? 'digital', nights: initial?.nights ?? 0, guests: initial?.guests ?? 0,
        breakfast: initial?.breakfast ?? '', weekend: initial?.weekend ?? '',
        expires: initial?.expires ?? '', validFrom: initial?.validFrom ?? '',
        stayDays: initial?.stayDays ?? [], stayExclusions: initial?.stayExclusions ?? '',
        bookingEmail: initial?.bookingEmail ?? '', terms: initial?.terms ?? '',
        review: initial?.review ?? '', reviewOwner: initial?.reviewOwner ?? store?.reviewOwner ?? '',
        source: initial?.source ?? store?.source ?? '', blackouts: initial?.blackouts?.join(', ') ?? '',
        mandatoryFees: initial?.mandatoryFees == null ? '' : String(initial.mandatoryFees / 100),
        shippingFee: (initial?.shippingFee ?? 0) / 100, children: initial?.children ?? '',
        bookingNotice: initial?.bookingNotice ?? '', transfer: initial?.transfer ?? '',
    }));
    const dirty = useRef(Boolean(initial));
    const [importBlocked, setImportBlocked] = useState(false);
    const [imported, setImported] = useState(false);
    const [reviewed, setReviewed] = useState(false);
    const [preview, setPreview] = useState(false), [busy, setBusy] = useState(false);
    const [pricing, setPricing] = useState<Record<string, any> | null>(null);
    function set<K extends keyof Draft>(name: K, value: Draft[K]) {
        dirty.current = true;
        if (name in voucherFieldLabels) setReviewed(false);
        setDraft(d => ({ ...d, [name]: value }));
    }
    function applyVoucher(suggestions: VoucherSuggestions) {
        dirty.current = true;
        setDraft(d => ({ ...d, ...suggestions }));
        setImported(true);
        setReviewed(false);
    }
    function toggleDay(day: VoucherStayDay) {
        dirty.current = true;
        setReviewed(false);
        setDraft(d => {
            const days = voucherStayDays.filter(value => value === day ? !d.stayDays.includes(day) : d.stayDays.includes(value));
            return { ...d, stayDays: days, weekend: days.length ? days.includes('sat') : '' };
        });
    }
    const hotel = state.hotels.find(h => h.id === draft.hotelId);
    const fee = Math.round(draft.price * 100 * (state.settings?.feeBps ?? 1000) / 10000);
    useEffect(() => {
        setPricing(null);
        if (!draft.hotelId || !draft.room || !draft.nights || !draft.guests || !draft.expires ||
            draft.breakfast === '' || draft.weekend === '') return;
        const controller = new AbortController();
        const timer = setTimeout(() => {
            const q = new URLSearchParams({
                hotelId: draft.hotelId, room: draft.room, nights: String(draft.nights), guests: String(draft.guests),
                breakfast: String(draft.breakfast), weekend: String(draft.weekend), expires: draft.expires,
            });
            fetch('/api/pricing?' + q, { signal: controller.signal }).then(r => r.json())
                .then(data => { if (!controller.signal.aborted) setPricing(data.result || data); }).catch(() => {});
        }, 200);
        return () => { clearTimeout(timer); controller.abort(); };
    }, [draft.hotelId, draft.room, draft.nights, draft.guests, draft.breakfast, draft.weekend, draft.expires]);
    function input(name: keyof Draft, type = 'text', extra: Record<string, unknown> = {}) {
        const value = draft[name] === 0 && ['price', 'quantity', 'nights', 'guests'].includes(name) ? '' : String(draft[name]);
        return <input {...extra} type={type} value={value} onChange={e =>
            set(name, type === 'number' && name !== 'mandatoryFees' ? Number(e.target.value) : e.target.value)} />;
    }
    function yesNo(name: 'breakfast' | 'weekend') {
        return <select required value={String(draft[name])} disabled={name === 'weekend' && draft.stayDays.length > 0}
            onChange={e => set(name, e.target.value === '' ? '' : e.target.value === 'true')}>
            <option value="">เลือกตามเงื่อนไขวอยเชอร์</option><option value="true">ใช่</option><option value="false">ไม่ใช่</option>
        </select>;
    }
    const offer = { ...draft, price: Math.round(draft.price * 100), storeName: store?.name || '', blackouts: draft.blackouts.split(',').map(s => s.trim()).filter(Boolean) } as unknown as Offer; return <><Head title={initial ? 'แก้ไขประกาศวอยเชอร์' : 'ตั้งราคาวอยเชอร์'} body="เทียบเงื่อนไขใกล้กัน เลือกราคาของคุณ และตรวจตัวอย่างก่อนส่ง"><Demo /></Head><form className="offer-editor split-grid" onSubmit={e => { e.preventDefault(); if (!importBlocked && (!imported || reviewed)) setPreview(true); }}><div className="stack">
    <VoucherImageImport hotels={state.hotels} canApplyAutomatically={() => !dirty.current} onApply={applyVoucher} onBlocked={setImportBlocked} />
    <section className="panel"><h2>โรงแรมและสิทธิ์ที่ขาย</h2><Field label="โรงแรม"><select required value={draft.hotelId} onChange={e => set('hotelId', e.target.value)}><option value="">เลือกโรงแรม</option>{state.hotels.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}</select></Field><Field label="รูมไทป์">{input('room', 'text', { required: true, maxLength: 100, list: 'room-types' })}<datalist id="room-types">{Array.from(new Set(state.offers.filter(o => o.hotelId === draft.hotelId).map(o => o.room))).map(room => <option key={room} value={room}/>)}</datalist></Field><div className="form-grid"><Field label="จำนวนคืนต่อใบ">{input('nights', 'number', { min: 1, max: 30, required: true })}</Field><Field label="จำนวนผู้ใหญ่">{input('guests', 'number', { min: 1, max: 12, required: true })}</Field><Field label="วันหมดอายุ">{input('expires', 'date', { required: true, min: new Date().toISOString().slice(0, 10) })}</Field><Field label="จำนวนใบทั้งหมด">{input('quantity', 'number', { min: 1, max: 1000, required: true })}</Field></div><div className="form-grid">
        <Field label="วันเริ่มใช้สิทธิ์">{input('validFrom', 'date', { max: draft.expires || undefined })}</Field>
        <Field label="อีเมลสำหรับจอง">{input('bookingEmail', 'email', { maxLength: 254 })}</Field>
        <Field label="รวมอาหารเช้า">{yesNo('breakfast')}</Field>
        <Field label="ใช้คืนเสาร์ได้">{yesNo('weekend')}</Field>
    </div>
    <fieldset><legend>คืนที่เข้าพักได้</legend><div className="actions">
        {voucherStayDays.map(day => <label className="check-field" key={day}><input type="checkbox"
            checked={draft.stayDays.includes(day)} onChange={() => toggleDay(day)} />{stayDayLabels[day]}</label>)}
    </div><small className="muted">เลือกคืนตามที่ระบุบนบัตร หรือเว้นว่างหากบัตรไม่ได้ระบุวัน</small></fieldset>
    <Field label="ช่วงที่งดใช้">{input('stayExclusions', 'text', { maxLength: 1000 })}</Field><Field label="วันงดใช้ (YYYY-MM-DD คั่นด้วยเครื่องหมายจุลภาค)">{input('blackouts', 'text', { placeholder: '2027-01-01, 2027-04-13' })}</Field><Field label="สิทธิ์เด็ก">{input('children', 'text', { required: true, maxLength: 500 })}</Field><Field label="เงื่อนไขจองล่วงหน้า">{input('bookingNotice', 'text', { required: true, maxLength: 500 })}</Field><Field label="เงื่อนไขการโอนสิทธิ์">{input('transfer', 'text', { required: true, maxLength: 500 })}</Field></section><section className="panel"><h2>ราคาในตลาดที่เงื่อนไขใกล้กัน</h2><div className="pricing-metrics"><div><small>ราคาที่กำลังตั้งขาย</small><strong>{pricing?.low != null ? `${money(pricing.low)}${pricing.high !== pricing.low ? ' – ' + money(pricing.high) : ''}` : 'ยังไม่มีข้อเสนอ'}</strong><span>{pricing?.offers?.length || 0} ข้อเสนอที่เทียบได้</span></div><div><small>มัธยฐานราคาที่รับสำเร็จ</small><strong>{pricing?.median != null ? money(pricing.median) : 'ข้อมูลยังไม่พอ'}</strong><span>{pricing?.salesCount || 0} ใบ จาก {pricing?.sellerCount || 0} ร้าน · 60 วัน</span></div></div><p className="mock-note">เทียบโรงแรม ห้อง คืน คน อาหารเช้า คืนเสาร์ และช่วงอายุบัตร ต้องมีอย่างน้อย 5 ใบจาก 2 ร้านจึงแสดงมัธยฐาน คำนวณตามวันยืนยันรับเวลาไทย</p>{pricing?.offers?.length ? <details><summary>ดูข้อเสนอที่ใช้เปรียบเทียบ</summary>{pricing.offers.map((o: Offer) => <div className="list-row row" key={o.id}><span>{o.storeName} · {o.room}</span><b>{money(o.price)}</b></div>)}</details> : null}</section><section className="panel"><h2>เงื่อนไขและเครดิต</h2><Field label="วิธีส่งมอบ"><select value={draft.type} onChange={e => set('type', e.target.value)}><option value="digital">E-Voucher</option><option value="paper">ต้นฉบับกระดาษ</option></select></Field><div className="form-grid"><Field label="ค่าบังคับเพิ่มเติมต่อใบ (บาท) เว้นว่างหากยังไม่ทราบ">{input('mandatoryFees', 'number', { min: 0, step: '0.01' })}</Field><Field label="ค่าจัดส่งต่อออเดอร์ (บาท)">{input('shippingFee', 'number', { min: 0, step: '0.01', required: true })}</Field></div><Field label="เงื่อนไขประกาศ"><textarea required rows={4} value={draft.terms} onChange={e => set('terms', e.target.value)} maxLength={3000}/></Field><Field label="รีวิวหรือคำแนะนำ"><textarea required rows={4} value={draft.review} onChange={e => set('review', e.target.value)} maxLength={3000}/></Field><Field label="เครดิตเจ้าของรีวิว">{input('reviewOwner', 'text', { required: true, maxLength: 100 })}</Field><Field label="แหล่งที่มาวอยเชอร์ (เฉพาะร้านและแอดมิน)">{input('source', 'text', { required: true, maxLength: 1000 })}</Field></section></div><aside className="panel pricing-sidebar"><h2>ตั้งราคาของคุณ</h2><Field label="ราคาขายต่อใบ (บาท)">{input('price', 'number', { min: 1, max: 1000000, step: '0.01', required: true })}</Field><div className="actions"><button type="button" className="secondary button" disabled={!draft.price} onClick={() => set('price', Math.max(1, draft.price - 50))}>−50 บาท</button><button type="button" className="secondary button" onClick={() => set('price', draft.price + 50)}>+50 บาท</button></div><p className="muted">ตั้งราคาได้เอง แม้สูงหรือต่ำกว่าราคาอ้างอิง</p><hr /><Amount label="ราคาขายต่อใบ" value={draft.price ? money(Math.round(draft.price * 100)) : '—'}/><Amount label={`ค่าฝากขาย ${(state.settings?.feeBps ?? 1000) / 100}%`} value={draft.price ? money(fee) : '—'}/><Amount label="รับสุทธิจำลองต่อใบ" value={draft.price ? money(Math.round(draft.price * 100) - fee) : '—'} total/>{imported && <label className="check-field"><input type="checkbox" required checked={reviewed} onChange={e => setReviewed(e.target.checked)} />ฉันตรวจข้อมูลที่อ่านได้เทียบกับวอยเชอร์แล้ว</label>}
    <button className="blue-button full" disabled={importBlocked}>ตรวจตัวอย่างประกาศ</button><p className="mock-note">ประกาศใหม่หรือที่แก้ไขต้องผ่านแอดมินก่อนเผยแพร่</p></aside></form>{preview ? <div className="preview-overlay" role="dialog" aria-modal="true" aria-labelledby="preview-title"><div className="preview panel"><div className="row"><h2 id="preview-title">ตรวจตัวอย่างก่อนส่ง</h2><button aria-label="ปิดตัวอย่าง" className="secondary button" onClick={() => setPreview(false)}><Icon name="close"/></button></div><Product hotel={hotel} offer={offer}/><div className="tagrow"><span>{draft.quantity} ใบ</span><span>{draft.breakfast ? 'รวมอาหารเช้า' : 'ไม่รวมอาหารเช้า'}</span></div><h3>{money(offer.price)} / ใบ</h3><VoucherDetailsRows offer={draft} />
    <p><b>การจองล่วงหน้า</b> {draft.bookingNotice}</p><p><b>การโอนสิทธิ์</b> {draft.transfer}</p>
    <p>{draft.terms}</p><p>{draft.review}</p><p className="muted">เจ้าของรีวิว {draft.reviewOwner}</p><div className="actions"><button className="secondary button" onClick={() => setPreview(false)}>กลับไปแก้ไข</button><button className="blue-button" disabled={busy} onClick={async () => { setBusy(true); try {
    const result = await mutate('offer.save', { ...draft, offerId: initial?.id, price: Math.round(draft.price * 100), shippingFee: Math.round(draft.shippingFee * 100), mandatoryFees: draft.mandatoryFees === '' ? null : Math.round(Number(draft.mandatoryFees) * 100), blackouts: offer.blackouts });
    if (result !== undefined) {
        setPreview(false);
        onDone();
    }
}
finally {
    setBusy(false);
} }}>ส่งประกาศให้แอดมินตรวจสอบ</button></div></div></div> : null}</>; }
