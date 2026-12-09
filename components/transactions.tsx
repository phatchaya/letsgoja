'use client';
import { VoucherDetailsRows } from './voucher-details';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AppState, Mutate, Offer, Order, ReceivingBank, Field, Head, Badge, Demo, Product, Amount, Empty, AuthNeeded, money, date, Icon } from './ui';
import { FilePreviewModal } from './file-preview';
import {postMarketplace} from './marketplace-api';
import {batchPackageKey, variantGroupKey} from '../lib/batch-package';
import {BuyerMyVouchers} from './buyer-vouchers';
import {getOrderVoucherExpiry, parseIsoDate} from '../lib/voucher-wallet';
import {formatThaiAddress, parseThaiAddress} from '../lib/thai-address';
import {DEFAULT_PAPER_SHIPPING_FEE_SATANG, THAI_CARRIERS, OTHER_CARRIER_VALUE, getTrackingUrl} from '../lib/shipping';
const DEFAULT_RECEIVING_BANK: ReceivingBank = {
    bankCode: 'KBANK',
    bankName: 'ธนาคารกสิกรไทย',
    accountName: 'LetsGoJa',
    accountNumber: '025-3-33742-7',
    note: '',
};
async function uploadProofFile(orderId:string,file:File,csrf:string|null){
    if(file.size>20*1024*1024)throw new Error('รูปหลักฐานจัดส่งต้องไม่เกิน 20 MB');
    const response=await fetch(`/api/orders/${encodeURIComponent(orderId)}/shipment-proof`,{method:'PUT',headers:{'Content-Type':file.type,'x-csrf-token':csrf||''},body:file});
    const result=await response.json();
    if(!response.ok)throw new Error(result.error||'อัปโหลดรูปหลักฐานจัดส่งไม่สำเร็จ');
}
function CarrierFields({carrierChoice,setCarrierChoice,customCarrier,setCustomCarrier,tracking,setTracking,proof,setProof,setProofFile,allowProofFile=true}:{
    carrierChoice:string;setCarrierChoice:(v:string)=>void;
    customCarrier:string;setCustomCarrier:(v:string)=>void;
    tracking:string;setTracking:(v:string)=>void;
    proof:string;setProof:(v:string)=>void;
    setProofFile:(f:File|null)=>void;
    allowProofFile?:boolean;
}){
    return <>
        <div className="form-grid">
            <Field label="บริษัทขนส่ง">
                <select value={carrierChoice} onChange={e=>setCarrierChoice(e.target.value)} required>
                    <option value="">เลือกบริษัทขนส่ง</option>
                    {THAI_CARRIERS.map(c=><option key={c.value} value={c.value}>{c.label}</option>)}
                    <option value={OTHER_CARRIER_VALUE}>อื่นๆ (ระบุเอง)</option>
                </select>
            </Field>
            {carrierChoice===OTHER_CARRIER_VALUE?<Field label="ระบุชื่อบริษัทขนส่ง">
                <input value={customCarrier} onChange={e=>setCustomCarrier(e.target.value)} maxLength={80} required placeholder="เช่น Nim Express, ขนส่งเอกชน"/>
            </Field>:null}
            <Field label="เลขติดตามพัสดุ">
                <input value={tracking} onChange={e=>setTracking(e.target.value)} maxLength={100} required placeholder="เช่น EF123456789TH"/>
            </Field>
        </div>
        <Field label="หมายเหตุการจัดส่ง / เลขวอยเชอร์ที่แนบส่ง (ไม่บังคับ)">
            <textarea value={proof} onChange={e=>setProof(e.target.value)} rows={2} maxLength={2000}/>
        </Field>
        {allowProofFile?<Field label="รูปใบเสร็จขนส่ง / หน้าซองพัสดุ (ไม่บังคับ, สูงสุด 20 MB)">
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setProofFile(e.target.files?.[0]??null)}/>
        </Field>:null}
    </>;
}
async function compressSlipImage(file: File): Promise<File> {
    if (file.size <= 1.2 * 1024 * 1024) return file;
    const type = file.type || (/\.(jpe?g)$/i.test(file.name) ? 'image/jpeg' : /\.png$/i.test(file.name) ? 'image/png' : /\.webp$/i.test(file.name) ? 'image/webp' : '');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(type)) return file;
    try {
        const bitmap = await createImageBitmap(file);
        const maxDim = 1600;
        const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
        const width = Math.max(1, Math.round(bitmap.width * scale));
        const height = Math.max(1, Math.round(bitmap.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return file;
        ctx.drawImage(bitmap, 0, 0, width, height);
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
        if (!blob || blob.size >= file.size) return file;
        return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
    } catch {
        return file;
    }
}

function BankTransferBox({order,csrf,receivingBank}:{order:Order;csrf:string|null;receivingBank?:ReceivingBank}){
    const [file,setFile]=useState<File|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[copied,setCopied]=useState(false);
    const bank = order.snapshot.receivingBank || receivingBank || DEFAULT_RECEIVING_BANK;
    async function upload(){
        if(!file)return;
        setBusy(true);setError('');
        try{
            const ready = await compressSlipImage(file);
            const contentType = ready.type || (/\.(jpe?g)$/i.test(ready.name) ? 'image/jpeg' : /\.png$/i.test(ready.name) ? 'image/png' : /\.webp$/i.test(ready.name) ? 'image/webp' : 'application/octet-stream');
            const response=await fetch(`/api/orders/${encodeURIComponent(order.id)}/transfer-slip`,{method:'PUT',headers:{'Content-Type':contentType,'x-csrf-token':csrf||''},body:ready});
            const isJson = response.headers.get('content-type')?.toLowerCase().includes('application/json');
            const data = isJson ? await response.json().catch(()=>null) : null;
            if(!response.ok)throw new Error(data?.error || `อัปโหลดสลิปไม่สำเร็จ (HTTP ${response.status}) กรุณาลองใหม่อีกครั้ง`);
            window.location.reload();
        }catch(cause){setError(cause instanceof Error?cause.message:'แนบสลิปไม่สำเร็จ');}
        finally{setBusy(false);}
    }
    return <section className="stack bank-transfer"><h2>โอนเงินเข้าบัญชี</h2><p>ยอดที่ต้องโอน <strong>{money(order.total)}</strong> · แนบสลิปก่อนหมดเวลาชำระ</p>
        <div className="bank-account">{bank.bankCode === 'KBANK' ? <img className="bank-logo" src="/kasikornbank-logo.svg" alt={`โลโก้${bank.bankName}`}/> : <span className="bank-logo-badge">{bank.bankCode}</span>}<div><b>{bank.bankName}</b><p>ชื่อบัญชี {bank.accountName}</p><p>เลขที่ <strong>{bank.accountNumber}</strong></p>{bank.note ? <small className="muted">{bank.note}</small> : null}</div><button type="button" className="secondary button" onClick={async()=>{await navigator.clipboard.writeText(bank.accountNumber.replaceAll('-',''));setCopied(true);}}>คัดลอก</button></div>
        {copied&&<p role="status">คัดลอกเลขบัญชีแล้ว</p>}
        <Field label="แนบสลิปการโอนเงิน (JPG, PNG หรือ WebP ไม่เกิน 20 MB)"><input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setFile(e.target.files?.[0]??null)}/></Field>
        <button type="button" className="blue-button" disabled={busy||!file} onClick={upload}>{busy?'กำลังอัปโหลด…':'ส่งสลิปให้แอดมินตรวจยอด'}</button>
        {error&&<p className="error" role="alert">{error}</p>}
        <p className="muted">การแนบสลิปยังไม่ถือว่าชำระสำเร็จ แอดมินจะตรวจยอดเงินเข้าบัญชีก่อนยืนยัน</p>
    </section>;
}
function PromptPayTestBox({order,csrf}:{order:Order;csrf:string|null}){
    const [qr,setQr]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
    async function request(action:'start'|'check'){
        setBusy(true);setError('');
        try{
            const response=await fetch(`/api/orders/${encodeURIComponent(order.id)}/promptpay`,{
                method:'POST',headers:{'Content-Type':'application/json','x-csrf-token':csrf||''},body:JSON.stringify({action}),cache:'no-store',
            });
            const result=await response.json();
            if(!response.ok)throw new Error(result.error||'ตรวจสอบการชำระไม่สำเร็จ');
            setStatus(result.status);
            if(result.qrUrl)setQr(result.qrUrl);
            if(['failed','expired','late'].includes(result.status))setQr('');
            if(['paid','sent','received'].includes(result.status))window.location.reload();
        }catch(cause){setError(cause instanceof Error?cause.message:'ตรวจสอบการชำระไม่สำเร็จ');}
        finally{setBusy(false);}
    }
    return <div className="stack"><p className="notice">PromptPay โหมดทดสอบเท่านั้น QR นี้ไม่ใช่การรับเงินจริง ยอด {money(order.total)}</p>
        {!qr&&!['failed','expired','late'].includes(status)&&<button type="button" className="blue-button" disabled={busy} onClick={()=>request('start')}>สร้าง QR ทดสอบสำหรับออเดอร์นี้</button>}
        {qr&&<><img src={qr} alt="QR PromptPay ทดสอบสำหรับคำสั่งซื้อนี้" width={240} height={240} style={{maxWidth:'100%',background:'#fff'}}/><p>รหัส QR ใช้ได้ถึง {date(order.expiresAt)} {new Date(order.expiresAt).toLocaleTimeString('th-TH',{timeZone:'Asia/Bangkok'})} น.</p>
            <button type="button" className="secondary button" disabled={busy} onClick={()=>request('check')}>ตรวจผลชำระจากผู้ให้บริการ</button></>}
        {status==='pending'&&<small className="muted">รอผู้ให้บริการยืนยัน ระบบจะตรวจผลอีกครั้งผ่าน API</small>}
        {status==='failed'&&<p role="status">ชำระเงินทดสอบไม่สำเร็จ กรุณายกเลิกออเดอร์นี้ก่อนสั่งซื้อใหม่</p>}
        {status==='expired'&&<p role="status">QR หมดอายุแล้ว กรุณาสร้างคำสั่งซื้อใหม่</p>}
        {status==='late'&&<p className="error">ผลชำระมาถึงหลังหมดเวลาจอง กรุณาติดต่อแอดมิน</p>}
        {error&&<p className="error" role="alert">{error}</p>}
    </div>;
}
function ShipmentProofUpload({orderId,csrf}:{orderId:string;csrf:string|null}){
    const [busy,setBusy]=useState(false),[error,setError]=useState('');
    return <form className="stack" onSubmit={async e=>{
        e.preventDefault();const file=new FormData(e.currentTarget).get('proofFile');
        if(!(file instanceof File)||!file.size)return;
        if(file.size>20*1024*1024){setError('รูปหลักฐานจัดส่งต้องไม่เกิน 20 MB');return;}
        setBusy(true);setError('');
        try{await uploadProofFile(orderId,file,csrf);window.location.reload();
        }catch(cause){setError(cause instanceof Error?cause.message:'อัปโหลดไม่สำเร็จ');}
        finally{setBusy(false);}
    }}><Field label="รูปหลักฐานจัดส่ง (สูงสุด 20 MB)"><input name="proofFile" type="file" accept="image/jpeg,image/png,image/webp" required/></Field>
        <button className="secondary button" disabled={busy}>{busy?'กำลังอัปโหลด…':'บันทึกรูปหลักฐาน'}</button>{error&&<p className="error" role="alert">{error}</p>}</form>;
}
type BuyerSerialItem={slot:number;serial:string;expires?:string|null};
function BuyerVoucherUnits({order,onPreview,mutate}:{order:Order;onPreview:(item:{src:string;title:string})=>void;mutate?:Mutate}){
    const [serials,setSerials]=useState<BuyerSerialItem[]>([]),[serialsLoaded,setSerialsLoaded]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false);
    const [markingUnitId,setMarkingUnitId]=useState<string|null>(null),[noteText,setNoteText]=useState(''),[unitBusyId,setUnitBusyId]=useState<string|null>(null);
    const deliveryUnits=order.delivery?.units??[];
    const fileCount=order.delivery?.fileCount??0;
    const count=Math.max(deliveryUnits.length,fileCount,serials.length,order.delivery?.hasSerials?order.quantity:0);
    const orderExpiry=getOrderVoucherExpiry(order);
    const serialBySlot=new Map(serials.map(item=>[item.slot,item]));
    const unitBySlot=new Map(deliveryUnits.map(item=>[item.slot,item]));
    async function loadSerials(){
        setBusy(true);setError('');
        try{
            const response=await fetch(`/api/orders/${encodeURIComponent(order.id)}/voucher-serials`,{cache:'no-store'});
            if(!response.ok)throw new Error('เปิดรหัสวอยเชอร์ไม่สำเร็จ');
            const result=await response.json();
            setSerials(result.serials??[]);
            setSerialsLoaded(true);
        }catch(cause){setError(cause instanceof Error?cause.message:'เปิดรหัสวอยเชอร์ไม่สำเร็จ');}
        finally{setBusy(false);}
    }
    async function toggleUsed(unitId:string,used:boolean,note=''){
        if(!mutate)return;
        setUnitBusyId(unitId);setError('');
        try{
            await mutate('order.markUnitUsed',{orderId:order.id,unitId,used,note});
            setMarkingUnitId(null);setNoteText('');
        }catch(cause){setError(cause instanceof Error?cause.message:'บันทึกสถานะใช้งานไม่สำเร็จ');}
        finally{setUnitBusyId(null);}
    }
    const canSelfMark=order.status==='received'&&Boolean(mutate);
    return <section className="panel stack">
        <div className="vw-units-head">
            <h2>วอยเชอร์ของคุณ ({count} ใบ)</h2>
            {order.delivery?.hasSerials&&!serialsLoaded?<button type="button" className="secondary button" disabled={busy} onClick={loadSerials}>{busy?'กำลังโหลดรหัส…':'แสดงรหัสของใบที่ได้รับ'}</button>:null}
        </div>
        <div className="vw-units-list">
            {Array.from({length:count},(_,index)=>{
                const slot=index+1;
                const unit=unitBySlot.get(slot);
                const serialItem=serialBySlot.get(slot);
                const unitExpires=parseIsoDate(unit?.expires)??parseIsoDate(serialItem?.expires)??(!orderExpiry.hasMultipleExpiryDates?orderExpiry.earliestExpires:null);
                const canOpenFile=order.snapshot.type==='digital'&&(unit?Boolean(unit.hasFile):slot<=fileCount);
                const isUsed=Boolean(unit?.buyerUsedAt);
                const isEditing=Boolean(unit?.id&&markingUnitId===unit.id);
                const isUnitBusy=Boolean(unit?.id&&unitBusyId===unit.id);
                return <div key={slot} className={`vw-unit-card ${isUsed?'is-used':''}`}>
                    <div className="vw-unit-info">
                        <div className="vw-unit-title-row">
                            <strong>วอยเชอร์ใบที่ {slot} / {count}{order.lots&&order.lots.length>1&&unit?.room?` · ${unit.room}`:''}</strong>
                            {isUsed?<span className="vw-unit-used-badge">ใช้งานแล้ว</span>:null}
                        </div>
                        {unitExpires?<small className="muted">วันหมดอายุ {date(unitExpires)}</small>:orderExpiry.hasMultipleExpiryDates?<small className="muted">วันหมดอายุแยกตามล็อต</small>:null}
                        {serialItem?<p className="vw-unit-serial">Voucher No. <code>{serialItem.serial}</code></p>:order.delivery?.hasSerials&&serialsLoaded?<small className="muted">ไม่มีเลข No. ระบุในระบบ</small>:null}
                        {isUsed&&unit?.buyerUsedAt?<small className="muted">บันทึกใช้งานเมื่อ {date(unit.buyerUsedAt)}{unit.buyerUsedNote?` · ${unit.buyerUsedNote}`:''}</small>:null}
                    </div>
                    <div className="vw-unit-actions">
                        {canOpenFile?<button type="button" className="secondary button" onClick={()=>onPreview({src:`/api/orders/${encodeURIComponent(order.id)}/voucher-file/${slot}`,title:`ไฟล์ E-Voucher ใบที่ ${slot}`})}>เปิดไฟล์ใบที่ {slot}</button>:null}
                        {canSelfMark&&unit?.id?(isUsed?<button type="button" className="secondary button" disabled={isUnitBusy} onClick={()=>toggleUsed(unit.id!,false)}>{isUnitBusy?'กำลังบันทึก…':'ยกเลิกสถานะใช้แล้ว'}</button>:!isEditing?<button type="button" className="secondary button" disabled={isUnitBusy} onClick={()=>{setMarkingUnitId(unit.id!);setNoteText('');}}>ทำเครื่องหมายว่าใช้งานแล้ว</button>:null):null}
                    </div>
                    {isEditing&&unit?.id?<form className="vw-unit-note-form" onSubmit={e=>{e.preventDefault();void toggleUsed(unit.id!,true,noteText);}}>
                        <input type="text" value={noteText} onChange={e=>setNoteText(e.target.value)} maxLength={200} placeholder="บันทึกช่วยจำ เช่น วันเข้าพัก / เลข Booking (ไม่บังคับ)"/>
                        <div className="vw-unit-note-btns">
                            <button type="submit" className="blue-button" disabled={isUnitBusy}>{isUnitBusy?'กำลังบันทึก…':'ยืนยันว่าใช้ใบนี้แล้ว'}</button>
                            <button type="button" className="secondary button" disabled={isUnitBusy} onClick={()=>{setMarkingUnitId(null);setNoteText('');}}>ยกเลิก</button>
                        </div>
                    </form>:null}
                </div>;
            })}
        </div>
        {canSelfMark?<p className="muted">การทำเครื่องหมาย &quot;ใช้งานแล้ว&quot; เป็นบันทึกส่วนตัวเพื่อช่วยจำในบัญชีของคุณเท่านั้น (ไม่ใช่การยืนยันการเข้าพักจากโรงแรม) สามารถกดย้อนกลับได้</p>:null}
        {error&&<p className="error" role="alert">{error}</p>}
    </section>;
}
export function Checkout({ state, offer: o, mutate }: {
    state: AppState;
    offer: Offer;
    mutate: Mutate;
}) {
    const router = useRouter();
    const [quantity, setQuantity] = useState(1);
    const [busy, setBusy] = useState(false);
    const [selectedType, setSelectedType] = useState<'digital' | 'paper'>(o.type === 'paper' ? 'paper' : 'digital');
    useEffect(() => {
        setSelectedType(o.type === 'paper' ? 'paper' : 'digital');
    }, [o.id, o.type]);

    const todayIso = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
    const isOfferLive = (c: Offer) => c.status === 'approved' && c.available > 0 && c.expires >= todayIso;
    const groupKey = variantGroupKey(o);
    const siblings = state.offers.filter(c => c.id === o.id || (isOfferLive(c) && variantGroupKey(c) === groupKey));
    const digitalLots = siblings.filter(c => c.type !== 'paper' && isOfferLive(c)).sort((a, b) => a.expires.localeCompare(b.expires) || a.id.localeCompare(b.id));
    const paperLots = siblings.filter(c => c.type === 'paper' && isOfferLive(c)).sort((a, b) => a.expires.localeCompare(b.expires) || a.id.localeCompare(b.id));
    const digitalAvail = digitalLots.reduce((sum, c) => sum + c.available, 0);
    const paperAvail = paperLots.reduce((sum, c) => sum + c.available, 0);
    const digitalOffer = digitalLots[0] || (o.type !== 'paper' ? o : undefined);
    const paperOffer = paperLots[0] || (o.type === 'paper' ? o : undefined);
    const activeOffer = (selectedType === 'paper' ? paperOffer : digitalOffer) || o;
    const paperShippingFee = paperOffer?.shippingFee ?? DEFAULT_PAPER_SHIPPING_FEE_SATANG;

    const packageStock = (activeOffer.type === 'digital' || activeOffer.isRealVoucher)
        ? state.offers.filter(candidate => isOfferLive(candidate) && batchPackageKey(candidate) === batchPackageKey(activeOffer)).reduce((sum, candidate) => sum + candidate.available, 0)
        : activeOffer.available;

    if (!state.me) return <div className="shell inner"><AuthNeeded path={'/checkout/' + o.id}/></div>;
    const h = state.hotels.find(h => h.id === activeOffer.hotelId);
    const shipping = activeOffer.type === 'paper'
        ? activeOffer.shippingFee * (activeOffer.shippingFeeType === 'per-item' ? quantity : 1)
        : 0;
    const bankTransfer = state.config?.appEnv === 'production';
    const addressParts = parseThaiAddress(state.me.address);

    function switchType(nextType: 'digital' | 'paper') {
        setSelectedType(nextType);
        const nextMax = nextType === 'paper' ? (paperAvail || paperOffer?.available || 1) : (digitalAvail || digitalOffer?.available || 1);
        setQuantity(q => Math.min(Math.max(1, q), Math.max(1, nextMax)));
    }

    return <div className="shell inner"><div className="crumb"><Link href={'/offers/' + activeOffer.id}>รายละเอียดวอยเชอร์</Link><Icon name="right" size={13}/>ยืนยันคำสั่งซื้อ</div><Head title="ตรวจสอบก่อนสั่งซื้อ" body={bankTransfer?"เลือกจำนวนวอยเชอร์และช่องทางโอนเงินเข้าบัญชี":"เลือกจำนวนและข้อมูลรับวอยเชอร์ จากนั้นชำระเงินจำลอง"}>{bankTransfer?null:<Demo />}</Head><form className="split-grid" onSubmit={async (e) => { e.preventDefault(); setBusy(true); const f = new FormData(e.currentTarget); try {
    let address = state.me?.email || '';
    if (activeOffer.type === 'paper') {
        const formatted = formatThaiAddress({
            houseNo: String(f.get('addrHouseNo') || ''),
            soi: String(f.get('addrSoi') || ''),
            road: String(f.get('addrRoad') || ''),
            subdistrict: String(f.get('addrSubdistrict') || ''),
            district: String(f.get('addrDistrict') || ''),
            province: String(f.get('addrProvince') || ''),
            postalCode: String(f.get('addrPostalCode') || ''),
        });
        const recipientPhone = String(f.get('recipientPhone') || '').trim();
        address = recipientPhone && recipientPhone !== (state.me?.phone || '').trim()
            ? `${formatted} (โทร. ${recipientPhone})`.trim()
            : formatted;
    }
    const order = await mutate('checkout', { offerId: activeOffer.id, quantity, address });
    if (order?.id || order?.orderId)
        router.push('/orders/' + (order.id || order.orderId));
}
finally {
    setBusy(false);
} }}><div className="stack"><section className="panel"><h2>วอยเชอร์ที่เลือก</h2><Product offer={activeOffer} hotel={h}/>
    <div className="delivery-choice-wrap" style={{ marginTop: 14 }}>
        <small className="delivery-choice-title">เลือกรูปแบบการรับวอยเชอร์</small>
        <div className="delivery-choice-grid" role="group" aria-label="เลือกรูปแบบการรับวอยเชอร์">
            <button type="button" className={`delivery-choice-card ${activeOffer.type !== 'paper' ? 'is-active' : ''}`} disabled={!digitalOffer || digitalAvail === 0} onClick={() => switchType('digital')}>
                <b>E-Voucher (ส่งออนไลน์)</b>
                <small>{digitalAvail > 0 ? `ฟรีค่าส่ง · เหลือ ${digitalAvail} ใบ` : 'หมดชั่วคราว'}</small>
            </button>
            <button type="button" className={`delivery-choice-card ${activeOffer.type === 'paper' ? 'is-active' : ''}`} disabled={!paperOffer || paperAvail === 0} onClick={() => switchType('paper')}>
                <b>ฉบับกระดาษ (ไปรษณีย์)</b>
                <small>{paperAvail > 0 ? `+${money(paperShippingFee)} ต่อคำสั่งซื้อ · เหลือ ${paperAvail} ใบ` : 'หมดชั่วคราว'}</small>
            </button>
        </div>
    </div>
    <hr /><div className="form-grid"><Field label="จำนวนใบ"><input type="number" min={1} max={packageStock} value={quantity} onChange={e => setQuantity(Number(e.target.value))} required/></Field><Field label="ผู้รับ"><input readOnly value={state.me.name}/></Field></div>{activeOffer.type === 'paper' ? <>
    <fieldset className="bp-address-group">
        <legend className="bp-address-legend">ที่อยู่จัดส่งต้นฉบับกระดาษ</legend>
        <div className="bp-address-grid">
            <Field label="บ้านเลขที่ / อาคาร / หมู่บ้าน" className="bp-addr-full">
                <input name="addrHouseNo" defaultValue={addressParts.houseNo} maxLength={160} placeholder="เช่น 123/4 หมู่บ้านสุขใจ" autoComplete="address-line1" required/>
            </Field>
            <Field label="ซอย / หมู่ที่">
                <input name="addrSoi" defaultValue={addressParts.soi} maxLength={80} placeholder="เช่น สุขุมวิท 21 หรือ หมู่ 3" autoComplete="address-line2"/>
            </Field>
            <Field label="ถนน">
                <input name="addrRoad" defaultValue={addressParts.road} maxLength={80} placeholder="เช่น อโศกมนตรี"/>
            </Field>
            <Field label="แขวง / ตำบล">
                <input name="addrSubdistrict" defaultValue={addressParts.subdistrict} maxLength={80} placeholder="เช่น คลองเตยเหนือ"/>
            </Field>
            <Field label="เขต / อำเภอ">
                <input name="addrDistrict" defaultValue={addressParts.district} maxLength={80} placeholder="เช่น วัฒนา"/>
            </Field>
            <Field label="จังหวัด">
                <input name="addrProvince" defaultValue={addressParts.province} maxLength={80} placeholder="เช่น กรุงเทพมหานคร" autoComplete="address-level1" required/>
            </Field>
            <Field label="รหัสไปรษณีย์">
                <input name="addrPostalCode" defaultValue={addressParts.postalCode} inputMode="numeric" maxLength={5} pattern="[0-9]{5}" placeholder="เช่น 10110" autoComplete="postal-code" required/>
            </Field>
            <Field label="เบอร์โทรศัพท์ผู้รับ" className="bp-addr-full">
                <input name="recipientPhone" type="tel" defaultValue={state.me.phone} maxLength={30} placeholder="เช่น 0812345678" autoComplete="tel" required/>
            </Field>
        </div>
    </fieldset>
    {activeOffer.dispatchDays && activeOffer.dispatchDays > 0 ? <p className="notice">ร้านเตรียมจัดส่งภายใน {activeOffer.dispatchDays} วันทำการหลังแอดมินยืนยันยอด</p> : null}
</> : <p className="notice">E-Voucher จะแสดงในออเดอร์ส่วนตัวของคุณหลังร้านจัดส่ง ไม่ส่งรหัสบัตรผ่านหน้าสาธารณะ</p>}</section><section className="panel"><h2>เงื่อนไขที่ควรทราบ</h2><p className="voucher-terms">{activeOffer.terms}</p><div className="info-list"><VoucherDetailsRows offer={activeOffer}/></div><p className="muted">{activeOffer.nights} คืน · {activeOffer.guests} คน</p><label className="check-field"><input type="checkbox" required/>ฉันอ่านเงื่อนไขแล้ว และทราบว่าต้องติดต่อโรงแรมเพื่อจองวันเข้าพักตามห้องว่าง</label></section></div><aside className="panel"><h2>สรุปคำสั่งซื้อ</h2>{bankTransfer&&<div className="bank-choice"><h3>เลือกช่องทางการชำระเงิน</h3><label className="check-field"><input type="radio" name="paymentMethod" value="bank_transfer" defaultChecked required/>โอนเงินเข้าบัญชี · {state.settings.receivingBank?.bankName || 'ธนาคารกสิกรไทย'}</label></div>}<Amount label={`วอยเชอร์ ${quantity || 0} ใบ`} value={money(activeOffer.price * (quantity || 0))}/><Amount label={activeOffer.type === 'paper' ? (activeOffer.shippingFeeType === 'per-item' ? 'ค่าจัดส่ง (ต่อใบ)' : 'ค่าจัดส่ง (ต่อคำสั่งซื้อ)') : 'ค่าจัดส่ง'} value={activeOffer.type === 'paper' ? money(shipping) : 'ฟรี'}/><Amount label={bankTransfer?"ยอดโอนเข้าบัญชี":"ยอดชำระจำลอง"} value={money(activeOffer.price * (quantity || 0) + shipping)} total/><p className="notice"><Icon name="shield"/> กันสต็อกชั่วคราวระหว่างชำระเงิน แอดมินจะตรวจยอดโอนก่อนยืนยันคำสั่งซื้อ</p><button className="blue-button full" disabled={busy || packageStock < 1}>{busy ? 'กำลังสร้างออเดอร์…' : bankTransfer?'สร้างคำสั่งซื้อและดูบัญชีโอนเงิน':state.config?.paymentsMode==='opn_test'?'สร้างคำสั่งซื้อและรับ QR ทดสอบ':'สร้างคำสั่งซื้อและไปชำระจำลอง'}</button>{bankTransfer?<p className="muted">หลังโอนโปรดแนบสลิป แอดมินจะตรวจยอดเงินเข้าก่อนยืนยัน</p>:<p className="mock-note">ไม่มีการตัดเงินจริง รอบนี้ใช้เงินและบัตรจำลอง</p>}</aside></form></div>; }
export function VoucherList({ state }: {
    state: AppState;
}) { if (!state.me)
    return <div className="shell inner"><AuthNeeded path="/me/vouchers"/></div>; return <BuyerMyVouchers state={state}/>; }
