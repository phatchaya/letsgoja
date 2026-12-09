import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {cookies} from 'next/headers';
import {query,tx} from './db';
import {AppError,hashPassword,verifyPassword} from './security';
import {getEnv} from './env';
import type {User} from './types';

export const sessionCookie='letsgoja_session';
export const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
const columns='u.id,u.email,u.name,u.role,u.phone,u.address,u.avatar,u.created_at';
export type Session={user:User;csrf:string;hash:string};
export async function getSession():Promise<Session|null>{
 const token=(await cookies()).get(sessionCookie)?.value;
 if(!token||!/^[a-f0-9]{64}$/.test(token))return null;
 const hash=digest(token);
 const result=await query(`SELECT ${columns}, s.created_at AS last_login_at, EXISTS(SELECT 1 FROM line_identities li WHERE li.user_id=u.id) AS line_linked, s.csrf FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now()`,[hash]);
 const row=result.rows[0];if(!row)return null;
 const {csrf,...user}=row;return {user,csrf,hash};
}
export async function requireSession(){const s=await getSession();if(!s)throw new AppError('กรุณาเข้าสู่ระบบ',401);return s;}
export async function createSession(userId:string){
 const token=randomBytes(32).toString('hex'),csrf=randomBytes(32).toString('hex');
 const jar=await cookies();const old=jar.get(sessionCookie)?.value;
 await tx(async client=>{
  if(old)await client.query('DELETE FROM sessions WHERE token_hash=$1',[digest(old)]);
  await client.query('INSERT INTO sessions(token_hash,user_id,csrf,expires_at) VALUES($1,$2,$3,now()+interval \'7 days\')',[digest(token),userId,csrf]);
 });
 const env=getEnv();jar.set(sessionCookie,token,{httpOnly:true,secure:env.appEnv!=='local',sameSite:'lax',path:'/',maxAge:604800});
 return csrf;
}
export async function destroySession(){
 const jar=await cookies(),token=jar.get(sessionCookie)?.value;
 if(token)await query('DELETE FROM sessions WHERE token_hash=$1',[digest(token)]);
 jar.delete(sessionCookie);
}
function emailValue(value:unknown){if(typeof value!=='string'||value.length>254||!/^\S+@\S+\.\S+$/.test(value))throw new AppError('กรุณากรอกอีเมลให้ถูกต้อง');return value.trim().toLowerCase();}
function passwordValue(value:unknown){if(typeof value!=='string'||value.length<10||value.length>128)throw new AppError('รหัสผ่านต้องมี 10–128 ตัวอักษร');return value;}
export async function login(email:unknown,password:unknown,loginMode:unknown){
 if(loginMode!=='buyer'&&loginMode!=='partner')throw new AppError('กรุณาเลือกประเภทการเข้าสู่ระบบ');
 const normalized=emailValue(email);if(typeof password!=='string'||password.length>128)throw new AppError('อีเมลหรือรหัสผ่านไม่ถูกต้อง',401);
 const key=digest(`login:${normalized}`);
 const attempt=await query(`INSERT INTO auth_attempts(key,attempts,reset_at) VALUES($1,1,now()+interval '15 minutes') ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN auth_attempts.reset_at<now() THEN 1 ELSE auth_attempts.attempts+1 END,reset_at=CASE WHEN auth_attempts.reset_at<now() THEN now()+interval '15 minutes' ELSE auth_attempts.reset_at END RETURNING attempts`,[key]);
 if(attempt.rows[0].attempts>15)throw new AppError('ลองเข้าสู่ระบบหลายครั้ง กรุณารอ 15 นาที',429);
 const result=await query('SELECT id,password_hash,role FROM users WHERE email=$1',[normalized]);
 const row=result.rows[0];
 // Use the same password derivation on unknown email to avoid a fast identity probe.
 const encoded=row?.password_hash||'000000000000000000000000000000000000000000000000:00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000';
 const valid=await verifyPassword(password,encoded);
 if(!row||!valid)throw new AppError('อีเมลหรือรหัสผ่านไม่ถูกต้อง',401);
 if(row.role==='seller'){
  if(loginMode!=='partner')throw new AppError('บัญชีนี้เป็นพาร์ตเนอร์ กรุณาเลือก “พาร์ตเนอร์” เพื่อเข้าสู่ระบบ',403);
  const agency=await query("SELECT 1 FROM stores WHERE owner_id=$1 AND type='agency' AND status='approved' LIMIT 1",[row.id]);
  if(!agency.rowCount)throw new AppError('บัญชีพาร์ตเนอร์นี้ยังไม่ได้รับอนุมัติ',403);
 }else if(row.role!=='admin'&&loginMode==='partner')throw new AppError('บัญชีนี้ไม่ใช่พาร์ตเนอร์ กรุณาเลือก “ผู้ซื้อ” เพื่อเข้าสู่ระบบ',403);
 await query('DELETE FROM auth_attempts WHERE key=$1',[key]);await createSession(row.id);return (await getSession())!;
}
export async function register(input:Record<string,unknown>){
 const email=emailValue(input.email),password=passwordValue(input.password);
 const name=typeof input.name==='string'?input.name.trim():'';
 if(!name||name.length>120)throw new AppError('กรุณาระบุชื่อไม่เกิน 120 ตัวอักษร');
 const id=randomUUID(),hash=await hashPassword(password);
 try{await query("INSERT INTO users(id,email,password_hash,name,role,phone,address) VALUES($1,$2,$3,$4,'buyer','','')",[id,email,hash,name]);}
 catch(e){if((e as {code?:string}).code==='23505')throw new AppError('อีเมลนี้มีบัญชีแล้ว',409);throw e;}
 await createSession(id);return (await getSession())!;
}
export async function updateProfile(user:User,input:Record<string,unknown>){
 const values=['name','phone','address','avatar'].map(key=>typeof input[key]==='string'?(input[key] as string).trim():(user as unknown as Record<string,string>)[key]||'');
 if(!values[0]||values[0].length>120||values[1].length>60||values[2].length>2000||values[3].length>10)throw new AppError('ข้อมูลโปรไฟล์ยาวเกินกำหนด (รูปใช้ตัวอักษรย่อได้ 10 ตัวอักษร)');
 await query('UPDATE users SET name=$1,phone=$2,address=$3,avatar=$4 WHERE id=$5',[...values,user.id]);
 return (await getSession())!;
}
