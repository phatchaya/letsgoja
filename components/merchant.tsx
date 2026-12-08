'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { AppState, Mutate, Offer, Field, Head, Badge, Demo, Product, Amount, Empty, AuthNeeded, money, storeTypeText, Icon } from './ui';
import { VoucherDetailsRows } from './voucher-details';
import { VoucherFileDownloads, uploadVoucherFiles } from './voucher-files';
import { voucherFileLimitMB, voucherFileTypes, voucherImageLimitMB, voucherPdfLimitMB } from '../lib/voucher-file-format';
import { reviewPhotoLimitMB, reviewPhotoLimitBytes } from '../lib/review-photo';
import { stayDayLabels, voucherStayDays, type VoucherStayDay } from '../lib/voucher-details';
import { DeliveryForm, OrderCard } from './transactions';
import { SellerListings } from './seller-listings';
export function Merchant({ state, mutate }: {
    state: AppState;
    mutate: Mutate;
}) { const [tab, setTab] = useState('orders'), [edit, setEdit] = useState<Offer | null | undefined>(undefined); if (state.me && !state.stores.some(s=>s.ownerId===state.me?.id&&s.type==='agency'&&s.status==='approved'))
    return <div className="shell inner"><Empty title="ศูนย์พาร์ตเนอร์" body="เข้าถึงได้เฉพาะเอเจนซี่ที่แอดมินอนุญาต" href="/hotels" label="กลับหน้าโรงแรม"/></div>; if (!state.me)
    return <div className="shell inner"><AuthNeeded path="/merchant"/></div>; const store = state.stores.find(s => s.ownerId === state.me?.id); const orders = state.orders.filter(o => o.storeId === store?.id), offers = state.offers.filter(o => o.storeId === store?.id), held = orders.filter(o => ['paid', 'sent', 'disputed'].includes(o.status)).reduce((n, o) => n + o.total, 0), released = orders.filter(o => o.status === 'received').reduce((n, o) => n + o.net, 0); return <div className="shell inner"><Head title="ศูนย์พาร์ตเนอร์" body={store ? `${store.name} · ${storeTypeText(store.type)}` : 'สำหรับเอเจนซี่ที่ได้รับอนุญาต'}>{store?.status === 'approved' ? <button className="blue-button" onClick={() => { setEdit(null); setTab('editor'); }}><Icon name="plus" size={18}/> ตั้งราคาและลงขาย</button> : null}</Head>{!store || store.status !== 'approved' ? <><p className="notice">{!store ? 'เปิดร้านครีเอเตอร์ โรงแรม หรือเอเจนซี่ บัญชีนี้ยังใช้ซื้อวอยเชอร์ได้ตามปกติ' : store.status === 'pending' ? 'ส่งข้อมูลแล้ว กำลังรอแอดมินตรวจสอบร้าน' : `กรุณาแก้ไขข้อมูลร้าน: ${store.reason || 'ตรวจข้อมูลให้ครบแล้วส่งอีกครั้ง'}`}</p><StoreForm state={state} mutate={mutate}/></> : <><div className="metrics"><div className="metric"><Icon name="bag"/><div><small>ออเดอร์รอจัดส่ง</small><strong>{orders.filter(o => o.status === 'paid').length} รายการ</strong></div></div><div className="metric"><Icon name="shield"/><div><small>ยอดขายจำลองที่พักในระบบ</small><strong>{money(held)}</strong></div></div><div className="metric"><Icon name="wallet"/><div><small>รับสุทธิจำลองแล้ว</small><strong>{money(released)}</strong></div></div></div>{state.notifications?.length ? <div className="notice notification-box"><Icon name="bell"/><div><b>การแจ้งเตือนร้าน</b>{state.notifications.slice(0,4).map(n => <p key={n.id}>{n.orderId ? <Link href={'/orders/' + n.orderId}>{n.message || n.title || `มีการอัปเดตคำสั่งซื้อ ${n.orderId}`}</Link> : n.message || n.title}</p>)}</div></div> : null}<div className="tabs dashboard-tabs">{[['orders', `คำสั่งซื้อ (${orders.length})`], ['listings', `ประกาศ (${offers.length})`], ['store', 'โปรไฟล์พาร์ตเนอร์']].map(([key, label]) => <button key={key} onClick={() => setTab(key)} className={tab === key ? 'active' : ''}>{label}</button>)}</div>{tab === 'editor' ? <OfferEditor key={edit?.id || 'new'} initial={edit || undefined} state={state} mutate={mutate} onDone={() => { setEdit(undefined); setTab('listings'); }}/> : tab === 'store' ? <StoreForm state={state} mutate={mutate}/> : tab === 'listings' ? <SellerListings offers={offers} hotels={state.hotels} mutate={mutate} canChangePrice={state.settings.allowSellerPriceUpdates}
      onEdit={offer=>{setEdit(offer);setTab('editor');}}/> : orders.length ? <div className="order-grid">{orders.map(o => <div key={o.id} className="stack"><OrderCard state={state} order={o}/>{o.status === 'paid' && o.allocationMode !== 'manual' ? <section className="panel"><DeliveryForm order={o} mutate={mutate}/></section> : null}</div>)}</div> : <Empty title="ยังไม่มีคำสั่งซื้อสำหรับร้าน" body="ออเดอร์ที่ชำระแล้วจะแสดงพร้อมแจ้งเตือนให้คุณจัดส่ง"/>}</>}</div>; }
