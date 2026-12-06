import {getSession} from '../../../lib/auth';
import {snapshot} from '../../../lib/marketplace';
import {getEnv} from '../../../lib/env';
import {failure,json} from '../../../lib/http';
export const dynamic='force-dynamic';
export async function GET(){try{
 const env=getEnv(),session=await getSession();
 const state=await snapshot(session?.user);
 return json({...state,me:session?.user||null,csrf:session?.csrf||null,config:{appEnv:env.appEnv,appUrl:env.appUrl,paymentsMode:env.paymentsMode,lineMode:env.lineMode,lineLiffId:process.env.LINE_LIFF_ID||'',addFriendUrl:process.env.LINE_OA_ADD_FRIEND_URL||''}});
}catch(e){return failure(e);}}
