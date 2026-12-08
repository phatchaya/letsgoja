import { requireSession } from '../../../../../lib/auth';
import { query } from '../../../../../lib/db';
import { failure } from '../../../../../lib/http';
import { downloadVoucherDocument } from '../../../../../lib/voucher-document-storage';
import { voucherPrefix, voucherSlot } from '../../../../../lib/voucher-files';

export async function GET(request: Request, { params }: { params: Promise<{ offerId: string; slot: string }> }) {
  try {
    const { user } = await requireSession();
    const { offerId, slot } = await params;
    const inline = new URL(request.url).searchParams.get('inline') === '1';
    const result = await query(
      `select o.data->'voucherBatch' as batch, o.quantity from offers o join stores s on s.id=o.store_id
       where o.id=$1 and ((s.owner_id=$2 and s.type='agency' and s.status='approved') or $3::boolean)`,
      [offerId, user.id, user.role === 'admin'],
    );
    const entry = result.rows[0];
    if (!entry) return new Response(null,{status:404});
    if (/^unit-[0-9a-f-]{36}$/.test(slot)) {
      const item=(await query("select document_key,storage_driver from voucher_units where id=$1 and offer_id=$2 and status<>'void'",[slot,offerId])).rows[0];
      return item?.document_key ? await downloadVoucherDocument(item.storage_driver,item.document_key,1,inline) : new Response(null,{status:404});
    }
    if (!entry?.batch || entry.batch.quantity !== entry.quantity) return new Response(null, { status: 404 });
    const index = voucherSlot(slot, entry.quantity);
    const document=(await query(`select document_key,storage_driver from voucher_units
      where offer_id=$1 and document_key is not null and status<>'void'
      order by document_key limit 1 offset $2`,[offerId,index-1])).rows[0];
    if (document) return await downloadVoucherDocument(document.storage_driver,document.document_key,index,inline);
    return await downloadVoucherDocument(entry.batch.driver??'r2',voucherPrefix(entry.batch.id)+index,index,inline);
  } catch (error) { return failure(error); }
}
