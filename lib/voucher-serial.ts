import {createCipheriv,createDecipheriv,createHash,createHmac,randomBytes} from 'node:crypto';
import {AppError} from './security';

function key(){
  const value=process.env.VOUCHER_SERIAL_ENCRYPTION_KEY||'';
  if(value.length<32)throw new AppError('ยังไม่ได้ตั้งค่ากุญแจเข้ารหัสวอยเชอร์',503);
  return createHash('sha256').update('letsgoja:voucher-serial:v1').update(value).digest();
}

export function normalizeSerial(value:unknown){
  if(typeof value!=='string'||value.length>200||/[\x00-\x1f\x7f]/.test(value))throw new AppError('รหัสวอยเชอร์ไม่ถูกต้อง');
  return value.trim();
}

export function requiredVoucherSerials(values:unknown,quantity:number){
  if(!Array.isArray(values)||values.length!==quantity)throw new AppError('กรุณาระบุเลข No. วอยเชอร์ให้ครบทุกใบ');
  const serials=values.map(normalizeSerial);
  if(serials.some(serial=>!serial))throw new AppError('กรุณาระบุเลข No. วอยเชอร์ให้ครบทุกใบ');
  if(new Set(serials.map(serial=>serial.toUpperCase())).size!==quantity)throw new AppError('เลข No. วอยเชอร์ซ้ำกัน');
  return serials;
}

export function serialFingerprint(serial:string){
  return createHmac('sha256',key()).update('fingerprint:').update(normalizeSerial(serial)).digest('hex');
}

export function sealSerial(serial:string,unitId:string){
  const secret=key(),iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',secret,iv);
  cipher.setAAD(Buffer.from(unitId));
  const body=Buffer.concat([cipher.update(serial,'utf8'),cipher.final()]);
  const fingerprint=serialFingerprint(serial);
  return {sealed:['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),body.toString('base64url')].join('.'),fingerprint};
}

export function openSerial(sealed:string,unitId:string){
  const parts=sealed.split('.');
  if(parts.length!==4||parts[0]!=='v1')throw new AppError('ข้อมูลรหัสวอยเชอร์ไม่ถูกต้อง',503);
  try{
    const decipher=createDecipheriv('aes-256-gcm',key(),Buffer.from(parts[1],'base64url'));
    decipher.setAAD(Buffer.from(unitId));decipher.setAuthTag(Buffer.from(parts[2],'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(parts[3],'base64url')),decipher.final()]).toString('utf8');
  }catch{throw new AppError('เปิดรหัสวอยเชอร์ไม่สำเร็จ',503);}
}
