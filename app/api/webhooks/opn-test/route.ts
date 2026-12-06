import {body,failure,json} from '../../../../lib/http';
import {query} from '../../../../lib/db';
import {retrieveTestEvent} from '../../../../lib/opn-promptpay';
import {verifyOpnTestPayment} from '../../../../lib/marketplace';
import {getEnv} from '../../../../lib/env';

export async function POST(request:Request){
  try{
    if(getEnv().paymentsMode!=='opn_test')return json({error:'Webhook ทดสอบปิดอยู่'},404);
    const payload=await body(request);
    if(typeof payload.id!=='string'||!/^evnt_test_[a-z0-9]+$/.test(payload.id))return json({error:'เหตุการณ์ไม่ถูกต้อง'},400);
    const event=await retrieveTestEvent(payload.id);
    if(event.object!=='event'||event.id!==payload.id||event.livemode!==false||event.key!=='charge.complete'||typeof event.data?.id!=='string')return json({accepted:false});
    const matched=await query('select order_id from opn_test_charges where charge_id=$1',[event.data.id]);
    if(!matched.rowCount)return json({accepted:false});
    const result=await verifyOpnTestPayment(matched.rows[0].order_id,event.data.id);
    return json({accepted:true,status:result.status});
  }catch(error){return failure(error);}
}
