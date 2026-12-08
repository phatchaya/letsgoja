import {query} from './db';
import {AppError} from './security';
import {openSerial,serialFingerprint} from './voucher-serial';

/** Admin-only inventory and delivery reads. Callers must authorize the admin session first. */
export const stockStatuses=['pending','available','reserved','sold','delivered','quarantined','expired','blocked','void'] as const;

function text(value:string|null,label:string,max:number){
  const raw=value??'',trimmed=raw.trim();
  if(trimmed.length>max||/[\x00-\x1f\x7f]/.test(raw))throw new AppError(label+'ไม่ถูกต้อง');
  return trimmed;
}
function serial(sealed:string|null,unitId:string){
  if(!sealed)return '';
  try{return openSerial(sealed,unitId);}catch{return '';}
}
const like=(q:string)=>'%'+q.replace(/[\\%_]/g,m=>'\\'+m)+'%';

export type StockFilter={no?:string|null;q?:string|null;status?:string|null;storeId?:string|null};

export async function adminVoucherStock(filter:StockFilter){
  const no=text(filter.no??null,'เลข No.',200),q=text(filter.q??null,'คำค้น',100),status=text(filter.status??null,'สถานะ',20),storeId=text(filter.storeId??null,'เอเจนซี่',100);
  if(status&&!(stockStatuses as readonly string[]).includes(status))throw new AppError('สถานะไม่ถูกต้อง');
  const fingerprint=no?serialFingerprint(no):null;
  const rows=await query(`select u.id,u.status,u.private_serial,u.reviewed_at,u.order_id,u.document_key is not null has_file,
      o.id offer_id,o.store_id,s.name store_name,o.room,o.type,o.price,o.private_cost,o.status offer_status,
      to_char(o.expires,'YYYY-MM-DD') expires,h.data->>'name' hotel,
      r.status order_status,b.name buyer_name,b.email buyer_email,
      (select max(d.created_at) from deliveries d where d.order_id=u.order_id) delivered_at
    from voucher_units u join offers o on o.id=u.offer_id join stores s on s.id=o.store_id left join hotels h on h.id=o.hotel_id
    left join orders r on r.id=u.order_id left join users b on b.id=r.buyer_id
    where ($1::text is null or u.private_serial_hash=$1)
      and (($2::text='' and u.status<>'void') or u.status=$2)
      and ($3::text='' or h.data->>'name' ilike $4 or o.room ilike $4 or o.id ilike $4
        or coalesce(u.order_id,'') ilike $4 or coalesce(b.email,'') ilike $4 or s.name ilike $4)
      and ($5::text='' or o.store_id=$5)
    order by s.name,h.data->>'name',o.room,o.expires,o.id,u.id limit 200`,[fingerprint,status,q,like(q),storeId]);
  const summary=await query(`select status,count(*)::int n from voucher_units where status<>'void' group by status order by status`);
  return {
    summary:Object.fromEntries(summary.rows.map(r=>[r.status,r.n])),
    items:rows.rows.map(r=>({id:r.id,number:serial(r.private_serial,r.id),status:r.status,hasFile:r.has_file,reviewed:Boolean(r.reviewed_at),
      offerId:r.offer_id,storeId:r.store_id,storeName:r.store_name??'',hotel:r.hotel??'',room:r.room,type:r.type,
      price:Number(r.price??0),cost:r.private_cost==null?null:Number(r.private_cost),offerStatus:r.offer_status,
      expires:r.expires,orderId:r.order_id,orderStatus:r.order_status,
      buyerName:r.buyer_name,buyerEmail:r.buyer_email,deliveredAt:r.delivered_at})),
  };
}

export async function adminDeliveryHistory(filter:StockFilter){
  const no=text(filter.no??null,'เลข No.',200),q=text(filter.q??null,'คำค้น',100);
  const fingerprint=no?serialFingerprint(no):null;
  // audit_logs and deliveries written in one transaction share now(), identifying the dispatching admin.
  const rows=await query(`select d.id,d.order_id,d.created_at,d.tracking,d.carrier,d.shipping_status,
      r.quantity,r.status order_status,r.snapshot->>'room' room,r.snapshot->>'type' type,h.data->>'name' hotel,
      b.name buyer_name,b.email buyer_email,a.reason audit_reason,actor.name actor_name,actor.email actor_email,
      (select coalesce(jsonb_agg(jsonb_build_object('id',u.id,'serial',u.private_serial) order by u.id),'[]')
        from voucher_units u where u.order_id=d.order_id and u.status in ('delivered','quarantined')) units
    from deliveries d join orders r on r.id=d.order_id left join offers o on o.id=r.offer_id
    left join hotels h on h.id=o.hotel_id left join users b on b.id=r.buyer_id
    left join lateral(select * from audit_logs a where a.action='order.send' and a.target_id=d.order_id
      and a.created_at=d.created_at order by a.id limit 1) a on true
    left join users actor on actor.id=a.actor_id
    where ($1::text is null or exists(select 1 from voucher_units u where u.order_id=d.order_id and u.private_serial_hash=$1))
      and ($2::text='' or d.order_id ilike $3 or coalesce(b.email,'') ilike $3 or coalesce(h.data->>'name','') ilike $3)
    order by d.created_at desc,d.id desc limit 200`,[fingerprint,q,like(q)]);
  return {items:rows.rows.map(r=>({id:r.id,orderId:r.order_id,createdAt:r.created_at,tracking:r.tracking,carrier:r.carrier,
    shippingStatus:r.shipping_status,quantity:r.quantity,orderStatus:r.order_status,room:r.room,type:r.type,hotel:r.hotel??'',
    buyerName:r.buyer_name,buyerEmail:r.buyer_email,resend:r.audit_reason==='resend',
    dispatchedBy:r.actor_name?`${r.actor_name} (${r.actor_email})`:null,
    numbers:(r.units as {id:string;serial:string|null}[]).map(u=>serial(u.serial,u.id)||u.id)}))};
}
