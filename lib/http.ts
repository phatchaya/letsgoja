import {NextResponse} from 'next/server';
import {checkOrigin,checkCsrf,AppError} from './security';
import {getEnv} from './env';
import {requireSession} from './auth';
export function json(body:unknown,status=200){return NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});}
export async function body(request:Request):Promise<Record<string,any>>{
 if(Number(request.headers.get('content-length')||0)>65536)throw new AppError('คำขอใหญ่เกินกำหนด',413);
 if(!request.headers.get('content-type')?.startsWith('application/json'))throw new AppError('ต้องส่งข้อมูล JSON',415);
 const text=await request.text();if(text.length>65536)throw new AppError('คำขอใหญ่เกินกำหนด',413);
 let value;try{value=JSON.parse(text);}catch{throw new AppError('ข้อมูล JSON ไม่ถูกต้อง');}
 if(!value||typeof value!=='object'||Array.isArray(value))throw new AppError('ข้อมูลไม่ถูกต้อง');return value;
}
export function sameOrigin(request:Request){checkOrigin(request.headers.get('origin'),getEnv().appUrl);}
export async function authorizedMutation(request:Request){sameOrigin(request);const session=await requireSession();checkCsrf(request.headers.get('x-csrf-token'),session.csrf);return session;}
export function failure(error:unknown){
 const e=error as {status?:number;code?:string;message?:string};
 if(e.status && e.status>=400 && e.status<500)return json({error:e.message},e.status);
 if(e.code==='23505')return json({error:'รายการซ้ำกับข้อมูลที่บันทึกแล้ว'},409);
 if(e.code==='23514'||e.code==='22P02')return json({error:'ข้อมูลไม่ถูกต้อง กรุณาตรวจสอบแล้วลองใหม่'},400);
 console.error('LetsGoJa request failed:',typeof e.code==='string'&&/^[A-Z0-9_]{1,40}$/.test(e.code)?e.code:'INTERNAL_ERROR');
 return json({error:'ระบบยังไม่พร้อม กรุณาตรวจว่ารัน Supabase และ migration ในเครื่องแล้ว'},503);
}
