import { requireSession } from '../../../../lib/auth';
import { query } from '../../../../lib/db';
import { failure, json } from '../../../../lib/http';
import { openSerial } from '../../../../lib/voucher-serial';

export const dynamic = 'force-dynamic';

function readUnitSerial(sealed: string | null, unitId: string) {
  if (!sealed) return '';
  try { return openSerial(sealed, unitId); } catch { return ''; }
}

export async function GET() {
  try {
    const { user } = await requireSession();
    const store = (await query(
      "select id from stores where owner_id=$1 and type='agency' and status='approved'",
      [user.id],
    )).rows[0];
    if (!store) return json({ error: 'เข้าถึงได้เฉพาะเอเจนซี่ที่แอดมินอนุญาต' }, 403);

    const unitsResult = await query(
      `select u.id, u.offer_id, u.status, u.order_id, u.private_serial, u.secret,
              u.document_key is not null as has_file, u.reviewed_at,
              o.hotel_id, o.room, o.type, to_char(o.expires,'YYYY-MM-DD') as expires,
              r.status as order_status, b.name as buyer_name,
              (select max(d.created_at) from deliveries d where d.order_id=u.order_id) as delivered_at
       from voucher_units u
       join offers o on o.id=u.offer_id
       left join orders r on r.id=u.order_id
       left join users b on b.id=r.buyer_id
       where o.store_id=$1 and u.status<>'void'
       order by o.created_at desc, o.id, u.id
       limit 2000`,
      [store.id],
    );

    const ledgerResult = await query(
      `select l.id, l.order_id, l.kind, l.amount, l.created_at,
              o.offer_id, o.quantity, o.total, o.fee, o.net,
              o.snapshot->>'hotelId' as hotel_id, o.snapshot->>'room' as room
       from ledger l
       join orders o on o.id=l.order_id
       where l.store_id=$1
       order by l.created_at desc, l.id desc
       limit 500`,
      [store.id],
    );

    return json({
      units: unitsResult.rows.map(row => ({
        id: row.id,
        offerId: row.offer_id,
        hotelId: row.hotel_id,
        room: row.room,
        type: row.type,
        expires: row.expires,
        status: row.status,
        hasFile: Boolean(row.has_file),
        reviewed: Boolean(row.reviewed_at),
        number: readUnitSerial(row.private_serial, row.id) || row.secret || '',
        orderId: row.order_id,
        orderStatus: row.order_status,
        buyerName: row.buyer_name,
        deliveredAt: row.delivered_at,
      })),
      ledger: ledgerResult.rows.map(row => ({
        id: row.id,
        orderId: row.order_id,
        offerId: row.offer_id,
        hotelId: row.hotel_id,
        room: row.room,
        kind: row.kind,
        amount: Number(row.amount),
        quantity: Number(row.quantity),
        total: Number(row.total),
        fee: Number(row.fee),
        net: Number(row.net),
        createdAt: row.created_at,
      })),
    });
  } catch (error) {
    return failure(error);
  }
}
