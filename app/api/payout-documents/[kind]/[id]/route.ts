import { randomUUID } from 'node:crypto';
import { requireSession } from '../../../../../lib/auth';
import { query } from '../../../../../lib/db';
import { authorizedMutation, failure, json } from '../../../../../lib/http';
import { verifyPayoutDocumentSignature } from '../../../../../lib/payout-crypto';
import { validateReviewPhoto } from '../../../../../lib/review-photo';
import { AppError } from '../../../../../lib/security';
import { downloadVoucherDocument, storeVoucherDocument, voucherStorageDriver } from '../../../../../lib/voucher-document-storage';
import { voucherFileLimitMB } from '../../../../../lib/voucher-file-format';

async function readUploadDocument(request: Request) {
  const contentType = (request.headers.get('content-type') || '').split(';')[0].trim();
  const limitMB = voucherFileLimitMB(contentType);
  if (limitMB === undefined) {
    throw new AppError('กรุณาแนบไฟล์ PDF, JPG, PNG หรือ WebP ที่ถูกต้อง', 415);
  }
  const maxBytes = limitMB * 1024 * 1024;
  if (Number(request.headers.get('content-length') || 0) > maxBytes) {
    throw new AppError(`ไฟล์ต้องมีขนาดไม่เกิน ${limitMB} MB`, 413);
  }
  if (!request.body) throw new AppError('กรุณาแนบไฟล์เอกสาร');
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new AppError(`ไฟล์ต้องมีขนาดไม่เกิน ${limitMB} MB`, 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  if (contentType === 'application/pdf') {
    if (Buffer.from(bytes.subarray(0, 5)).toString() === '%PDF-') {
      return { bytes, contentType };
    }
    throw new AppError('ไฟล์ PDF ไม่ถูกต้อง');
  }
  try {
    validateReviewPhoto(contentType, bytes, limitMB);
  } catch {
    throw new AppError('ไฟล์รูปภาพหรือเอกสารไม่ถูกต้อง');
  }
  return { bytes, contentType };
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ kind: string; id: string }> },
) {
  try {
    const { user } = await authorizedMutation(request);
    const { kind, id: entityId } = await params;
    const file = await readUploadDocument(request);
    const driver = voucherStorageDriver();

    if (kind === 'bank-proof') {
      const store = (
        await query(
          "select id from stores where owner_id=$1 and type='agency' and status='approved'",
          [user.id],
        )
      ).rows[0];
      if (!store) throw new AppError('เข้าถึงได้เฉพาะเอเจนซี่ที่แอดมินอนุญาต', 403);
      const key = `payout-docs/bank/${store.id}/${randomUUID()}`;
      await storeVoucherDocument(driver, key, file.bytes, file.contentType);
      return json({ key, driver });
    }

    if (kind === 'payout-proof') {
      if (user.role !== 'admin') throw new AppError('เฉพาะผู้ดูแลระบบ', 403);
      const w = (await query('select id from withdrawal_requests where id=$1', [entityId])).rows[0];
      if (!w) throw new AppError('ไม่พบคำขอถอนเงิน', 404);
      const key = `payout-docs/transfers/${w.id}/${randomUUID()}`;
      await storeVoucherDocument(driver, key, file.bytes, file.contentType);
      return json({ key, driver });
    }

    throw new AppError('ประเภทเอกสารไม่ถูกต้อง', 404);
  } catch (error) {
    return failure(error);
  }
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ kind: string; id: string }> },
) {
  try {
    const { user } = await requireSession();
    const { kind, id: entityId } = await params;
    const url = new URL(request.url);
    const exp = url.searchParams.get('exp');
    const sig = url.searchParams.get('sig');
    if (!verifyPayoutDocumentSignature(kind, entityId, exp, sig)) {
      return json({ error: 'ลิงก์เอกสารไม่ถูกต้องหรือหมดอายุ' }, 403);
    }

    if (kind === 'bank-proof') {
      const row = (
        await query(
          `select b.proof_key, b.proof_driver
           from agency_bank_accounts b
           join stores s on s.id=b.store_id
           where b.id=$1 and (s.owner_id=$2 or $3::boolean) and b.proof_key<>''`,
          [entityId, user.id, user.role === 'admin'],
        )
      ).rows[0];
      if (!row) return new Response(null, { status: 404 });
      return downloadVoucherDocument(row.proof_driver || 'r2', row.proof_key, 1, true);
    }

    if (kind === 'payout-proof') {
      const row = (
        await query(
          `select pt.proof_key, pt.proof_driver
           from payout_transactions pt
           join stores s on s.id=pt.store_id
           where pt.withdrawal_id=$1 and (s.owner_id=$2 or $3::boolean)`,
          [entityId, user.id, user.role === 'admin'],
        )
      ).rows[0];
      if (!row) return new Response(null, { status: 404 });
      return downloadVoucherDocument(row.proof_driver || 'r2', row.proof_key, 1, true);
    }

    return new Response(null, { status: 404 });
  } catch (error) {
    return failure(error);
  }
}
