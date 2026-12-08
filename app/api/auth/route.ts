import {login,register,destroySession,updateProfile} from '../../../lib/auth';
import {authorizedMutation,body,failure,json,sameOrigin} from '../../../lib/http';
export async function POST(request:Request){try{
 sameOrigin(request);const input=await body(request);
 if(input.action==='login'){const s=await login(input.email,input.password,input.loginMode);return json({me:s.user,csrf:s.csrf});}
 if(input.action==='register'){const s=await register(input);return json({me:s.user,csrf:s.csrf});}
 const s=await authorizedMutation(request);
 if(input.action==='logout'){await destroySession();return json({me:null});}
 if(input.action==='profile'){const next=await updateProfile(s.user,input);return json({me:next.user,csrf:next.csrf});}
 return json({error:'ไม่พบคำสั่ง'},400);
}catch(e){return failure(e);}}
