import {requireSession} from '../../../../../lib/auth';
import {query} from '../../../../../lib/db';
import {failure,json} from '../../../../../lib/http';
import {openSerial} from '../../../../../lib/voucher-serial';

type Unit={id:string;private_serial:string|null;document_key:string;status:string};

export async function GET(_request:Request,{params}:{params:Promise<{orderId:string}>}){
  try{
    const {user}=await requireSession();
    const {orderId}=await params;
    const order=(await query(`select o.id,o.offer_id,o.quantity,o.status,o.allocation_mode,
      s.owner_id,to_char(f.expires,'YYYY-MM-DD') expires,f.room,h.data->>'name' hotel
      from orders o join stores s on s.id=o.store_id join offers f on f.id=o.offer_id join hotels h on h.id=f.hotel_id
      where o.id=$1 and f.expires >= (now() at time zone 'Asia/Bangkok')::date`,[orderId])).rows[0];
    if(!order||(user.role!=='admin'&&order.owner_id!==user.id)||order.status!=='paid'||order.allocation_mode!=='manual')return new Response(null,{status:404});
    const view=(item:Unit)=>({id:item.id,number:item.private_serial?openSerial(item.private_serial,item.id):'',
      batch:item.document_key.split('/')[1],status:item.status,
      preview:`/api/voucher-files/${encodeURIComponent(order.offer_id)}/${encodeURIComponent(item.id)}`});
    // Numbers already delivered to this order (a resend after a case) are reused, never reassigned.
    const assigned=await query<Unit>(`select id,private_serial,document_key,status from voucher_units
      where order_id=$1 and status='delivered' and document_key is not null order by id`,[order.id]);
    const items=assigned.rowCount?{rows:[] as Unit[]}:await query<Unit>(`select id,private_serial,document_key,status from voucher_units
      where offer_id=$1 and status='available' and reviewed_at is not null
      and document_key is not null order by id limit 1000`,[order.offer_id]);
    return json({order:{id:order.id,quantity:order.quantity,hotel:order.hotel,room:order.room,expires:order.expires},
      assigned:assigned.rows.map(view),items:items.rows.map(view)});
  }catch(error){return failure(error);}
}
