import { createHash } from 'node:crypto';
import { getEnv } from './env';
import { photoBucket } from './review-photo-storage';
import { AppError } from './security';
import type { VoucherStorageDriver } from './voucher-files';

const bucket = 'seller-voucher-documents';

export function voucherStorageDriver(): VoucherStorageDriver {
  if (process.env.VOUCHER_DOCUMENT_STORAGE === 'supabase') return 'supabase';
  return 'r2';
}

async function storageRequest(path: string, init: RequestInit = {}) {
  const secret = process.env.SUPABASE_STORAGE_SERVER_KEY;
  if (!secret) throw new AppError('ยังไม่ได้ตั้งค่าที่เก็บไฟล์วอยเชอร์', 503);
  const headers = new Headers(init.headers);
  headers.set('apikey', secret);
  if (secret.startsWith('eyJ')) headers.set('Authorization', 'Bearer ' + secret);
  return fetch(getEnv().supabaseUrl + '/storage/v1/object/' + path, {
    ...init, headers, cache: 'no-store', redirect: 'error',
  });
}

const objectPath = (key: string) => bucket + '/' + key.split('/').map(encodeURIComponent).join('/');
const etag = (value: string | null) => (value ?? '').replace(/^"|"$/g,'');

export async function storeVoucherDocument(driver: VoucherStorageDriver, key: string, bytes: Uint8Array<ArrayBuffer>, contentType: string) {
  const expected = () => createHash('md5').update(bytes).digest('hex');
  if (driver === 'r2') {
    const storage = photoBucket();
    const stored = await storage.put(key, bytes.buffer, {
      httpMetadata: { contentType }, onlyIf: new Headers({ 'If-None-Match': '*' }),
    });
    if (stored || (await storage.head(key))?.etag === expected()) return;
  } else {
    const stored = await storageRequest(objectPath(key), {
      method:'POST', body:bytes, headers:{'content-type':contentType,'x-upsert':'false'},
    });
    if (stored.ok) return;
    if (stored.status !== 409) {
      const problem = await stored.json().catch(()=>null) as {statusCode?:string|number;code?:string}|null;
      if (String(problem?.statusCode)!=='409' && problem?.code!=='Duplicate') {
        throw new AppError('อัปโหลดไฟล์วอยเชอร์ไม่สำเร็จ กรุณาตรวจการตั้งค่าที่เก็บไฟล์', 503);
      }
    }
    const previous = await storageRequest('authenticated/' + objectPath(key), {method:'HEAD'});
    if (previous.ok && etag(previous.headers.get('etag')) === expected()) return;
  }
  throw new AppError('ช่องนี้มีไฟล์อยู่แล้ว กรุณาเลือกชุดไฟล์ใหม่', 409);
}

export async function listVoucherDocuments(driver: VoucherStorageDriver, prefix: string, quantity: number) {
  if (driver === 'r2') {
    const objects: {key:string;etag:string}[] = [];
    let cursor: string | undefined;
    do {
      const page = await photoBucket().list({prefix,cursor,limit:1000});
      objects.push(...page.objects);
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor && objects.length<=quantity);
    return objects;
  }
  const response = await storageRequest('list/' + bucket, {
    method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({prefix:prefix.slice(0,-1),limit:quantity+1}),
  });
  if (!response.ok) throw new AppError('ตรวจสอบไฟล์วอยเชอร์ไม่สำเร็จ',503);
  const entries = await response.json() as {name:string;metadata?:{eTag?:string}}[];
  return entries.map(file=>({key:prefix+file.name,etag:etag(file.metadata?.eTag??null)}));
}

export async function downloadVoucherDocument(driver: VoucherStorageDriver, key: string, index: number, inline = false) {
  let file: {body:ReadableStream<Uint8Array>;contentType?:string} | null;
  if (driver === 'r2') {
    const object = await photoBucket().get(key);
    file = object && {body:object.body,contentType:object.httpMetadata?.contentType};
  } else {
    const response = await storageRequest('authenticated/' + objectPath(key));
    if (!response.ok && ![400,404].includes(response.status)) throw new AppError('เปิดไฟล์วอยเชอร์ไม่สำเร็จ',503);
    file = response.ok && response.body ? {body:response.body,contentType:response.headers.get('content-type')??undefined} : null;
  }
  if (!file) return new Response(null,{status:404});
  const extensions:Record<string,string> = {'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
  const safeInlineType = inline && file.contentType && extensions[file.contentType] ? file.contentType : null;
  const ext = extensions[file.contentType??''] ?? 'bin';
  return new Response(file.body,{headers:{
    'Content-Type': safeInlineType ?? 'application/octet-stream',
    'Content-Disposition': `${safeInlineType ? 'inline' : 'attachment'}; filename="voucher-${index}.${ext}"`,
    'Cache-Control':'private, no-store',
    'X-Content-Type-Options':'nosniff',
    ...(safeInlineType ? { 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'self'" } : {}),
  }});
}
