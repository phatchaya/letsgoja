import { requireSession } from '../../../../../../lib/auth';
import { query } from '../../../../../../lib/db';
import { getEnv } from '../../../../../../lib/env';
import { failure } from '../../../../../../lib/http';
import { downloadVoucherDocument } from '../../../../../../lib/voucher-document-storage';

export async function GET(request: Request, {params}: {params:Promise<{orderId:string;slot:string}>}) {
  try {
    const {user}=await requireSession();
    const {orderId,slot}=await params;
    const inline=new URL(request.url).searchParams.get('inline')==='1';
    if (!/^[1-9][0-9]{0,3}$/.test(slot) || Number(slot)>1000) {
      return new Response(null,{status:404});
    }
    const { rows }=await query(
      `select u.document_key,u.storage_driver from orders o
       join voucher_units u on u.order_id=o.id where o.id=$1 and o.buyer_id=$2
       and o.paid_at is not null and o.status in ('sent','received','disputed')
       and ($4::boolean or (o.payment_method='bank_transfer' and exists(select 1 from bank_transfer_proofs p where p.order_id=o.id and p.reviewed_at is not null and p.reviewed_by is not null)))
       and u.status='delivered' and u.reviewed_at is not null
       and u.document_key is not null and o.snapshot->>'type'='digital'
       order by u.id limit 1 offset $3`,
      [orderId,user.id,Number(slot)-1,getEnv().appEnv==='local'],
    );
    const file=rows[0];
    if (!file) return new Response(null,{status:404});
    return await downloadVoucherDocument(file.storage_driver,file.document_key,Number(slot),inline);
  } catch (error) {return failure(error);}
}
