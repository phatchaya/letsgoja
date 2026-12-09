import { voucherStayDays } from './voucher-details';

export type CommissionType = 'percentage_of_profit' | 'percentage_of_sale' | 'fixed_per_voucher';

/** Integer-satang commission & settlement calculation across supported models. */
export function calculateCommission({
  price,
  cost,
  quantity,
  shippingFee = 0,
  commissionType = 'percentage_of_profit',
  rateBps = 1000,
  fixedFeeSatang = 0,
}: {
  price: number;
  cost: number;
  quantity: number;
  shippingFee?: number;
  commissionType?: CommissionType;
  rateBps?: number;
  fixedFeeSatang?: number;
}) {
  for (const [label, value] of [
    ['price', price],
    ['cost', cost],
    ['quantity', quantity],
    ['shippingFee', shippingFee],
    ['rateBps', rateBps],
    ['fixedFeeSatang', fixedFeeSatang],
  ] as const) {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error(`จำนวนเงินไม่ถูกต้อง (${label})`);
    }
  }
  if (quantity < 1) throw new Error('จำนวนใบต้องมากกว่า 0');
  const subtotal = price * quantity;
  const total = subtotal + shippingFee;
  if (!Number.isSafeInteger(total) || total > 2147483647) {
    throw Object.assign(new Error('ยอดรวมสูงเกินวงเงินต่อออเดอร์ กรุณาลดจำนวนใบ'), { status: 400 });
  }
  let fee = 0;
  let effectiveRate = 0;
  if (commissionType === 'percentage_of_profit') {
    const grossProfit = Math.max(0, price - cost) * quantity;
    fee = Math.round((grossProfit * rateBps) / 10000);
    effectiveRate = rateBps;
  } else if (commissionType === 'percentage_of_sale') {
    fee = Math.round((subtotal * rateBps) / 10000);
    effectiveRate = rateBps;
  } else if (commissionType === 'fixed_per_voucher') {
    fee = fixedFeeSatang * quantity;
    effectiveRate = fixedFeeSatang;
  } else {
    throw new Error('รูปแบบค่าคอมมิชชันไม่ถูกต้อง');
  }
  fee = Math.min(fee, total);
  return {
    subtotal,
    shippingFee,
    total,
    commissionType,
    commissionRate: effectiveRate,
    fee,
    net: total - fee,
  };
}

