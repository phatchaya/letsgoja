import {randomUUID,createHash} from 'node:crypto';
import type {PoolClient} from 'pg';
import {inTransaction,query,tx,withClient} from './db';
import {amounts,bangkokDay,dateDay,directComparison,sellerComparison} from './pricing';
import type {User} from './types';
import {readVoucherDetails} from './voucher-details-input';
import {photoBucket,validPhotoKey} from './review-photo-storage';
import {getEnv} from './env';
import {listVoucherDocuments} from './voucher-document-storage';
import {readDraft,sellerListingStatus} from './seller-listings';
import {readVoucherBatch,verifyVoucherObjects,voucherPrefix} from './voucher-files';
import {createTestCharge,retrieveTestCharge,validCharge,type OpnCharge} from './opn-promptpay';
import {requiredVoucherSerials,sealSerial} from './voucher-serial';
import {batchPackageKey} from './batch-package';
import {
  calculateCommission,
  getAgencyCommissionConfig,
  handlePayoutAction,
  holdOrderSettlementForDispute,
  recordOrderPaymentPending,
  refundOrderSettlement,
  releaseOrderSettlement,
  unholdOrderSettlementAfterResend,
} from './payouts';

const id=(prefix:string)=>prefix+'-'+randomUUID();
const DEFAULT_RECEIVING_BANK={bankCode:'KBANK',bankName:'ธนาคารกสิกรไทย',accountName:'LetsGoJa',accountNumber:'025-3-33742-7',note:''};
function fail(message:string,status=400):never{throw Object.assign(new Error(message),{status});}
function str(value:any,label:string,max=4000,required=true){if(typeof value!=='string'||value.trim().length>max||(required&&!value.trim()))fail('กรุณาระบุ'+label);return value.trim();}
function integer(value:any,label:string,min=0,max=100000000){if(!Number.isSafeInteger(value)||value<min||value>max)fail(label+'ไม่ถูกต้อง');return value as number;}
function iso(value:any,label:string){const s=str(value,label,10);if(!Number.isFinite(dateDay(s)))fail(label+'ไม่ถูกต้อง');return s;}
function admin(user:User){if(user.role!=='admin')fail('เฉพาะผู้ดูแลระบบ',403);}
const publicOfferFields = [
  'nights','guests','breakfast','weekend','terms','review','reviewPhotos','reviewOwner',
  'blackouts','mandatoryFees','shippingFee','shippingFeeType','dispatchDays','children',
  'bookingNotice','transfer','validFrom','stayDays','stayExclusions','bookingEmail',
  'rooms','childCount','inclusions','bookBy','cancellationTerms','weekendSurcharge','extraBedCharge','childSurcharge','deliveryMode',
] as const;
function offerMap(row:any) {
  const data:Record<string,any> = {};
  for (const field of publicOfferFields) {
    if (Object.hasOwn(row.data,field)) data[field]=row.data[field];
  }
  return {...data,id:row.id,hotelId:row.hotel_id,storeId:row.store_id,storeName:row.store_name,status:row.status,room:row.room,price:row.price,quantity:row.quantity,type:row.type,expires:String(row.expires).slice(0,10),available:dateDay(String(row.expires).slice(0,10))<bangkokDay(new Date())?0:Number(row.available??0),reason:row.reason};
}
function buyerOffer(offer:Record<string,any>){
  const {storeId,storeName,reviewOwner,reason,source,cost,...visible}=offer;
  return visible;
}
const storeMap=(row:any,privateData=false)=>({id:row.id,ownerId:row.owner_id,name:row.name,type:row.type,status:row.status,bio:row.bio,reviewUrl:row.review_url,reviewOwner:row.review_owner,...(privateData?{coordinator:row.coordinator,source:row.source,reason:row.reason}:{})});
const rateMap=(row:any)=>({...row.data,id:row.id,hotelId:row.hotel_id,room:row.room,price:row.price,stayDate:String(row.stay_date).slice(0,10),validUntil:String(row.valid_until).slice(0,10),source:row.source,checkedAt:row.checked_at});
// Buyers never receive partner identity; only admins, the fulfilling partner and internal pricing reads do.
function maskEmailAddress(email?: string | null) {
  if (!email) return '';
  const [local, domain] = email.split('@');
  if (!domain) return email.slice(0, 2) + '***';
  return `${local.slice(0, 2)}***@${domain}`;
}
const partnerView=(row:any,user?:User|null)=>!user||user.role==='admin'||(row.store_owner_id!==undefined&&row.store_owner_id===user.id);
const orderMap=(row:any,user?:User|null)=>({id:row.id,offerId:row.offer_id,buyerId:row.buyer_id,...(partnerView(row,user)?{storeId:row.store_id,buyerName:row.buyer_name??'',buyerEmailMasked:maskEmailAddress(row.buyer_email),buyerPhone:user?.role==='admin'||(row.snapshot.type==='paper'&&['paid','sent','disputed'].includes(row.status))?(row.buyer_phone??''):'',costTotal:Number(row.cost_total??0)}:{}),status:row.status,allocationMode:row.allocation_mode??'legacy',paymentMethod:row.payment_method??'simulated',transferSlip:!!row.slip_key,quantity:row.quantity,unitPrice:row.unit_price,subtotal:row.subtotal,shippingFee:row.shipping_fee,total:row.total,feeBps:row.fee_bps,fee:row.fee,net:row.net,snapshot:partnerView(row,user)?row.snapshot:buyerOffer(row.snapshot),address:user?.role==='admin'||row.buyer_id===user?.id||(row.snapshot.type==='paper'&&['paid','sent','disputed'].includes(row.status))?row.address:'',expiresAt:row.expires_at,createdAt:row.created_at,paidAt:row.paid_at,receivedAt:row.received_at,delivery:{tracking:row.tracking??'',carrier:row.carrier??'',
shippingStatus:row.snapshot.type!=='paper'?undefined:row.status==='disputed'?'disputed':row.status==='received'?'delivered':
  row.shipping_status??(row.status==='paid'?'pending_shipment':row.tracking?'shipped':undefined),
shippingProof:row.shipping_proof??'',proofImage:!!row.proof_image_key,sentAt:row.sent_at??null,fileCount:row.buyer_id===user?.id&&['sent','received','disputed'].includes(row.status)?Number(row.file_count??0):0,hasSerials:row.buyer_id===user?.id&&['sent','received','disputed'].includes(row.status)&&Number(row.serial_count??0)>0,units:row.buyer_id===user?.id&&['sent','received','disputed'].includes(row.status)&&Array.isArray(row.delivered_units)?row.delivered_units:[],codes:['sent','received','disputed'].includes(row.status)?row.codes??[]:[]},lots:Array.isArray(row.lots)?row.lots:[]});
async function audit(c:PoolClient,user:User,action:string,target:string,reason='',data:any={}){await c.query('insert into audit_logs(id,actor_id,action,target_id,reason,data) values($1,$2,$3,$4,$5,$6)',[id('audit'),user.id,action,target,reason,JSON.stringify(data)]);}
async function notify(c:PoolClient,userId:string,orderId:string,kind:string,message:string){await c.query('insert into notifications(id,user_id,order_id,kind,message) values($1,$2,$3,$4,$5) on conflict do nothing',[id('notice'),userId,orderId,kind,message]);}
async function listingNotice(c:PoolClient,userId:string,offerId:string,kind:string,message:string,dedupeKey?:string){
  await c.query('insert into notifications(id,user_id,kind,message,dedupe_key) values($1,$2,$3,$4,$5) on conflict do nothing',
    [id('notice'),userId,kind,message,dedupeKey?offerId+':'+dedupeKey:null]);
}
async function ledger(c:PoolClient,o:any,kind:string,amount:number){await c.query('insert into ledger(id,order_id,store_id,kind,amount) values($1,$2,$3,$4,$5) on conflict(order_id,kind) do nothing',[id('ledger'),o.id,o.store_id,kind,amount]);}
async function completePayment(c:PoolClient,o:any,method:'simulated'|'opn_test'|'bank_transfer') {
  const orderId=o.id;
  await c.query("insert into payments(id,order_id,amount,status) values($1,$2,$3,'paid') on conflict(order_id) do nothing",[id('pay'),orderId,o.total]);
  await c.query("update orders set status='paid',paid_at=now() where id=$1",[orderId]);
  if(o.allocation_mode!=='manual')await c.query("update voucher_units set status='sold' where order_id=$1 and status='reserved'",[orderId]);
  await ledger(c,o,'hold',o.total);
  await recordOrderPaymentPending(c,o,o.owner_id||o.buyer_id);
  const remaining=(await c.query("select count(*)::int as n from voucher_units where offer_id=$1 and status in ('available','reserved')",[o.offer_id])).rows[0].n;
  if(remaining<=2)await listingNotice(c,o.owner_id,o.offer_id,'low-stock','วอยเชอร์ใกล้หมด: '+o.snapshot.room,'low-stock:'+remaining);
  const auto=o.allocation_mode!=='manual'&&o.snapshot.type==='digital'&&o.snapshot.deliveryMode==='auto'&&(getEnv().appEnv==='local'||method==='bank_transfer');
  if(auto){
    const verified=await c.query("select count(*)::int as count from voucher_units where order_id=$1 and status='sold' and reviewed_at is not null and document_key is not null",[orderId]);
    if(verified.rows[0].count===o.quantity){
      await c.query("update voucher_units set status='delivered' where order_id=$1 and status='sold'",[orderId]);
      await c.query('insert into deliveries(id,order_id) values($1,$2)',[id('delivery'),orderId]);
      await c.query("update orders set status='sent' where id=$1",[orderId]);
      await notify(c,o.buyer_id,orderId,'sent',method==='bank_transfer'?'แอดมินยืนยันยอดโอนแล้ว ส่งวอยเชอร์แล้ว':'ส่งวอยเชอร์ทดสอบแล้ว');
      await notify(c,o.owner_id,orderId,'paid',method==='opn_test'?'ผู้ให้บริการยืนยันการชำระทดสอบและส่งวอยเชอร์แล้ว':'ชำระและส่งวอยเชอร์ทดสอบอัตโนมัติแล้ว');
      return {orderId,status:'sent'};
    }
  }
  await notify(c,o.owner_id,orderId,'paid',method==='bank_transfer'?'แอดมินยืนยันยอดโอนแล้ว กรุณาส่งมอบวอยเชอร์':method==='opn_test'?'ผู้ให้บริการยืนยันการชำระทดสอบแล้ว กรุณาส่งมอบวอยเชอร์':'ชำระเงินจำลองแล้ว กรุณาส่งมอบวอยเชอร์');
  return {orderId,status:'paid'};
}
async function release(c:PoolClient,o:any,status:'cancelled'|'expired'){
  if(o.status!=='reserved')return;
  await c.query('update voucher_units set status=\'available\',order_id=null where order_id=$1 and status=\'reserved\'',[o.id]);
  await c.query('update orders set status=$2 where id=$1',[o.id,status]);
}
/** Expiry is also run before each read/write, so an unattended browser cannot retain stock. */
export async function expireReservations(){return tx(expire);}
async function expire(c:PoolClient){
  const rows=await c.query("select * from orders where status='reserved' and expires_at<=now() order by id for update skip locked");
  for(const o of rows.rows)await release(c,o,'expired');
  return rows.rowCount;
}

