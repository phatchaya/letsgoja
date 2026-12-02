import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
const derive = promisify(scrypt);
export class AppError extends Error { status:number; constructor(message:string,status=400){super(message);this.status=status;} }
export async function hashPassword(password:string) {
 const salt=randomBytes(24).toString('hex');
 const hash=await derive(password,salt,64) as Buffer;
 return `${salt}:${hash.toString('hex')}`;
}
export async function verifyPassword(password:string,encoded:string) {
 const [salt,value]=encoded.split(':');
 if(!salt || !value || !/^[a-f0-9]{128}$/.test(value)) return false;
 const hash=await derive(password,salt,64) as Buffer;
 return timingSafeEqual(hash,Buffer.from(value,'hex'));
}
export function safeReturnTo(value:unknown):string {
 if(typeof value!=='string'||!value.startsWith('/')||value.startsWith('//')) return '/hotels';
 try {const decoded=decodeURIComponent(value); if(decoded.startsWith('//')||/[\\\r\n]/.test(decoded))return '/hotels';} catch {return '/hotels';}
 return value;
}
export function checkOrigin(origin:string|null,appUrl:string) {
 if(origin!==new URL(appUrl).origin) throw new AppError('คำขอต้องมาจากหน้าเว็บของ environment นี้',403);
}
export function checkCsrf(actual:string|null,expected:string) {
 const actualBytes=Buffer.from(actual||''),expectedBytes=Buffer.from(expected);
 if(!actual||actualBytes.length!==expectedBytes.length||!timingSafeEqual(actualBytes,expectedBytes)) throw new AppError('คำขอหมดอายุ กรุณารีเฟรชหน้าเว็บแล้วลองใหม่',403);
}
