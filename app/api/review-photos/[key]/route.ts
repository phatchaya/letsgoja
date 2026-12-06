import { getSession } from '../../../../lib/auth';
import { query } from '../../../../lib/db';
import { photoBucket } from '../../../../lib/review-photo-storage';

export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (!/^[a-f0-9]{32}-[a-f0-9-]{36}$/.test(key)) return new Response(null, { status: 404 });
  const session = await getSession();
  const result = await query("select 1 from offers o join stores s on s.id=o.store_id where o.data->'reviewPhotos' ? $1 and ((o.status='approved' and s.status='approved' and o.expires >= (now() at time zone 'Asia/Bangkok')::date and exists(select 1 from voucher_units u where u.offer_id=o.id and u.status='available')) or s.owner_id=$2 or $3=true) limit 1", [key, session?.user.id ?? '', session?.user.role === 'admin']);
  if (!result.rowCount) return new Response(null, { status: 404 });
  const photo = await photoBucket().get(key);
  if (!photo) return new Response(null, { status: 404 });
  return new Response(photo.body, { headers: { 'Content-Type': photo.httpMetadata?.contentType || 'application/octet-stream', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
}
