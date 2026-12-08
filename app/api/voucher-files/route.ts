import { randomUUID } from 'node:crypto';
import { query } from '../../../lib/db';
import { getEnv } from '../../../lib/env';
import { authorizedMutation, body, failure, json } from '../../../lib/http';
import { AppError } from '../../../lib/security';
import { validateReviewPhoto } from '../../../lib/review-photo';
import { storeVoucherDocument, voucherStorageDriver } from '../../../lib/voucher-document-storage';
import { createVoucherBatch, readVoucherBatch, voucherPrefix, voucherSlot } from '../../../lib/voucher-files';
import { voucherFileLimitMB } from '../../../lib/voucher-file-format';

export async function POST(request: Request) {
  try {
    const { user } = await authorizedMutation(request);
    const input = await body(request);
    if (input.offerId !== undefined && (typeof input.offerId !== 'string' || !input.offerId || input.offerId.length > 100)) {
      throw new AppError('ประกาศไม่ถูกต้อง');
    }
    const store = await query(
      `select s.id from stores s where s.owner_id=$1 and s.type='agency' and s.status='approved'
       and ($2::text is null or exists(select 1 from offers o where o.store_id=s.id and o.id=$2))`,
      [user.id, input.offerId ?? null],
    );
    if (!store.rowCount) throw new AppError('ไม่มีสิทธิ์อัปโหลดไฟล์สำหรับประกาศนี้', 403);
    const offerId = typeof input.offerId === 'string' ? input.offerId : 'offer-' + randomUUID();
    return json({ offerId, token: createVoucherBatch(user.id, offerId, input.quantity, getEnv().sessionSecret, voucherStorageDriver()) });
  } catch (error) { return failure(error); }
}

async function readFile(request: Request) {
  const contentType = request.headers.get('content-type') || '';
  const limitMB = voucherFileLimitMB(contentType);
  if (limitMB === undefined) throw new AppError('กรุณาแนบไฟล์ PDF, JPG, PNG หรือ WebP ที่ถูกต้อง');
  const maxVoucherFileBytes = limitMB * 1024 * 1024;
  const tooLarge = new AppError(`ไฟล์วอยเชอร์ต้องมีขนาดไม่เกิน ${limitMB} MB`, 413);
  if (Number(request.headers.get('content-length')) > maxVoucherFileBytes) throw tooLarge;
  if (!request.body) throw new AppError('กรุณาแนบไฟล์วอยเชอร์');
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxVoucherFileBytes) {
      await reader.cancel();
      throw tooLarge;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  if (contentType === 'application/pdf' && Buffer.from(bytes.subarray(0, 5)).toString() === '%PDF-') {
    return { bytes, contentType };
  }
  try { validateReviewPhoto(contentType, bytes, limitMB); }
  catch { throw new AppError('กรุณาแนบไฟล์ PDF, JPG, PNG หรือ WebP ที่ถูกต้อง'); }
  return { bytes, contentType };
}

export async function PUT(request: Request) {
  try {
    const { user } = await authorizedMutation(request);
    const batch = readVoucherBatch(request.headers.get('x-voucher-batch'), user.id, getEnv().sessionSecret);
    const slot = voucherSlot(new URL(request.url).searchParams.get('slot') ?? '', batch.quantity);
    const store = await query("select 1 from stores where owner_id=$1 and type='agency' and status='approved'", [user.id]);
    if (!store.rowCount) throw new AppError('ไม่มีสิทธิ์อัปโหลดไฟล์สำหรับประกาศนี้', 403);
    const { bytes, contentType } = await readFile(request);
    const key = voucherPrefix(batch.id) + slot;
    await storeVoucherDocument(batch.driver??'r2',key,bytes,contentType);
    return json({ slot });
  } catch (error) { return failure(error); }
}
