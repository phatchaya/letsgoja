import {requireSession} from '../../../../../lib/auth';
import {query} from '../../../../../lib/db';
import {getEnv} from '../../../../../lib/env';
import {failure,json} from '../../../../../lib/http';
import {openSerial} from '../../../../../lib/voucher-serial';

export async function GET(_request:Request,{params}:{params:Promise<{orderId:string}>}){
  try{
    const {user}=await requireSession();
    const {orderId}=await params;
    const found=await query(`select u.id,u.private_serial,l.terms->>'expires' as lot_expires from orders o join voucher_units u on u.order_id=o.id
      left join order_lots l on l.order_id=o.id and l.offer_id=u.offer_id
      where o.id=$1 and o.buyer_id=$2 and o.paid_at is not null
      and o.status in ('sent','received','disputed') and o.snapshot->>'type' in ('digital','paper')
      and ($3::boolean or (o.payment_method='bank_transfer' and exists(select 1 from bank_transfer_proofs p where p.order_id=o.id and p.reviewed_at is not null and p.reviewed_by is not null)))
      and u.status='delivered' and u.reviewed_at is not null and u.document_key is not null
      order by u.id`,[orderId,user.id,getEnv().appEnv==='local']);
    if(!found.rowCount)return new Response(null,{status:404});
    return json({serials:found.rows.map((row,index)=>({slot:index+1,serial:row.private_serial?openSerial(row.private_serial,row.id):null,expires:row.lot_expires||null})).filter(item=>item.serial)});
  }catch(error){return failure(error);}
}
