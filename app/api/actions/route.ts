import {mutate} from '../../../lib/marketplace';
import {authorizedMutation,body,failure,json} from '../../../lib/http';
export async function POST(request:Request){try{
 const session=await authorizedMutation(request),input=await body(request);
 if(typeof input.action!=='string')return json({error:'ไม่พบคำสั่ง'},400);
 return json({result:await mutate(input.action,input,session.user)});
}catch(e){return failure(e);}}
