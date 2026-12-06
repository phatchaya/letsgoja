export const reviewPhotoLimitMB = 20;
export const reviewPhotoLimitBytes = reviewPhotoLimitMB * 1024 * 1024;

export function validateReviewPhoto(type: string, bytes: Uint8Array, limitMB = reviewPhotoLimitMB): string {
  if (!bytes.length || bytes.length > limitMB * 1024 * 1024) throw new Error(`รูปต้องมีขนาดไม่เกิน ${limitMB} MB`);
  const starts = (signature: number[]) => signature.every((value, index) => bytes[index] === value);
  const valid = type === 'image/jpeg' ? starts([0xff, 0xd8, 0xff])
    : type === 'image/png' ? starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    : type === 'image/webp' ? starts([0x52, 0x49, 0x46, 0x46]) && bytes.length >= 12 && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
    : false;
  if (!valid) throw new Error('กรุณาเลือกรูป JPG, PNG หรือ WebP ที่ถูกต้อง');
  return type;
}
