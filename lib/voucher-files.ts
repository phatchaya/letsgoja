import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { AppError } from './security';

const batchLifetimeMs = 8 * 60 * 60 * 1000;

export type VoucherStorageDriver = 'r2' | 'supabase';

type VoucherBatch = { id: string; offerId: string; sellerId: string; quantity: number; expiresAt: number; driver?: VoucherStorageDriver };

export function isVoucherQuantity(quantity: unknown): quantity is number {
  return typeof quantity === 'number' && Number.isInteger(quantity) && quantity >= 1 && quantity <= 1000;
}

function signature(payload: string, secret: string) {
  return createHmac('sha256', secret).update('voucher-batch:' + payload).digest();
}

export function createVoucherBatch(sellerId: string, offerId: string, quantity: number, secret: string, driver: VoucherStorageDriver = 'r2') {
  if (!isVoucherQuantity(quantity)) throw new AppError('จำนวนวอยเชอร์ไม่ถูกต้อง');
  const batch: VoucherBatch = { id: randomUUID(), sellerId, offerId, quantity, driver, expiresAt: Date.now() + batchLifetimeMs };
  const payload = Buffer.from(JSON.stringify(batch)).toString('base64url');
  return payload + '.' + signature(payload, secret).toString('base64url');
}

export function readVoucherBatch(token: unknown, sellerId: string, secret: string, now = Date.now()): VoucherBatch {
  const error = new AppError('ชุดอัปโหลดไม่ถูกต้องหรือหมดอายุ กรุณาเลือกไฟล์ใหม่');
  if (typeof token !== 'string' || token.length > 1024 || !/^[\w-]+\.[\w-]{43}$/.test(token)) throw error;
  const [payload, signed] = token.split('.');
  const actual = Buffer.from(signed, 'base64url');
  const expected = signature(payload, secret);
  if (actual.length !== expected.length || signed !== expected.toString('base64url') || !timingSafeEqual(actual, expected)) throw error;
  const batch = JSON.parse(Buffer.from(payload, 'base64url').toString()) as VoucherBatch;
  if (batch.sellerId !== sellerId || batch.expiresAt <= now) throw error;
  return batch;
}

export function voucherSlot(value: string, quantity: number) {
  const slot = Number(value);
  if (!/^[1-9][0-9]{0,3}$/.test(value) || slot > quantity) {
    throw new AppError('จำนวนไฟล์วอยเชอร์เกินจำนวนใบที่แจ้งไว้');
  }
  return slot;
}

export function voucherPrefix(batchId: string) {
  return 'voucher-files/' + batchId + '/';
}

export function verifyVoucherObjects(objects: { key: string; etag: string }[], prefix: string, quantity: number) {
  const keys = new Set(objects.map(object => object.key));
  if (objects.length !== quantity || Array.from({ length: quantity }, (_, i) => prefix + (i + 1)).some(key => !keys.has(key))) {
    throw new AppError(`กรุณาแนบไฟล์วอยเชอร์ให้ครบ ${quantity} ไฟล์ ตามจำนวนใบที่แจ้งไว้`);
  }
  if (objects.some(object=>!object.etag) || new Set(objects.map(object => object.etag)).size !== quantity) {
    throw new AppError('ไฟล์วอยเชอร์ซ้ำกัน กรุณาแนบไฟล์แยกใบละหนึ่งไฟล์');
  }
}
