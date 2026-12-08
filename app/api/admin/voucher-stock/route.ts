import {requireSession} from '../../../../lib/auth';
import {adminDeliveryHistory,adminVoucherStock} from '../../../../lib/admin-stock';
import {failure,json} from '../../../../lib/http';

export const dynamic='force-dynamic';
export async function GET(request:Request){
  try{
    const {user}=await requireSession();
    if(user.role!=='admin')return json({error:'เฉพาะผู้ดูแลระบบ'},403);
    const params=new URL(request.url).searchParams;
    const filter={no:params.get('no'),q:params.get('q'),status:params.get('status'),storeId:params.get('storeId')};
    return json(params.get('view')==='deliveries'?await adminDeliveryHistory(filter):await adminVoucherStock(filter));
  }catch(error){return failure(error);}
}
