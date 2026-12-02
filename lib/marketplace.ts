import {randomUUID,createHash} from 'node:crypto';
import type {PoolClient} from 'pg';
import {inTransaction,query,tx,withClient} from './db';
import {amounts,bangkokDay,dateDay,directComparison,sellerComparison} from './pricing';
import type {User} from './types';
import {readVoucherDetails} from './voucher-details-input';

const id=(prefix:string)=>prefix+'-'+randomUUID();
function fail(message:string,status=400):never{throw Object.assign(new Error(message),{status});}
function str(value:any,label:string,max=4000,required=true){if(typeof value!=='string'||value.trim().length>max||(required&&!value.trim()))fail('กรุณาระบุ'+label);return value.trim();}
function integer(value:any,label:string,min=0,max=100000000){if(!Number.isSafeInteger(value)||value<min||value>max)fail(label+'ไม่ถูกต้อง');return value as number;}
function iso(value:any,label:string){const s=str(value,label,10);if(!Number.isFinite(dateDay(s)))fail(label+'ไม่ถูกต้อง');return s;}
function admin(user:User){if(user.role!=='admin')fail('เฉพาะผู้ดูแลระบบ',403);}
const offerMap=(row:any)=>({...row.data,id:row.id,hotelId:row.hotel_id,storeId:row.store_id,storeName:row.store_name,status:row.status,room:row.room,price:row.price,quantity:row.quantity,type:row.type,expires:String(row.expires).slice(0,10),available:dateDay(String(row.expires).slice(0,10))<bangkokDay(new Date())?0:Number(row.available??0),reason:row.reason});
const storeMap=(row:any,privateData=false)=>({id:row.id,ownerId:row.owner_id,name:row.name,type:row.type,status:row.status,bio:row.bio,reviewUrl:row.review_url,reviewOwner:row.review_owner,...(privateData?{coordinator:row.coordinator,source:row.source,reason:row.reason}:{})});
const rateMap=(row:any)=>({...row.data,id:row.id,hotelId:row.hotel_id,room:row.room,price:row.price,stayDate:String(row.stay_date).slice(0,10),validUntil:String(row.valid_until).slice(0,10),source:row.source,checkedAt:row.checked_at});
const orderMap=(row:any)=>({id:row.id,offerId:row.offer_id,buyerId:row.buyer_id,storeId:row.store_id,status:row.status,quantity:row.quantity,unitPrice:row.unit_price,subtotal:row.subtotal,shippingFee:row.shipping_fee,total:row.total,feeBps:row.fee_bps,fee:row.fee,net:row.net,snapshot:row.snapshot,address:row.address,expiresAt:row.expires_at,createdAt:row.created_at,paidAt:row.paid_at,receivedAt:row.received_at,delivery:{tracking:row.tracking??'',carrier:row.carrier??'',codes:['sent','received','disputed'].includes(row.status)?row.codes??[]:[]}});
async function audit(c:PoolClient,user:User,action:string,target:string,reason='',data:any={}){await c.query('insert into audit_logs(id,actor_id,action,target_id,reason,data) values($1,$2,$3,$4,$5,$6)',[id('audit'),user.id,action,target,reason,JSON.stringify(data)]);}
async function notify(c:PoolClient,userId:string,orderId:string,kind:string,message:string){await c.query('insert into notifications(id,user_id,order_id,kind,message) values($1,$2,$3,$4,$5) on conflict do nothing',[id('notice'),userId,orderId,kind,message]);}
async function ledger(c:PoolClient,o:any,kind:string,amount:number){await c.query('insert into ledger(id,order_id,store_id,kind,amount) values($1,$2,$3,$4,$5) on conflict(order_id,kind) do nothing',[id('ledger'),o.id,o.store_id,kind,amount]);}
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
const offerSelect=`select o.*,to_char(o.expires,'YYYY-MM-DD') as expires,s.name store_name,
  (select count(*)::integer from voucher_units u where u.offer_id=o.id and u.status='available') available
  from offers o join stores s on s.id=o.store_id`;

