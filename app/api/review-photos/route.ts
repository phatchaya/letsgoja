import { randomUUID } from 'node:crypto';
import { authorizedMutation, failure, json } from '../../../lib/http';
import { query } from '../../../lib/db';
import { AppError } from '../../../lib/security';
import { reviewPhotoLimitBytes, reviewPhotoLimitMB, validateReviewPhoto } from '../../../lib/review-photo';
import { photoBucket, photoOwnerPrefix } from '../../../lib/review-photo-storage';

export async function POST(request: Request) {
  try {
    const session = await authorizedMutation(request);
    const store = await query("select id from stores where owner_id=$1 and type='agency' and status='approved'", [session.user.id]);
    if (!store.rowCount) throw new AppError('ต้องมีร้านที่อนุมัติแล้ว', 403);
    if (Number(request.headers.get('content-length') || 0) > reviewPhotoLimitBytes) throw new AppError(`รูปต้องมีขนาดไม่เกิน ${reviewPhotoLimitMB} MB`, 413);
    if (!request.body) throw new AppError('กรุณาเลือกรูป');
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = []; let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > reviewPhotoLimitBytes) { await reader.cancel(); throw new AppError(`รูปต้องมีขนาดไม่เกิน ${reviewPhotoLimitMB} MB`, 413); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    let type: string;
    try { type = validateReviewPhoto(request.headers.get('content-type') || '', bytes); }
    catch (error) { throw new AppError(error instanceof Error ? error.message : 'รูปไม่ถูกต้อง'); }
    const key = photoOwnerPrefix(session.user.id) + randomUUID();
    await photoBucket().put('temporary/' + key, bytes.buffer, { httpMetadata: { contentType: type } });
    return json({ key });
  } catch (error) { return failure(error); }
}
