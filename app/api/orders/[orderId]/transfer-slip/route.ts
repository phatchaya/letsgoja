import {randomUUID} from 'node:crypto';
import {requireSession} from '../../../../../lib/auth';
import {query,tx} from '../../../../../lib/db';
import {authorizedMutation,failure,json} from '../../../../../lib/http';
import {readShipmentProof} from '../../../../../lib/shipment-proof';
import {downloadVoucherDocument,storeVoucherDocument,voucherStorageDriver} from '../../../../../lib/voucher-document-storage';
import {AppError} from '../../../../../lib/security';
import {getEnv} from '../../../../../lib/env';

export async function PUT(request:Request,{params}:{params:Promise<{orderId:string}>}){
  try{
    const {user}=await authorizedMutation(request);
    const {orderId}=await params;
    if(!/^LGJ-[a-f0-9-]{36}$/i.test(orderId))throw new AppError('คำสั่งซื้อไม่ถูกต้อง',400);
    const file=await readShipmentProof(request);
    return json(await tx(async c=>{
      const o=(await c.query('select * from orders where id=$1 for update',[orderId])).rows[0];
      if(!o||o.buyer_id!==user.id)throw new AppError('ไม่พบคำสั่งซื้อ',404);
      if((o.payment_method!=='bank_transfer'&&getEnv().appEnv!=='production')||o.status!=='reserved'||new Date(o.expires_at).getTime()<=Date.now())throw new AppError('หมดเวลาแนบสลิปหรือคำสั่งซื้อไม่พร้อม',409);
      const key='transfer-slips/'+orderId+'/'+randomUUID();
      const driver=voucherStorageDriver();
      await storeVoucherDocument(driver,key,file.bytes,file.contentType);
      await c.query('insert into bank_transfer_proofs(order_id,slip_key,slip_driver) values($1,$2,$3)',[orderId,key,driver]);
      await c.query("update orders set payment_method='bank_transfer',status='payment_review' where id=$1",[orderId]);
      await c.query("insert into notifications(id,user_id,order_id,kind,message) select gen_random_uuid()::text,id,$1,'transfer-slip','มีสลิปโอนเงินรอตรวจ: '||$1 from users where role='admin'",[orderId]);
      return {saved:true,status:'payment_review'};
    }));
  }catch(error){return failure(error);}
}

export async function GET(request:Request,{params}:{params:Promise<{orderId:string}>}){
  try{
    const {user}=await requireSession();
    const {orderId}=await params;
    const inline=new URL(request.url).searchParams.get('inline')==='1';
    const row=(await query(`select p.slip_key,p.slip_driver from bank_transfer_proofs p join orders o on o.id=p.order_id
      where p.order_id=$1 and (o.buyer_id=$2 or $3::boolean)`,[orderId,user.id,user.role==='admin'])).rows[0];
    if(!row)return new Response(null,{status:404});
    return downloadVoucherDocument(row.slip_driver,row.slip_key,1,inline);
  }catch(error){return failure(error);}
}