function requireOpnTest(){if(getEnv().paymentsMode!=='opn_test')fail('ระบบรับชำระแบบทดสอบยังไม่เปิด',503);}

export async function startOpnTestPayment(orderId:string,user:User){
  requireOpnTest();
  await expireReservations();
  return tx(async c=>{
    const {rows}=await c.query('select * from orders where id=$1 for update',[orderId]);
    const o=rows[0];
    if(!o||o.buyer_id!==user.id)fail('ไม่พบคำสั่งซื้อ',404);
    if(o.payment_method!=='opn_test'||o.status!=='reserved'||new Date(o.expires_at).getTime()<=Date.now())fail('คำสั่งซื้อไม่พร้อมรับชำระ',409);
    const saved=(await c.query('select * from opn_test_charges where order_id=$1',[orderId])).rows[0];
    if(saved)return {status:saved.status,qrUrl:saved.status==='pending'?saved.qr_url:null};
    const charge=await createTestCharge(orderId,o.total,new Date(o.expires_at));
    await c.query("insert into opn_test_charges(order_id,charge_id,amount,qr_url) values($1,$2,$3,$4)",[orderId,charge.chargeId,o.total,charge.qrUrl]);
    return {status:'pending',qrUrl:charge.qrUrl};
  });
}

export async function verifyOpnTestPayment(orderId:string,chargeId?:string){
  requireOpnTest();
  const saved=(await query('select charge_id,amount from opn_test_charges where order_id=$1',[orderId])).rows[0];
  if(!saved||chargeId&&chargeId!==saved.charge_id)fail('ไม่พบรายการชำระที่ตรงกับคำสั่งซื้อ',404);
  const charge:OpnCharge=await retrieveTestCharge(saved.charge_id);
  if(!validCharge(charge,orderId,saved.amount)||charge.id!==saved.charge_id)fail('ผลชำระไม่ตรงกับคำสั่งซื้อ',409);
  return tx(async c=>{
    const o=(await c.query('select o.*,s.owner_id from orders o join stores s on s.id=o.store_id where o.id=$1 for update of o',[orderId])).rows[0];
    if(!o||o.payment_method!=='opn_test'||o.total!==charge.amount)fail('ผลชำระไม่ตรงกับคำสั่งซื้อ',409);
    const record=(await c.query('select * from opn_test_charges where order_id=$1 for update',[orderId])).rows[0];
    if(!record||record.charge_id!==charge.id||record.amount!==o.total)fail('ผลชำระไม่ตรงกับคำสั่งซื้อ',409);
    if(charge.status==='successful'&&charge.paid===true){
      if(['paid','sent','received','disputed','refunded'].includes(o.status))return {orderId,status:o.status};
      if(o.status!=='reserved'||new Date(o.expires_at).getTime()<=Date.now()){
        if(o.status==='reserved')await release(c,o,'expired');
        await c.query("update opn_test_charges set status='late',verified_at=now() where order_id=$1",[orderId]);
        await notify(c,o.buyer_id,orderId,'payment-late','ผลชำระทดสอบมาถึงหลังหมดเวลาจอง กรุณาติดต่อแอดมิน');
        await audit(c,{id:o.buyer_id} as User,'opn_test.late',orderId,'',{chargeId:charge.id});
        return {orderId,status:'late'};
      }
      const result=await completePayment(c,o,'opn_test');
      await c.query("update opn_test_charges set status='successful',verified_at=now() where order_id=$1",[orderId]);
      await audit(c,{id:o.buyer_id} as User,'opn_test.verified',orderId,'',{chargeId:charge.id});
      return result;
    }
    if(['failed','expired'].includes(charge.status||'')){
      await c.query('update opn_test_charges set status=$2,verified_at=now() where order_id=$1',[orderId,charge.status]);
      return {orderId,status:charge.status};
    }
    return {orderId,status:'pending'};
  });
}
const offerSelect=`select o.*,to_char(o.expires,'YYYY-MM-DD') as expires,s.name store_name,
  greatest(0,(select count(*)::integer from voucher_units u where u.offer_id=o.id and u.status='available')
    -(select coalesce(sum(l.quantity),0)::integer from order_lots l join orders r on r.id=l.order_id where l.offer_id=o.id and r.status in ('reserved','payment_review','paid'))
    -(select coalesce(sum(r.quantity),0)::integer from orders r where r.offer_id=o.id and r.allocation_mode='manual' and r.status in ('reserved','payment_review','paid') and not exists(select 1 from order_lots l where l.order_id=r.id))) available
    ,(select count(*)::integer from voucher_units u where u.offer_id=o.id and u.status='reserved')
      +(select coalesce(sum(l.quantity),0)::integer from order_lots l join orders r on r.id=l.order_id where l.offer_id=o.id and r.status in ('reserved','payment_review'))
      +(select coalesce(sum(r.quantity),0)::integer from orders r where r.offer_id=o.id and r.allocation_mode='manual' and r.status in ('reserved','payment_review') and not exists(select 1 from order_lots l where l.order_id=r.id)) reserved_count
  ,(select count(*)::integer from voucher_units u where u.offer_id=o.id and u.status in ('sold','delivered'))
    +(select coalesce(sum(l.quantity),0)::integer from order_lots l join orders r on r.id=l.order_id where l.offer_id=o.id and r.status='paid')
    +(select coalesce(sum(r.quantity),0)::integer from orders r where r.offer_id=o.id and r.allocation_mode='manual' and r.status='paid' and not exists(select 1 from order_lots l where l.order_id=r.id)) sold_count
  ,(select count(*)::integer from voucher_units u where u.offer_id=o.id and u.status='pending') verification_count
  ,case when o.expires < (now() at time zone 'Asia/Bangkok')::date
    then (select count(*)::integer from voucher_units u where u.offer_id=o.id and u.status='available')
    else 0 end expired_count
  ,(select count(*)::int from voucher_units u where u.offer_id=o.id and u.document_key is not null and u.status<>'void') document_count
  ,case when o.status='pending' then (select coalesce(jsonb_agg(jsonb_build_object(
      'id',u.id,'slot',split_part(u.document_key,'/',3)::integer,'verified',u.reviewed_at is not null
    ) order by split_part(u.document_key,'/',3)::integer),'[]') from voucher_units u
    where u.offer_id=o.id and u.status='pending' and u.document_key is not null) else '[]' end item_reviews
  from offers o join stores s on s.id=o.store_id`;

async function pricingData(){
  const [offers,sales]=await Promise.all([
    query(offerSelect+" where o.status='approved' and s.status='approved' and o.private_cost is not null"),
    query("select * from orders where status='received' and received_at>=now()-interval '61 days'")
  ]);
  return {offers:offers.rows.map(offerMap),sales:sales.rows.map(row=>orderMap(row))};
}
export async function pricingPreview(input:any){
  await expireReservations();
  const data=await pricingData();
  const reference={hotelId:String(input.hotelId??''),room:String(input.room??''),nights:Number(input.nights??1),guests:Number(input.guests??2),breakfast:input.breakfast===true||input.breakfast==='true',weekend:input.weekend===true||input.weekend==='true',expires:String(input.expires??'')};
  const compared=sellerComparison({...data,reference});
  const {rows:referenceRows}=await query(`select price,source,checked_at,data from direct_rates
    where hotel_id=$1 and room=$2 and valid_until >= (now() at time zone 'Asia/Bangkok')::date
    and stay_date between (now() at time zone 'Asia/Bangkok')::date and $3::date
    and data @> $4::jsonb order by checked_at desc limit 1`,[reference.hotelId,reference.room,
    Number.isFinite(dateDay(reference.expires))?reference.expires:'0001-01-01',
    JSON.stringify({nights:reference.nights,guests:reference.guests,breakfast:reference.breakfast,weekend:reference.weekend,mandatoryComplete:true})]);
  const rate=referenceRows[0];
  const priceReference=rate ? {price:rate.price,checkedAt:rate.checked_at,
    recommendedLow:rate.data.recommendedLow??null,recommendedHigh:rate.data.recommendedHigh??null}:null;
  const {sellerCount,...publicComparison}=compared;
  return {...publicComparison,priceReference,offers:compared.offers.map(buyerOffer)};
}

export async function snapshot(user?:User|null):Promise<any>{
  return withClient(client => readSnapshot(client, user));
}

