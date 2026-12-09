import {tx} from './db';
import {runPayoutScheduledJobs} from './payouts';

/** Called daily by the Worker; unique dedupe_key prevents repeat notices. */
export async function queueSellerNotices(){
  const summary = await tx(async c=>{
    const expiry=await c.query(`insert into notifications(id,user_id,kind,message,dedupe_key)
      select gen_random_uuid()::text,s.owner_id,'expiry',
        'วอยเชอร์ '||o.room||' จะหมดอายุใน '||d.days||' วัน',
        o.id||':expiry:'||o.expires||':'||d.days
      from offers o join stores s on s.id=o.store_id
      cross join (values(90),(60),(30),(15),(7)) d(days)
      where s.status='approved' and o.status in ('approved','ready','paused')
      and o.expires-(now() at time zone 'Asia/Bangkok')::date=d.days
      and exists(select 1 from voucher_units u where u.offer_id=o.id and u.status in ('available','reserved'))
      on conflict do nothing`);
    const stock=await c.query(`insert into notifications(id,user_id,kind,message,dedupe_key)
      select gen_random_uuid()::text,s.owner_id,'low-stock','วอยเชอร์ใกล้หมด: '||o.room,
        o.id||':low-stock:'||count(u.id)
      from offers o join stores s on s.id=o.store_id
      left join voucher_units u on u.offer_id=o.id and u.status in ('available','reserved')
      where s.status='approved' and o.status='approved'
      and o.expires >= (now() at time zone 'Asia/Bangkok')::date
      group by o.id,s.owner_id
      having count(u.id) between 1 and 2
      on conflict do nothing`);
    return {expiry:expiry.rowCount??0,lowStock:stock.rowCount??0};
  });
  const payouts = await runPayoutScheduledJobs();
  return { ...summary, ...payouts };
}
