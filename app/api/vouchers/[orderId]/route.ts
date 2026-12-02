import {requireSession} from '../../../../lib/auth';
import {snapshot} from '../../../../lib/marketplace';
import {failure,json} from '../../../../lib/http';
export const dynamic='force-dynamic';
export async function GET(_request:Request,context:{params:Promise<{orderId:string}>}){try{
 const s=await requireSession(),{orderId}=await context.params;
 const state=await snapshot(s.user);const order=state.orders.find((o:{id:string})=>o.id===orderId);
 if(!order||order.buyerId!==s.user.id)return json({error:'ไม่มีสิทธิ์เปิดบัตรนี้'},403);
 if(!['sent','received','disputed'].includes(order.status))return json({error:'ร้านยังไม่ได้ส่งบัตร'},409);
 return json({orderId,vouchers:order.delivery?.codes||[],tracking:order.delivery?.tracking,carrier:order.delivery?.carrier,simulated:true});
}catch(e){return failure(e);}}