async function readSnapshot(client: PoolClient, user?: User | null): Promise<any> {
  // Commit stock expiry before the reads so row locks are released immediately.
  await inTransaction(client, expire);
  const isAdmin = user?.role === 'admin';
  // One Worker request owns this socket. Submit queries sequentially on it.
  const hotels = await client.query('select data from hotels order by id');
  const offers = await client.query(offerSelect+" where (o.status='approved' and s.status='approved' and o.private_cost is not null and o.expires >= (now() at time zone 'Asia/Bangkok')::date) or $1=true or s.owner_id=$2 order by o.created_at,o.id",[isAdmin,user?.id??'']);
  const stores = await client.query("select * from stores where status='approved' or $1=true or owner_id=$2 order by created_at,id",[isAdmin,user?.id??'']);
  const settings = await client.query('select fee_bps,allow_seller_price_updates,receiving_bank from settings where id=1');
  const rates = await client.query("select *,to_char(stay_date,'YYYY-MM-DD') stay_date,to_char(valid_until,'YYYY-MM-DD') valid_until from direct_rates order by checked_at desc");
  const orders = user ? await client.query(`select o.*,s.owner_id store_owner_id,b.name buyer_name,b.email buyer_email,b.phone buyer_phone,coalesce((select sum(l.quantity*l.unit_cost) from order_lots l where l.order_id=o.id),coalesce(f.private_cost,0)*o.quantity)::bigint cost_total,d.tracking,d.carrier,d.shipping_status,d.shipping_proof,d.proof_image_key,d.created_at sent_at,p.slip_key,(select count(*) from voucher_units u where u.order_id=o.id and u.status='delivered' and u.document_key is not null) file_count,(select count(*) from voucher_units u where u.order_id=o.id and u.status='delivered' and u.private_serial is not null) serial_count,(select coalesce(jsonb_agg(jsonb_build_object('id',sub.id,'slot',sub.rn,'expires',sub.lot_expires,'room',sub.lot_room,'hasFile',sub.has_file,'hasSerial',sub.has_serial,'buyerUsedAt',sub.buyer_used_at,'buyerUsedNote',sub.buyer_used_note) order by sub.rn),'[]') from (select u.id,row_number() over (order by u.id) as rn,l.terms->>'expires' as lot_expires,l.terms->>'room' as lot_room,(u.document_key is not null and u.reviewed_at is not null) as has_file,(u.private_serial is not null and u.reviewed_at is not null) as has_serial,u.buyer_used_at,u.buyer_used_note from voucher_units u left join order_lots l on l.order_id=o.id and l.offer_id=u.offer_id where u.order_id=o.id and u.status='delivered') sub) delivered_units,(select coalesce(jsonb_agg(u.secret order by u.id) filter(where u.secret is not null),'[]') from voucher_units u where u.order_id=o.id) codes,(select coalesce(jsonb_agg(jsonb_build_object('offerId',l.offer_id,'quantity',l.quantity,'expires',l.terms->>'expires','terms',l.terms->>'terms','room',l.terms->>'room') order by l.offer_id),'[]') from order_lots l where l.order_id=o.id) lots from orders o join stores s on s.id=o.store_id left join users b on b.id=o.buyer_id left join offers f on f.id=o.offer_id left join bank_transfer_proofs p on p.order_id=o.id left join lateral(select * from deliveries where order_id=o.id order by created_at desc limit 1)d on true where $1=true or o.buyer_id=$2 or s.owner_id=$2 order by o.created_at desc`,[isAdmin,user.id]) : {rows: []};
  const cases = user ? await client.query('select c.* from cases c join orders o on o.id=c.order_id join stores s on s.id=o.store_id where $1=true or c.buyer_id=$2 or s.owner_id=$2 order by c.created_at desc',[isAdmin,user.id]) : {rows: []};
  if (user && stores.rows.some(s=>s.owner_id===user.id&&s.status==='approved')) {
    await client.query(`insert into notifications(id,user_id,kind,message,dedupe_key)
      select gen_random_uuid()::text,s.owner_id,'expiry', 'วอยเชอร์ '||o.room||' จะหมดอายุใน '||d.days||' วัน',
        o.id||':expiry:'||o.expires||':'||d.days
      from offers o join stores s on s.id=o.store_id
      cross join (values(90),(60),(30),(15),(7)) d(days)
      where s.owner_id=$1 and s.status='approved' and o.status in ('approved','ready','paused')
      and o.expires-(now() at time zone 'Asia/Bangkok')::date=d.days
      and exists(select 1 from voucher_units u where u.offer_id=o.id and u.status='available')
      on conflict do nothing`,[user.id]);
  }
  const notices = user ? await client.query('select * from notifications where user_id=$1 order by created_at desc limit 100',[user.id]) : {rows: []};
  const favorites = user ? await client.query('select hotel_id from favorites where user_id=$1',[user.id]) : {rows: []};
  const mappedRates=rates.rows.map(rateMap);
  const ratesByHotel=new Map<string,Map<string,typeof mappedRates>>();
  for(const rate of mappedRates){
    let rooms=ratesByHotel.get(rate.hotelId);
    if(!rooms){rooms=new Map();ratesByHotel.set(rate.hotelId,rooms);}
    const matches=rooms.get(rate.room);
    if(matches)matches.push(rate);else rooms.set(rate.room,[rate]);
  }
  const mappedOffers=offers.rows.map(row=>{
    const o = offerMap(row);
    const candidates=ratesByHotel.get(o.hotelId)?.get(o.room)??[];
    let comp:ReturnType<typeof directComparison>|undefined;
    for(const rate of candidates){const comparison=directComparison(o,rate);if(!comp||comparison.eligible)comp=comparison;if(comparison.eligible)break;}
    comp??=directComparison(o,null);
    const ownStore=stores.rows.find(s=>s.id===o.storeId&&s.owner_id===user?.id);
    const voucherFileCount = isAdmin || ownStore ? (row.document_count || row.data.voucherBatch?.quantity || 0) : undefined;
    const management = isAdmin || ownStore ? {
      resaleConfirmed:row.data.resaleConfirmed,publishOnApproval:row.data.publishOnApproval,
      createdAt: row.created_at, reservedCount: row.reserved_count, soldCount: row.sold_count, expiredCount: row.expired_count,
      managedDocumentCount:row.document_count, verificationCount: row.verification_count, reviewedAt:row.reviewed_at, reviewedBy:row.reviewed_by,
      ...(row.status==='draft' ? {draftData:row.draft_data??{},room:row.draft_data?.room??row.room,
        expires:row.draft_data?.expires??'',price:Math.round((row.draft_data?.price??0)*100),quantity:0} : {}),
      ...(isAdmin || ownStore ? {cost:row.private_cost} : {}),
      ...(isAdmin ? {itemReviews:row.item_reviews} : {}),
    } : {};
    return {...(isAdmin||ownStore?o:buyerOffer(o)),...management,voucherFileCount,isRealVoucher:Boolean(row.data.voucherBatch),
      requiresRealPayment: false,
      ...(isAdmin||ownStore?{reason:o.reason,source:row.data.source}:{}),comparison:{directTotal:comp.rate?.price??null,voucherTotal:comp.total,savings:comp.eligible?comp.difference:null,savingsPercent:comp.savings?.percent??null,stayDate:comp.rate?.stayDate,...(isAdmin||ownStore?{source:comp.rate?.source}:{}),checkedAt:comp.rate?.checkedAt,validUntil:comp.rate?.validUntil,reason:comp.reason}};
  });
  const result:any={hotels:hotels.rows.map(r=>r.data),offers:mappedOffers.filter((o:any)=>o.available>0||isAdmin||stores.rows.some(s=>s.id===o.storeId&&s.owner_id===user?.id)),stores:stores.rows.filter(r=>isAdmin||r.owner_id===user?.id).map(r=>storeMap(r,true)),orders:orders.rows.map(row=>orderMap(row,user)),cases:cases.rows.map(r=>({id:r.id,orderId:r.order_id,buyerId:r.buyer_id,reason:r.reason,status:r.status,resolution:r.resolution,adminReason:r.admin_reason,createdAt:r.created_at,resolvedAt:r.resolved_at})),notifications:notices.rows.map(r=>({id:r.id,orderId:r.order_id,kind:r.kind,message:r.message,createdAt:r.created_at})),favorites:favorites.rows.map(r=>r.hotel_id),settings:{feeBps:settings.rows[0]?.fee_bps??200,allowSellerPriceUpdates:settings.rows[0]?.allow_seller_price_updates??false,receivingBank:settings.rows[0]?.receiving_bank??DEFAULT_RECEIVING_BANK}};
  if(user){
    const balance=await client.query(`select coalesce(sum(case when l.kind='payout' then l.amount else 0 end),0)::bigint paid from ledger l join stores s on s.id=l.store_id where s.owner_id=$1`,[user.id]);
    result.balance={paid:Number(balance.rows[0].paid),pending:result.orders.filter((o:any)=>o.buyerId!==user.id&&['paid','sent','disputed'].includes(o.status)).reduce((sum:number,o:any)=>sum+o.net,0)};
  }
  if(isAdmin){
    const users = await client.query('select id,email,name,role,phone,address,avatar,created_at from users order by created_at');
    const audits = await client.query('select * from audit_logs order by created_at desc limit 300');
    const entries = await client.query('select * from ledger order by created_at desc');
    const pendingWithdrawals = (await client.query(`select w.id,w.reference_no,w.store_id,s.name store_name,w.amount,w.net_amount,w.status,w.created_at from withdrawal_requests w join stores s on s.id=w.store_id where w.status in ('requested','approved','processing') order by w.created_at desc limit 50`)).rows;
    const pendingBanks = (await client.query(`select b.id,b.store_id,s.name store_name,b.bank_code,b.account_number_masked,b.updated_at from agency_bank_accounts b join stores s on s.id=b.store_id where b.is_primary=true and b.status='pending_verification' order by b.updated_at desc limit 50`)).rows;
    result.admin={users:users.rows,rates:mappedRates,audit:audits.rows.map(r=>({id:r.id,actorId:r.actor_id,action:r.action,targetId:r.target_id,reason:r.reason,data:r.data,createdAt:r.created_at})),ledger:entries.rows,pendingWithdrawals:pendingWithdrawals.map(w=>({id:w.id,referenceNo:w.reference_no,storeId:w.store_id,storeName:w.store_name,amount:Number(w.amount),netAmount:Number(w.net_amount),status:w.status,createdAt:w.created_at})),pendingBanks:pendingBanks.map(b=>({id:b.id,storeId:b.store_id,storeName:b.store_name,bankCode:b.bank_code,accountNumberMasked:b.account_number_masked,updatedAt:b.updated_at}))};
  }
  return result;
}

function offerInput(input:any){
  const type=input.type;if(!['digital','paper'].includes(type))fail('กรุณาเลือกวิธีส่ง');
  const expires=iso(input.expires,'วันหมดอายุ');if(dateDay(expires)<bangkokDay(new Date()))fail('วอยเชอร์หมดอายุแล้ว');
  if(typeof input.breakfast!=='boolean'||typeof input.weekend!=='boolean')fail('กรุณาระบุอาหารเช้าและสิทธิ์วันหยุด');
  const blackouts=Array.isArray(input.blackouts)?input.blackouts.map((v:any)=>iso(v,'วันงดใช้')):[];
  const voucherDetails = readVoucherDetails(input, expires);
  const bookBy=input.bookBy?iso(input.bookBy,'วันสุดท้ายที่จองได้'):undefined;
  if(bookBy&&bookBy>expires)fail('วันสุดท้ายที่จองได้ต้องไม่เกินวันหมดอายุ');
  const extras={
    bookBy,rooms:integer(input.rooms??1,'จำนวนห้อง',1,30),childCount:integer(input.childCount??0,'จำนวนเด็ก',0,20),
    inclusions:str(input.inclusions??'','สิ่งที่รวม',2000,false),
    cancellationTerms:str(input.cancellationTerms??'','เงื่อนไขยกเลิก',2000,false),
    ...Object.fromEntries(['weekendSurcharge','extraBedCharge','childSurcharge'].map(key=>[key,integer(input[key]??0,'ค่าใช้จ่ายเพิ่มเติม')])),
    deliveryMode:input.deliveryMode==='auto'?'auto':'manual',
    shippingFeeType:input.shippingFeeType==='per-item'?'per-item':'per-order',
    dispatchDays:type==='paper'?integer(input.dispatchDays??0,'วันเตรียมจัดส่ง',0,60):0,
  };
  return {hotelId:str(input.hotelId,'โรงแรม',100),room:str(input.room,'รูมไทป์',200),price:integer(input.price,'ราคา',1,100000000),quantity:integer(input.quantity,'จำนวนใบ',1,1000),type,expires,data:{nights:integer(input.nights,'จำนวนคืน',1,60),guests:integer(input.guests,'จำนวนคน',1,20),breakfast:input.breakfast,weekend:input.weekend,terms:str(input.terms??'','เงื่อนไข',4000,false),review:str(input.review??'','รีวิว',10000,false),reviewOwner:str(input.reviewOwner??'','เจ้าของรีวิว',200,false),source:str(input.source??'','ที่มาวอยเชอร์',4000),blackouts,mandatoryFees:input.mandatoryFees===null?null:integer(input.mandatoryFees,'ค่าบังคับ'),shippingFee:type==='paper'?integer(input.shippingFee,'ค่าจัดส่ง'):0,children:str(input.children??'','สิทธิ์เด็ก',2000,false),bookingNotice:str(input.bookingNotice??'','การจองล่วงหน้า',2000,false),transfer:str(input.transfer??'','การโอนสิทธิ์',2000,false),...voucherDetails,...extras}};
}