function StoreForm({ state, mutate }: {
    state: AppState;
    mutate: Mutate;
}) { const store = state.stores.find(s => s.ownerId === state.me?.id), [busy, setBusy] = useState(false); return <form className="panel stack store-form" onSubmit={async (e) => { e.preventDefault(); setBusy(true); const f = new FormData(e.currentTarget); try {
    await mutate('store.save', Object.fromEntries(f.entries()));
}
finally {
    setBusy(false);
} }}><h2>{store ? 'โปรไฟล์และข้อมูลร้าน' : 'ยื่นขอเปิดร้าน'}</h2>{store ? <Badge status={store.status}/> : null}<div className="form-grid"><Field label="ชื่อร้านสาธารณะ"><input name="name" defaultValue={store?.name} maxLength={80} required/></Field><Field label="ประเภทพาร์ตเนอร์"><select name="type" defaultValue="agency"><option value="agency">เอเจนซี่</option></select></Field></div><Field label="แนะนำร้าน"><textarea name="bio" rows={3} defaultValue={store?.bio} maxLength={1500} required/></Field><div className="form-grid"><Field label="ลิงก์ช่องทางรีวิว"><input name="reviewUrl" type="url" defaultValue={store?.reviewUrl} placeholder="https://…" maxLength={500}/></Field><Field label="ชื่อผู้สร้างรีวิว (เครดิตสาธารณะ)"><input name="reviewOwner" defaultValue={store?.reviewOwner || state.me?.name} maxLength={100} required/></Field><Field label="ผู้ประสานงานภายใน (เฉพาะร้านและแอดมิน)"><input name="coordinator" defaultValue={store?.coordinator} maxLength={200}/></Field><Field label="แหล่งที่มาวอยเชอร์ (เฉพาะร้านและแอดมิน)"><input name="source" defaultValue={store?.source} maxLength={1000} required/></Field></div><button className="blue-button" disabled={busy}>{busy ? 'กำลังบันทึก…' : store?.status === 'approved' ? 'บันทึกโปรไฟล์ร้าน' : 'ส่งข้อมูลร้านให้แอดมินตรวจสอบ'}</button></form>; }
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
    rooms: number; childCount: number; inclusions: string; bookBy: string; cancellationTerms: string;
    weekendSurcharge: number; extraBedCharge: number; childSurcharge: number;
    cost: string; dispatchDays: number; shippingFeeType: string; deliveryMode: string;
    resaleConfirmed: boolean; publishOnApproval: boolean;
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
        rooms: initial?.rooms ?? 1, childCount: initial?.childCount ?? 0,
        inclusions: initial?.inclusions ?? '', bookBy: initial?.bookBy ?? '', cancellationTerms: initial?.cancellationTerms ?? '',
        weekendSurcharge: (initial?.weekendSurcharge ?? 0)/100, extraBedCharge: (initial?.extraBedCharge ?? 0)/100,
        childSurcharge: (initial?.childSurcharge ?? 0)/100, cost: initial?.cost == null ? '' : String(initial.cost / 100),
        dispatchDays: initial?.dispatchDays ?? 0, shippingFeeType: initial?.shippingFeeType ?? 'per-order',
        deliveryMode: initial?.deliveryMode ?? 'manual',
        resaleConfirmed: initial?.resaleConfirmed ?? false, publishOnApproval: initial?.publishOnApproval ?? true,
        ...initial?.draftData,
    }));
    const [hotelQuery, setHotelQuery] = useState(() => state.hotels.find(h=>h.id===(initial?.draftData?.hotelId??initial?.hotelId))?.name??'');
    const [hotelSuggestionsOpen,setHotelSuggestionsOpen] = useState(false);
    const [hotelSuggestionIndex,setHotelSuggestionIndex] = useState(0);
    const [hotelError,setHotelError] = useState('');
    const [dirty, setDirty] = useState(false);
    const [preview, setPreview] = useState(false), [busy, setBusy] = useState(false);
    const [savedPhotos, setSavedPhotos] = useState<string[]>(initial?.reviewPhotos ?? []);
    const [newPhotos, setNewPhotos] = useState<File[]>([]);
    const [photoError, setPhotoError] = useState('');
    const [voucherFiles, setVoucherFiles] = useState<File[]>([]);
    const [voucherSerials,setVoucherSerials]=useState<Map<File,string>>(new Map());
    const [voucherError, setVoucherError] = useState('');
    const [uploadCount, setUploadCount] = useState(0);
    const uploadBatch = useRef<Awaited<ReturnType<typeof uploadVoucherFiles>> | null>(null);
    const storedVoucherCount = initial?.voucherFileCount ?? 0;
    const isAddingStock = Boolean(initial?.managedDocumentCount) && draft.quantity>storedVoucherCount;
    const filesRequired = isAddingStock ? draft.quantity-storedVoucherCount : draft.quantity;
    const voucherCount = isAddingStock ? storedVoucherCount+voucherFiles.length : voucherFiles.length || storedVoucherCount;
    const validVoucherCount = Number.isInteger(draft.quantity) && draft.quantity > 0 && draft.quantity <= 1000;
    const vouchersReady = validVoucherCount && voucherCount === draft.quantity;
    function selectVoucherFiles(files: File[]) {
        setDirty(true);
        uploadBatch.current = null;
        setUploadCount(0);
        setVoucherFiles(files);
        setVoucherError('');
    }
    const [pricing, setPricing] = useState<Record<string, any> | null>(null);
    function set<K extends keyof Draft>(name: K, value: Draft[K]) {
        setDirty(true);
        setDraft(d => ({ ...d, [name]: value }));
    }
    function toggleDay(day: VoucherStayDay) {
        setDirty(true);
        setDraft(d => {
            const days = voucherStayDays.filter(value => value === day ? !d.stayDays.includes(day) : d.stayDays.includes(value));
            return { ...d, stayDays: days, weekend: days.length ? days.includes('sat') : '' };
        });
    }
    const hotel = state.hotels.find(h => h.id === draft.hotelId);
    const fee = Math.round(draft.price * 100 * (state.settings.feeBps) / 10000);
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
    useEffect(() => {
        if (!dirty) return;
        const warn = (event: BeforeUnloadEvent) => {event.preventDefault();event.returnValue='';};
        window.addEventListener('beforeunload',warn);
        return () => window.removeEventListener('beforeunload',warn);
    }, [dirty]);
    async function saveDraft() {
        if (busy) return;
        setBusy(true);
        try {
            const saved=await mutate('offer.draft',{...draft,offerId:initial?.id});
            if (saved) {setDirty(false);onDone();}
        } finally {setBusy(false);}
    }
    function input(name: keyof Draft, type = 'text', extra: Record<string, unknown> = {}) {
        const value = draft[name] === 0 && ['price', 'quantity', 'nights', 'guests'].includes(name) ? '' : String(draft[name]);
        return <input {...extra} type={type} value={value} onChange={e =>
            set(name, type === 'number' && !['mandatoryFees','cost'].includes(name) ? Number(e.target.value) : e.target.value)} />;
    }
    function yesNo(name: 'breakfast' | 'weekend') {
        return <select required value={String(draft[name])} disabled={name === 'weekend' && draft.stayDays.length > 0}
            onChange={e => set(name, e.target.value === '' ? '' : e.target.value === 'true')}>
            <option value="">เลือกตามเงื่อนไขวอยเชอร์</option><option value="true">ใช่</option><option value="false">ไม่ใช่</option>
        </select>;
    }
    const hotelPrefix=hotelQuery.trim().toLocaleLowerCase();
    const hotelOptions=hotelPrefix&&!draft.hotelId?state.hotels.filter(h=>
        [h.name,h.thai].some(name=>String(name??'').replace(/^\[DEMO\]\s*/i,'').toLocaleLowerCase().startsWith(hotelPrefix))
    ).slice(0,8):[];
    function chooseHotel(id:string,name:string){
        set('hotelId',id);setHotelQuery(name);setHotelSuggestionsOpen(false);setHotelError('');setHotelSuggestionIndex(0);
    }
    const offer = { ...draft, price: Math.round(draft.price * 100), storeName: store?.name || '', blackouts: draft.blackouts.split(',').map(s => s.trim()).filter(Boolean) } as unknown as Offer; return <><Head title={initial ? 'แก้ไขประกาศวอยเชอร์' : 'ตั้งราคาวอยเชอร์'} body="เทียบเงื่อนไขใกล้กัน เลือกราคาของคุณ และตรวจตัวอย่างก่อนส่ง"><Demo /></Head><form className="offer-editor split-grid" onSubmit={e => {
        e.preventDefault();
        if (!draft.hotelId){setHotelError('กรุณาเลือกโรงแรมจากรายการที่แนะนำ');document.getElementById('seller-hotel-name')?.focus();return;}
        if (!vouchersReady) {
            setVoucherError(`กรุณาแนบไฟล์วอยเชอร์ให้ครบ ${draft.quantity} ไฟล์`);
            document.getElementById('voucher-file-input')?.focus();
            return;
        }
        setPreview(true);
    }}><div className="stack">
    <section className="panel"><h2>โรงแรมและห้องพัก</h2><div className="field"><label htmlFor="seller-hotel-name">โรงแรม</label><div className="seller-hotel-combobox"><input id="seller-hotel-name" type="text" role="combobox" aria-autocomplete="list" aria-expanded={hotelSuggestionsOpen&&hotelOptions.length>0} aria-controls="seller-hotel-suggestions" aria-invalid={!!hotelError} autoComplete="off" required value={hotelQuery} placeholder="พิมพ์ชื่อโรงแรม เช่น Amari" onFocus={()=>setHotelSuggestionsOpen(true)} onChange={e=>{setHotelQuery(e.target.value);set('hotelId','');setHotelSuggestionsOpen(true);setHotelSuggestionIndex(0);setHotelError('');}} onKeyDown={e=>{if(e.key==='Escape'){setHotelSuggestionsOpen(false);}else if(e.key==='ArrowDown'&&hotelOptions.length){e.preventDefault();setHotelSuggestionIndex(i=>(i+1)%hotelOptions.length);}else if(e.key==='ArrowUp'&&hotelOptions.length){e.preventDefault();setHotelSuggestionIndex(i=>(i-1+hotelOptions.length)%hotelOptions.length);}else if(e.key==='Enter'&&hotelSuggestionsOpen&&hotelOptions.length){e.preventDefault();const h=hotelOptions[hotelSuggestionIndex];chooseHotel(h.id,h.name);}}}/>{hotelSuggestionsOpen&&hotelOptions.length>0&&<div id="seller-hotel-suggestions" role="listbox" className="seller-hotel-suggestions">{hotelOptions.map((h,i)=><button type="button" role="option" aria-selected={i===hotelSuggestionIndex} className={i===hotelSuggestionIndex?'active':''} key={h.id} onClick={()=>chooseHotel(h.id,h.name)}>{h.name}{h.city?` · ${h.city}`:''}</button>)}</div>}</div>{hotelError&&<small className="error" role="alert">{hotelError}</small>}</div><Field label="รูมไทป์">{input('room', 'text', { required: true, maxLength: 100, placeholder:'พิมพ์ประเภทห้องตามวอยเชอร์' })}</Field>
        {hotel && <div className="seller-hotel"><img src={hotel.img} alt=""/><p>{hotel.name} · {hotel.city}<br/>{hotel.description}</p></div>}
        <Field label="ประเภทวอยเชอร์"><select value={draft.type} onChange={e=>set('type',e.target.value)}>
            <option value="digital">E-Voucher</option><option value="paper">ฉบับกระดาษ</option></select></Field>
        </section>
    <section className="panel stack"><h2>เงื่อนไขการใช้วอยเชอร์</h2><div className="form-grid"><Field label="จำนวนคืนต่อใบ">{input('nights', 'number', { min: 1, max: 30, required: true })}</Field><Field label="จำนวนผู้ใหญ่">{input('guests', 'number', { min: 1, max: 12, required: true })}</Field><Field label="วันหมดอายุ">{input('expires', 'date', { required: true, min: new Date().toISOString().slice(0, 10) })}</Field></div><div className="form-grid">
        <Field label="วันเริ่มใช้สิทธิ์">{input('validFrom', 'date', { max: draft.expires || undefined })}</Field>
        <Field label="อีเมลสำหรับจอง">{input('bookingEmail', 'email', { maxLength: 254 })}</Field>
        <Field label="รวมอาหารเช้า">{yesNo('breakfast')}</Field>
        <Field label="ใช้คืนเสาร์ได้">{yesNo('weekend')}</Field>
    </div>
    <fieldset><legend>คืนที่เข้าพักได้</legend><div className="actions">
        {voucherStayDays.map(day => <label className="check-field" key={day}><input type="checkbox"
            checked={draft.stayDays.includes(day)} onChange={() => toggleDay(day)} />{stayDayLabels[day]}</label>)}
    </div><small className="muted">เลือกคืนตามที่ระบุบนบัตร หรือเว้นว่างหากบัตรไม่ได้ระบุวัน</small></fieldset>
    <Field label="ช่วงที่งดใช้">{input('stayExclusions', 'text', { maxLength: 1000 })}</Field><Field label="วันงดใช้ (YYYY-MM-DD คั่นด้วยเครื่องหมายจุลภาค)">{input('blackouts', 'text', { placeholder: '2027-01-01, 2027-04-13' })}</Field><Field label="สิทธิ์เด็ก">{input('children', 'text', { required: true, maxLength: 500 })}</Field><Field label="เงื่อนไขจองล่วงหน้า">{input('bookingNotice', 'text', { required: true, maxLength: 500 })}</Field><Field label="เงื่อนไขการโอนสิทธิ์">{input('transfer', 'text', { required: true, maxLength: 500 })}</Field>
        <div className="form-grid">
            <Field label="จำนวนห้องต่อใบ">{input('rooms','number',{min:1,max:30,required:true})}</Field>
            <Field label="จำนวนเด็ก">{input('childCount','number',{min:0,max:20})}</Field>
            <Field label="วันสุดท้ายที่จองได้">{input('bookBy','date',{max:draft.expires || undefined})}</Field>
            <Field label="ค่าเสริมคืนวันหยุด (บาท)">{input('weekendSurcharge','number',{min:0,step:'0.01'})}</Field>
            <Field label="ค่าเตียงเสริม (บาท)">{input('extraBedCharge','number',{min:0,step:'0.01'})}</Field>
            <Field label="ค่าใช้จ่ายสำหรับเด็ก (บาท)">{input('childSurcharge','number',{min:0,step:'0.01'})}</Field>
        </div>
        <Field label="สิ่งที่รวมในวอยเชอร์">{input('inclusions','text',{maxLength:2000})}</Field>
        <Field label="เงื่อนไขการยกเลิก">{input('cancellationTerms','text',{maxLength:2000})}</Field><Field label="เงื่อนไขประกาศ"><textarea required rows={4} value={draft.terms} onChange={e => set('terms', e.target.value)} maxLength={3000}/></Field><Field label="รีวิวหรือคำแนะนำ"><textarea required rows={4} value={draft.review} onChange={e => set('review', e.target.value)} maxLength={3000}/></Field><Field label="เครดิตเจ้าของรีวิว">{input('reviewOwner', 'text', { required: true, maxLength: 100 })}</Field><Field label="แหล่งที่มาวอยเชอร์ (เฉพาะร้านและแอดมิน)">{input('source', 'text', { required: true, maxLength: 1000 })}</Field></section>
    <section className="panel"><h2>ราคาในตลาดที่เงื่อนไขใกล้กัน</h2>
        {pricing?.priceReference && <div className="stack">
            <Amount label="ราคาอ้างอิงจากแอดมิน" value={money(pricing.priceReference.price)}/>
            <small className="muted">{pricing.priceReference.source} · ตรวจ {new Date(pricing.priceReference.checkedAt).toLocaleDateString('th-TH',{timeZone:'Asia/Bangkok'})}</small>
            {pricing.priceReference.recommendedLow!=null && <Amount label="ช่วงราคาแนะนำ" value={`${money(pricing.priceReference.recommendedLow)} – ${money(pricing.priceReference.recommendedHigh)}`}/>}
        </div>}<div className="pricing-metrics"><div><small>ราคาที่กำลังตั้งขาย</small><strong>{pricing?.low != null ? `${money(pricing.low)}${pricing.high !== pricing.low ? ' – ' + money(pricing.high) : ''}` : 'ยังไม่มีข้อเสนอ'}</strong><span>{pricing?.offers?.length || 0} ข้อเสนอที่เทียบได้</span></div><div><small>มัธยฐานราคาที่รับสำเร็จ</small><strong>{pricing?.median != null ? money(pricing.median) : 'ข้อมูลยังไม่พอ'}</strong><span>{pricing?.salesCount || 0} ใบ จาก {pricing?.sellerCount || 0} ร้าน · 60 วัน</span></div></div><p className="mock-note">เทียบโรงแรม ห้อง คืน คน อาหารเช้า คืนเสาร์ และช่วงอายุบัตร ต้องมีอย่างน้อย 5 ใบจาก 2 ร้านจึงแสดงมัธยฐาน คำนวณตามวันยืนยันรับเวลาไทย</p>{pricing?.offers?.length ? <details><summary>ดูข้อเสนอที่ใช้เปรียบเทียบ</summary>{pricing.offers.map((o: Offer) => <div className="list-row row" key={o.id}><span>{o.storeName} · {o.room}</span><b>{money(o.price)}</b></div>)}</details> : null}</section>
    <><section className="panel stack"><h2>รูปภาพรีวิว</h2><p className="muted">เพิ่มรูปรีวิวได้สูงสุด 10 ภาพ รองรับ JPG, PNG หรือ WebP ขนาดไม่เกิน {reviewPhotoLimitMB} MB ต่อภาพ</p><input aria-label="เลือกรูปภาพรีวิว" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={e => { const files = Array.from(e.target.files || []); e.target.value = ''; if (savedPhotos.length + newPhotos.length + files.length > 10) { setPhotoError('เพิ่มรูปได้สูงสุด 10 ภาพ'); return; } if (files.some(f => !['image/jpeg','image/png','image/webp'].includes(f.type) || f.size > reviewPhotoLimitBytes)) { setPhotoError(`กรุณาเลือก JPG, PNG หรือ WebP ขนาดไม่เกิน ${reviewPhotoLimitMB} MB`); return; } setPhotoError(''); setDirty(true); setNewPhotos(prev => [...prev, ...files]); }} />{photoError && <p className="error" role="alert">{photoError}</p>}<div className="review-photo-grid">{savedPhotos.map((key, i) => <div key={key}><img src={'/api/review-photos/' + key} alt={`รูปรีวิว ${i + 1}`} /><button type="button" className="secondary button" onClick={() => {setDirty(true);setSavedPhotos(prev => prev.filter(x => x !== key));}}>ลบรูป</button></div>)}{newPhotos.map((file, i) => <PhotoPreview key={i} file={file} onRemove={() => setNewPhotos(prev => prev.filter((_, n) => n !== i))} />)}</div></section>    <section className="panel stack" aria-labelledby="voucher-files-title">
        <h2 id="voucher-files-title">ไฟล์วอยเชอร์จริง</h2>
        <p id="voucher-files-hint" className="muted">แนบไฟล์แยกใบละ 1 ไฟล์ ภาพ JPG, PNG หรือ WebP ไม่เกิน {voucherImageLimitMB} MB ต่อภาพ และ PDF ไม่เกิน {voucherPdfLimitMB} MB ต่อไฟล์ ไฟล์สำหรับตรวจสอบและส่งมอบผ่านคำสั่งซื้อ</p>
        {initial && storedVoucherCount > 0 ? <VoucherFileDownloads offerId={initial.id} count={storedVoucherCount}/> : null}
        <label htmlFor="voucher-file-input">{isAddingStock ? `แนบไฟล์เพิ่ม ${filesRequired} ใบ` : storedVoucherCount ? 'เลือกไฟล์ชุดใหม่ทั้งหมด' : 'เลือกไฟล์วอยเชอร์'}</label>
        <input id="voucher-file-input" type="file" accept={voucherFileTypes.join(',')} multiple
            disabled={!validVoucherCount || busy} aria-describedby="voucher-files-hint voucher-files-count"
            onChange={e => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = '';
                if (!files.length) return;
                if (voucherFiles.length + files.length > filesRequired) {
                    setVoucherError(`เลือกได้สูงสุด ${filesRequired} ไฟล์ ตามจำนวนใบที่แจ้งไว้`);
                    return;
                }
                for (const file of files) {
                    const limitMB = voucherFileLimitMB(file.type);
                    if (limitMB === undefined || !file.size) {
                        setVoucherError('กรุณาเลือกไฟล์ PDF, JPG, PNG หรือ WebP ที่ถูกต้อง');
                        return;
                    }
                    if (file.size > limitMB * 1024 * 1024) {
                        setVoucherError(`ไฟล์ ${file.name} มีขนาดเกิน ${limitMB} MB`);
                        return;
                    }
                }
                selectVoucherFiles([...voucherFiles, ...files]);
            }}/>
        <p id="voucher-files-count" aria-live="polite">{validVoucherCount ? `แนบแล้ว ${voucherCount} / ${draft.quantity} ไฟล์` : 'ระบุจำนวนใบทั้งหมดก่อนเลือกไฟล์'}</p>
        {voucherError ? <p className="error" role="alert">{voucherError}</p> : null}
        {voucherFiles.length ? <ul className="stack">{voucherFiles.map((file, index) => (
            <li key={`${file.name}-${index}`}>
                {file.name}{' '}
                <button type="button" className="text-link" disabled={busy} aria-label={`ลบไฟล์ ${file.name}`}
                    onClick={() => selectVoucherFiles(voucherFiles.filter((_, i) => i !== index))}>ลบ</button>
                <label className="stack">เลข No. วอยเชอร์จริงของใบที่ {index+1}
                    <input type="text" maxLength={200} autoComplete="off" required value={voucherSerials.get(file)||''}
                        onChange={e=>{const next=new Map(voucherSerials);next.set(file,e.target.value);setVoucherSerials(next);setDirty(true);}}/>
                </label>
            </li>
        ))}</ul> : null}
    </section>

        <section className="panel stack">
            <label className="check-field"><input type="checkbox" required checked={draft.resaleConfirmed} onChange={e=>set('resaleConfirmed',e.target.checked)}/>ฉันยืนยันว่ามีสิทธิ์นำวอยเชอร์นี้มาขายต่อ</label>
            <label className="check-field"><input type="checkbox" checked={draft.publishOnApproval} onChange={e=>set('publishOnApproval',e.target.checked)}/>เปิดขายเมื่อผ่านการตรวจ</label>
        </section>
    </>
    </div><aside className="stack pricing-sidebar">    <section className="panel stack"><h2>ตั้งราคาของคุณ</h2><Field label="ราคาขายต่อใบ (บาท)">{input('price', 'number', { min: 1, max: 1000000, step: '0.01', required: true })}</Field><div className="actions"><button type="button" className="secondary button" disabled={!draft.price} onClick={() => set('price', Math.max(1, draft.price - 50))}>−50 บาท</button><button type="button" className="secondary button" onClick={() => set('price', draft.price + 50)}>+50 บาท</button></div><p className="muted">ตั้งราคาได้เอง แม้สูงหรือต่ำกว่าราคาอ้างอิง</p><hr /><Amount label="ราคาขายต่อใบ" value={draft.price ? money(Math.round(draft.price * 100)) : '—'}/><Amount label={`ค่าฝากขาย ${(state.settings.feeBps) / 100}%`} value={draft.price ? money(fee) : '—'}/><Amount label="รับสุทธิจำลองต่อใบ" value={draft.price ? money(Math.round(draft.price * 100) - fee) : '—'} total/>

        <Field label="จำนวนใบทั้งหมด">{input('quantity','number',{min:1,max:1000,required:true})}</Field>
        <Field label="ต้นทุนต่อใบ (บาท) เฉพาะร้าน">{input('cost','number',{min:0,step:'0.01'})}</Field>
        <Field label="ค่าบังคับเพิ่มเติมต่อใบ (บาท)">{input('mandatoryFees','number',{min:0,step:'0.01'})}</Field>
        {draft.type==='paper' ? <div className="form-grid">
            <Field label="ค่าจัดส่ง (บาท)">{input('shippingFee','number',{min:0,step:'0.01',required:true})}</Field>
            <Field label="คิดค่าจัดส่ง"><select value={draft.shippingFeeType} onChange={e=>set('shippingFeeType',e.target.value)}>
                <option value="per-order">ต่อคำสั่งซื้อ</option><option value="per-item">ต่อใบ</option></select></Field>
            <Field label="จำนวนวันเตรียมจัดส่ง">{input('dispatchDays','number',{min:0,max:60})}</Field>
        </div> : <Field label="การส่ง E-Voucher"><select value={draft.deliveryMode} onChange={e=>set('deliveryMode',e.target.value)}>
            <option value="manual">ผู้ขายส่งมอบ</option>{state.config?.appEnv==='local'&&<option value="auto">อัตโนมัติในระบบทดสอบ</option>}</select></Field>}
        <Amount label="ประมาณการยอดสุทธิรวม" value={money((Math.round(draft.price*100)-fee)*draft.quantity)} />
        </section><div className="actions">
        {(!initial||initial.status==='draft') && <button type="button" className="secondary button" disabled={busy} onClick={()=>{if(!(voucherFiles.length||newPhotos.length)||window.confirm('ฉบับร่างจะเก็บข้อมูลที่กรอก กรุณาเลือกไฟล์อีกครั้งเมื่อกลับมาแก้ไข'))void saveDraft();}}>บันทึกฉบับร่าง</button>}
        <button className="blue-button" disabled={busy}>ตรวจตัวอย่างประกาศ</button>
    </div></aside></form>{preview ? <div className="preview-overlay" role="dialog" aria-modal="true" aria-labelledby="preview-title"><div className="preview panel"><div className="row"><h2 id="preview-title">ตรวจตัวอย่างก่อนส่ง</h2><button aria-label="ปิดตัวอย่าง" className="secondary button" disabled={busy} onClick={() => setPreview(false)}><Icon name="close"/></button></div><Product hotel={hotel} offer={offer}/><div className="tagrow"><span>{draft.quantity} ใบ</span><span>{draft.breakfast ? 'รวมอาหารเช้า' : 'ไม่รวมอาหารเช้า'}</span></div><h3>{money(offer.price)} / ใบ</h3>{draft.type==='paper'&&<p>ค่าจัดส่ง {money(Math.round(draft.shippingFee*100))} {draft.shippingFeeType==='per-item'?'ต่อใบ':'ต่อคำสั่งซื้อ'}</p>}<p>ผู้ขาย {store?.name} · หมดอายุ {draft.expires}</p><VoucherDetailsRows offer={{...draft,weekendSurcharge:draft.weekendSurcharge*100,extraBedCharge:draft.extraBedCharge*100,childSurcharge:draft.childSurcharge*100}} />
    <p><b>การจองล่วงหน้า</b> {draft.bookingNotice}</p><p><b>การโอนสิทธิ์</b> {draft.transfer}</p>
    <p>{draft.terms}</p><p>{draft.review}</p><p className="muted">เจ้าของรีวิว {draft.reviewOwner}</p><div className="actions"><button className="secondary button" disabled={busy} onClick={() => setPreview(false)}>กลับไปแก้ไข</button><button className="blue-button" disabled={busy} onClick={async () => { setBusy(true); try {
    if (voucherFiles.length && (voucherFiles.some(file=>!voucherSerials.get(file)?.trim()) || new Set(voucherFiles.map(file=>voucherSerials.get(file)?.trim().toUpperCase())).size!==voucherFiles.length)) {
        setVoucherError('กรุณาระบุเลข No. วอยเชอร์จริงให้ครบและไม่ซ้ำกันทุกใบ');
        setPreview(false);
        setBusy(false);
        return;
    }
    let batch = uploadBatch.current;
    try {
        if (voucherFiles.length) {
            batch = await uploadVoucherFiles(voucherFiles, state.csrf || '', initial?.id, batch, next => {
                uploadBatch.current = next;
                setUploadCount(next.uploaded);
            });
        }
    } catch (error) {
        setVoucherError(error instanceof Error ? error.message : 'อัปโหลดไฟล์วอยเชอร์ไม่สำเร็จ กรุณาลองใหม่');
        setPreview(false);
        return;
    }
    const uploaded: string[] = [];
    for (const file of newPhotos) { const response = await fetch('/api/review-photos', { method: 'POST', headers: { 'Content-Type': file.type, 'x-csrf-token': state.csrf || '' }, body: file }); const data = await response.json(); if (!response.ok) { setPhotoError(data.error || 'อัปโหลดรูปไม่สำเร็จ'); setPreview(false); return; } uploaded.push(data.key); }
    const result = await mutate('offer.save', { ...draft, reviewPhotos: [...savedPhotos, ...uploaded], offerId: batch?.offerId ?? initial?.id, voucherUploadToken: batch?.token, voucherSerials:voucherFiles.map(file=>voucherSerials.get(file)||''), price: Math.round(draft.price * 100), shippingFee: Math.round(draft.shippingFee * 100),
        cost: draft.cost==='' ? null : Math.round(Number(draft.cost)*100),
        weekendSurcharge: Math.round(draft.weekendSurcharge*100), extraBedCharge: Math.round(draft.extraBedCharge*100),
        childSurcharge: Math.round(draft.childSurcharge*100), mandatoryFees: draft.mandatoryFees === '' ? null : Math.round(Number(draft.mandatoryFees) * 100), blackouts: offer.blackouts });
    if (result !== undefined) {
        setPreview(false);
        setDirty(false);
        onDone();
    }
} catch {
    setPhotoError('บันทึกหรืออัปโหลดรูปไม่สำเร็จ กรุณาลองอีกครั้ง');
    setPreview(false);
}
finally {
    setBusy(false);
} }}>{busy ? (voucherFiles.length ? `อัปโหลดแล้ว ${uploadCount} / ${voucherFiles.length} · กำลังบันทึก` : 'กำลังบันทึก…') : 'ส่งประกาศให้แอดมินตรวจสอบ'}</button></div></div></div> : null}</>; }

function PhotoPreview({ file, onRemove }: { file: File; onRemove: () => void }) {
    const [url, setUrl] = useState('');
    useEffect(() => { const next = URL.createObjectURL(file); setUrl(next); return () => URL.revokeObjectURL(next); }, [file]);
    return <div>{url && <img src={url} alt={file.name} />}<button type="button" className="secondary button" onClick={onRemove}>ลบรูป</button></div>;
}
