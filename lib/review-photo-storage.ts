import { getCloudflareContext } from '@opennextjs/cloudflare';
import { createHash } from 'node:crypto';

type StoredPhoto = { body: ReadableStream<Uint8Array>; httpMetadata?: { contentType?: string } };
type StoredObject = { key: string; etag: string };
type Bucket = {
  put(key: string, value: ArrayBuffer | ReadableStream<Uint8Array>, options: { httpMetadata: { contentType: string }; onlyIf?: Headers }): Promise<StoredObject | null>;
  get(key: string): Promise<StoredPhoto | null>;
  head(key: string): Promise<StoredObject | null>;
  list(options: { prefix: string; cursor?: string; limit: number }): Promise<
    { objects: StoredObject[]; truncated: false } | { objects: StoredObject[]; truncated: true; cursor: string }
  >;
};
export function photoBucket(): Bucket {
  const bucket = (getCloudflareContext().env as unknown as { REVIEW_PHOTOS?: Bucket }).REVIEW_PHOTOS;
  if (!bucket) throw new Error('Review photo storage unavailable');
  return bucket;
}
export function photoOwnerPrefix(userId: string) {
  return createHash('sha256').update(userId).digest('hex').slice(0, 32) + '-';
}
export function validPhotoKey(key: unknown, userId: string): key is string {
  return typeof key === 'string' && key.startsWith(photoOwnerPrefix(userId)) && /^[a-f0-9]{32}-[a-f0-9-]{36}$/.test(key);
}
