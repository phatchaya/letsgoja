import {randomUUID} from 'node:crypto';
import {requireSession} from '../../../../../lib/auth';
import {query,tx} from '../../../../../lib/db';
import {authorizedMutation,failure,json} from '../../../../../lib/http';
import {readShipmentProof} from '../../../../../lib/shipment-proof';
import {downloadVoucherDocument,storeVoucherDocument,voucherStorageDriver} from '../../../../../lib/voucher-document-storage';
import {AppError} from '../../../../../lib/security';

export async function PUT(request:Request,{params}:{params:Promise<{orderId:string}>}){
  try{
    const {user}=await authorizedMutation(request);
    const {orderId}=await params;
    if(!/^LGJ-[a-f0-9-]{36}$/i.test(orderId))return json({error:'คำสั่งซื้อไม่ถูกต้อง'},400);
    const file=await readShipmentProof(request);
    return json(await tx(async c=>{
      const row=(await c.query(`select o.status,o.snapshot->>'type' type,s.owner_id,d.id delivery_id,d.proof_image_key
        from orders o join stores s on s.id=o.store_id
        left join lateral(select * from deliveries where order_id=o.id order by created_at desc,id desc limit 1)d on true
        where o.id=$1 for update of o`,[orderId])).rows[0];
      if(!row||row.owner_id!==user.id)throw new AppError('ไม่พบคำสั่งซื้อ',404);
      if(row.type!=='paper'||row.status!=='sent'||!row.delivery_id)throw new AppError('ออเดอร์ยังไม่พร้อมแนบหลักฐาน',409);
      if(row.proof_image_key)throw new AppError('ออเดอร์นี้มีรูปหลักฐานแล้ว',409);
      const key='shipment-proofs/'+orderId+'/'+randomUUID();
      const driver=voucherStorageDriver();
      await storeVoucherDocument(driver,key,file.bytes,file.contentType);
      await c.query('update deliveries set proof_image_key=$2,proof_image_driver=$3 where id=$1 and proof_image_key is null',[row.delivery_id,key,driver]);
      return {saved:true};
    }));
  }catch(error){return failure(error);}
}

export async function GET(request:Request,{params}:{params:Promise<{orderId:string}>}){
  try{
    const {user}=await requireSession();
    const {orderId}=await params;
    const inline=new URL(request.url).searchParams.get('inline')==='1';
    const row=(await query(`select d.proof_image_key,d.proof_image_driver from orders o
      join stores s on s.id=o.store_id join deliveries d on d.order_id=o.id
      where o.id=$1 and (o.buyer_id=$2 or s.owner_id=$2 or $3::boolean)
      and o.status in ('sent','received','disputed') and d.proof_image_key is not null
      order by d.created_at desc,d.id desc limit 1`,[orderId,user.id,user.role==='admin'])).rows[0];
    if(!row)return new Response(null,{status:404});
    return downloadVoucherDocument(row.proof_image_driver,row.proof_image_key,1,inline);
  }catch(error){return failure(error);}
}
