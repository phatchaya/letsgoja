import {getEnv} from '../lib/env';
import {pool,query,tx} from '../lib/db';

const DEMO_NOTICE_RE = String.raw`\[DEMO / ข้อมูลสาธิต\] ไม่มีสิทธิ์เข้าพักจริง ใช้ทดสอบระบบเท่านั้น ชำระเงินและยอดขายเป็นข้อมูลจำลอง( — )?`;

function cleanJsonTextSql(col: string) {
  return `regexp_replace(regexp_replace(regexp_replace(${col}::text, $1, '', 'g'), '\\[DEMO[^\\]]*\\]\\s*', '', 'g'), '\\[สาธิต\\]\\s*', '', 'g')::jsonb`;
}

async function main() {
  if (process.argv[2] !== '--confirm-letsgoja-production-strip-demo') {
    throw new Error('Explicit production confirmation required');
  }
  const env = getEnv();
  if (env.appEnv !== 'production' || env.appUrl !== 'https://letsgoja.app' || !env.supabaseUrl.includes('nsuftclahdomrlhfkmmg.supabase.co')) {
    throw new Error('Wrong production target');
  }

  const counts = await tx(async (c) => {
    await c.query("set local lock_timeout='5s'");
    await c.query("set local statement_timeout='30s'");
    await c.query("select pg_advisory_xact_lock(hashtext('letsgoja-strip-demo'))");

    const hotels = await c.query(
      `update hotels
       set data = ${cleanJsonTextSql('data')}
       where data::text like '%[DEMO%' or data::text like '%[สาธิต]%'`,
      [DEMO_NOTICE_RE],
    );

    const stores = await c.query(
      `update stores
       set name = btrim(regexp_replace(name, '\\[DEMO\\]\\s*', '', 'g')),
           review_owner = btrim(regexp_replace(review_owner, '\\[DEMO\\]\\s*', '', 'g')),
           coordinator = case
             when coordinator like '%ผู้ประสานงานสาธิต%' or coordinator like '%[DEMO]%'
               then 'ฝ่ายประสานงาน'
             else coordinator
           end,
           bio = case
             when bio like '%[DEMO%' then 'พาร์ตเนอร์จำหน่ายวอยเชอร์โรงแรม'
             else bio
           end,
           source = case
             when source like '%[DEMO%' then 'พาร์ตเนอร์โรงแรม'
             else source
           end
       where name like '%[DEMO]%'
          or review_owner like '%[DEMO]%'
          or coordinator like '%[DEMO]%'
          or coordinator like '%ผู้ประสานงานสาธิต%'
          or bio like '%[DEMO%'
          or source like '%[DEMO%'`,
    );

    const users = await c.query(
      `update users
       set name = btrim(regexp_replace(name, '\\[DEMO\\]\\s*', '', 'g')),
           address = case
             when address = '[DEMO] ที่อยู่สาธิต ไม่จัดส่งจริง' then ''
             else btrim(regexp_replace(address, '\\[DEMO\\]\\s*', '', 'g'))
           end
       where name like '%[DEMO]%' or address like '%[DEMO]%'`,
    );

    const offers = await c.query(
      `update offers
       set room = btrim(regexp_replace(room, '\\[DEMO[^\\]]*\\]\\s*', '', 'g')),
           data = ${cleanJsonTextSql('data')}
       where room like '%[DEMO%' or data::text like '%[DEMO%' or data::text like '%[สาธิต]%'`,
      [DEMO_NOTICE_RE],
    );

    const orders = await c.query(
      `update orders
       set snapshot = ${cleanJsonTextSql('snapshot')},
           address = case
             when address = '[DEMO] ที่อยู่สาธิต ไม่จัดส่งจริง' then ''
             else btrim(regexp_replace(address, '\\[DEMO[^\\]]*\\]\\s*', '', 'g'))
           end
       where snapshot::text like '%[DEMO%' or snapshot::text like '%[สาธิต]%' or address like '%[DEMO%'`,
      [DEMO_NOTICE_RE],
    );

    const roomTypes = await c.query(
      `update room_types
       set name = btrim(regexp_replace(regexp_replace(name, '\\[DEMO[^\\]]*\\]\\s*', '', 'g'), '\\[สาธิต\\]\\s*', '', 'g'))
       where name like '%[DEMO%' or name like '%[สาธิต]%'`,
    );

    return {
      hotels: hotels.rowCount ?? 0,
      stores: stores.rowCount ?? 0,
      users: users.rowCount ?? 0,
      offers: offers.rowCount ?? 0,
      orders: orders.rowCount ?? 0,
      roomTypes: roomTypes.rowCount ?? 0,
    };
  });

  const remaining = await query<{tbl: string; n: string}>(`
    select 'hotels' as tbl, count(*)::text as n from hotels where data::text like '%[DEMO%' or data::text like '%[สาธิต]%'
    union all
    select 'stores', count(*)::text from stores where name like '%[DEMO%' or bio like '%[DEMO%' or review_owner like '%[DEMO%' or coordinator like '%[DEMO%' or source like '%[DEMO%'
    union all
    select 'users', count(*)::text from users where name like '%[DEMO%' or address like '%[DEMO%'
    union all
    select 'offers', count(*)::text from offers where room like '%[DEMO%' or data::text like '%[DEMO%' or data::text like '%[สาธิต]%'
    union all
    select 'orders', count(*)::text from orders where snapshot::text like '%[DEMO%' or snapshot::text like '%[สาธิต]%' or address like '%[DEMO%'
    union all
    select 'room_types', count(*)::text from room_types where name like '%[DEMO%' or name like '%[สาธิต]%'
  `);
  const left = Object.fromEntries(remaining.rows.map((r) => [r.tbl, Number(r.n)]));
  console.log('Updated rows:', counts);
  console.log('Remaining [DEMO rows:', left);
  if (Object.values(left).some((n) => n > 0)) {
    throw new Error('Some [DEMO labels remain after cleanup');
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(() => pool.end());