async function pricingData(){
  const [offers,sales]=await Promise.all([
    query(offerSelect+" where o.status='approved' and s.status='approved'"),
    query("select * from orders where status='received' and received_at>=now()-interval '61 days'")
  ]);
  return {offers:offers.rows.map(offerMap),sales:sales.rows.map(orderMap)};
}
export async function pricingPreview(input:any){
  await expireReservations();
  const data=await pricingData();
  const reference={hotelId:String(input.hotelId??''),room:String(input.room??''),nights:Number(input.nights??1),guests:Number(input.guests??2),breakfast:input.breakfast===true||input.breakfast==='true',weekend:input.weekend===true||input.weekend==='true',expires:String(input.expires??'')};
  const compared=sellerComparison({...data,reference});
  return {...compared,offers:compared.offers.map(o=>{const {source,reason,...safe}=o;return safe;})};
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
  const offers = await client.query(offerSelect+" where (o.status='approved' and s.status='approved') or $1=true or s.owner_id=$2 order by o.created_at,o.id",[isAdmin,user?.id??'']);
  const stores = await client.query("select * from stores where status='approved' or $1=true or owner_id=$2 order by created_at,id",[isAdmin,user?.id??'']);
  const settings = await client.query('select fee_bps from settings where id=1');
  const rates = await client.query("select *,to_char(stay_date,'YYYY-MM-DD') stay_date,to_char(valid_until,'YYYY-MM-DD') valid_until from direct_rates order by checked_at desc");
  const orders = user ? await client.query(`select o.*,d.tracking,d.carrier,(select coalesce(jsonb_agg(u.secret order by u.id) filter(where u.secret is not null),'[]') from voucher_units u where u.order_id=o.id) codes from orders o join stores s on s.id=o.store_id left join lateral(select * from deliveries where order_id=o.id order by created_at desc limit 1)d on true where $1=true or o.buyer_id=$2 or s.owner_id=$2 order by o.created_at desc`,[isAdmin,user.id]) : {rows: []};
  const cases = user ? await client.query('select c.* from cases c join orders o on o.id=c.order_id join stores s on s.id=o.store_id where $1=true or c.buyer_id=$2 or s.owner_id=$2 order by c.created_at desc',[isAdmin,user.id]) : {rows: []};
  const notices = user ? await client.query('select * from notifications where user_id=$1 order by created_at desc limit 100',[user.id]) : {rows: []};
  const favorites = user ? await client.query('select hotel_id from favorites where user_id=$1',[user.id]) : {rows: []};
  const mappedRates=rates.rows.map(rateMap);
  const mappedOffers=offers.rows.map(offerMap).map(o=>{
    const candidates=mappedRates.filter(r=>r.hotelId===o.hotelId&&r.room===o.room);
    const checked=candidates.map(r=>directComparison(o,r));
    const comp=checked.find(c=>c.eligible)??checked[0]??directComparison(o,null);
    const ownStore=stores.rows.find(s=>s.id===o.storeId&&s.owner_id===user?.id);
    return {...o,reason:isAdmin||ownStore?o.reason:'',source:isAdmin||ownStore?o.source:'วอยเชอร์ที่โรงแรมออกให้ผู้ขาย',comparison:{directTotal:comp.rate?.price??null,voucherTotal:comp.total,savings:comp.eligible?comp.difference:null,savingsPercent:comp.savings?.percent??null,stayDate:comp.rate?.stayDate,source:comp.rate?.source,checkedAt:comp.rate?.checkedAt,validUntil:comp.rate?.validUntil,reason:comp.reason}};
  });
  const result:any={hotels:hotels.rows.map(r=>r.data),offers:mappedOffers,stores:stores.rows.map(r=>storeMap(r,isAdmin||r.owner_id===user?.id)),orders:orders.rows.map(orderMap),cases:cases.rows.map(r=>({id:r.id,orderId:r.order_id,buyerId:r.buyer_id,reason:r.reason,status:r.status,resolution:r.resolution,adminReason:r.admin_reason,createdAt:r.created_at,resolvedAt:r.resolved_at})),notifications:notices.rows.map(r=>({id:r.id,orderId:r.order_id,message:r.message,createdAt:r.created_at})),favorites:favorites.rows.map(r=>r.hotel_id),settings:{feeBps:settings.rows[0]?.fee_bps??1000}};
  if(user){
    const balance=await client.query(`select coalesce(sum(case when l.kind='payout' then l.amount else 0 end),0)::bigint paid from ledger l join stores s on s.id=l.store_id where s.owner_id=$1`,[user.id]);
    result.balance={paid:Number(balance.rows[0].paid),pending:result.orders.filter((o:any)=>o.buyerId!==user.id&&['paid','sent','disputed'].includes(o.status)).reduce((sum:number,o:any)=>sum+o.net,0)};
  }
  if(isAdmin){
    const users = await client.query('select id,email,name,role,phone,address,avatar from users order by created_at');
    const audits = await client.query('select * from audit_logs order by created_at desc limit 300');
    const entries = await client.query('select * from ledger order by created_at desc');
    result.admin={users:users.rows,rates:mappedRates,audit:audits.rows.map(r=>({id:r.id,actorId:r.actor_id,action:r.action,targetId:r.target_id,reason:r.reason,data:r.data,createdAt:r.created_at})),ledger:entries.rows};
  }
  return result;
}

