import {createHash,timingSafeEqual} from 'node:crypto';
import {getEnv} from '../../../../lib/env';
import {failure,json} from '../../../../lib/http';
import {queueSellerNotices} from '../../../../lib/seller-notifications';

export async function POST(request:Request){
  try{
    const expected=getEnv().sessionSecret,provided=request.headers.get('x-internal-token')||'';
    const a=createHash('sha256').update(expected).digest(),b=createHash('sha256').update(provided).digest();
    if(!provided||!timingSafeEqual(a,b))return json({error:'ไม่อนุญาต'},403);
    return json(await queueSellerNotices());
  }catch(error){return failure(error);}
}