type DispatchItem={id:string;offerId:string;number:string;batch:string;status:string;preview:string};
export function AdminVoucherDispatch({order,csrf}:{order:Order;csrf:string|null}){
    const [items,setItems]=useState<DispatchItem[]>([]),[assigned,setAssigned]=useState<DispatchItem[]>([]);
    const [selected,setSelected]=useState<string[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
    const [lots,setLots]=useState<{offer_id:string;quantity:number}[]>([]);
    const [loaded,setLoaded]=useState(false),[filter,setFilter]=useState('');
    const [preview,setPreview]=useState<{src:string;title:string}|null>(null);
    const [carrierChoice,setCarrierChoice]=useState(''),[customCarrier,setCustomCarrier]=useState('');
    const [tracking,setTracking]=useState(''),[proof,setProof]=useState(''),[proofFile,setProofFile]=useState<File|null>(null);
    const isPaper=order.snapshot.type==='paper';
    async function load(){setBusy(true);setError('');try{
        const response=await fetch(`/api/orders/${encodeURIComponent(order.id)}/eligible-vouchers`,{cache:'no-store'});
        if(!response.ok)throw new Error('โหลดเลขวอยเชอร์ไม่สำเร็จ');
        const result=await response.json();setItems(result.items??[]);setAssigned(result.assigned??[]);setLots(result.lots??[]);setLoaded(true);
    }catch(cause){setError(cause instanceof Error?cause.message:'โหลดเลขวอยเชอร์ไม่สำเร็จ');}finally{setBusy(false);}}
    const resend=assigned.length>0;
    const quantitiesMatch=selected.length===order.quantity&&lots.every(lot=>selected.filter(id=>items.find(item=>item.id===id)?.offerId===lot.offer_id).length===lot.quantity);
    const carrierName=(carrierChoice===OTHER_CARRIER_VALUE?customCarrier:carrierChoice).trim();
    const paperReady=!isPaper||(Boolean(carrierName)&&Boolean(tracking.trim()));
    async function send(){
        if((!resend&&!quantitiesMatch)||!paperReady)return;
        setBusy(true);setError('');
        try{
            await postMarketplace('/api/actions',{
                action:'order.send',
                orderId:order.id,
                unitIds:resend?assigned.map(item=>item.id):selected,
                ...(isPaper?{carrier:carrierName,tracking:tracking.trim(),proof:proof.trim()}:{}),
            },csrf);
            if(isPaper&&proofFile){await uploadProofFile(order.id,proofFile,csrf);}
            window.location.reload();
        }catch(cause){setError(cause instanceof Error?cause.message:'ส่งมอบไม่สำเร็จ');setBusy(false);}
    }
    const needle=filter.trim().toUpperCase();
    const shown=items.filter(item=>!needle||item.number.toUpperCase().includes(needle)||selected.includes(item.id));
    return <form className="stack" style={{ marginTop: 20 }} onSubmit={e=>{e.preventDefault();void send();}}>
        <h3>{isPaper?'เลือกเลขบัตรที่แพ็กใส่ซองและกรอกข้อมูลจัดส่ง':'เลือกเลข No. เพื่อส่งมอบ'}</h3>
        {!loaded?<button type="button" className="secondary button" disabled={busy} onClick={load}>{isPaper?'ดูเลขบัตรกระดาษในสต็อก':'ดูวอยเชอร์ที่พร้อมส่ง'}</button>:resend?<>
        <p>ออเดอร์นี้เคยระบุ No. {assigned.map(item=>item.number||item.id).join(', ')} ระบบจะใช้เลขเดิมซ้ำ ไม่จัดสรรใบใหม่</p>
        {isPaper?<CarrierFields carrierChoice={carrierChoice} setCarrierChoice={setCarrierChoice} customCarrier={customCarrier} setCustomCarrier={setCustomCarrier} tracking={tracking} setTracking={setTracking} proof={proof} setProof={setProof} setProofFile={setProofFile}/>:null}
        <button type="submit" className="blue-button" disabled={busy||!paperReady}>{isPaper?'ส่งพัสดุและเลขเดิมซ้ำ':'ส่งเลขเดิมให้ผู้ซื้ออีกครั้ง'}</button></>:<>
        <p>เลือก {order.quantity} ใบ · เลือกแล้ว {selected.length} · พร้อมส่ง {items.length} ใบ</p>
        <Field label="ค้นหาเลข No."><input type="search" value={filter} onChange={e=>setFilter(e.target.value)} maxLength={200}/></Field>
        {shown.map(item=><label key={item.id} className="list-row"><input type="checkbox" checked={selected.includes(item.id)}
            disabled={!selected.includes(item.id)&&(selected.length>=order.quantity||selected.filter(id=>items.find(value=>value.id===id)?.offerId===item.offerId).length>=(lots.find(lot=>lot.offer_id===item.offerId)?.quantity??order.quantity))}
            onChange={e=>setSelected(current=>e.target.checked?[...current,item.id]:current.filter(id=>id!==item.id))}/>
            <span>No. <b>{item.number||'—'}</b> · ชุด {item.batch.slice(0,8).toUpperCase()} · {item.status==='available'?'พร้อมส่ง':item.status}</span> <button type="button" className="text-link" onClick={e=>{e.preventDefault();e.stopPropagation();setPreview({src:item.preview,title:`ไฟล์วอยเชอร์ No. ${item.number||item.id}`});}}>ดูไฟล์</button></label>)}
        {!items.length&&<p className="muted">ไม่มีวอยเชอร์ที่ตรวจแล้วพร้อมส่ง</p>}
        {isPaper&&items.length>0?<CarrierFields carrierChoice={carrierChoice} setCarrierChoice={setCarrierChoice} customCarrier={customCarrier} setCustomCarrier={setCustomCarrier} tracking={tracking} setTracking={setTracking} proof={proof} setProof={setProof} setProofFile={setProofFile}/>:null}
        <button type="submit" className="blue-button" disabled={busy||!quantitiesMatch||!paperReady}>{isPaper?`ยืนยันส่งพัสดุ ${order.quantity} ใบ`:`ยืนยันส่ง ${order.quantity} ใบให้ผู้ซื้อออเดอร์นี้`}</button></>}
        {error&&<p className="error" role="alert">{error}</p>}
        {preview&&<FilePreviewModal src={preview.src} title={preview.title} onClose={()=>setPreview(null)}/>}
    </form>;
}
export function OrderCard({ order: o, state }: {
    order: Order;
    state: AppState;
}) { const seller=state.stores.some(s=>s.id===o.storeId&&s.ownerId===state.me?.id); return <article className="panel order-card"><div className="row"><small className="muted">#{o.id}</small><Badge status={o.status}/></div><Product offer={o.snapshot} hotel={state.hotels.find(h => h.id === o.snapshot.hotelId)} quantity={o.quantity}/><hr /><div className="row"><div><small className="muted">ยอดคำสั่งซื้อ</small><strong className="order-price">{money(o.total)}</strong></div><Link className="secondary button" href={'/orders/' + o.id}>ดูคำสั่งซื้อ</Link></div>{seller&&o.allocationMode==='manual'&&o.status==='paid'?<AdminVoucherDispatch order={o} csrf={state.csrf}/>:null}</article>; }
export function OrderDetail({ state, order: o, mutate }: {
    state: AppState;
    order: Order;
    mutate: Mutate;
}) { const [busy, setBusy] = useState(false), [showCase, setShowCase] = useState(false), [preview, setPreview] = useState<{ src: string; title: string } | null>(null), [copiedAddr, setCopiedAddr] = useState(false); const buyer = state.me?.id === o.buyerId, seller = state.stores.some(s => s.id === o.storeId && s.ownerId === state.me?.id); const offer = o.snapshot; const production=state.config?.appEnv==='production'; const isBankTransfer=(method:string|undefined)=>method==='bank_transfer'||(production&&o.status==='reserved'); const bankTransfer=isBankTransfer(o.paymentMethod); async function act(action: string, data: Record<string, unknown> = {}) { setBusy(true); try {
    await mutate(action, { orderId: o.id, ...data });
}
finally {
    setBusy(false);
} } const isBuyerOnly = buyer && !seller && state.me?.role !== 'admin'; const realFlow = production || isBankTransfer(o.paymentMethod); const message: Record<string, string> = { reserved: realFlow?'รอโอนเงินและแนบสลิป':'รอชำระเงินจำลอง', payment_review:'แนบสลิปแล้ว · รอแอดมินตรวจยอด', paid: 'ชำระแล้ว · รอร้านส่งมอบ', sent: 'ร้านจัดส่งแล้ว · โปรดตรวจสอบวอยเชอร์', received: realFlow ? 'ยืนยันรับแล้ว · บันทึกยอดสุทธิเรียบร้อย' : 'ยืนยันรับแล้ว · จ่ายยอดสุทธิจำลองให้ร้านแล้ว', disputed: 'กำลังตรวจสอบปัญหา · ยังพักการจ่ายเงิน', refunded: realFlow ? 'คืนเงินแล้ว' : 'คืนเงินจำลองแล้ว', cancelled: 'คำสั่งซื้อนี้ถูกยกเลิก', expired: 'หมดเวลาชำระ · คืนจำนวนที่กันไว้แล้ว' }; return <div className="shell inner"><div className="crumb"><Link href={buyer ? '/me/vouchers' : seller ? '/merchant' : '/admin'}>{isBuyerOnly ? 'วอยเชอร์ของฉัน' : 'รายการคำสั่งซื้อ'}</Link><Icon name="right" size={13}/>{isBuyerOnly ? 'รายละเอียดวอยเชอร์' : o.id}</div><Head title={isBuyerOnly ? 'รายละเอียดวอยเชอร์' : 'รายละเอียดคำสั่งซื้อ'} body={isBuyerOnly ? `สั่งซื้อเมื่อ ${date(o.createdAt)}` : `#${o.id} · ${date(o.createdAt)}`}>{realFlow?null:<Demo />}</Head><div className={`statushero ${o.status === 'received' ? 'is-success' : ''}`}><Icon name={o.status === 'received' ? 'check' : 'shield'} size={30}/><div><h2>{message[o.status] || o.status}</h2><p>{o.status === 'received' ? 'ติดต่อโรงแรมเพื่อจองวันเข้าพักตามเงื่อนไขของวอยเชอร์' : realFlow?'แอดมินตรวจยอดจากบัญชีธนาคารก่อนยืนยันการชำระ':'เงินและบัตรทั้งหมดในหน้านี้เป็นข้อมูลจำลอง'}</p></div><Badge status={o.status}/></div><div className="split-grid"><div className="stack"><section className="panel"><h2>ติดตามการส่งมอบ</h2><ol className="timeline"><li className={o.paidAt ? 'done' : ''}><span>1</span><div><b>ชำระเงินเข้าระบบ</b><p>{o.paidAt ? (realFlow?`แอดมินตรวจยอดโอน ${money(o.total)} แล้ว`:`พักยอดจำลอง ${money(o.total)} แล้ว`) : o.status==='payment_review'?'ส่งสลิปแล้ว รอตรวจยอดเงินเข้าจริง':'ยังไม่ได้ชำระเงิน'}</p></div></li><li className={['sent', 'received'].includes(o.status) ? 'done' : ''}><span>2</span><div><b>ร้านส่ง{offer.type === 'paper' ? 'ต้นฉบับกระดาษ' : ' E-Voucher'}</b><p>{o.delivery?.tracking ? `${o.delivery.carrier} · ${o.delivery.tracking}` : (o.delivery?.fileCount || o.delivery?.codes?.length) ? 'เปิดบัตรส่วนตัวได้ด้านล่าง' : 'รอร้านจัดส่ง'}</p></div></li><li className={o.receivedAt ? 'done' : ''}><span>3</span><div><b>ผู้ซื้อยืนยันรับวอยเชอร์</b><p>{o.receivedAt ? `ยืนยันเมื่อ ${date(o.receivedAt)}` : 'ตรวจบัตรก่อนยืนยัน ระบบจึงจ่ายยอดสุทธิให้ร้าน'}</p></div></li></ol>{buyer && o.status === 'reserved' ? <div className="stack"><p className="notice">กรุณาชำระก่อน {new Date(o.expiresAt).toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok' })} น. · {date(o.expiresAt)}</p>{realFlow?<BankTransferBox order={o} csrf={state.csrf} receivingBank={state.settings.receivingBank}/>:!production&&o.paymentMethod==='opn_test'?<PromptPayTestBox order={o} csrf={state.csrf}/>:<><button className="blue-button" disabled={busy} onClick={() => act('order.pay')}>ชำระเงินจำลองสำเร็จ</button><div className="actions"><button className="secondary button" disabled={busy} onClick={() => act('order.fail')}>ทดสอบชำระล้มเหลว</button></div></>}<div className="actions"><button className="danger button" disabled={busy} onClick={() => act('order.cancel')}>ยกเลิกก่อนชำระ</button></div></div> : null}{(buyer||state.me?.role==='admin')&&isBankTransfer(o.paymentMethod)&&o.transferSlip&&<section className="panel stack"><h2>สลิปการโอนเงิน</h2><button type="button" className="secondary button" onClick={() => setPreview({ src: `/api/orders/${encodeURIComponent(o.id)}/transfer-slip`, title: 'สลิปการโอนเงิน' })}>ดูสลิปโอนเงิน</button><p className="muted">{o.paidAt?'แอดมินตรวจยอดเงินเข้าเรียบร้อยแล้ว':'รอแอดมินตรวจยอดเงินเข้าจริง'}</p></section>}{offer.type==='paper' && o.delivery?.shippingStatus && <section className="panel stack"><h2>การจัดส่งวอยเชอร์</h2>
        <p>{shippingStatusText[o.delivery.shippingStatus]??o.delivery.shippingStatus}</p>
        {o.delivery.carrier || o.delivery.tracking ? <p><strong>{[o.delivery.carrier, o.delivery.tracking].filter(Boolean).join(' · ')}</strong></p> : null}
        {(()=>{const url=getTrackingUrl(o.delivery?.carrier,o.delivery?.tracking);return url?<div className="actions"><a className="secondary button" href={url} target="_blank" rel="noreferrer"><Icon name="externalLink" size={15}/> ติดตามพัสดุ</a></div>:null;})()}
        {buyer&&o.status==='sent'&&o.delivery.shippingStatus==='delivered'?<p className="notice">ขนส่งแจ้งส่งพัสดุถึงปลายทางแล้ว กรุณาตรวจบัตรกระดาษตัวจริงก่อนกดยืนยันรับวอยเชอร์</p>:null}
        {o.delivery.sentAt && <p>วันที่จัดส่ง {date(o.delivery.sentAt)}</p>}
        {o.delivery.shippingProof && <p className="preserve">{o.delivery.shippingProof}</p>}
        {o.delivery.proofImage&&<button type="button" className="secondary button" onClick={() => setPreview({ src: `/api/orders/${encodeURIComponent(o.id)}/shipment-proof`, title: 'หลักฐานจัดส่งพัสดุ' })}>ดูรูปหลักฐานจัดส่ง</button>}
        {seller&&o.status==='sent'&&!o.delivery.proofImage&&<ShipmentProofUpload orderId={o.id} csrf={state.csrf}/>}
        {seller&&o.status==='sent'&&<ShipmentUpdate order={o} mutate={mutate}/>}
        {seller&&o.status==='sent'&&['delivery_failed','returned'].includes(o.delivery.shippingStatus??'')?<ReshipForm order={o} mutate={mutate} csrf={state.csrf}/>:null}
    </section>}{buyer && (Boolean(o.delivery?.fileCount) || o.delivery?.hasSerials || (o.delivery?.units?.length??0)>0) ? <BuyerVoucherUnits order={o} onPreview={setPreview} mutate={mutate}/> : null}{o.delivery?.codes?.length ? <div className="ticket-document"><div className="row"><b><Icon name="ticket"/> E-Voucher ส่วนตัว</b>{production?null:<Demo />}</div><h3>{state.hotels.find(h => h.id === offer.hotelId)?.name}</h3><p>{offer.room} · {offer.nights} คืน</p>{o.delivery.codes.map((code, i) => <div key={i} className="ticket-code"><small>บัตรใบที่ {i + 1}</small><code>{code}</code></div>)}<p className="mock-note">บัตรจำลองเพื่อทดสอบการส่งมอบ ไม่สามารถใช้เข้าพักจริง</p><a className="secondary button" download={isBuyerOnly ? 'voucher.txt' : `${o.id}.txt`} href={'data:text/plain;charset=utf-8,' + encodeURIComponent(`Let's Go Ja — วอยเชอร์จำลอง\n${isBuyerOnly ? '' : `ออเดอร์ ${o.id}\n`}${o.delivery.codes.join('\n')}\n${offer.terms}`)}>ดาวน์โหลดบัตรจำลอง</a></div> : null}{buyer && o.status === 'sent' && !['delivery_failed','returned'].includes(o.delivery?.shippingStatus??'') ? <form className="stack receive-form" onSubmit={async (e) => { e.preventDefault(); await act('order.receive'); }}><label className="check-field"><input type="checkbox" required/>ฉันได้รับและตรวจสอบวอยเชอร์ครบแล้ว</label><button className="blue-button" disabled={busy}>ยืนยันรับวอยเชอร์</button></form> : null}{(seller||state.me?.role==='admin')&&<section className="panel stack"><h3>ข้อมูลผู้รับและช่องทางจัดส่ง</h3>
        <p><b>ผู้รับ:</b> {o.buyerName || o.buyerId}</p>
        {offer.type==='paper' ? <>
            <p><b>ช่องทางจัดส่ง:</b> พัสดุ / จดหมาย (ต้องกรอกบริษัทขนส่งและเลขพัสดุ)</p>
            {o.buyerPhone ? <p><b>เบอร์โทรผู้รับ:</b> {o.buyerPhone}</p> : null}
            <p><b>ที่อยู่จัดส่ง:</b></p>
            <p className="preserve">{o.address || offer.address || 'ยังไม่มีข้อมูลที่อยู่จัดส่ง'}</p>
            {(o.address || offer.address) ? <div className="actions"><button type="button" className="secondary button" onClick={() => {
                const lines = [o.buyerName || '', o.buyerPhone || '', o.address || offer.address || ''].filter(Boolean).join('\n');
                navigator.clipboard?.writeText(lines).catch(() => {});
                setCopiedAddr(true);
                setTimeout(() => setCopiedAddr(false), 1800);
            }}>{copiedAddr ? 'คัดลอกข้อมูลผู้รับแล้ว' : 'คัดลอกข้อมูลผู้รับ'}</button></div> : null}
        </> : <>
            <p><b>ช่องทางส่งมอบ:</b> ส่งเข้าบัญชี LetsGoJa ของผู้ซื้อโดยอัตโนมัติ (ผู้ขายไม่ต้องส่งอีเมลเอง)</p>
            {o.buyerEmailMasked ? <p className="muted">บัญชีผู้รับ: {o.buyerEmailMasked}</p> : null}
        </>}
    </section>}{seller&&o.status==='paid'&&offer.type==='paper'&&offer.dispatchDays?<p className="notice">กำหนดเตรียมจัดส่งที่ระบุไว้: ภายใน {offer.dispatchDays} วันทำการหลังยืนยันยอด</p>:null}{seller && o.status === 'paid' && o.allocationMode !== 'manual' ? <DeliveryForm order={o} mutate={mutate} csrf={state.csrf}/> : null}{seller && o.allocationMode === 'manual' && o.status === 'paid' ? <AdminVoucherDispatch order={o} csrf={state.csrf}/> : null}{!seller && state.me?.role === 'admin' && o.status === 'paid' ? <p className="notice">ขอบเขตการทำงานของแอดมิน: แอดมินตรวจสอบได้เท่านั้น ผู้ขายต้องเป็นผู้เลือกเลขวอยเชอร์และจัดส่งเอง</p> : null}{buyer && ['paid', 'sent'].includes(o.status) ? <><hr /><button className="text-link" onClick={() => setShowCase(!showCase)}>วอยเชอร์ไม่ถึงหรือมีปัญหา · ติดต่อแอดมิน</button>{showCase ? <form className="stack" onSubmit={async (e) => { e.preventDefault(); await act('case.open', { reason: new FormData(e.currentTarget).get('reason') }); setShowCase(false); }}><Field label="อธิบายปัญหาและสิ่งที่ต้องการให้ตรวจสอบ"><textarea name="reason" rows={3} minLength={5} maxLength={2000} required/></Field><button className="secondary button" disabled={busy}>เปิดเคสและพักการจ่ายเงิน</button></form> : null}</> : null}</section><section className="panel stack"><h2>เงื่อนไข ณ วันที่ซื้อ</h2>{o.lots && o.lots.length > 1 ? <div className="vw-lots-terms">{o.lots.map((lot, idx) => <div key={lot.offerId || idx} className="vw-lot-term-item"><strong>ชุดที่ {idx + 1} · {lot.quantity} ใบ{lot.room ? ` · ${lot.room}` : ''}</strong><p>{lot.terms || offer.terms}</p>{parseIsoDate(lot.expires) ? <p className="muted">ใช้ถึง {date(lot.expires || undefined)}</p> : null}</div>)}</div> : <><p>{offer.terms}</p><p className="muted">{parseIsoDate(o.lots?.[0]?.expires || offer.expires) ? `ใช้ถึง ${date(o.lots?.[0]?.expires || offer.expires)} · ` : ''}{offer.breakfast ? 'รวมอาหารเช้า' : 'ไม่รวมอาหารเช้า'} · {offer.weekend ? 'ใช้เสาร์ได้ตามเงื่อนไข' : 'งดคืนเสาร์'}</p></>}{offer.type === 'paper' ? <><h3>ที่อยู่จัดส่ง</h3><p className="preserve">{o.address || offer.address || 'ดูข้อมูลในรายการส่งมอบ'}</p></> : null}</section>{state.cases.filter(c => c.orderId === o.id).map(c => <section className="panel" key={c.id}><div className="row"><h3>เคส #{c.id}</h3><Badge status={c.status}/></div><p>{c.reason}</p>{c.resolution ? <p className="notice">{c.resolution === 'refund' ? 'อนุมัติคืนเงินจำลอง' : 'ให้ร้านส่งใหม่'} · {c.adminReason || c.resolutionReason}</p> : null}</section>)}</div><aside className="panel"><h2>สรุปวอยเชอร์</h2><Product offer={offer} hotel={state.hotels.find(h => h.id === offer.hotelId)} quantity={o.quantity}/><hr /><Amount label={`ราคาต่อใบ × ${o.quantity}`} value={money(o.unitPrice)}/><Amount label="ราคาวอยเชอร์รวม" value={money(o.subtotal)}/><Amount label="ค่าจัดส่ง" value={money(o.shippingFee)}/><Amount label={isBankTransfer(o.paymentMethod) ? "ยอดโอนเข้าบัญชี" : "ยอดชำระจำลอง"} value={money(o.total)} total/><Amount label="สถานะยอดเงิน" value={o.status === 'received' ? 'จ่ายให้ร้านแล้ว' : o.status === 'refunded' ? 'คืนผู้ซื้อแล้ว' : o.paidAt ? 'พักในระบบ' : 'ยังไม่ชำระ'}/>{seller || state.me?.role === 'admin' ? <><hr /><Amount label={`ค่าฝากขาย ${(o.feeBps || 0) / 100}% ของกำไร ณ ตอนซื้อ`} value={money(o.fee)}/><Amount label={isBankTransfer(o.paymentMethod)?"ยอดสุทธิที่บันทึก":"ยอดสุทธิจำลอง"} value={money(o.net)}/></> : null}</aside></div>{preview && <FilePreviewModal src={preview.src} title={preview.title} onClose={() => setPreview(null)} />}</div>; }
const shippingStatusText:Record<string,string> = {
    pending_shipment:'รอจัดส่ง', shipped:'จัดส่งแล้ว', delivered:'ขนส่งส่งถึงแล้ว',
    delivery_failed:'จัดส่งไม่สำเร็จ', returned:'พัสดุตีกลับ', disputed:'กำลังตรวจสอบปัญหา',
};
function ShipmentUpdate({order,mutate}:{order:Order;mutate:Mutate}) {
    const [busy,setBusy]=useState(false);
    return <form className="stack" onSubmit={async e=>{
        e.preventDefault();
        if(busy)return;
        const data=Object.fromEntries(new FormData(e.currentTarget));
        setBusy(true);
        try {await mutate('order.shipment',{...data,orderId:order.id});} finally {setBusy(false);}
    }}>
        <Field label="สถานะพัสดุ"><select name="status" defaultValue={order.delivery?.shippingStatus??'shipped'}>
            {['shipped','delivered','delivery_failed','returned'].map(status=><option key={status} value={status}>{shippingStatusText[status]}</option>)}
        </select></Field>
        <Field label="รายละเอียดหลักฐานจัดส่ง"><textarea name="proof" rows={2} maxLength={2000} defaultValue={order.delivery?.shippingProof}/></Field>
        <button className="secondary button" disabled={busy}>บันทึกสถานะพัสดุ</button>
    </form>;
}
function ReshipForm({order,mutate,csrf}:{order:Order;mutate:Mutate;csrf?:string|null}){
    const [busy,setBusy]=useState(false),[error,setError]=useState('');
    const [carrierChoice,setCarrierChoice]=useState(''),[customCarrier,setCustomCarrier]=useState('');
    const [tracking,setTracking]=useState(''),[proof,setProof]=useState(''),[proofFile,setProofFile]=useState<File|null>(null);
    const carrierName=(carrierChoice===OTHER_CARRIER_VALUE?customCarrier:carrierChoice).trim();
    return <form className="stack reship-box" onSubmit={async e=>{
        e.preventDefault();if(busy||!carrierName||!tracking.trim())return;
        setBusy(true);setError('');
        try{
            const res=await mutate('order.shipment',{orderId:order.id,reship:true,carrier:carrierName,tracking:tracking.trim(),proof:proof.trim()});
            if(res&&proofFile&&csrf){
                await uploadProofFile(order.id,proofFile,csrf);
                window.location.reload();
            }
        }catch(cause){setError(cause instanceof Error?cause.message:'ส่งพัสดุรอบใหม่ไม่สำเร็จ');}
        finally{setBusy(false);}
    }}>
        <h3>ส่งพัสดุรอบใหม่</h3>
        <CarrierFields carrierChoice={carrierChoice} setCarrierChoice={setCarrierChoice} customCarrier={customCarrier} setCustomCarrier={setCustomCarrier} tracking={tracking} setTracking={setTracking} proof={proof} setProof={setProof} setProofFile={setProofFile} allowProofFile={Boolean(csrf)}/>
        {error&&<p className="error" role="alert">{error}</p>}
        <button className="blue-button" disabled={busy||!carrierName||!tracking.trim()}>{busy?'กำลังบันทึก…':'ยืนยันส่งพัสดุรอบใหม่'}</button>
    </form>;
}
export function DeliveryForm({ order: o, mutate, csrf }: {
    order: Order;
    mutate: Mutate;
    csrf?: string | null;
}) {
    const [busy, setBusy] = useState(false),[proofError,setProofError]=useState('');
    const [carrierChoice,setCarrierChoice]=useState(''),[customCarrier,setCustomCarrier]=useState('');
    const [tracking,setTracking]=useState(''),[proof,setProof]=useState(''),[proofFile,setProofFile]=useState<File|null>(null);
    const carrierName=(carrierChoice===OTHER_CARRIER_VALUE?customCarrier:carrierChoice).trim();
    return <form className="stack delivery-form" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);setProofError('');
        const f = new FormData(e.currentTarget);
        try {
            const payload = o.snapshot.type === 'paper'
                ? { orderId: o.id, carrier: carrierName, tracking: tracking.trim(), proof: proof.trim() }
                : { orderId: o.id, codes: String(f.get('codes') || '').split('\n').map(s => s.trim()).filter(Boolean) };
            const res = await mutate('order.send', payload);
            if (res && o.snapshot.type === 'paper' && proofFile && csrf) {
                try {
                    await uploadProofFile(o.id, proofFile, csrf);
                    window.location.reload();
                } catch (cause) {
                    setProofError(cause instanceof Error ? cause.message : 'อัปโหลดรูปหลักฐานจัดส่งไม่สำเร็จ');
                }
            }
        } finally {
            setBusy(false);
        }
    }}>
        <h3>ส่งมอบให้ผู้ซื้อ</h3>
        {o.snapshot.type === 'paper' ? <CarrierFields carrierChoice={carrierChoice} setCarrierChoice={setCarrierChoice} customCarrier={customCarrier} setCustomCarrier={setCustomCarrier} tracking={tracking} setTracking={setTracking} proof={proof} setProof={setProof} setProofFile={setProofFile} allowProofFile={Boolean(csrf)}/> : o.snapshot.hasAllocatedDocuments ? <p>ระบบจะส่งไฟล์ที่ตรวจแล้วและจัดสรรให้คำสั่งซื้อนี้</p> : <Field label={`รหัส E-Voucher ${o.quantity} ใบ (หนึ่งรหัสต่อบรรทัด)`}><textarea name="codes" rows={Math.min(o.quantity + 1, 6)} required placeholder={Array.from({ length: o.quantity }, (_, i) => `VCH-${i + 1}`).join('\n')}/></Field>}
        <p className="muted">ระบบตรวจสอบรหัสซ้ำและบันทึกประวัติการจัดส่งให้ผู้ซื้ออัตโนมัติ</p>
        {proofError&&<p className="error" role="alert">{proofError}</p>}
        <button className="blue-button" disabled={busy||(o.snapshot.type==='paper'&&(!carrierName||!tracking.trim()))}>ยืนยันจัดส่ง{o.snapshot.type === 'paper' ? 'พัสดุ' : ' E-Voucher'}</button>
    </form>;
}
export function Support({ state, mutate }: {
    state: AppState;
    mutate: Mutate;
}) { const [busy, setBusy] = useState(false); if (!state.me)
    return <div className="shell inner"><AuthNeeded path="/support"/></div>; const mine = state.orders.filter(o => o.buyerId === state.me?.id), eligible = mine.filter(o => ['paid', 'sent'].includes(o.status)); return <div className="shell inner"><Head title="ติดต่อแอดมิน" body="แจ้งปัญหาที่ผูกกับคำสั่งซื้อ และติดตามสถานะได้ที่นี่"/><div className="split-grid"><section className="panel"><h2>แจ้งปัญหาวอยเชอร์</h2>{eligible.length ? <form className="stack" onSubmit={async (e) => { e.preventDefault(); setBusy(true); const f = new FormData(e.currentTarget); try {
    await mutate('case.open', { orderId: f.get('orderId'), reason: f.get('reason') });
    e.currentTarget?.reset();
}
finally {
    setBusy(false);
} }}><Field label="เลือกคำสั่งซื้อ"><select name="orderId" required>{eligible.map(o => <option value={o.id} key={o.id}>{o.id} · {money(o.total)}</option>)}</select></Field><Field label="รายละเอียดปัญหา"><textarea name="reason" rows={5} minLength={5} maxLength={2000} placeholder="ยังไม่ได้รับวอยเชอร์ หรือโรงแรมแจ้งว่าใช้สิทธิ์ไม่ได้…" required/></Field><p className="notice">เมื่อเปิดเคส ระบบพักการจ่ายเงินให้ร้านระหว่างแอดมินตรวจสอบ</p><button className="blue-button" disabled={busy}>ส่งเรื่องให้แอดมิน</button></form> : <p className="muted">ไม่มีคำสั่งซื้อที่เปิดเคสได้ในขณะนี้ เปิดเคสได้หลังชำระและก่อนยืนยันรับ</p>}</section><section className="panel"><h2>เคสของฉัน</h2><div className="stack">{state.cases.length ? state.cases.map(c => <div className="list-row" key={c.id}><div className="row"><Link className="text-link" href={'/orders/' + c.orderId}>#{c.orderId}</Link><Badge status={c.status}/></div><p>{c.reason}</p><small className="muted">{date(c.createdAt)}{c.resolution ? ` · ${c.resolution === 'refund' ? 'คืนเงินจำลอง' : 'ส่งใหม่'}` : ''}</small></div>) : <p className="muted">ยังไม่มีเคสที่แจ้งไว้</p>}</div></section></div></div>; }