export async function mutate(action:string,input:any,user:User):Promise<any>{
  if(!user)fail('กรุณาเข้าสู่ระบบ',401);
  if(action==='pricing.preview')return pricingPreview(input);
  await expireReservations();
  try{return await tx(async c=>{
    if(action==='bank_transfer.review'){
      admin(user);
      const orderId=str(input.orderId,'ออเดอร์',100);
      const decision=input.decision;
      if(!['approve','reject'].includes(decision))fail('ผลตรวจไม่ถูกต้อง');
      const o=(await c.query('select o.*,s.owner_id from orders o join stores s on s.id=o.store_id where o.id=$1 for update of o',[orderId])).rows[0];
      if(!o||o.payment_method!=='bank_transfer')fail('ไม่พบออเดอร์โอนเงิน',404);
      const proof=(await c.query('select * from bank_transfer_proofs where order_id=$1 for update',[orderId])).rows[0];
      if(!proof||o.status!=='payment_review'||proof.reviewed_at)fail('ออเดอร์นี้ไม่อยู่ระหว่างตรวจสลิป',409);
      const reason=str(input.reason??'','ผลตรวจ',1000,decision==='reject');
      if(decision==='reject'){
        await c.query("update voucher_units set status='available',order_id=null where order_id=$1 and status='reserved'",[orderId]);
        await c.query("update orders set status='cancelled' where id=$1",[orderId]);
        await notify(c,o.buyer_id,orderId,'transfer-rejected','สลิปไม่ผ่านการตรวจสอบ: '+reason);
      }else{
        await completePayment(c,o,'bank_transfer');
        await notify(c,o.buyer_id,orderId,'transfer-approved','แอดมินตรวจสอบยอดโอนแล้ว');
      }
      await c.query('update bank_transfer_proofs set reviewed_at=now(),reviewed_by=$2,review_reason=$3 where order_id=$1',[orderId,user.id,reason]);
      await audit(c,user,'bank_transfer.'+decision,orderId,reason,{amount:o.total});
      return {orderId,status:decision==='reject'?'cancelled':'paid'};
    }
    if(action==='checkout'){
      const offerId=str(input.offerId,'ประกาศ',100),quantity=integer(input.quantity,'จำนวนใบ',1,1000);
      const selected=(await c.query("select o.*,to_char(o.expires,'YYYY-MM-DD') expires,s.owner_id,s.name store_name from offers o join stores s on s.id=o.store_id where o.id=$1 and o.status='approved' and s.status='approved'",[offerId])).rows[0];
      if(!selected)fail('ไม่พบประกาศที่เปิดขาย',404);
      if(selected.private_cost==null)fail('ผู้ขายต้องระบุต้นทุนและผ่านการตรวจประกาศก่อนเปิดขาย',409);
      if(dateDay(selected.expires)<bangkokDay(new Date()))fail('วอยเชอร์หมดอายุแล้ว',409);
      const candidates=(await c.query("select o.*,to_char(o.expires,'YYYY-MM-DD') expires,s.owner_id,s.name store_name from offers o join stores s on s.id=o.store_id where o.hotel_id=$1 and o.room=$2 and o.store_id=$3 and o.status='approved' and s.status='approved' and o.private_cost is not null and o.expires >= (now() at time zone 'Asia/Bangkok')::date order by o.id for update of o",[selected.hotel_id,selected.room,selected.store_id])).rows;
      const matching=candidates.filter((row:any)=>Boolean(row.data.voucherBatch)===Boolean(selected.data.voucherBatch)&&batchPackageKey(offerMap(row))===batchPackageKey(offerMap(selected))).sort((a:any,b:any)=>String(a.expires).localeCompare(String(b.expires))||a.id.localeCompare(b.id));
      const offer=matching[0];if(!offer)fail('ไม่พบประกาศที่เปิดขาย',404);if(offer.owner_id===user.id)fail('ไม่สามารถซื้อวอยเชอร์ร้านตนเอง',403);
      if(offer.private_cost==null)fail('ผู้ขายต้องระบุต้นทุนและผ่านการตรวจประกาศก่อนเปิดขาย',409);
      if(dateDay(offer.expires)<bangkokDay(new Date()))fail('วอยเชอร์หมดอายุแล้ว',409);
      const manual=Boolean(offer.data.voucherBatch);
      const allocations:{offer:any;quantity:number}[]=[];let remaining=quantity;
      for(const lot of (manual?matching:[selected])){
        const stock=(await c.query("select count(*)::int n from voucher_units where offer_id=$1 and status='available'",[lot.id])).rows[0].n;
        const committed=manual?(await c.query(`select
          (select coalesce(sum(l.quantity),0)::int from order_lots l join orders r on r.id=l.order_id where l.offer_id=$1 and r.status in ('reserved','payment_review','paid'))+
          (select coalesce(sum(r.quantity),0)::int from orders r where r.offer_id=$1 and r.allocation_mode='manual' and r.status in ('reserved','payment_review','paid') and not exists(select 1 from order_lots l where l.order_id=r.id)) n`,[lot.id])).rows[0].n:0;
        const take=Math.min(remaining,Math.max(0,stock-committed));if(take){allocations.push({offer:lot,quantity:take});remaining-=take;}if(!remaining)break;
      }
      if(remaining)fail('จำนวนวอยเชอร์คงเหลือไม่เพียงพอ',409);
      const primary=allocations[0].offer;
      const units=manual?{rows:[] as any[]} : await c.query("select id,document_key from voucher_units where offer_id=$1 and status='available' order by id limit $2 for update",[primary.id,quantity]);
      const paymentMethod=getEnv().appEnv==='production'?'bank_transfer':getEnv().paymentsMode;
      const address=offer.type==='paper'?str(input.address,'ที่อยู่จัดส่ง',2000):'';
      const commConfig=await getAgencyCommissionConfig(c,primary.store_id);
      const feeBps=commConfig.rateBps;
      const shippingTotal=primary.type==='paper'?(primary.data.shippingFee??0)*(primary.data.shippingFeeType==='per-item'?quantity:1):0;
      const sums=calculateCommission({price:primary.price,cost:primary.private_cost,quantity,shippingFee:shippingTotal,commissionType:commConfig.commissionType,rateBps:commConfig.rateBps,fixedFeeSatang:commConfig.fixedFeeSatang});
      const orderId=id('LGJ');
      if(manual){
        sums.fee=allocations.reduce((n,item)=>n+calculateCommission({price:item.offer.price,cost:item.offer.private_cost,quantity:item.quantity,shippingFee:0,commissionType:commConfig.commissionType,rateBps:commConfig.rateBps,fixedFeeSatang:commConfig.fixedFeeSatang}).fee,0);
        sums.fee=Math.min(sums.fee,sums.total);
        sums.net=sums.total-sums.fee;
      }
      const receivingBank=(await c.query('select receiving_bank from settings where id=1')).rows[0]?.receiving_bank??DEFAULT_RECEIVING_BANK;
      const saved={...offerMap(primary),storeName:primary.store_name,cost:primary.private_cost,commissionType:commConfig.commissionType,commissionRate:sums.commissionRate,receivingBank, hasAllocatedDocuments:manual||units.rows.every(u=>u.document_key)};
      delete saved.reason;
      await c.query(`insert into orders(id,offer_id,buyer_id,store_id,status,quantity,unit_price,subtotal,shipping_fee,total,fee_bps,fee,net,snapshot,address,expires_at,payment_method,allocation_mode) values($1,$2,$3,$4,'reserved',$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,now()+interval '15 minutes',$15,$16)`,[orderId,primary.id,user.id,primary.store_id,quantity,primary.price,sums.subtotal,sums.shippingFee,sums.total,feeBps,sums.fee,sums.net,JSON.stringify(saved),address,paymentMethod,manual?'manual':'legacy']);
      if(manual)for(const item of allocations)await c.query('insert into order_lots(order_id,offer_id,quantity,unit_price,unit_cost,fee,terms) values($1,$2,$3,$4,$5,$6,$7)',[orderId,item.offer.id,item.quantity,item.offer.price,item.offer.private_cost,calculateCommission({price:item.offer.price,cost:item.offer.private_cost,quantity:item.quantity,shippingFee:0,commissionType:commConfig.commissionType,rateBps:commConfig.rateBps,fixedFeeSatang:commConfig.fixedFeeSatang}).fee,JSON.stringify(buyerOffer(offerMap(item.offer)))]);
      if(!manual)await c.query("update voucher_units set status='reserved',order_id=$1 where id=any($2::text[])",[orderId,units.rows.map(r=>r.id)]);
      await audit(c,user,action,orderId);return {orderId};
    }
    if(action.startsWith('order.')||action==='case.open'){
      const orderId=str(input.orderId,'ออเดอร์',100);
      const row=await c.query('select o.*,s.owner_id from orders o join stores s on s.id=o.store_id where o.id=$1 for update of o',[orderId]);
      const o=row.rows[0];if(!o)fail('ไม่พบออเดอร์',404);
      const isShipment=action==='order.shipment';
      const seller=action==='order.send'||isShipment;
      const canOpenCase=action==='case.open'&&user.role==='admin';
      if(seller?o.owner_id!==user.id:(!canOpenCase&&o.buyer_id!==user.id))fail('ไม่มีสิทธิ์ในออเดอร์นี้',403);
      if(action==='order.cancel'||action==='order.fail'){
        if(['cancelled','expired'].includes(o.status))return {orderId,status:o.status};
        if(o.status!=='reserved')fail('ยกเลิกได้เฉพาะก่อนชำระเงิน',409);
        await release(c,o,'cancelled');await audit(c,user,action,orderId);return {orderId,status:'cancelled'};
      }
      if(action==='order.pay'){
        if(o.payment_method!=='simulated'||getEnv().paymentsMode!=='simulated')fail('คำสั่งซื้อนี้ต้องตรวจผลจากผู้ให้บริการชำระเงิน',409);
        if(['paid','sent','received','disputed','refunded'].includes(o.status))return {orderId,status:o.status};
        if(o.status!=='reserved'||new Date(o.expires_at).getTime()<=Date.now())fail('ออเดอร์หมดเวลาหรือถูกยกเลิกแล้ว',409);
        const result=await completePayment(c,o,'simulated');
        await audit(c,user,action,orderId);return result;
      }
      if(isShipment){
        if(o.snapshot.type!=='paper'||o.status!=='sent')fail('อัปเดตได้เฉพาะวอยเชอร์กระดาษที่จัดส่งแล้ว',409);
        const delivery=(await c.query('select id,shipping_status from deliveries where order_id=$1 order by created_at desc,id desc limit 1',[orderId])).rows[0];
        if(input.reship){
          if(!delivery||!['delivery_failed','returned'].includes(delivery.shipping_status))fail('ส่งพัสดุรอบใหม่ได้เฉพาะกรณีจัดส่งไม่สำเร็จหรือพัสดุตีกลับ',409);
          const carrier=str(input.carrier,'ขนส่ง',200),tracking=str(input.tracking,'เลขพัสดุ',200);
          const proof=str(input.proof??'','หลักฐานจัดส่ง',2000,false);
          await c.query('insert into deliveries(id,order_id,tracking,carrier,shipping_status,shipping_proof) values($1,$2,$3,$4,$5,$6)',[id('delivery'),orderId,tracking,carrier,'shipped',proof]);
          await notify(c,o.buyer_id,orderId,'reship-'+id('n'),`ร้านจัดส่งพัสดุรอบใหม่แล้ว (${carrier} · ${tracking})`);
          await audit(c,user,action,orderId,'',{reship:true,carrier,tracking});
          return {orderId,status:'shipped'};
        }
        if(!['shipped','delivered','delivery_failed','returned'].includes(input.status))fail('สถานะจัดส่งไม่ถูกต้อง');
        const proof=str(input.proof??'','หลักฐานจัดส่ง',2000,false);
        if(!delivery || (delivery.shipping_status==='returned'&&input.status!=='returned'))fail('พัสดุถูกส่งคืนแล้ว',409);
        await c.query('update deliveries set shipping_status=$2,shipping_proof=$3,shipping_updated_at=now() where id=$1',[delivery.id,input.status,proof]);
        await audit(c,user,action,orderId,'',{status:input.status});
        return {orderId,status:input.status};
      }
      if(action==='order.send'){
        if(['sent','received'].includes(o.status))return {orderId,status:o.status};
        if(o.status!=='paid')fail('ต้องชำระแล้วและไม่มีเคสค้างก่อนส่งมอบ',409);
        if(o.allocation_mode==='manual'){
          if(o.owner_id!==user.id||!['digital','paper'].includes(o.snapshot.type)||!o.paid_at)fail('เฉพาะเอเจนซี่เจ้าของรายการส่งมอบหลังยืนยันยอดได้',403);
          if(dateDay(o.snapshot.expires)<bangkokDay(new Date()))fail('วอยเชอร์หมดอายุแล้ว ห้ามส่งมอบ',409);
          const isPaper=o.snapshot.type==='paper';
          const carrier=isPaper?str(input.carrier,'ขนส่ง',200):'';
          const tracking=isPaper?str(input.tracking,'เลขพัสดุ',200):'';
          const shippingProof=isPaper?str(input.proof??'','หลักฐานจัดส่ง',2000,false):'';
          // A resend after a case keeps the exact numbers already assigned to this order.
          const previous=await c.query("select id from voucher_units where order_id=$1 and status='delivered' order by id for update",[orderId]);
          if(previous.rowCount){
            if(previous.rowCount!==o.quantity)fail('จำนวนวอยเชอร์ที่ผูกกับออเดอร์ไม่ครบ กรุณาตรวจสอบ',409);
            const kept=previous.rows.map(r=>r.id);
            await c.query('insert into deliveries(id,order_id,tracking,carrier,shipping_status,shipping_proof) values($1,$2,$3,$4,$5,$6)',[id('delivery'),orderId,tracking,carrier,isPaper?'shipped':null,shippingProof]);
            await c.query("update orders set status='sent' where id=$1",[orderId]);
            await notify(c,o.buyer_id,orderId,'sent-'+id('n'),isPaper?`จัดส่งพัสดุใหม่แล้ว (${carrier} · ${tracking})`:'ส่ง E-Voucher ใหม่แล้ว กรุณาตรวจสอบในวอยเชอร์ของฉัน');
            await audit(c,user,action,orderId,'resend',{voucherIds:kept,buyerId:o.buyer_id,...(isPaper?{carrier,tracking}:{})});
            return {orderId,status:'sent'};
          }
          const selected=input.unitIds;
          if(!Array.isArray(selected)||selected.length!==o.quantity||selected.some((v:unknown)=>typeof v!=='string')||new Set(selected).size!==o.quantity)fail('กรุณาเลือกเลข No. ให้ตรงจำนวนที่ซื้อ',409);
          const reservedLots=(await c.query('select offer_id,quantity from order_lots where order_id=$1',[orderId])).rows;
          const expected=reservedLots.length?reservedLots:[{offer_id:o.offer_id,quantity:o.quantity}];
          const items=await c.query(`select id,offer_id from voucher_units where id=any($1::text[]) and offer_id=any($2::text[])
            and status='available' and document_key is not null and reviewed_at is not null
            for update`,[selected,expected.map((lot:any)=>lot.offer_id)]);
          if(items.rowCount!==o.quantity)fail('มีวอยเชอร์ที่ไม่พร้อมส่งหรือถูกจัดสรรแล้ว',409);
          for(const lot of expected)if(items.rows.filter((item:any)=>item.offer_id===lot.offer_id).length!==lot.quantity)fail('จำนวนเลข No. ที่เลือกไม่ตรงกับสต็อกที่จองในแต่ละล็อต',409);
          const assigned=await c.query("update voucher_units set status='delivered',order_id=$2 where id=any($1::text[]) and status='available' returning id",[selected,orderId]);
          if(assigned.rowCount!==o.quantity)fail('ไม่สามารถจัดสรรวอยเชอร์ครบจำนวน',409);
          await c.query('insert into deliveries(id,order_id,tracking,carrier,shipping_status,shipping_proof) values($1,$2,$3,$4,$5,$6)',[id('delivery'),orderId,tracking,carrier,isPaper?'shipped':null,shippingProof]);
          await c.query("update orders set status='sent' where id=$1",[orderId]);
          await notify(c,o.buyer_id,orderId,'sent',isPaper?`จัดส่งพัสดุแล้ว (${carrier} · ${tracking})`:'ส่ง E-Voucher แล้ว กรุณาตรวจสอบในวอยเชอร์ของฉัน');
          await audit(c,user,action,orderId,'',{voucherIds:selected,buyerId:o.buyer_id,...(isPaper?{carrier,tracking}:{})});
          return {orderId,status:'sent'};
        }
        let tracking='',carrier='';
        if(o.snapshot.type==='digital'){
          const items=await c.query('select id,document_key,reviewed_at from voucher_units where order_id=$1 order by id for update',[orderId]);
          const hasDocuments=items.rows.some(item=>item.document_key);
          if(hasDocuments){
            if(getEnv().appEnv!=='local'&&o.payment_method!=='bank_transfer')fail('ต้องยืนยันการชำระเงินจริงก่อนส่งมอบไฟล์',409);
            if(items.rows.length!==o.quantity||items.rows.some(item=>!item.document_key||!item.reviewed_at))fail('ไฟล์ที่จัดสรรให้คำสั่งซื้อนี้ยังตรวจไม่ครบ',409);
          }else{
          const codes=Array.isArray(input.codes)?input.codes.map((v:any)=>str(v,'รหัสวอยเชอร์',1000)):[];
          if(codes.length!==o.quantity||new Set(codes).size!==codes.length)fail('ต้องส่งรหัสไม่ซ้ำแยกหนึ่งรหัสต่อใบ');
          for(let i=0;i<codes.length;i++){
            const hash=createHash('sha256').update(codes[i]).digest('hex'),unitId=items.rows[i].id;
            const existing=await c.query('select unit_id from voucher_codes where code_hash=$1',[hash]);
            if(existing.rows[0]&&existing.rows[0].unit_id!==unitId)fail('รหัสวอยเชอร์นี้ถูกใช้ส่งมอบแล้ว',409);
            await c.query('insert into voucher_codes(code_hash,unit_id,order_id,code) values($1,$2,$3,$4) on conflict do nothing',[hash,unitId,orderId,codes[i]]);
            await c.query('update voucher_units set secret=$2,secret_hash=$3 where id=$1',[unitId,codes[i],hash]);
          }
          }
        }else{tracking=str(input.tracking,'เลขพัสดุ',200);carrier=str(input.carrier,'ขนส่ง',200);}
        await c.query("update voucher_units set status='delivered' where order_id=$1 and status='sold'",[orderId]);
        const shippingProof=o.snapshot.type==='paper'?str(input.proof??'','หลักฐานจัดส่ง',2000,false):'';
        await c.query('insert into deliveries(id,order_id,tracking,carrier,shipping_status,shipping_proof) values($1,$2,$3,$4,$5,$6)',[id('delivery'),orderId,tracking,carrier,o.snapshot.type==='paper'?'shipped':null,shippingProof]);
        await c.query("update orders set status='sent' where id=$1",[orderId]);await notify(c,o.buyer_id,orderId,'sent-'+id('n'),'ร้านส่งมอบวอยเชอร์แล้ว กรุณาตรวจสอบก่อนยืนยันรับ');await audit(c,user,action,orderId);return {orderId,status:'sent'};
      }
      if(action==='order.receive'){
        if(o.status==='received')return {orderId,status:'received'};
        if(o.status!=='sent')fail('ยืนยันรับได้หลังร้านส่งมอบและไม่มีเคสค้าง',409);
        if(o.snapshot.type==='paper'){
          const newest=(await c.query('select shipping_status from deliveries where order_id=$1 order by created_at desc,id desc limit 1',[orderId])).rows[0];
          if(['delivery_failed','returned'].includes(newest?.shipping_status))fail('พัสดุยังจัดส่งไม่สำเร็จ กรุณาติดต่อผู้ขาย',409);
        }
        await c.query("update orders set status='received',received_at=now() where id=$1",[orderId]);
        await ledger(c,o,'fee',o.fee);await ledger(c,o,'payout',o.net);
        await releaseOrderSettlement(c,orderId,user.id,'buyer_confirm',user.role);
        await notify(c,o.owner_id,orderId,'received','ผู้ซื้อยืนยันรับแล้ว บันทึกยอดสุทธิเรียบร้อย');await audit(c,user,action,orderId);return {orderId,status:'received'};
      }
      if(action==='order.markUnitUsed'){
        if(o.status!=='received')fail('บันทึกการใช้งานได้หลังจากยืนยันรับวอยเชอร์แล้วเท่านั้น',409);
        const unitId=str(input.unitId,'รหัสใบวอยเชอร์',120);
        const used=Boolean(input.used);
        const note=used?str(input.note??'','บันทึกช่วยจำ',200,false):'';
        const updated=await c.query(
          `update voucher_units
           set buyer_used_at = case when $3::boolean then coalesce(buyer_used_at, now()) else null end,
               buyer_used_note = case when $3::boolean then $4 else '' end
           where id = $1 and order_id = $2 and status = 'delivered'
           returning id, buyer_used_at, buyer_used_note`,
          [unitId,orderId,used,note],
        );
        if(!updated.rowCount)fail('ไม่พบใบวอยเชอร์ในคำสั่งซื้อนี้',404);
        await audit(c,user,action,orderId,used?'buyer-mark-used':'buyer-unmark-used',{unitId,used});
        return {orderId,unitId,buyerUsedAt:updated.rows[0].buyer_used_at,buyerUsedNote:updated.rows[0].buyer_used_note};
      }
      if(action==='case.open'){
        const reason=str(input.reason,'เหตุผล',4000);
        if(o.status==='disputed'){const existing=await c.query("select id from cases where order_id=$1 and status='open'",[orderId]);return {caseId:existing.rows[0].id};}
        if(!['paid','sent'].includes(o.status))fail('เปิดเคสได้หลังชำระเงินและก่อนยืนยันรับ',409);
        const caseId=id('case');await c.query('insert into cases(id,order_id,buyer_id,reason) values($1,$2,$3,$4)',[caseId,orderId,o.buyer_id,reason]);
        await c.query("update orders set status='disputed' where id=$1",[orderId]);
        await holdOrderSettlementForDispute(c,orderId,user.id,user.role,reason);
        await audit(c,user,action,orderId,reason);return {caseId};
      }
      const payoutResult = await handlePayoutAction(c, action, input, user);
    if (payoutResult !== undefined) return payoutResult;
    fail('ไม่พบคำสั่ง',404);
    }
    if(action==='case.resolve'){
      admin(user);const caseId=str(input.caseId,'เคส',100),reason=str(input.reason,'เหตุผลผู้ดูแล',4000);
      if(!['refund','resend'].includes(input.resolution))fail('ผลการตรวจสอบไม่ถูกต้อง');
      const found=await c.query('select * from cases where id=$1 for update',[caseId]),cas=found.rows[0];if(!cas)fail('ไม่พบเคส',404);
      if(cas.status==='resolved')return {caseId,resolution:cas.resolution};
      const o=(await c.query('select * from orders where id=$1 for update',[cas.order_id])).rows[0];if(o.status!=='disputed')fail('สถานะออเดอร์ไม่รองรับ',409);
      await c.query("update cases set status='resolved',resolution=$2,admin_reason=$3,resolved_by=$4,resolved_at=now() where id=$1",[caseId,input.resolution,reason,user.id]);
      if(input.resolution==='refund'){
        await c.query("update orders set status='refunded' where id=$1",[o.id]);await c.query("update payments set status='refunded' where order_id=$1",[o.id]);
        await c.query("update voucher_units set status='quarantined' where order_id=$1",[o.id]);await ledger(c,o,'refund',o.total);
        const partialRefund=typeof input.refundAmount==='number'?input.refundAmount:undefined;
        await refundOrderSettlement(c,o.id,user.id,user.role,reason,partialRefund);
      }else{
        await c.query("update orders set status='paid' where id=$1",[o.id]);
        await unholdOrderSettlementAfterResend(c,o.id,user.id,user.role,reason);
      }
      await audit(c,user,action,cas.order_id,reason,{resolution:input.resolution});await notify(c,o.buyer_id,o.id,'case-'+caseId,'ผู้ดูแลปิดเคส: '+(input.resolution==='refund'?'คืนเงินแล้ว':'ให้ร้านส่งมอบใหม่'));return {caseId,resolution:input.resolution};
    }
    if(action==='favorite.toggle'){
      const hotelId=str(input.hotelId,'โรงแรม',100);const exists=await c.query('delete from favorites where user_id=$1 and hotel_id=$2 returning hotel_id',[user.id,hotelId]);
      if(!exists.rowCount)await c.query('insert into favorites(user_id,hotel_id) values($1,$2) on conflict do nothing',[user.id,hotelId]);return {favorite:!exists.rowCount};
    }
    if(action==='store.save'){
      const authorized=(await c.query("select * from stores where owner_id=$1 and type='agency' and status='approved' for update",[user.id])).rows[0];
      if(!authorized)fail('เฉพาะเอเจนซี่ที่แอดมินอนุญาต',403);
      if(input.type!=='agency')fail('ประเภทพาร์ตเนอร์ไม่ถูกต้อง');
      const name=str(input.name,'ชื่อร้าน',200),bio=str(input.bio??'','แนะนำร้าน',4000,false),reviewUrl=str(input.reviewUrl??'','ลิงก์รีวิว',2000,false),reviewOwner=str(input.reviewOwner??'','เจ้าของรีวิว',200,false),coordinator=str(input.coordinator??'','ผู้ประสานงาน',1000,false),source=str(input.source??'','ที่มา',4000,false);
      if(reviewUrl&&!/^https?:\/\//.test(reviewUrl))fail('ลิงก์รีวิวต้องเป็น http หรือ https');
      if(input.type==='agency'&&(!coordinator||!source))fail('เอเจนซี่ต้องระบุผู้ประสานงานและที่มา');
      const existing=authorized,storeId=existing.id;
      const status='approved';
      await c.query('insert into stores(id,owner_id,name,type,status,bio,review_url,review_owner,coordinator,source) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict(owner_id) do update set name=$3,type=$4,status=$5,bio=$6,review_url=$7,review_owner=$8,coordinator=$9,source=$10,reason=\'\',updated_at=now()',[storeId,user.id,name,input.type,status,bio,reviewUrl,reviewOwner,coordinator,source]);
      await audit(c,user,action,storeId);return {storeId,status};
    }
    if(action==='store.review'){
      admin(user);if(!['approved','changes','paused'].includes(input.status))fail('สถานะไม่ถูกต้อง');
      const storeId=str(input.storeId,'ร้าน',100),reason=str(input.reason??'','เหตุผล',4000,input.status!=='approved');
      if(input.status==='approved'&&!(await c.query("select 1 from stores where id=$1 and type='agency'",[storeId])).rowCount)fail('อนุมัติได้เฉพาะเอเจนซี่',403);
      const row=await c.query('update stores set status=$2,reason=$3,updated_at=now() where id=$1 returning owner_id',[storeId,input.status,reason]);if(!row.rowCount)fail('ไม่พบร้าน',404);
      if(input.status==='approved')await c.query("update users set role='seller' where id=$1 and role='buyer'",[row.rows[0].owner_id]);
      await audit(c,user,action,storeId,reason,{status:input.status});return {storeId};
    }
    if(['offer.draft','offer.duplicate','offer.pause','offer.resume','offer.archive','offer.unarchive'].includes(action)){
      const store=(await c.query("select * from stores where owner_id=$1 and type='agency' and status='approved' for update",[user.id])).rows[0];
      if(!store)fail('ต้องมีร้านที่อนุมัติแล้ว',403);
      const sourceId=input.offerId===undefined&&action==='offer.draft'?null:str(input.offerId,'ประกาศ',100);
      const current=sourceId?(await c.query("select *,to_char(expires,'YYYY-MM-DD') expires from offers where id=$1 for update",[sourceId])).rows[0]:null;
      if(sourceId&&(!current||current.store_id!==store.id))fail('ไม่มีสิทธิ์แก้ประกาศนี้',403);
      if(action==='offer.draft'||action==='offer.duplicate'){
        if(action==='offer.draft'&&current&&current.status!=='draft')fail('บันทึกฉบับร่างได้เฉพาะประกาศร่าง',409);
        const draft=action==='offer.duplicate'?readDraft(current.draft_data??{
          ...current.data,hotelId:current.hotel_id,room:current.room,type:current.type,expires:current.expires,
          price:current.price/100,shippingFee:(current.data.shippingFee??0)/100,
          weekendSurcharge:(current.data.weekendSurcharge??0)/100,extraBedCharge:(current.data.extraBedCharge??0)/100,
          childSurcharge:(current.data.childSurcharge??0)/100,
          blackouts:(current.data.blackouts??[]).join(', '),
          mandatoryFees:current.data.mandatoryFees==null?'':String(current.data.mandatoryFees/100),
        }):readDraft(input);
        if(action==='offer.duplicate'){draft.quantity=0;draft.resaleConfirmed=false;}
        const hotelId=typeof draft.hotelId==='string'&&draft.hotelId
          ? (await c.query('select id from hotels where id=$1',[draft.hotelId])).rows[0]?.id??null : null;
        const offerId=action==='offer.draft'&&sourceId?sourceId:id('offer');
        await c.query(`insert into offers(id,hotel_id,store_id,status,room,price,quantity,type,expires,draft_data)
          values($1,$2,$3,'draft',$4,1,1,$5,(now() at time zone 'Asia/Bangkok')::date,$6)
          on conflict(id) do update set hotel_id=$2,room=$4,type=$5,draft_data=$6,updated_at=now()`,
          [offerId,hotelId,store.id,draft.room??'',draft.type,JSON.stringify(draft)]);
        await audit(c,user,action,offerId);
        return {offerId,status:'draft'};
      }
      if(!current||!sourceId)fail('ไม่พบประกาศ',404);
      const status=sellerListingStatus(action,current.status);
      if(status==='approved'&&dateDay(current.expires)<bangkokDay(new Date()))fail('วอยเชอร์หมดอายุแล้ว',409);
      await c.query('update offers set status=$2,updated_at=now() where id=$1',[sourceId,status]);
      await audit(c,user,action,sourceId);
      return {offerId:sourceId,status};
    }
    if(action==='offer.save'){
      const store=(await c.query("select * from stores where owner_id=$1 and type='agency' and status='approved' for update",[user.id])).rows[0];if(!store)fail('ต้องมีเอเจนซี่ที่อนุมัติแล้ว',403);
      const parsed=offerInput(input);
      const cost=input.cost==null?null:integer(input.cost,'ต้นทุน');if(cost===null)fail('กรุณาระบุต้นทุนต่อใบก่อนส่งประกาศ');
      const batch = input.voucherUploadToken === undefined ? null : readVoucherBatch(input.voucherUploadToken, user.id, getEnv().sessionSecret);
      const offerId = input.offerId ? str(input.offerId,'ประกาศ',100) : batch?.offerId ?? id('offer');
      const existing=(await c.query('select * from offers where id=$1 for update',[offerId])).rows[0];if(existing&&existing.store_id!==store.id)fail('ไม่มีสิทธิ์แก้ประกาศนี้',403);
      if(existing&&['archived','suspended'].includes(existing.status))fail('สถานะประกาศนี้ไม่อนุญาตให้แก้ไข',409);
      if(input.resaleConfirmed!==true)fail('กรุณายืนยันว่ามีสิทธิ์ขายต่อวอยเชอร์');
      const units=await c.query('select id,status,order_id,document_key from voucher_units where offer_id=$1 order by id for update',[offerId]);
      const manualCommitted=(await c.query(`select
        (select coalesce(sum(l.quantity),0)::int from order_lots l join orders r on r.id=l.order_id where l.offer_id=$1 and r.status in ('reserved','payment_review','paid'))+
        (select coalesce(sum(r.quantity),0)::int from orders r where r.offer_id=$1 and r.allocation_mode='manual' and r.status in ('reserved','payment_review','paid') and not exists(select 1 from order_lots l where l.order_id=r.id)) n`,[offerId])).rows[0].n;
      const allocated=units.rows.filter(u=>u.order_id!==null).length+manualCommitted;
      if(parsed.quantity<allocated)fail('จำนวนใบต่ำกว่าจำนวนที่ผูกกับออเดอร์',409);
      const managedCount=units.rows.filter(u=>u.document_key&&u.status!=='void').length;
      const appended=managedCount>0&&parsed.quantity>managedCount;
      if(batch&&allocated&&!appended&&existing?.data.voucherBatch?.id!==batch.id)fail('เปลี่ยนชุดไฟล์ไม่ได้เมื่อมีใบที่ผูกกับคำสั่งซื้อ',409);
      let privateFiles = existing?.data?.voucherBatch;
      let documents:{key:string;etag:string}[]|undefined;
      if (batch) {
        const sameBatch=existing?.data.voucherBatch?.id===batch.id;
        const expected=appended?parsed.quantity-managedCount:parsed.quantity;
        if (batch.offerId!==offerId||(sameBatch ? parsed.quantity!==existing.quantity : batch.quantity!==expected)) fail('ชุดไฟล์วอยเชอร์ไม่ตรงกับประกาศหรือจำนวนใบที่แจ้งไว้');
        const prefix = voucherPrefix(batch.id);
        const objects = await listVoucherDocuments(batch.driver??'r2',prefix,batch.quantity);
        verifyVoucherObjects(objects, prefix, batch.quantity);
        privateFiles = {id: batch.id, quantity: parsed.quantity, driver: batch.driver??'r2'};
        if(existing?.data.voucherBatch?.id!==batch.id)documents=objects;
      }
      if (privateFiles?.quantity !== parsed.quantity) fail(`กรุณาแนบไฟล์วอยเชอร์ให้ครบ ${parsed.quantity} ไฟล์ ตามจำนวนใบที่แจ้งไว้`);
      const photos = input.reviewPhotos ?? existing?.data?.reviewPhotos ?? [];
      if (!Array.isArray(photos) || photos.length > 10 || new Set(photos).size !== photos.length || !photos.every((key:unknown)=>validPhotoKey(key,user.id))) fail('รูปรีวิวไม่ถูกต้อง');
      const previousPhotos: string[] = Array.isArray(existing?.data?.reviewPhotos) ? existing.data.reviewPhotos : [];
      const photoSource = input.photoSourceOfferId && !existing ? (await c.query(
        'select o.hotel_id,o.room,o.data from offers o where o.id=$1 and o.store_id=$2',
        [str(input.photoSourceOfferId,'ล็อตต้นทาง',100),store.id])).rows[0] : null;
      if(input.photoSourceOfferId && !existing && (!photoSource || photoSource.hotel_id!==parsed.hotelId || photoSource.room!==parsed.room))fail('ล็อตต้นทางไม่ตรงกับโรงแรมและห้องพัก',403);
      const reusablePhotos: string[] = Array.isArray(photoSource?.data?.reviewPhotos) ? photoSource.data.reviewPhotos : [];
      for (const key of photos) {
        if (previousPhotos.includes(key) || reusablePhotos.includes(key)) continue;
        const bucket = photoBucket();
        const temporary = await bucket.get('temporary/' + key);
        if (!temporary) fail('ไม่พบรูปรีวิว กรุณาอัปโหลดใหม่');
        await bucket.put(key, temporary.body, { httpMetadata: { contentType: temporary.httpMetadata?.contentType || 'application/octet-stream' } });
      }
      const data = {...parsed.data, reviewPhotos: photos, voucherBatch: privateFiles,
        resaleConfirmed:true,publishOnApproval:input.publishOnApproval!==false};
      if(data.deliveryMode==='auto'&&parsed.type!=='digital')fail('ส่งอัตโนมัติใช้ได้เฉพาะ E-Voucher');
      if(!(await c.query('select id from hotels where id=$1',[parsed.hotelId])).rowCount)fail('ไม่พบโรงแรม');
      const roomName=parsed.room.trim().replace(/\s+/g,' ');
      const roomKey=roomName.toLocaleLowerCase();
      const roomType=(await c.query(`insert into room_types(id,hotel_id,name,normalized_name,photo_keys)
        values($1,$2,$3,$4,$5::jsonb) on conflict(hotel_id,normalized_name)
        do update set photo_keys=case when room_types.photo_keys='[]'::jsonb then excluded.photo_keys else room_types.photo_keys end
        returning id`,[id('roomtype'),parsed.hotelId,roomName,roomKey,JSON.stringify(photos)])).rows[0];
      await c.query(`insert into offers(id,hotel_id,store_id,status,room,price,quantity,type,expires,data,private_cost,room_type_id)
        values($1,$2,$3,'pending',$4,$5,$6,$7,$8,$9,$10,$11)
        on conflict(id) do update set hotel_id=$2,status='pending',room=$4,price=$5,quantity=$6,type=$7,
        expires=$8,data=$9,private_cost=$10,room_type_id=$11,draft_data=null,reason='',updated_at=now()`,
        [offerId,parsed.hotelId,store.id,parsed.room,parsed.price,parsed.quantity,parsed.type,parsed.expires,JSON.stringify(data),cost,roomType.id]);
      if(!documents&&input.voucherSerials!==undefined&&(!Array.isArray(input.voucherSerials)||input.voucherSerials.some((value:unknown)=>value)))fail('รหัสวอยเชอร์ต้องผูกกับไฟล์ชุดใหม่',409);
      if(documents&&batch){
        const previous=appended?[]:units.rows.filter(u=>u.order_id===null&&u.status!=='void');
        await c.query("update voucher_units set status='void',document_fingerprint=null where id=any($1::text[])",[previous.map(u=>u.id)]);
        const rawSerials=input.voucherSerials??[];
        const serials=requiredVoucherSerials(rawSerials,batch.quantity);
        const keys=documents.map(file=>file.key);
        const unitIds=documents.map(()=>id('unit'));
        const sealed=documents.map((file,i)=>{
          const slot=Number(file.key.slice(voucherPrefix(batch.id).length));
          const serial=serials[slot-1];
          return sealSerial(serial,unitIds[i]);
        });
        await c.query(`insert into voucher_units(id,offer_id,status,document_key,storage_driver,document_fingerprint,private_serial,private_serial_hash)
          select v.id,$1,'pending',v.key,$2,v.fingerprint,v.serial,v.serial_hash
          from unnest($3::text[],$4::text[],$5::text[],$6::text[],$7::text[]) as v(id,key,fingerprint,serial,serial_hash)`,
          [offerId,batch.driver??'r2',unitIds,keys,documents.map(file=>file.etag),sealed.map(value=>value?.sealed??null),sealed.map(value=>value?.fingerprint??null)]);
      } else if(existing?.status!=='pending') {
        await c.query("update voucher_units set status='pending',reviewed_by=null,reviewed_at=null where offer_id=$1 and status='available'",[offerId]);
      }
      await listingNotice(c,user.id,offerId,'submitted','ส่งประกาศวอยเชอร์ให้แอดมินตรวจแล้ว');
      await audit(c,user,action,offerId);return {offerId,status:'pending'};
    }
    if(action==='hotel.request.resolve'){
      admin(user);
      const offerId=str(input.offerId,'ฉบับร่าง',100),hotelId=str(input.hotelId,'โรงแรม',100),room=str(input.room??'','ประเภทห้อง',200,false);
      const offer=(await c.query("select o.*,s.owner_id from offers o join stores s on s.id=o.store_id where o.id=$1 and o.status='draft' for update of o",[offerId])).rows[0];
      if(!offer?.draft_data?.requestedHotel&&!offer?.draft_data?.requestedRoom)fail('ไม่พบคำขอที่ยังรอดำเนินการ',404);
      const hotel=(await c.query('select data from hotels where id=$1 for update',[hotelId])).rows[0];
      if(!hotel)fail('ไม่พบโรงแรม',404);
      if(room){
        const rooms=Array.isArray(hotel.data.rooms)?hotel.data.rooms:[];
        if(!rooms.includes(room))await c.query("update hotels set data=jsonb_set(data,'{rooms}',$2,true) where id=$1",[hotelId,JSON.stringify([...rooms,room])]);
      }
      const draft={...offer.draft_data,hotelId,room:room||offer.draft_data.room,requestedHotel:'',requestedRoom:''};
      await c.query('update offers set hotel_id=$2,room=$3,draft_data=$4,updated_at=now() where id=$1',[offerId,hotelId,draft.room??'',JSON.stringify(draft)]);
      await listingNotice(c,offer.owner_id,offerId,'hotel-request','แอดมินตรวจคำขอโรงแรมหรือห้องแล้ว เปิดฉบับร่างเพื่อตรวจข้อมูล');
      await audit(c,user,action,offerId,'',{hotelId,room});
      return {offerId};
    }
    if(action==='offer.verifyItem'){
      admin(user);
      const unitId=str(input.unitId,'วอยเชอร์',100);
      const row=(await c.query(`select o.id,o.status from offers o join voucher_units u on u.offer_id=o.id
        where u.id=$1 for update of o`,[unitId])).rows[0];
      if(row?.status!=='pending')fail('วอยเชอร์ต้องอยู่ในประกาศที่รอตรวจ',409);
      const verified=await c.query(`update voucher_units set reviewed_by=$2,reviewed_at=now()
        where id=$1 and status='pending' and document_key is not null`,[unitId,user.id]);
      if(!verified.rowCount)fail('ไม่พบไฟล์วอยเชอร์ที่รอตรวจ',404);
      await audit(c,user,action,row.id,'',{unitId});
      return {offerId:row.id};
    }
    if(action==='offer.review'){
      admin(user);
      if(!['approved','changes','paused','rejected'].includes(input.status))fail('สถานะไม่ถูกต้อง');
      const offerId=str(input.offerId,'ประกาศ',100),reason=str(input.reason??'','เหตุผล',4000,input.status!=='approved');
      const offer=(await c.query('select o.*,s.owner_id from offers o join stores s on s.id=o.store_id where o.id=$1 for update of o',[offerId])).rows[0];
      if(!offer)fail('ไม่พบประกาศ',404);
      const allowed=input.status==='paused'?['pending','approved','ready','paused']:['pending'];
      if(!allowed.includes(offer.status))fail('สถานะประกาศไม่รองรับการตรวจ',409);
      let status=input.status==='paused'?'suspended':input.status;
      if(status==='approved'){
        if(offer.private_cost==null)fail('ประกาศต้องมีต้นทุนต่อใบก่อนเปิดขาย',409);
        if(offer.data.publishOnApproval===false)status='ready';
        const unchecked=await c.query("select 1 from voucher_units where offer_id=$1 and status='pending' and document_key is not null and reviewed_at is null limit 1",[offerId]);
        if(unchecked.rowCount)fail('กรุณาตรวจไฟล์วอยเชอร์ให้ครบทุกใบก่อนอนุมัติ',409);
        await c.query("update voucher_units set status='available',reviewed_by=coalesce(reviewed_by,$2),reviewed_at=coalesce(reviewed_at,now()) where offer_id=$1 and status='pending'",[offerId,user.id]);
      }
      await c.query('update offers set status=$2,reason=$3,reviewed_by=$4,reviewed_at=now(),updated_at=now() where id=$1',[offerId,status,reason,user.id]);
      await listingNotice(c,offer.owner_id,offerId,status,status==='approved'||status==='ready'?'ประกาศวอยเชอร์ผ่านการตรวจแล้ว':'แอดมินอัปเดตผลการตรวจประกาศวอยเชอร์');
      await audit(c,user,action,offerId,reason,{status});
      return {offerId,status};
    }
    if(action==='offer.price'){
      const offerId=str(input.offerId,'ประกาศ',100),price=integer(input.price,'ราคา',1,100000000);
      const enabled=(await c.query('select allow_seller_price_updates from settings where id=1')).rows[0]?.allow_seller_price_updates;
      if(!enabled)fail('แอดมินยังไม่เปิดให้เปลี่ยนราคาโดยไม่ตรวจใหม่',409);
      const changed=await c.query(`update offers o set price=$3,updated_at=now() from stores s
        where o.id=$1 and o.store_id=s.id and s.owner_id=$2 and s.type='agency' and s.status='approved'
        and o.status in ('approved','paused','ready')`,[offerId,user.id,price]);
      if(!changed.rowCount)fail('ไม่มีสิทธิ์เปลี่ยนราคาในสถานะนี้',403);
      await audit(c,user,action,offerId,'',{price});
      return {offerId,price};
    }
    if(action==='settings.save'){
      admin(user);const feeBps=integer(input.feeBps,'อัตราค่าฝากขาย',0,5000);await c.query('update settings set fee_bps=$1,allow_seller_price_updates=coalesce($2,allow_seller_price_updates) where id=1',[feeBps,typeof input.allowSellerPriceUpdates==='boolean'?input.allowSellerPriceUpdates:null]);await audit(c,user,action,'settings','',{feeBps});return {feeBps};
    }
    if(action==='admin.receivingBank.save'){
      admin(user);
      const bankCode=str(input.bankCode,'รหัสธนาคาร',30);
      const bankName=str(input.bankName,'ชื่อธนาคาร',150);
      const accountName=str(input.accountName,'ชื่อบัญชีผู้รับเงิน',200);
      const accountNumber=str(input.accountNumber,'เลขที่บัญชี',40);
      const note=str(input.note??'','หมายเหตุการโอน',500,false);
      const before=(await c.query('select receiving_bank from settings where id=1')).rows[0]?.receiving_bank??DEFAULT_RECEIVING_BANK;
      const receivingBank={bankCode,bankName,accountName,accountNumber,note};
      await c.query('update settings set receiving_bank=$1 where id=1',[JSON.stringify(receivingBank)]);
      await audit(c,user,action,'settings-receiving-bank','', {before,after:receivingBank});
      return {receivingBank};
    }
    if(action==='rate.save'){
      admin(user);const hotelId=str(input.hotelId,'โรงแรม',100),room=str(input.room,'รูมไทป์',200),price=integer(input.price,'ราคา',1),stayDate=iso(input.stayDate,'วันพัก'),validUntil=iso(input.validUntil,'วันสิ้นสุดเรต'),source=str(input.source,'แหล่งอ้างอิง',2000);
      if(typeof input.breakfast!=='boolean'||typeof input.weekend!=='boolean'||typeof input.mandatoryComplete!=='boolean')fail('กรุณาระบุเงื่อนไขเรตครบถ้วน');
      const data={nights:integer(input.nights,'จำนวนคืน',1,60),guests:integer(input.guests,'จำนวนคน',1,20),breakfast:input.breakfast,weekend:input.weekend,blackouts:Array.isArray(input.blackouts)?input.blackouts.map((v:any)=>iso(v,'วันงดใช้')):[],mandatoryComplete:input.mandatoryComplete,children:str(input.children,'สิทธิ์เด็ก',2000),bookingNotice:str(input.bookingNotice,'เงื่อนไขจองล่วงหน้า',2000),transfer:str(input.transfer,'เงื่อนไขโอนสิทธิ์',2000)};
      const recommendedLow=input.recommendedLow==null?null:integer(input.recommendedLow,'ราคาแนะนำต่ำสุด',1);
      const recommendedHigh=input.recommendedHigh==null?null:integer(input.recommendedHigh,'ราคาแนะนำสูงสุด',1);
      if((recommendedLow===null)!==(recommendedHigh===null)||(recommendedLow!==null&&recommendedHigh!==null&&recommendedLow>recommendedHigh))fail('กรุณาตรวจสอบช่วงราคาแนะนำ');
      const rateId=id('rate');await c.query('insert into direct_rates(id,hotel_id,room,price,stay_date,valid_until,source,data,created_by) values($1,$2,$3,$4,$5,$6,$7,$8,$9)',[rateId,hotelId,room,price,stayDate,validUntil,source,JSON.stringify({...data,recommendedLow,recommendedHigh}),user.id]);await audit(c,user,action,rateId,'',{hotelId,room,price});return {rateId};
    }
    if(action==='hotel.save'){
      admin(user);
      const hotelId=input.id?str(input.id,'รหัสโรงแรม',100):id('hotel');
      const name=str(input.name,'ชื่อโรงแรม',200),thai=str(input.thai??'','ชื่อภาษาไทย',200,false),city=str(input.city,'จังหวัด / เมือง',100),area=str(input.area??'','ย่าน / ทำเล',100,false);
      const dup=await c.query("select id from hotels where lower(btrim(data->>'name'))=lower($1) and id<>$2",[name,hotelId]);
      if(dup.rowCount)fail('มีโรงแรมชื่อนี้อยู่ในระบบแล้ว',409);
      const rawRooms=Array.isArray(input.rooms)?input.rooms:String(input.rooms??'').split(',').map(s=>s.trim()).filter(Boolean);
      const rooms=Array.from(new Set(rawRooms.map((r:unknown)=>str(r,'ประเภทห้องพัก',200))));
      const official=str(input.official??'','เว็บไซต์โรงแรม',1000,false);
      if(official&&!/^https?:\/\//.test(official))fail('เว็บไซต์โรงแรมต้องขึ้นต้นด้วย http:// หรือ https://');
      const img=str(input.img??'/images/hotel-placeholder.webp','รูปภาพโรงแรม',1000,false);
      const payload={id:hotelId,name,thai,city,area,aliases:str(input.aliases??'','คำค้นอื่น',500,false),description:str(input.description??'','รายละเอียดโรงแรม',4000,false),official,img,feature:str(input.feature??'','สิ่งอำนวยความสะดวก',1000,false),rooms};
      await c.query('insert into hotels(id,data) values($1,$2) on conflict(id) do update set data=$2',[hotelId,JSON.stringify(payload)]);
      await audit(c,user,action,hotelId,'',{name,city,roomsCount:rooms.length});
      return {hotelId};
    }
    if(action==='admin.notifySeller'){
      admin(user);
      const orderId=str(input.orderId,'ออเดอร์',100),message=str(input.message??'กรุณาตรวจสอบและจัดส่งวอยเชอร์สำหรับคำสั่งซื้อนี้โดยเร็ว','ข้อความแจ้งเตือน',500);
      const o=(await c.query('select o.id,s.owner_id from orders o join stores s on s.id=o.store_id where o.id=$1',[orderId])).rows[0];
      if(!o)fail('ไม่พบออเดอร์',404);
      await notify(c,o.owner_id,orderId,'admin-remind-'+id('n'),message);
      await audit(c,user,action,orderId,message,{ownerId:o.owner_id});
      return {orderId,notified:true};
    }
    if(action==='admin.payout.record'){
      admin(user);
      const orderId=str(input.orderId,'ออเดอร์',100),transferRef=str(input.transferRef,'เลขอ้างอิงการโอน',200),transferredAt=str(input.transferredAt,'วันเวลาโอนเงิน',100),note=str(input.note??'','หมายเหตุ',1000,false);
      const o=(await c.query('select o.id,o.status,o.net,o.store_id,s.owner_id from orders o join stores s on s.id=o.store_id where o.id=$1 for update of o',[orderId])).rows[0];
      if(!o)fail('ไม่พบออเดอร์',404);
      if(o.status!=='received')fail('บันทึกโอนเงินได้เฉพาะออเดอร์ที่ผู้ซื้อยืนยันรับแล้ว',409);
      const openCase=await c.query("select 1 from cases where order_id=$1 and status='open' limit 1",[orderId]);
      if(openCase.rowCount)fail('ออเดอร์มีข้อพิพาทค้างอยู่ ระงับการจ่ายเงิน',409);
      const already=await c.query("select 1 from audit_logs where action='admin.payout.record' and target_id=$1 limit 1",[orderId]);
      if(already.rowCount)fail('ออเดอร์นี้บันทึกการโอนเงินไปแล้ว ป้องกันการจ่ายซ้ำ',409);
      await audit(c,user,action,orderId,note||transferRef,{transferRef,transferredAt,net:o.net,storeId:o.store_id});
      await notify(c,o.owner_id,orderId,'payout-recorded-'+id('n'),`แอดมินโอนเงินยอด ${Math.round(o.net/100).toLocaleString('th-TH')} บาทแล้ว (อ้างอิง ${transferRef})`);
      return {orderId,recorded:true};
    }
    const payoutResult = await handlePayoutAction(c, action, input, user);
    if (payoutResult !== undefined) return payoutResult;
    fail('ไม่พบคำสั่ง',404);
  });}catch(error:any){
    if(error.code==='23505')fail('ข้อมูลหรือรหัสวอยเชอร์นี้ถูกใช้แล้ว',409);
    if(error.code==='23503')fail('ไม่พบข้อมูลอ้างอิง',400);
    throw error;
  }
}