function offerInput(input:any){
  const type=input.type;if(!['digital','paper'].includes(type))fail('กรุณาเลือกวิธีส่ง');
  const expires=iso(input.expires,'วันหมดอายุ');if(dateDay(expires)<bangkokDay(new Date()))fail('วอยเชอร์หมดอายุแล้ว');
  if(typeof input.breakfast!=='boolean'||typeof input.weekend!=='boolean')fail('กรุณาระบุอาหารเช้าและสิทธิ์วันหยุด');
  const blackouts=Array.isArray(input.blackouts)?input.blackouts.map((v:any)=>iso(v,'วันงดใช้')):[];
  const voucherDetails = readVoucherDetails(input, expires);
  return {hotelId:str(input.hotelId,'โรงแรม',100),room:str(input.room,'รูมไทป์',200),price:integer(input.price,'ราคา',1,100000000),quantity:integer(input.quantity,'จำนวนใบ',1,1000),type,expires,data:{nights:integer(input.nights,'จำนวนคืน',1,60),guests:integer(input.guests,'จำนวนคน',1,20),breakfast:input.breakfast,weekend:input.weekend,terms:str(input.terms,'เงื่อนไข'),review:str(input.review??'','รีวิว',10000,false),reviewOwner:str(input.reviewOwner??'','เจ้าของรีวิว',200,false),source:str(input.source??'','ที่มาวอยเชอร์',4000),blackouts,mandatoryFees:input.mandatoryFees===null?null:integer(input.mandatoryFees,'ค่าบังคับ'),shippingFee:type==='paper'?integer(input.shippingFee,'ค่าจัดส่ง'):0,children:str(input.children,'สิทธิ์เด็ก',2000),bookingNotice:str(input.bookingNotice,'การจองล่วงหน้า',2000),transfer:str(input.transfer,'การโอนสิทธิ์',2000),...voucherDetails}};
}

