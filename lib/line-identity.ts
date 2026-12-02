import {createHmac,timingSafeEqual} from 'node:crypto';
import {AppError} from './security.ts';
type Options={appEnv:string;lineMode:string;secret:string;channel:string;provider?:string};
function allowMock(o:Options){if(o.lineMode!=='mock'||o.appEnv!=='local')throw new AppError('LINE จำลองใช้ได้เฉพาะ local เท่านั้น',403);}
const signature=(payload:string,key:string)=>createHmac('sha256',key).update(payload).digest('base64url');
export function issueMockToken(subject:string,o:Options,ttl=300){
 allowMock(o);if(!/^[a-zA-Z0-9_-]{1,100}$/.test(subject))throw new AppError('รหัส LINE จำลองไม่ถูกต้อง');
 const payload=Buffer.from(JSON.stringify({sub:subject,aud:o.channel,exp:Math.floor(Date.now()/1000)+ttl})).toString('base64url');
 return payload+'.'+signature(payload,o.secret);
}
export async function verifyLineToken(token:string,o:Options,request:typeof fetch=fetch):Promise<{provider:string;subject:string}>{
 if(!token||token.length>12000)throw new AppError('ไม่ได้รับสิทธิ์ LINE กรุณาเข้าสู่ระบบด้วยบัญชีเว็บ',401);
 if(o.lineMode==='mock'){
  allowMock(o);const [payload,sig,...extra]=token.split('.');const expected=signature(payload||'',o.secret);
  if(extra.length||!sig||!/^[A-Za-z0-9_-]{43}$/.test(sig)||!timingSafeEqual(Buffer.from(sig),Buffer.from(expected)))throw new AppError('LINE token ไม่ถูกต้อง',401);
  let data;try{data=JSON.parse(Buffer.from(payload,'base64url').toString());}catch{throw new AppError('LINE token ไม่ถูกต้อง',401);}
  if(data.aud!==o.channel||!data.sub||!Number.isFinite(data.exp)||data.exp<=Date.now()/1000)throw new AppError('LINE token หมดอายุหรือ channel ไม่ตรงกัน',401);
  return {provider:'letsgoja-local-mock',subject:data.sub};
 }
 if(o.lineMode!=='real'||!o.channel||!o.provider)throw new AppError('LINE จริงรอตั้งค่า ใช้บัญชีเว็บได้ตามปกติ',503);
 const result=await request('https://api.line.me/oauth2/v2.1/verify',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({id_token:token,client_id:o.channel}),signal:AbortSignal.timeout(10000)});
 if(!result.ok)throw new AppError('LINE ปฏิเสธ token กรุณาเข้าสู่ระบบใหม่',401);
 const verified=await result.json();
 if(verified.aud!==o.channel||verified.iss!=='https://access.line.me'||!verified.sub||!Number.isFinite(verified.exp)||verified.exp<=Date.now()/1000)throw new AppError('LINE token หมดอายุหรือ channel ไม่ตรงกัน',401);
 return {provider:o.provider,subject:verified.sub};
}
