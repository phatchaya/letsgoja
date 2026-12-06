import {authorizedMutation,body,failure,json} from '../../../../../lib/http';
import {startOpnTestPayment,verifyOpnTestPayment} from '../../../../../lib/marketplace';
import {query} from '../../../../../lib/db';

export async function POST(request:Request,context:{params:Promise<{orderId:string}>}){
  try{
    const session=await authorizedMutation(request);
    const {orderId}=await context.params;
    if(!/^LGJ-[a-f0-9-]{36}$/i.test(orderId))return json({error:'คำสั่งซื้อไม่ถูกต้อง'},400);
    const input=await body(request);
    if(input.action==='start')return json(await startOpnTestPayment(orderId,session.user));
    if(input.action==='check'){
      const owned=await query('select 1 from orders where id=$1 and buyer_id=$2',[orderId,session.user.id]);
      if(!owned.rowCount)return json({error:'ไม่พบคำสั่งซื้อ'},404);
      return json(await verifyOpnTestPayment(orderId));
    }
    return json({error:'คำสั่งไม่ถูกต้อง'},400);
  }catch(error){return failure(error);}
}