/** All monetary arguments and return values are integer satang. */
export function amounts(price:number,quantity:number,shippingFee:number,feeBps:number,cost:number) {
  for(const value of [price,quantity,shippingFee,feeBps,cost]) if(!Number.isSafeInteger(value)||value<0) throw new Error('จำนวนเงินไม่ถูกต้อง');
  const subtotal=price*quantity,profit=Math.max(0,price-cost)*quantity,fee=Math.round(profit*feeBps/10000),total=subtotal+shippingFee;
  if(!Number.isSafeInteger(total)||!Number.isSafeInteger(fee)||total>2147483647||fee>2147483647) throw Object.assign(new Error('ยอดรวมสูงเกินวงเงินต่อออเดอร์ กรุณาลดจำนวนใบ'),{status:400});
  return {subtotal,shippingFee,total,fee,net:total-fee};
}
const DAY=86400000;
export const bangkokDay=(instant:Date|string|number)=>Math.floor((new Date(instant).getTime()+7*3600000)/DAY);
export function dateDay(value:string):number {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value||'')) return NaN;
  const ms=Date.parse(value+'T00:00:00Z');
  return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===value?ms/DAY:NaN;
}
export const normalize=(value:unknown)=>String(value??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('th');
export function expiryBand(expires:string,day:number) {
  if(!expires) return 'any';
  const delta=dateDay(expires)-day;
  return !Number.isFinite(delta)?'invalid':delta<0?'expired':delta<=30?'near':'standard';
}
const sameTerms=(a:any,b:any)=>a.hotelId===b.hotelId&&normalize(a.room)===normalize(b.room)&&Number(a.nights)===Number(b.nights)&&Number(a.guests)===Number(b.guests)&&a.breakfast===b.breakfast&&a.weekend===b.weekend;
const compatible=(expires:string,band:string,day:number)=>{
  const candidate=expiryBand(expires,day);
  return ['near','standard'].includes(candidate)&&(band==='any'||candidate===band);
};
export function sellerComparison({reference,offers,sales,now=new Date()}:{reference:any,offers:any[],sales:any[],now?:Date}) {
  const day=bangkokDay(now),band=expiryBand(reference.expires,day);
  const active=offers.filter(o=>sameTerms(o,reference)&&o.available>0&&o.status==='approved'&&compatible(o.expires,band,day)).sort((a,b)=>a.price-b.price);
  const completed=sales.filter(s=>{
    const received=bangkokDay(s.receivedAt),bought=bangkokDay(s.createdAt),age=day-received;
    return s.status==='received'&&sameTerms(s.snapshot,reference)&&Number.isSafeInteger(s.quantity)&&s.quantity>0&&s.unitPrice>0&&s.storeId&&age>=0&&age<60&&bought<=received&&compatible(s.snapshot.expires,band,bought);
  });
  const count=completed.reduce((sum,s)=>sum+s.quantity,0),sellerCount=new Set(completed.map(s=>s.storeId)).size;
  let median:number|null=null;
  if(count>=5&&sellerCount>=2) {
    const left=Math.floor((count+1)/2),right=Math.floor((count+2)/2);
    let seen=0,lower:number|undefined;
    for(const s of [...completed].sort((a,b)=>a.unitPrice-b.unitPrice)) {
      seen+=s.quantity;
      if(lower===undefined&&seen>=left)lower=s.unitPrice;
      if(seen>=right){median=Math.round((lower!+s.unitPrice)/2);break;}
    }
  }
  return {offers:active,low:active[0]?.price??null,high:active.at(-1)?.price??null,salesCount:count,sellerCount,median,windowDays:60,expiryBand:band};
}
export function directComparison(offer:any,rate:any,now=new Date()):any {
  const empty={eligible:false,savings:null,rate:rate??null,total:null,reason:'ยังไม่มีเรตจองตรงที่เงื่อนไขตรงกัน'};
  if(!rate||!sameTerms(offer,rate)||!rate.mandatoryComplete||!Number.isSafeInteger(rate.price)||rate.price<=0||!Number.isSafeInteger(offer.mandatoryFees)||offer.mandatoryFees<0) return empty;
  const today=bangkokDay(now),stay=dateDay(rate.stayDate),until=dateDay(rate.validUntil);
  if(!Number.isFinite(stay)||!Number.isFinite(until)||until<today||stay<today||stay>dateDay(offer.expires)||expiryBand(offer.expires,today)==='expired') return {...empty,reason:'เรตหรือวันที่ใช้สิทธิ์สิ้นอายุ'};
  if (offer.validFrom && stay < dateDay(offer.validFrom)) return {...empty, reason:'วันเข้าพักอยู่ก่อนเริ่มใช้สิทธิ์'};
  if (offer.stayExclusions) return {...empty, reason:'ต้องตรวจสอบช่วงที่งดใช้กับโรงแรม'};
  const blocked=new Set([...(offer.blackouts??[]),...(rate.blackouts??[])]);
  for(let i=0;i<offer.nights;i++) {
    const d=new Date((stay+i)*DAY),iso=d.toISOString().slice(0,10),weekday=d.getUTCDay();
    const closed = offer.stayDays?.length
      ? !offer.stayDays.includes(voucherStayDays[weekday])
      : !offer.weekend && (weekday === 5 || weekday === 6);
    if(blocked.has(iso)||closed||stay+i>dateDay(offer.expires))return {...empty,reason:'วันพักชนวันงดใช้หรือเงื่อนไขวันหยุด'};
  }
  for(const key of ['children','bookingNotice','transfer'])if(typeof rate[key]!=='string'||typeof offer[key]!=='string'||!normalize(rate[key])||!normalize(offer[key])||normalize(rate[key])!==normalize(offer[key])) return empty;
  const total=offer.price+offer.mandatoryFees+(offer.shippingFee??0),difference=rate.price-total;
  return {eligible:true,rate,total,savings:difference>0?{amount:difference,percent:Math.round(difference/rate.price*100)}:null,difference,reason:difference>0?'เงื่อนไขตรงกัน':difference===0?'ราคาเท่าจองตรง':'ราคาสูงกว่าจองตรง'};
}
