import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';

/** The only database created or reset by this suite is this project's local test database. */
test('PostgreSQL marketplace transactions, authorization, inventory and ledger', {timeout:90000},async t=>{
  const appUrl=new URL(process.env.DATABASE_URL??'postgresql://postgres:postgres@127.0.0.1:55422/postgres');
  assert.ok(['127.0.0.1','localhost','[::1]'].includes(appUrl.hostname),'integration tests require loopback PostgreSQL');
  assert.equal(appUrl.port,'55422','integration tests require isolated letsgoja PostgreSQL port');
  const adminPool=new pg.Pool({connectionString:appUrl.toString(),connectionTimeoutMillis:5000});
  const database='letsgoja_test';
  try{
    const exists=await adminPool.query('select 1 from pg_database where datname=$1',[database]);
    if(!exists.rowCount)await adminPool.query('create database letsgoja_test');
  }finally{await adminPool.end();}
  appUrl.pathname='/'+database;process.env.DATABASE_URL=appUrl.toString();
  const {pool,query}=await import('../lib/db');
  const {migrate}=await import('../scripts/migrate');
  const {seed}=await import('../scripts/seed');
  const {snapshot,mutate,expireReservations}=await import('../lib/marketplace');
  const users:any={buyer:{id:'buyer',role:'buyer'},buyer2:{id:'buyer2',role:'buyer'},seller:{id:'seller',role:'seller'},seller2:{id:'seller2',role:'seller'},admin:{id:'admin',role:'admin'}};
  const buy=(offerId='movenpick-1',quantity=1,buyer='buyer')=>mutate('checkout',{offerId,quantity,address:'99 ถนนทดสอบ กรุงเทพฯ 10110'},users[buyer]);
  const perform=(action:string,input:any,who='buyer')=>mutate(action,input,users[who]);
  try{
    // Reset this dedicated test schema only. Never reset the application's database.
    await query('drop schema public cascade');await query('create schema public');
    await migrate();await seed();await seed();
    await t.test('idempotent seed gives exact catalog and private evidence is absent publicly',async()=>{
      const state=await snapshot();assert.equal(state.hotels.length,10);assert.equal(state.offers.length,24);
      assert.equal(state.offers.reduce((n:number,o:any)=>n+o.available,0),49);
      assert.equal(state.offers.filter((o:any)=>o.hotelId==='movenpick').reduce((n:number,o:any)=>n+o.available,0),10);
      assert.equal(state.stores.length,5);assert.ok(!JSON.stringify(state).includes('หลักฐานจำลองส่วนตัว'));assert.equal(state.orders.length,0);
    });
    await t.test('expired approved offers retain detail but contribute no sellable vouchers',async()=>{
      const before=(await query("select to_char(expires,'YYYY-MM-DD') expires from offers where id='movenpick-1'")).rows[0].expires;
      try{
        await query("update offers set expires=(now() at time zone 'Asia/Bangkok')::date where id='movenpick-1'");
        assert.equal((await snapshot()).offers.find((o:any)=>o.id==='movenpick-1').available,3,'voucher remains valid through its final Bangkok date');
        await query("update offers set expires=(now() at time zone 'Asia/Bangkok')::date-1 where id='movenpick-1'");
        const state=await snapshot(),expired=state.offers.find((o:any)=>o.id==='movenpick-1');
        assert.ok(expired,'expired offer remains addressable');assert.equal(expired.available,0);
        assert.equal(state.offers.filter((o:any)=>o.hotelId==='movenpick').reduce((n:number,o:any)=>n+o.available,0),7);
        await assert.rejects(buy(),/หมดอายุ/);
      }finally{await query("update offers set expires=$1 where id='movenpick-1'",[before]);}
    });
    await t.test('admin rates require explicit children, booking and transfer terms',async()=>{
      const rate={hotelId:'movenpick',room:'Deluxe Sea View',price:450000,stayDate:'2027-01-01',validUntil:'2027-01-31',source:'ข้อมูลจำลองโรงแรม',nights:1,guests:2,breakfast:true,weekend:false,blackouts:[],mandatoryComplete:true,children:'สอบถามโรงแรม',bookingNotice:'7 วัน',transfer:'โอนได้'};
      for(const key of ['children','bookingNotice','transfer'])await assert.rejects(perform('rate.save',{...rate,[key]:undefined},'admin'),/กรุณาระบุ/);
    });
    await t.test('two independent PostgreSQL sessions cannot reserve the same final voucher',async()=>{
      const outcomes=await Promise.allSettled([buy('movenpick-5',1),buy('movenpick-5',1,'buyer2')]);
      assert.equal(outcomes.filter(o=>o.status==='fulfilled').length,1);assert.equal(outcomes.filter(o=>o.status==='rejected').length,1);
      const winner=outcomes.find(o=>o.status==='fulfilled') as PromiseFulfilledResult<any>;
      const order=(await query('select buyer_id from orders where id=$1',[winner.value.orderId])).rows[0];
      await perform('order.cancel',{orderId:winner.value.orderId},order.buyer_id);
      await perform('order.cancel',{orderId:winner.value.orderId},order.buyer_id);
      assert.equal((await query("select count(*)::int n from voucher_units where offer_id='movenpick-5' and status='available'")).rows[0].n,1);
      await assert.rejects(perform('order.pay',{orderId:winner.value.orderId},order.buyer_id),/หมดเวลา|ยกเลิก/);
    });
    await t.test('payment, digital delivery and receipt are durable and financially idempotent',async()=>{
      const {orderId}=await buy();
      await assert.rejects(perform('order.pay',{orderId},'buyer2'),/ไม่มีสิทธิ์/);
      await perform('order.pay',{orderId});await perform('order.pay',{orderId});
      assert.equal((await query("select count(*)::int n from ledger where order_id=$1 and kind='hold'",[orderId])).rows[0].n,1);
      assert.ok((await snapshot(users.seller)).notifications.some((n:any)=>n.orderId===orderId));
      await assert.rejects(perform('order.send',{orderId,codes:['DEMO-UNIQUE-A']},'seller2'),/ไม่มีสิทธิ์/);
      await perform('order.send',{orderId,codes:['DEMO-UNIQUE-A']},'seller');
      assert.equal((await snapshot(users.buyer2)).orders.some((o:any)=>o.id===orderId),false);
      assert.equal((await snapshot(users.seller2)).orders.some((o:any)=>o.id===orderId),false);
      const privateOrder=(await snapshot(users.buyer)).orders.find((o:any)=>o.id===orderId);
      assert.deepEqual(privateOrder.delivery.codes,['DEMO-UNIQUE-A']);
      await assert.rejects(perform('order.receive',{orderId},'admin'),/ไม่มีสิทธิ์/);
      await perform('settings.save',{feeBps:1500},'admin');
      await perform('order.receive',{orderId});await perform('order.receive',{orderId});
      const order=(await query('select * from orders where id=$1',[orderId])).rows[0];assert.equal(order.fee_bps,1000);assert.equal(order.fee,29900);assert.equal(order.net,269100);
      const ledger=(await query('select kind,amount from ledger where order_id=$1 order by kind',[orderId])).rows;
      assert.deepEqual(ledger,[{kind:'fee',amount:29900},{kind:'hold',amount:299000},{kind:'payout',amount:269100}]);
      assert.equal((await query('select count(*)::int n from payments where order_id=$1',[orderId])).rows[0].n,1);
    });
    await t.test('failed and expired reservations release once; late payments never revive stock',async()=>{
      const failed=await buy();await perform('order.fail',failed);await perform('order.fail',failed);
      const expired=await buy();await query("update orders set expires_at=now()-interval '1 minute' where id=$1",[expired.orderId]);
      await expireReservations();await expireReservations();await assert.rejects(perform('order.pay',expired),/หมดเวลา|ยกเลิก/);
      const stock=(await query("select count(*)::int n from voucher_units where offer_id='movenpick-1' and status='available'")).rows[0].n;assert.equal(stock,2);
    });
    await t.test('refund quarantines the exact voucher and never pays seller',async()=>{
      const order=await buy();await perform('order.pay',order);await perform('order.send',{...order,codes:['DEMO-REFUND-A']},'seller');
      const opened=await perform('case.open',{...order,reason:'รหัสใช้งานไม่ได้'});
      await assert.rejects(perform('order.receive',order),/เคส/);
      await assert.rejects(perform('case.resolve',{...opened,resolution:'refund',reason:'คืนเงิน'},'seller'),/ผู้ดูแล/);
      await perform('case.resolve',{...opened,resolution:'refund',reason:'ตรวจหลักฐานแล้วคืนเงินจำลอง'},'admin');
      await perform('case.resolve',{...opened,resolution:'refund',reason:'คำขอซ้ำ'},'admin');
      assert.equal((await query('select status from voucher_units where order_id=$1',[order.orderId])).rows[0].status,'quarantined');
      assert.deepEqual((await snapshot(users.buyer)).orders.find((o:any)=>o.id===order.orderId).delivery.codes,[]);
      assert.deepEqual((await snapshot(users.seller)).orders.find((o:any)=>o.id===order.orderId).delivery.codes,[]);
      assert.deepEqual((await query('select kind from ledger where order_id=$1 order by kind',[order.orderId])).rows,[{kind:'hold'},{kind:'refund'}]);
    });
    await t.test('admin resend returns to delivery and buyer confirms new voucher',async()=>{
      const order=await buy();await perform('order.pay',order);await perform('order.send',{...order,codes:['DEMO-RESEND-OLD']},'seller');
      const opened=await perform('case.open',{...order,reason:'กรุณาตรวจสอบและส่งใหม่'});
      await perform('case.resolve',{...opened,resolution:'resend',reason:'ให้ร้านส่งรหัสใหม่'},'admin');
      assert.deepEqual((await snapshot(users.buyer)).orders.find((o:any)=>o.id===order.orderId).delivery.codes,[]);
      assert.equal((await query('select count(*)::int n from voucher_codes where order_id=$1',[order.orderId])).rows[0].n,1);
      await perform('order.send',{...order,codes:['DEMO-RESEND-NEW']},'seller');await perform('order.receive',order);
      assert.equal((await query('select count(*)::int n from voucher_codes where order_id=$1',[order.orderId])).rows[0].n,2);
    });
    await t.test('paper shipment has tracking and duplicate codes cannot reach another order',async()=>{
      const paper=await buy('salil-1');await perform('order.pay',paper);await assert.rejects(perform('order.send',paper,'seller'),/พัสดุ/);
      await perform('order.send',{...paper,tracking:'TH-DEMO-001',carrier:'ขนส่งจำลอง'},'seller');await perform('order.receive',paper);
      const digital=await buy('amari-bangsaen-1');await perform('order.pay',digital);
      await assert.rejects(perform('order.send',{...digital,codes:['DEMO-UNIQUE-A']},'seller'),/ใช้ส่งมอบแล้ว/);
    });
    await t.test('store applications, returned changes and approval use stable ownership',async()=>{
      const saved=await perform('store.save',{name:'ร้านผู้ซื้อคนที่สอง',type:'agency',bio:'ร้านจำลอง',coordinator:'คุณทดสอบ',source:'โรงแรมออกให้',reviewOwner:'ผู้สร้างรีวิว'},'buyer2');
      await perform('store.review',{...saved,status:'changes',reason:'เพิ่มข้อมูลรีวิว'},'admin');
      await perform('store.save',{name:'ร้านปรับชื่อ',type:'blogger',bio:'ร้านจำลอง',reviewOwner:'ผู้สร้างรีวิว'},'buyer2');
      await perform('store.review',{...saved,status:'approved',reason:''},'admin');
      assert.equal((await query('select role from users where id=\'buyer2\'')).rows[0].role,'seller');
      await perform('store.save',{name:'ร้านชื่อใหม่อีกครั้ง',type:'blogger',bio:'ร้านจำลอง',reviewOwner:'ผู้สร้างรีวิว'},'buyer2');
      assert.equal((await query('select id from stores where owner_id=\'buyer2\'')).rows[0].id,saved.storeId);
      const base=(await snapshot(users.seller)).offers.find((o:any)=>o.id==='movenpick-1');
      await assert.rejects(perform('offer.save',{...base,offerId:base.id},'seller2'),/ไม่มีสิทธิ์/);
      const voucherDetails = {
        validFrom: new Date(Date.now() - 86400000).toISOString().slice(0,10),
        stayDays: ['sun','mon','tue','wed','thu'],
        stayExclusions: 'ยกเว้นวันหยุดนักขัตฤกษ์',
        bookingEmail: 'reservations@example.test',
      };
      const offer=await perform('offer.save',{
        ...base, ...voucherDetails, offerId:undefined, quantity:2,
        rawOcr:'PRIVATE-SAMPLE', voucherNumber:'PRIVATE-NUMBER',
      },'seller');
      assert.equal((await snapshot()).offers.some((o:any)=>o.id===offer.offerId),false);
      await perform('offer.review',{...offer,status:'approved',reason:''},'admin');
      const published = (await snapshot()).offers.find((o:any)=>o.id===offer.offerId);
      assert.ok(published);
      for (const [key,value] of Object.entries(voucherDetails)) assert.deepEqual(published[key],value);
      assert.doesNotMatch(JSON.stringify(published),/PRIVATE-(?:SAMPLE|NUMBER)/);
      await assert.rejects(perform('settings.save',{feeBps:0},'buyer'),/ผู้ดูแล/);
    });
    await t.test('server table access is revoked from Supabase API roles',async()=>{
      // Model Supabase's explicit default table grants, then prove repeat migration removes them.
      await query('grant select,insert,update,delete on public.app_migrations to anon,authenticated');
      await migrate();
      const check=await query("select has_table_privilege('anon','public.orders','SELECT') allowed");assert.equal(check.rows[0].allowed,false);
      const rls=await query("select relrowsecurity from pg_class where oid='public.voucher_codes'::regclass");assert.equal(rls.rows[0].relrowsecurity,true);
      for(const role of ['anon','authenticated'])for(const privilege of ['SELECT','INSERT','UPDATE','DELETE']){
        const permission=await query('select has_table_privilege($1,\'public.app_migrations\',$2) allowed',[role,privilege]);assert.equal(permission.rows[0].allowed,false,role+' '+privilege);
      }
      assert.equal((await query("select relrowsecurity from pg_class where oid='public.app_migrations'::regclass")).rows[0].relrowsecurity,true);
    });
    await t.test('seed preserves changed catalog, reservations and completed ledger on repeat',async()=>{
      const before=await query('select id,status,order_id,secret_hash from voucher_units order by id');
      const ledgerBefore=await query('select id,order_id,kind,amount from ledger order by id');
      await seed();
      assert.deepEqual((await query('select id,status,order_id,secret_hash from voucher_units order by id')).rows,before.rows);
      assert.deepEqual((await query('select id,order_id,kind,amount from ledger order by id')).rows,ledgerBefore.rows);
    });
  }finally{await pool.end();}
});