export async function mutate(action:string,input:any,user:User):Promise<any>{
  if(!user)fail('กรุณาเข้าสู่ระบบ',401);
  if(action==='pricing.preview')return pricingPreview(input);
  await expireReservations();
  try{return await tx(async c=>{
    if(action==='checkout'){
      const offerId=str(input.offerId,'ประกาศ',100),quantity=integer(input.quantity,'จำนวนใบ',1,1000);
      const found=await c.query("select o.*,to_char(o.expires,'YYYY-MM-DD') expires,s.owner_id,s.name store_name from offers o join stores s on s.id=o.store_id where o.id=$1 and o.status='approved' and s.status='approved' for update of o",[offerId]);
      const offer=found.rows[0];if(!offer)fail('ไม่พบประกาศที่เปิดขาย',404);if(offer.owner_id===user.id)fail('ไม่สามารถซื้อวอยเชอร์ร้านตนเอง',403);
      if(dateDay(offer.expires)<bangkokDay(new Date()))fail('วอยเชอร์หมดอายุแล้ว',409);
      const units=await c.query("select id from voucher_units where offer_id=$1 and status='available' order by id limit $2 for update",[offerId,quantity]);
      if(units.rows.length!==quantity)fail('จำนวนวอยเชอร์คงเหลือไม่เพียงพอ',409);
      const address=offer.type==='paper'?str(input.address,'ที่อยู่จัดส่ง',2000):'';
      const feeBps=(await c.query('select fee_bps from settings where id=1')).rows[0].fee_bps;
      const sums=amounts(offer.price,quantity,offer.type==='paper'?offer.data.shippingFee??0:0,feeBps),orderId=id('LGJ');
      const saved={...offerMap(offer),storeName:offer.store_name};
      delete saved.source;
      delete saved.reason;
      await c.query(`insert into orders(id,offer_id,buyer_id,store_id,status,quantity,unit_price,subtotal,shipping_fee,total,fee_bps,fee,net,snapshot,address,expires_at) values($1,$2,$3,$4,'reserved',$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,now()+interval '15 minutes')`,[orderId,offerId,user.id,offer.store_id,quantity,offer.price,sums.subtotal,sums.shippingFee,sums.total,feeBps,sums.fee,sums.net,JSON.stringify(saved),address]);
      await c.query("update voucher_units set status='reserved',order_id=$1 where id=any($2::text[])",[orderId,units.rows.map(r=>r.id)]);
      await audit(c,user,action,orderId);return {orderId};
    }
    if(action.startsWith('order.')||action==='case.open'){
      const orderId=str(input.orderId,'ออเดอร์',100);
      const row=await c.query('select o.*,s.owner_id from orders o join stores s on s.id=o.store_id where o.id=$1 for update of o',[orderId]);
      const o=row.rows[0];if(!o)fail('ไม่พบออเดอร์',404);
      const seller=action==='order.send';
      if(seller?o.owner_id!==user.id:o.buyer_id!==user.id)fail('ไม่มีสิทธิ์ในออเดอร์นี้',403);
      if(action==='order.cancel'||action==='order.fail'){
        if(['cancelled','expired'].includes(o.status))return {orderId,status:o.status};
        if(o.status!=='reserved')fail('ยกเลิกได้เฉพาะก่อนชำระเงิน',409);
        await release(c,o,'cancelled');await audit(c,user,action,orderId);return {orderId,status:'cancelled'};
      }
      if(action==='order.pay'){
        if(['paid','sent','received','disputed','refunded'].includes(o.status))return {orderId,status:o.status};
        if(o.status!=='reserved'||new Date(o.expires_at).getTime()<=Date.now())fail('ออเดอร์หมดเวลาหรือถูกยกเลิกแล้ว',409);
        await c.query("insert into payments(id,order_id,amount,status) values($1,$2,$3,'paid') on conflict(order_id) do nothing",[id('pay'),orderId,o.total]);
        await c.query("update orders set status='paid',paid_at=now() where id=$1",[orderId]);
        await c.query("update voucher_units set status='sold' where order_id=$1 and status='reserved'",[orderId]);
        await ledger(c,o,'hold',o.total);await notify(c,o.owner_id,orderId,'paid','ชำระเงินจำลองแล้ว กรุณาส่งมอบวอยเชอร์');await audit(c,user,action,orderId);return {orderId,status:'paid'};
      }
      if(action==='order.send'){
        if(['sent','received'].includes(o.status))return {orderId,status:o.status};
        if(o.status!=='paid')fail('ต้องชำระแล้วและไม่มีเคสค้างก่อนส่งมอบ',409);
        let tracking='',carrier='';
        if(o.snapshot.type==='digital'){
          const codes=Array.isArray(input.codes)?input.codes.map((v:any)=>str(v,'รหัสวอยเชอร์',1000)):[];
          if(codes.length!==o.quantity||new Set(codes).size!==codes.length)fail('ต้องส่งรหัสไม่ซ้ำแยกหนึ่งรหัสต่อใบ');
          const units=await c.query('select id from voucher_units where order_id=$1 order by id for update',[orderId]);
          for(let i=0;i<codes.length;i++){
            const hash=createHash('sha256').update(codes[i]).digest('hex'),unitId=units.rows[i].id;
            const existing=await c.query('select unit_id from voucher_codes where code_hash=$1',[hash]);
            if(existing.rows[0]&&existing.rows[0].unit_id!==unitId)fail('รหัสวอยเชอร์นี้ถูกใช้ส่งมอบแล้ว',409);
            await c.query('insert into voucher_codes(code_hash,unit_id,order_id,code) values($1,$2,$3,$4) on conflict do nothing',[hash,unitId,orderId,codes[i]]);
            await c.query('update voucher_units set secret=$2,secret_hash=$3 where id=$1',[unitId,codes[i],hash]);
          }
        }else{tracking=str(input.tracking,'เลขพัสดุ',200);carrier=str(input.carrier,'ขนส่ง',200);}
        await c.query('insert into deliveries(id,order_id,tracking,carrier) values($1,$2,$3,$4)',[id('delivery'),orderId,tracking,carrier]);
        await c.query("update orders set status='sent' where id=$1",[orderId]);await notify(c,o.buyer_id,orderId,'sent-'+id('n'),'ร้านส่งมอบวอยเชอร์แล้ว กรุณาตรวจสอบก่อนยืนยันรับ');await audit(c,user,action,orderId);return {orderId,status:'sent'};
      }
      if(action==='order.receive'){
        if(o.status==='received')return {orderId,status:'received'};
        if(o.status!=='sent')fail('ยืนยันรับได้หลังร้านส่งมอบและไม่มีเคสค้าง',409);
        await c.query("update orders set status='received',received_at=now() where id=$1",[orderId]);
        await ledger(c,o,'fee',o.fee);await ledger(c,o,'payout',o.net);await notify(c,o.owner_id,orderId,'received','ผู้ซื้อยืนยันรับแล้ว บันทึกยอดสุทธิจำลองเรียบร้อย');await audit(c,user,action,orderId);return {orderId,status:'received'};
      }
      if(action==='case.open'){
        const reason=str(input.reason,'เหตุผล',4000);
        if(o.status==='disputed'){const existing=await c.query("select id from cases where order_id=$1 and status='open'",[orderId]);return {caseId:existing.rows[0].id};}
        if(!['paid','sent'].includes(o.status))fail('เปิดเคสได้หลังชำระเงินและก่อนยืนยันรับ',409);
        const caseId=id('case');await c.query('insert into cases(id,order_id,buyer_id,reason) values($1,$2,$3,$4)',[caseId,orderId,user.id,reason]);
        await c.query("update orders set status='disputed' where id=$1",[orderId]);await audit(c,user,action,orderId,reason);return {caseId};
      }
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
      }else{await c.query("update orders set status='paid' where id=$1",[o.id]);}
      await audit(c,user,action,cas.order_id,reason,{resolution:input.resolution});await notify(c,o.buyer_id,o.id,'case-'+caseId,'ผู้ดูแลปิดเคส: '+(input.resolution==='refund'?'คืนเงินจำลองแล้ว':'ให้ร้านส่งมอบใหม่'));return {caseId,resolution:input.resolution};
    }
    if(action==='favorite.toggle'){
      const hotelId=str(input.hotelId,'โรงแรม',100);const exists=await c.query('delete from favorites where user_id=$1 and hotel_id=$2 returning hotel_id',[user.id,hotelId]);
      if(!exists.rowCount)await c.query('insert into favorites(user_id,hotel_id) values($1,$2) on conflict do nothing',[user.id,hotelId]);return {favorite:!exists.rowCount};
    }
    if(action==='store.save'){
      if(!['blogger','agency'].includes(input.type))fail('ประเภทร้านไม่ถูกต้อง');
      const name=str(input.name,'ชื่อร้าน',200),bio=str(input.bio??'','แนะนำร้าน',4000,false),reviewUrl=str(input.reviewUrl??'','ลิงก์รีวิว',2000,false),reviewOwner=str(input.reviewOwner??'','เจ้าของรีวิว',200,false),coordinator=str(input.coordinator??'','ผู้ประสานงาน',1000,false),source=str(input.source??'','ที่มา',4000,false);
      if(reviewUrl&&!/^https?:\/\//.test(reviewUrl))fail('ลิงก์รีวิวต้องเป็น http หรือ https');
      if(input.type==='agency'&&(!coordinator||!source))fail('เอเจนซี่ต้องระบุผู้ประสานงานและที่มา');
      const existing=(await c.query('select * from stores where owner_id=$1 for update',[user.id])).rows[0],storeId=existing?.id??id('store');
      const status=existing?.status==='approved'&&existing.type===input.type?'approved':'pending';
      await c.query('insert into stores(id,owner_id,name,type,status,bio,review_url,review_owner,coordinator,source) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict(owner_id) do update set name=$3,type=$4,status=$5,bio=$6,review_url=$7,review_owner=$8,coordinator=$9,source=$10,reason=\'\',updated_at=now()',[storeId,user.id,name,input.type,status,bio,reviewUrl,reviewOwner,coordinator,source]);
      await audit(c,user,action,storeId);return {storeId,status};
    }
    if(action==='store.review'){
      admin(user);if(!['approved','changes'].includes(input.status))fail('สถานะไม่ถูกต้อง');
      const storeId=str(input.storeId,'ร้าน',100),reason=str(input.reason??'','เหตุผล',4000,input.status!=='approved');
      const row=await c.query('update stores set status=$2,reason=$3,updated_at=now() where id=$1 returning owner_id',[storeId,input.status,reason]);if(!row.rowCount)fail('ไม่พบร้าน',404);
      if(input.status==='approved')await c.query("update users set role='seller' where id=$1 and role='buyer'",[row.rows[0].owner_id]);
      await audit(c,user,action,storeId,reason,{status:input.status});return {storeId};
    }
    if(action==='offer.save'){
      const store=(await c.query("select * from stores where owner_id=$1 and status='approved' for update",[user.id])).rows[0];if(!store)fail('ต้องมีร้านที่อนุมัติแล้ว',403);
      const parsed=offerInput(input),offerId=input.offerId?str(input.offerId,'ประกาศ',100):id('offer');
      const existing=(await c.query('select * from offers where id=$1 for update',[offerId])).rows[0];if(existing&&existing.store_id!==store.id)fail('ไม่มีสิทธิ์แก้ประกาศนี้',403);
      if(!(await c.query('select id from hotels where id=$1',[parsed.hotelId])).rowCount)fail('ไม่พบโรงแรม');
      const units=await c.query('select id,status from voucher_units where offer_id=$1 order by id for update',[offerId]);
      const allocated=units.rows.filter(u=>u.status!=='available').length;if(parsed.quantity<allocated)fail('จำนวนใบต่ำกว่าจำนวนที่ผูกกับออเดอร์',409);
      await c.query(`insert into offers(id,hotel_id,store_id,status,room,price,quantity,type,expires,data) values($1,$2,$3,'pending',$4,$5,$6,$7,$8,$9) on conflict(id) do update set hotel_id=$2,status='pending',room=$4,price=$5,quantity=$6,type=$7,expires=$8,data=$9,reason='',updated_at=now()`,[offerId,parsed.hotelId,store.id,parsed.room,parsed.price,parsed.quantity,parsed.type,parsed.expires,JSON.stringify(parsed.data)]);
      const delta=parsed.quantity-units.rows.length;
      if(delta>0)for(let i=0;i<delta;i++)await c.query('insert into voucher_units(id,offer_id) values($1,$2)',[id('unit'),offerId]);
      if(delta<0)await c.query('delete from voucher_units where id=any($1::text[])',[units.rows.filter(u=>u.status==='available').slice(0,-delta).map(u=>u.id)]);
      await audit(c,user,action,offerId);return {offerId,status:'pending'};
    }
    if(action==='offer.review'){
      admin(user);if(!['approved','changes','paused'].includes(input.status))fail('สถานะไม่ถูกต้อง');
      const offerId=str(input.offerId,'ประกาศ',100),reason=str(input.reason??'','เหตุผล',4000,input.status!=='approved');
      const changed=await c.query('update offers set status=$2,reason=$3,updated_at=now() where id=$1 returning id',[offerId,input.status,reason]);if(!changed.rowCount)fail('ไม่พบประกาศ',404);await audit(c,user,action,offerId,reason,{status:input.status});return {offerId};
    }
    if(action==='settings.save'){
      admin(user);const feeBps=integer(input.feeBps,'อัตราค่าฝากขาย',0,5000);await c.query('update settings set fee_bps=$1 where id=1',[feeBps]);await audit(c,user,action,'settings','',{feeBps});return {feeBps};
    }
    if(action==='rate.save'){
      admin(user);const hotelId=str(input.hotelId,'โรงแรม',100),room=str(input.room,'รูมไทป์',200),price=integer(input.price,'ราคา',1),stayDate=iso(input.stayDate,'วันพัก'),validUntil=iso(input.validUntil,'วันสิ้นสุดเรต'),source=str(input.source,'แหล่งอ้างอิง',2000);
      if(typeof input.breakfast!=='boolean'||typeof input.weekend!=='boolean'||typeof input.mandatoryComplete!=='boolean')fail('กรุณาระบุเงื่อนไขเรตครบถ้วน');
      const data={nights:integer(input.nights,'จำนวนคืน',1,60),guests:integer(input.guests,'จำนวนคน',1,20),breakfast:input.breakfast,weekend:input.weekend,blackouts:Array.isArray(input.blackouts)?input.blackouts.map((v:any)=>iso(v,'วันงดใช้')):[],mandatoryComplete:input.mandatoryComplete,children:str(input.children,'สิทธิ์เด็ก',2000),bookingNotice:str(input.bookingNotice,'เงื่อนไขจองล่วงหน้า',2000),transfer:str(input.transfer,'เงื่อนไขโอนสิทธิ์',2000)};
      const rateId=id('rate');await c.query('insert into direct_rates(id,hotel_id,room,price,stay_date,valid_until,source,data,created_by) values($1,$2,$3,$4,$5,$6,$7,$8,$9)',[rateId,hotelId,room,price,stayDate,validUntil,source,JSON.stringify(data),user.id]);await audit(c,user,action,rateId,'',{hotelId,room,price});return {rateId};
    }
    fail('ไม่พบคำสั่ง',404);
  });}catch(error:any){
    if(error.code==='23505')fail('ข้อมูลหรือรหัสวอยเชอร์นี้ถูกใช้แล้ว',409);
    if(error.code==='23503')fail('ไม่พบข้อมูลอ้างอิง',400);
    throw error;
  }
}
