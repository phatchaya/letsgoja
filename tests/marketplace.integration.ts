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
  const {snapshot,mutate,expireReservations,startOpnTestPayment,verifyOpnTestPayment}=await import('../lib/marketplace');
  const {getEnv}=await import('../lib/env');
  const {createVoucherBatch,readVoucherBatch,voucherPrefix}=await import('../lib/voucher-files');
  const {queueSellerNotices}=await import('../lib/seller-notifications');
  const users:any={buyer:{id:'buyer',role:'buyer'},buyer2:{id:'buyer2',role:'buyer'},seller:{id:'seller',role:'seller'},seller2:{id:'seller2',role:'seller'},admin:{id:'admin',role:'admin'}};
  const buy=(offerId='movenpick-1',quantity=1,buyer='buyer')=>mutate('checkout',{offerId,quantity,address:'99 ถนนทดสอบ กรุงเทพฯ 10110'},users[buyer]);
  const perform=(action:string,input:any,who='buyer')=>mutate(action,input,users[who]);
  try{
    // Reset this dedicated test schema only. Never reset the application's database.
    await query('drop schema public cascade');await query('create schema public');
    await migrate();await seed();await seed();
    // The legacy demo seller acts as an authorized agency in partner-flow tests.
    await query("update stores set type='agency' where owner_id='seller'");
    await t.test('idempotent seed gives exact catalog and private evidence is absent publicly',async()=>{
      const state=await snapshot();assert.equal(state.hotels.length,10);assert.equal(state.offers.length,24);
      assert.equal((await query('select count(*)::int n from offers where room_type_id is null')).rows[0].n,0,'existing offers share backfilled room masters');
      assert.equal(state.offers.reduce((n:number,o:any)=>n+o.available,0),49);
      assert.equal(state.offers.filter((o:any)=>o.hotelId==='movenpick').reduce((n:number,o:any)=>n+o.available,0),10);
      assert.equal(state.stores.length,0,'partner records are never public');assert.ok(!JSON.stringify(state).includes('หลักฐานจำลองส่วนตัว'));assert.equal(state.orders.length,0);
    });
    await t.test('expired approved offers are hidden publicly and cannot be purchased',async()=>{
      const before=(await query("select to_char(expires,'YYYY-MM-DD') expires from offers where id='movenpick-1'")).rows[0].expires;
      try{
        await query("update offers set expires=(now() at time zone 'Asia/Bangkok')::date where id='movenpick-1'");
        assert.equal((await snapshot()).offers.find((o:any)=>o.id==='movenpick-1').available,3,'voucher remains valid through its final Bangkok date');
        await query("update offers set expires=(now() at time zone 'Asia/Bangkok')::date-1 where id='movenpick-1'");
        const state=await snapshot(),expired=state.offers.find((o:any)=>o.id==='movenpick-1');
        assert.equal(expired,undefined,'expired offers are omitted from the public snapshot');
        assert.equal(state.offers.filter((o:any)=>o.hotelId==='movenpick').reduce((n:number,o:any)=>n+o.available,0),7);
        await assert.rejects(buy(),/หมดอายุ/);
      }finally{await query("update offers set expires=$1 where id='movenpick-1'",[before]);}
    });
    await t.test('uncosted approved offers are hidden publicly and cannot be purchased',async()=>{
      const before=(await query("select private_cost from offers where id='movenpick-1'")).rows[0].private_cost;
      try{
        await query("update offers set private_cost=null where id='movenpick-1'");
        assert.equal((await snapshot()).offers.some((o:any)=>o.id==='movenpick-1'),false);
        await assert.rejects(buy(),/ต้นทุน/);
      }finally{await query("update offers set private_cost=$1 where id='movenpick-1'",[before]);}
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
      const beforeRefresh=(await query("select status,(select count(*)::int from payments where order_id=$1) payments,(select count(*)::int from voucher_units where order_id=$1 and status='reserved') reserved from orders where id=$1",[orderId])).rows[0];
      await snapshot(users.buyer);await snapshot(users.buyer);
      const afterRefresh=(await query("select status,(select count(*)::int from payments where order_id=$1) payments,(select count(*)::int from voucher_units where order_id=$1 and status='reserved') reserved from orders where id=$1",[orderId])).rows[0];
      assert.deepEqual(afterRefresh,beforeRefresh);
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
      const order=(await query('select * from orders where id=$1',[orderId])).rows[0];assert.equal(order.fee_bps,1000);assert.equal(order.fee,5980);assert.equal(order.net,293020);
      const ledger=(await query('select kind,amount from ledger where order_id=$1 order by kind',[orderId])).rows;
      assert.deepEqual(ledger,[{kind:'fee',amount:5980},{kind:'hold',amount:299000},{kind:'payout',amount:293020}]);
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
      const paper=await buy('salil-1');
      assert.equal((await snapshot(users.seller)).orders.find((o:any)=>o.id===paper.orderId).address,'');
      await perform('order.pay',paper);await assert.rejects(perform('order.send',paper,'seller'),/พัสดุ/);
      await perform('order.send',{...paper,tracking:'TH-DEMO-001',carrier:'ขนส่งจำลอง',proof:'ใบรับฝากทดสอบ'},'seller');
      await assert.rejects(perform('order.shipment',{...paper,status:'delivery_failed'},'buyer'),/ไม่มีสิทธิ์/);
      await perform('order.shipment',{...paper,status:'delivery_failed',proof:'ขนส่งแจ้งจัดส่งไม่สำเร็จ'},'seller');
      await assert.rejects(perform('order.receive',paper),/จัดส่งไม่สำเร็จ/);
      await perform('order.shipment',{...paper,status:'delivered',proof:'ขนส่งส่งถึงแล้ว'},'seller');
      await perform('order.receive',paper);
      const digital=await buy('amari-bangsaen-1');await perform('order.pay',digital);
      await assert.rejects(perform('order.send',{...digital,codes:['DEMO-UNIQUE-A']},'seller'),/ใช้ส่งมอบแล้ว/);
    });
    await t.test('public buyers cannot create a partner and agency ownership remains stable',async()=>{
      await assert.rejects(perform('store.save',{name:'สมัครเอง',type:'agency'},'buyer2'),/เอเจนซี่ที่แอดมินอนุญาต/);
      const saved=await perform('store.save',{name:'Kamon test',type:'agency',bio:'ร้านจำลอง',coordinator:'คุณทดสอบ',source:'โรงแรมออกให้',reviewOwner:'ผู้สร้างรีวิว'},'seller');
      assert.equal((await query("select id from stores where owner_id='seller'")).rows[0].id,saved.storeId);
      const base=(await snapshot(users.seller)).offers.find((o:any)=>o.id==='movenpick-1');
      await assert.rejects(perform('offer.save',{...base,offerId:base.id},'seller2'),/ไม่มีสิทธิ์/);
      const voucherDetails = {
        validFrom: new Date(Date.now() - 86400000).toISOString().slice(0,10),
        stayDays: ['sun','mon','tue','wed','thu'],
        stayExclusions: 'ยกเว้นวันหยุดนักขัตฤกษ์',
        bookingEmail: 'reservations@example.test',
      };
      const input = {
        ...base, ...voucherDetails, offerId:undefined, quantity:2, resaleConfirmed:true,
        rawOcr:'PRIVATE-SAMPLE', voucherNumber:'PRIVATE-NUMBER', deliveryMode:'auto', cost:10000,
      };
      const withoutCost={...input,cost:null};
      await assert.rejects(perform('offer.save',withoutCost,'seller'),/ต้นทุน/);
      await assert.rejects(perform('offer.save', input, 'seller'), /แนบไฟล์วอยเชอร์ให้ครบ 2 ไฟล์/);
      const secret = getEnv().sessionSecret;
      const voucherUploadToken = createVoucherBatch('seller', 'offer-private-docs-test', 2, secret);
      const batch = readVoucherBatch(voucherUploadToken, 'seller', secret);
      const prefix = voucherPrefix(batch.id);
      const documents = [{key: prefix + '1', etag: 'first'}];
      const runtime = globalThis as typeof globalThis & Record<symbol, unknown>;
      const context = Symbol.for('__cloudflare-context__');
      const previousContext = runtime[context];
      let offer;
      try {
        runtime[context] = {env: {REVIEW_PHOTOS: {list: async () => ({objects: documents, truncated: false})}}};
        await assert.rejects(perform('offer.save', {...input, voucherUploadToken}, 'seller'), /แนบไฟล์วอยเชอร์ให้ครบ 2 ไฟล์/);
        documents.push({key: prefix + '2', etag: 'second'});
        offer = await perform('offer.save', {...input, voucherUploadToken, voucherSerials:['PRIVATE-NO-1','PRIVATE-NO-2']}, 'seller');
      } finally {
        if (previousContext === undefined) delete runtime[context];
        else runtime[context] = previousContext;
      }
      assert.equal((await snapshot(users.seller)).offers.find((o:any)=>o.id===offer.offerId)?.voucherFileCount,2);
      const roomMaster=(await query('select room_type_id from offers where id=$1',[offer.offerId])).rows[0].room_type_id;
      assert.equal(roomMaster,(await query('select room_type_id from offers where id=$1',[base.id])).rows[0].room_type_id,'new lot reuses the room master');
      assert.equal((await snapshot()).offers.some((o:any)=>o.id===offer.offerId),false);
      await assert.rejects(perform('offer.review',{...offer,status:'approved',reason:''},'admin'),/ตรวจไฟล์วอยเชอร์/);
      const review=(await snapshot(users.admin)).offers.find((o:any)=>o.id===offer.offerId);
      for (const item of review.itemReviews) {
        await assert.rejects(perform('offer.verifyItem',{unitId:item.id},'seller'),/ผู้ดูแล/);
        await perform('offer.verifyItem',{unitId:item.id},'admin');
      }
      await perform('offer.review',{...offer,status:'approved',reason:''},'admin');
      const published = (await snapshot()).offers.find((o:any)=>o.id===offer.offerId);
      assert.ok(published);
      assert.equal(published.voucherFileCount,undefined);
      assert.equal(published.voucherBatch,undefined);
      assert.equal(published.cost,undefined);
      const ordered=await buy(offer.offerId);
      assert.equal((await snapshot(users.buyer)).orders.find((o:any)=>o.id===ordered.orderId).delivery.fileCount,0);
      assert.equal((await query('select count(*)::int n from voucher_units where order_id=$1',[ordered.orderId])).rows[0].n,0);
      assert.equal((await perform('order.pay',ordered)).status,'paid');
      assert.equal((await perform('order.pay',ordered)).status,'paid');
      const selectable=(await query("select id from voucher_units where offer_id=$1 and status='available' order by id",[offer.offerId])).rows;
      await perform('order.send',{...ordered,unitIds:[selectable[0].id]},'seller');
      // Admin must never dispatch, update shipment, receive on buyer's behalf, or edit seller listings.
      await assert.rejects(perform('order.send',{...ordered,unitIds:[selectable[0].id]},'admin'),/ไม่มีสิทธิ์/);
      await assert.rejects(perform('order.receive',ordered,'admin'),/ไม่มีสิทธิ์/);
      await assert.rejects(perform('offer.save',{...input,offerId:offer.offerId},'admin'),/เอเจนซี่/);
      assert.equal((await snapshot(users.buyer)).orders.find((o:any)=>o.id===ordered.orderId).delivery.fileCount,1);
      assert.equal((await snapshot(users.seller)).orders.find((o:any)=>o.id===ordered.orderId).delivery.fileCount,0);
      assert.equal((await query('select count(*)::int n from deliveries where order_id=$1',[ordered.orderId])).rows[0].n,1);
      await perform('settings.save',{feeBps:1000,allowSellerPriceUpdates:true},'admin');
      await perform('offer.price',{offerId:offer.offerId,price:120000},'seller');
      assert.equal((await snapshot(users.buyer)).orders.find((o:any)=>o.id===ordered.orderId).unitPrice,input.price);
      assert.equal((await snapshot()).offers.find((o:any)=>o.id===offer.offerId).price,120000);
      const refilledToken=createVoucherBatch('seller',offer.offerId,1,secret);
      const refilledBatch=readVoucherBatch(refilledToken,'seller',secret);
      const refill={key:voucherPrefix(refilledBatch.id)+'1',etag:'third'};
      try {
        runtime[context]={env:{REVIEW_PHOTOS:{list:async()=>({objects:[refill],truncated:false})}}};
        await perform('offer.save',{...input,offerId:offer.offerId,quantity:3,voucherUploadToken:refilledToken,voucherSerials:['PRIVATE-NO-3']},'seller');
      } finally {
        if (previousContext===undefined) delete runtime[context];
        else runtime[context]=previousContext;
      }
      const withStock=(await snapshot(users.admin)).offers.find((o:any)=>o.id===offer.offerId);
      assert.equal(withStock.voucherFileCount,3);
      assert.equal(withStock.itemReviews.length,1);
      assert.equal((await snapshot()).offers.some((o:any)=>o.id===offer.offerId),false);
      await perform('offer.verifyItem',{unitId:withStock.itemReviews[0].id},'admin');
      await perform('offer.review',{offerId:offer.offerId,status:'approved'},'admin');
      assert.equal((await snapshot()).offers.find((o:any)=>o.id===offer.offerId).available,2);
      assert.equal((await snapshot(users.buyer)).orders.find((o:any)=>o.id===ordered.orderId).delivery.fileCount,1);
      for (const [key,value] of Object.entries(voucherDetails)) assert.deepEqual(published[key],value);
      assert.doesNotMatch(JSON.stringify(published),/PRIVATE-(?:SAMPLE|NUMBER)/);
      // Buyers never see partner identity in public offers or their own orders.
      for (const leaked of ['storeId','storeName','reviewOwner','source']) assert.equal(published[leaked],undefined);
      const buyerOrder=(await snapshot(users.buyer)).orders.find((o:any)=>o.id===ordered.orderId);
      assert.equal(buyerOrder.storeId,undefined);assert.equal(buyerOrder.snapshot.storeName,undefined);assert.equal(buyerOrder.snapshot.storeId,undefined);assert.equal(buyerOrder.snapshot.cost,undefined);
      assert.equal((await query('select snapshot from orders where id=$1',[ordered.orderId])).rows[0].snapshot.cost,input.cost);
      assert.equal((await snapshot(users.buyer)).stores.length,0);
      assert.ok((await snapshot(users.seller)).orders.find((o:any)=>o.id===ordered.orderId).storeId);
      // Admin stock search by exact printed No. and delivery history.
      const {adminVoucherStock,adminDeliveryHistory}=await import('../lib/admin-stock');
      const deliveredUnit=(await adminVoucherStock({q:ordered.orderId})).items;
      assert.equal(deliveredUnit.length,1);assert.equal(deliveredUnit[0].status,'delivered');assert.match(deliveredUnit[0].number,/^PRIVATE-NO-[12]$/);
      const exact=(await adminVoucherStock({no:deliveredUnit[0].number})).items;
      assert.deepEqual(exact.map((i:any)=>i.id),[deliveredUnit[0].id]);
      assert.equal((await adminVoucherStock({no:'NOT-A-REAL-NO'})).items.length,0);
      const history=(await adminDeliveryHistory({q:ordered.orderId})).items;
      assert.equal(history.length,1);assert.deepEqual(history[0].numbers,[deliveredUnit[0].number]);assert.match(history[0].dispatchedBy??'',/seller/i);
      // A delivered No. cannot be assigned to another order; a resend reuses the original No.
      const second=await buy(offer.offerId);await perform('order.pay',second);
      assert.equal((await snapshot()).offers.find((o:any)=>o.id===offer.offerId).available,1);
      const third=await buy(offer.offerId,1,'buyer2');
      // While all manual units are reserved/paid, the offer is hidden publicly and cannot shrink below committed stock.
      assert.equal((await snapshot()).offers.some((o:any)=>o.id===offer.offerId),false);
      await assert.rejects(perform('offer.save',{...input,offerId:offer.offerId,quantity:2},'seller'),/ชุดไฟล์|ผูกกับออเดอร์/);
      await perform('order.cancel',third,'buyer2');
      assert.equal((await snapshot()).offers.find((o:any)=>o.id===offer.offerId).available,1);
      await assert.rejects(perform('order.send',{...second,unitIds:[deliveredUnit[0].id]},'seller'),/ไม่พร้อมส่ง|จัดสรรแล้ว/);
      const free=(await query("select id from voucher_units where offer_id=$1 and status='available' and reviewed_at is not null order by id limit 1",[offer.offerId])).rows[0].id;
      assert.equal((await perform('order.send',{...second,unitIds:[free]},'seller')).status,'sent');
      const {caseId}=await perform('case.open',{orderId:ordered.orderId,reason:'ไฟล์เปิดไม่ได้'});
      await perform('case.resolve',{caseId,resolution:'resend',reason:'ส่งไฟล์เดิมอีกครั้ง'},'admin');
      assert.equal((await perform('order.send',{orderId:ordered.orderId},'seller')).status,'sent');
      assert.deepEqual((await query("select id from voucher_units where order_id=$1",[ordered.orderId])).rows.map((r:any)=>r.id),[deliveredUnit[0].id]);
      const resent=(await adminDeliveryHistory({q:ordered.orderId})).items;
      assert.equal(resent.length,2);assert.equal(resent[0].resend,true);
      await assert.rejects(perform('settings.save',{feeBps:0},'buyer'),/ผู้ดูแล/);
    });
    await t.test('equivalent batches reserve together and deliver only their reserved serials',async()=>{
      const {sealSerial}=await import('../lib/voucher-serial');
      const source='offer-private-docs-test';
      for(const [index,cost] of [[1,50000],[2,70000]] as const){
        const offerId=`batch-multi-${index}`;
        await query(`insert into offers(id,hotel_id,store_id,status,room,price,quantity,type,expires,data,private_cost)
          select $1,hotel_id,store_id,'approved',room,price,2,type,expires,data,$2 from offers where id=$3`,[offerId,cost,source]);
        for(let slot=1;slot<=2;slot++){
          const unitId=`unit-multi-${index}-${slot}`,serial=sealSerial(`MULTI-${index}-${slot}`,unitId);
          await query(`insert into voucher_units(id,offer_id,status,document_key,storage_driver,document_fingerprint,private_serial,private_serial_hash,reviewed_at)
            values($1,$2,'available',$3,'r2',$4,$5,$6,now())`,[unitId,offerId,`voucher/multi-${index}/${slot}`,`multi-${index}-${slot}`,serial.sealed,serial.fingerprint]);
        }
      }
      const order=await buy('batch-multi-1',3);
      assert.deepEqual((await query('select offer_id,quantity from order_lots where order_id=$1 order by offer_id',[order.orderId])).rows,
        [{offer_id:'batch-multi-1',quantity:2},{offer_id:'batch-multi-2',quantity:1}]);
      const placed=(await query('select unit_price,fee,snapshot from orders where id=$1',[order.orderId])).rows[0];
      assert.equal(placed.fee,Math.round(Math.max(0,placed.unit_price-50000)*2*0.1)+Math.round(Math.max(0,placed.unit_price-70000)*0.1));
      await assert.rejects(buy('batch-multi-1',3,'buyer2'),/คงเหลือ/);
      assert.equal((await snapshot()).offers.filter((o:any)=>o.id.startsWith('batch-multi-')).reduce((n:number,o:any)=>n+o.available,0),1);
      await perform('order.pay',order);
      await assert.rejects(perform('order.send',{...order,unitIds:['unit-multi-1-1','unit-multi-2-1','unit-multi-2-2']},'seller'),/ล็อต/);
      assert.equal((await perform('order.send',{...order,unitIds:['unit-multi-1-1','unit-multi-1-2','unit-multi-2-1']},'seller')).status,'sent');
      assert.equal((await perform('order.send',{...order,unitIds:['unit-multi-1-1','unit-multi-1-2','unit-multi-2-1']},'seller')).status,'sent');
      assert.equal((await query("select count(*)::int n from voucher_units where order_id=$1 and status='delivered'",[order.orderId])).rows[0].n,3);
      assert.equal((await query('select count(*)::int n from deliveries where order_id=$1',[order.orderId])).rows[0].n,1);
    });
    await t.test('drafts are private, editable, and copied without inventory',async()=>{
      const {offerId}=await perform('offer.draft',{room:'ห้องทดสอบ'},'seller');
      assert.equal((await snapshot()).offers.some((o:any)=>o.id===offerId),false);
      assert.equal((await snapshot(users.seller)).offers.find((o:any)=>o.id===offerId)?.room,'ห้องทดสอบ');
      await assert.rejects(perform('offer.draft',{offerId,room:'foreign'},'seller2'),/ไม่มีสิทธิ์/);
      await assert.rejects(perform('offer.review',{offerId,status:'approved'},'admin'),/สถานะ/);
      const copy=await perform('offer.duplicate',{offerId:'movenpick-1'},'seller');
      assert.equal((await query('select count(*)::int n from voucher_units where offer_id=$1',[copy.offerId])).rows[0].n,0);
      assert.equal((await snapshot(users.seller)).offers.find((o:any)=>o.id===copy.offerId)?.status,'draft');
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
    await t.test('Opn test confirmation rejects wrong amount and is idempotent after verified payment',async()=>{
      const oldMode=process.env.PAYMENTS_MODE,oldKey=process.env.OPN_TEST_SECRET_KEY,oldFetch=globalThis.fetch;
      process.env.PAYMENTS_MODE='opn_test';process.env.OPN_TEST_SECRET_KEY='skey_test_integration123';
      let providerCharge:any,chargeCount=0;
      try{
        globalThis.fetch=async(input,init)=>{
          const path=new URL(String(input)).pathname;
          if(path==='/charges'&&init?.method==='POST'){
            const form=new URLSearchParams(String(init.body));
            const chargeId='chrg_test_integration'+(++chargeCount);
            providerCharge={object:'charge',id:chargeId,livemode:false,amount:Number(form.get('amount')),currency:'THB',status:'pending',paid:false,metadata:{order_id:form.get('metadata[order_id]')},source:{type:'promptpay',scannable_code:{image:{download_uri:`https://api.omise.co/charges/${chargeId}/documents/docu_test_integration123/downloads/ABC123`}}}};
            return Response.json(providerCharge);
          }
          if(path==='/charges/'+providerCharge.id)return Response.json(providerCharge);
          throw new Error('unexpected provider request');
        };
        const {orderId}=await buy('movenpick-5');
        await assert.rejects(perform('order.pay',{orderId}),/ผู้ให้บริการ/);
        await assert.rejects(startOpnTestPayment(orderId,users.buyer2),/ไม่พบคำสั่งซื้อ/);
        const started=await startOpnTestPayment(orderId,users.buyer);
        assert.equal(started.status,'pending');assert.match(started.qrUrl,/api\.omise\.co/);
        providerCharge={...providerCharge,status:'successful',paid:true,amount:providerCharge.amount+1};
        await assert.rejects(verifyOpnTestPayment(orderId),/ไม่ตรง/);
        assert.equal((await query('select count(*)::int n from payments where order_id=$1',[orderId])).rows[0].n,0);
        providerCharge={...providerCharge,amount:providerCharge.amount-1};
        const first=await verifyOpnTestPayment(orderId),repeat=await verifyOpnTestPayment(orderId);
        assert.equal(first.status,'paid');assert.equal(repeat.status,'paid');
        assert.equal((await query('select count(*)::int n from payments where order_id=$1',[orderId])).rows[0].n,1);
        assert.equal((await query("select count(*)::int n from ledger where order_id=$1 and kind='hold'",[orderId])).rows[0].n,1);
        const nextOffer=(await query(`select o.id from offers o join stores s on s.id=o.store_id
          where o.status='approved' and s.status='approved' and o.expires>(now() at time zone 'Asia/Bangkok')::date
          and exists(select 1 from voucher_units u where u.offer_id=o.id and u.status='available')
          and o.id<>'movenpick-5' limit 1`)).rows[0].id;
        const late=await buy(nextOffer);
        await startOpnTestPayment(late.orderId,users.buyer);
        await query("update orders set expires_at=now()-interval '1 minute' where id=$1",[late.orderId]);
        providerCharge={...providerCharge,status:'successful',paid:true};
        assert.equal((await verifyOpnTestPayment(late.orderId)).status,'late');
        assert.equal((await query('select count(*)::int n from payments where order_id=$1',[late.orderId])).rows[0].n,0);
        assert.equal((await query('select status from orders where id=$1',[late.orderId])).rows[0].status,'expired');
      }finally{
        globalThis.fetch=oldFetch;
        if(oldMode===undefined)delete process.env.PAYMENTS_MODE;else process.env.PAYMENTS_MODE=oldMode;
        if(oldKey===undefined)delete process.env.OPN_TEST_SECRET_KEY;else process.env.OPN_TEST_SECRET_KEY=oldKey;
      }
    });
    await t.test('bank transfer slip requires admin reconciliation before delivery',async()=>{
      const {orderId}=await buy('movenpick-2');
      await query("update orders set payment_method='bank_transfer',status='payment_review' where id=$1",[orderId]);
      await query("insert into bank_transfer_proofs(order_id,slip_key,slip_driver) values($1,$2,'r2')",[orderId,'transfer-slips/'+orderId+'/test']);
      await assert.rejects(perform('order.pay',{orderId}),/ผู้ให้บริการ/);
      await assert.rejects(perform('bank_transfer.review',{orderId,decision:'approve',reason:'matched'},'seller'),/ผู้ดูแล/);
      assert.equal((await query('select count(*)::int n from payments where order_id=$1',[orderId])).rows[0].n,0);
      await perform('bank_transfer.review',{orderId,decision:'approve',reason:'ตรวจยอดเข้าบัญชีแล้ว'},'admin');
      assert.equal((await query('select count(*)::int n from payments where order_id=$1',[orderId])).rows[0].n,1);
      assert.equal((await query('select status from orders where id=$1',[orderId])).rows[0].status,'paid');
      await assert.rejects(perform('bank_transfer.review',{orderId,decision:'approve',reason:'ซ้ำ'},'admin'),/ไม่อยู่ระหว่างตรวจ/);
      const second=await buy('movenpick-2');
      await query("update orders set payment_method='bank_transfer',status='payment_review' where id=$1",[second.orderId]);
      await query("insert into bank_transfer_proofs(order_id,slip_key,slip_driver) values($1,$2,'r2')",[second.orderId,'transfer-slips/'+second.orderId+'/test']);
      await perform('bank_transfer.review',{orderId:second.orderId,decision:'reject',reason:'ไม่พบยอดโอน'},'admin');
      assert.equal((await query('select status from orders where id=$1',[second.orderId])).rows[0].status,'cancelled');
      assert.equal((await query('select count(*)::int n from voucher_units where order_id=$1',[second.orderId])).rows[0].n,0);
    });
    await t.test('daily seller notices catch low stock and seven-day expiry only once',async()=>{
      const offer=(await query(`select o.id from offers o join stores s on s.id=o.store_id
        where o.status='approved' and s.status='approved'
        and exists(select 1 from voucher_units u where u.offer_id=o.id and u.status='available') limit 1`)).rows[0];
      assert.ok(offer);
      await query("update offers set expires=(now() at time zone 'Asia/Bangkok')::date+7 where id=$1",[offer.id]);
      await query(`update voucher_units set status='blocked' where offer_id=$1 and status='available'
        and id<>(select id from voucher_units where offer_id=$1 and status='available' order by id limit 1)`,[offer.id]);
      await queueSellerNotices();await queueSellerNotices();
      const notices=(await query(`select kind,dedupe_key from notifications
        where dedupe_key like $1 order by kind`,[offer.id+':%'])).rows;
      assert.equal(notices.filter((item:any)=>item.kind==='expiry'&&item.dedupe_key.endsWith(':7')).length,1);
      assert.equal(notices.filter((item:any)=>item.kind==='low-stock'&&item.dedupe_key.endsWith(':1')).length,1);
    });
  }finally{await pool.end();}
});
