import {AppError} from './security';
import {reviewPhotoLimitBytes,validateReviewPhoto} from './review-photo';

export async function readShipmentProof(request:Request){
  const type=request.headers.get('content-type')?.split(';')[0]?.trim()||'';
  if(!['image/jpeg','image/png','image/webp'].includes(type))throw new AppError('หลักฐานจัดส่งต้องเป็น JPG, PNG หรือ WebP',415);
  if(Number(request.headers.get('content-length')||0)>reviewPhotoLimitBytes)throw new AppError('รูปหลักฐานจัดส่งต้องไม่เกิน 20 MB',413);
  const chunks:Uint8Array[]=[];let size=0;
  const reader=request.body?.getReader();
  if(!reader)throw new AppError('กรุณาแนบรูปหลักฐานจัดส่ง');
  try{
    for(;;){const {value,done}=await reader.read();if(done)break;
      size+=value.length;if(size>reviewPhotoLimitBytes)throw new AppError('รูปหลักฐานจัดส่งต้องไม่เกิน 20 MB',413);
      chunks.push(value);
    }
  }finally{reader.releaseLock();}
  const bytes=new Uint8Array(size);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  try{validateReviewPhoto(type,bytes);}catch{throw new AppError('ไฟล์รูปหลักฐานจัดส่งไม่ถูกต้อง');}
  return {bytes,contentType:type};
}
