/** Explicitly authorized HTTP smoke against only the reserved production demo accounts/items. */
import {randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {PRODUCTION_PROJECT_REF} from '../lib/env-schema.mjs';
import {accountDefinitions,buildWebDemoCatalog,readPrivateAccounts,WEB_DEMO_ORIGIN,WebDemoError} from './seed-web-demo';

const voucherMarker='WEBDEMO-SMOKE-NO-STAY-';
type Account=NonNullable<Awaited<ReturnType<typeof readPrivateAccounts>>>['accounts'][number];
type HttpResult={status:number;data:any};
function check(condition:unknown,message:string):asserts condition{if(!condition)throw new WebDemoError(message);}
export function assertSmokeTarget(values:Record<string,string|undefined>,args:string[]){
  check(values.APP_ENV==='production','HTTP smoke requires APP_ENV=production.');
  check(values.NEXT_PUBLIC_APP_URL===WEB_DEMO_ORIGIN,'HTTP smoke requires the exact approved Worker origin.');
  check(values.SUPABASE_PROJECT_REF===PRODUCTION_PROJECT_REF,'HTTP smoke requires the designated production project.');
  check(values.PAYMENTS_MODE==='simulated','HTTP smoke requires PAYMENTS_MODE=simulated.');
  check(args.includes('--confirm-production-web-demo-test'),'Add --confirm-production-web-demo-test to explicitly authorize demo-only HTTP reservations, simulated payment, delivery and receipt.');
}

/** Isolated in-memory cookie jar. Redirects never receive a password, cookie, or CSRF token. */
export class DemoHttpSession{
  private cookie='';
  private csrf='';
  private accountId='';
  constructor(private readonly transport:typeof fetch=fetch){}
  private async send(path:string,input?:Record<string,unknown>):Promise<HttpResult&{headers:Headers}>{
    const url=new URL(path,WEB_DEMO_ORIGIN);
    check(path.startsWith('/api/')&&url.origin===WEB_DEMO_ORIGIN&&!url.hash,'HTTP smoke refused an unexpected API destination.');
    const headers=new Headers({'accept':'application/json','cache-control':'no-cache'});
    if(this.cookie)headers.set('cookie',this.cookie);
    if(input){
      headers.set('content-type','application/json');headers.set('origin',WEB_DEMO_ORIGIN);
      if(this.csrf)headers.set('x-csrf-token',this.csrf);
    }
    const response=await this.transport(url.toString(),{method:input?'POST':'GET',headers,body:input?JSON.stringify(input):undefined,redirect:'error',credentials:'omit',signal:AbortSignal.timeout(45000)});
    let data:any;
    try{data=await response.json();}catch{throw new WebDemoError('HTTP smoke received a non-JSON API response; response contents were not printed.');}
    return {status:response.status,data,headers:response.headers};
  }
  async get(path:string):Promise<HttpResult>{const {status,data}=await this.send(path);return {status,data};}
  async post(path:string,input:Record<string,unknown>):Promise<HttpResult>{const {status,data}=await this.send(path,input);return {status,data};}
  async login(account:Account){
    const definition=accountDefinitions.find(a=>a.id===account.id&&a.email===account.email&&a.role===account.role);
    check(definition,'HTTP smoke refused a non-demo login identity.');
    const result=await this.send('/api/auth',{action:'login',email:account.email,password:account.password});
    check(result.status===200,'Demo login failed; HTTP '+result.status+'. Credentials and response contents were not printed.');
    check(result.data.me?.id===account.id&&result.data.me?.email===account.email&&result.data.me?.role===account.role,'Demo login returned an unexpected identity.');
    check(typeof result.data.csrf==='string'&&/^[a-f0-9]{64}$/.test(result.data.csrf),'Demo login did not return a valid CSRF token.');
    const cookies=result.headers.getSetCookie();
    const session=cookies.find(value=>value.startsWith('letsgoja_session='));
    check(session&&/;\s*Secure(?:;|$)/i.test(session)&&/;\s*HttpOnly(?:;|$)/i.test(session)&&/;\s*SameSite=Lax(?:;|$)/i.test(session),'Demo session cookie must be Secure, HttpOnly and SameSite=Lax.');
    check(/;\s*Path=\/(?:;|$)/i.test(session)&&!/(?:^|;)\s*Domain=/i.test(session),'Demo session cookie must be scoped to this host and root path.');
    const value=session.split(';')[0];
    check(/^letsgoja_session=[a-f0-9]{64}$/.test(value),'Demo session cookie has an invalid token format.');
    this.cookie=value;this.csrf=result.data.csrf;this.accountId=account.id;
  }
  async state(){
    const result=await this.get('/api/state');
    check(result.status===200,'Snapshot failed; HTTP '+result.status+'.');
    check(result.data.config?.appEnv==='production'&&result.data.config?.appUrl===WEB_DEMO_ORIGIN,'Snapshot is not from the approved production origin.');
    if(this.accountId)check(result.data.me?.id===this.accountId&&result.data.csrf===this.csrf,'Authenticated snapshot lost its own demo session.');
    else check(result.data.me===null,'Anonymous HTTP smoke unexpectedly received an authenticated state.');
    return result.data;
  }
  async logout(){
    if(!this.cookie)return;
    const result=await this.post('/api/auth',{action:'logout'});
    check(result.status===200,'Demo session logout failed; HTTP '+result.status+'.');
    this.cookie='';this.csrf='';this.accountId='';
  }
}

const requireOk=(result:HttpResult,step:string)=>{check(result.status===200,step+' failed; HTTP '+result.status+'. Response contents were not printed.');return result.data.result;};
const findOrder=(state:any,orderId:string)=>state.orders.find((o:any)=>o.id===orderId);
function safeOrder(order:any,allowedOffers:Set<string>,buyerId:string){
  check(order&&allowedOffers.has(order.offerId)&&order.buyerId===buyerId&&order.storeId?.startsWith('webdemo-store-')&&order.snapshot?.hotelId?.startsWith('webdemo-'),'HTTP smoke refused to mutate an order outside its demo account/catalogue.');
}

async function reservationRace(buyers:DemoHttpSession[],allowedOffers:Set<string>,report:(message:string)=>void){
  const offerId='webdemo-movenpick-5';
  check(allowedOffers.has(offerId),'Race offer is outside the approved demo catalogue.');
  const before=await Promise.all(buyers.map(b=>b.state()));
  check(before.every(s=>s.offers.find((o:any)=>o.id===offerId)?.available===1),'Race requires exactly one available unit of webdemo-movenpick-5; no inventory is reset by this test.');
  const priorIds=before.map(s=>new Set<string>(s.orders.map((o:any)=>o.id)));
  const reservations=new Map<string,{client:DemoHttpSession;buyerId:string}>();
  let raceError:unknown;
  try{
    const outcomes=await Promise.allSettled(buyers.map(b=>b.post('/api/actions',{action:'checkout',offerId,quantity:1})));
    for(let i=0;i<outcomes.length;i++){
      const outcome=outcomes[i];
      if(outcome.status==='fulfilled'&&outcome.value.status===200){
        const orderId=outcome.value.data.result?.orderId;
        check(typeof orderId==='string'&&/^LGJ-[a-f0-9-]{36}$/.test(orderId),'Race returned an unexpected order identifier.');
        reservations.set(orderId,{client:buyers[i],buyerId:before[i].me.id});
      }
    }
    check(outcomes.every(o=>o.status==='fulfilled'),'A race request had a transport failure; newly visible demo reservations will be cancelled.');
    const statuses=outcomes.map(o=>(o as PromiseFulfilledResult<HttpResult>).value.status).sort((a,b)=>a-b);
    check(statuses[0]===200&&statuses[1]===409&&reservations.size===1,'Inventory race failed: exactly one demo buyer must win and the other must receive HTTP 409.');
  }catch(error){raceError=error;}
  finally{
    // Recover an order whose response was interrupted, then release only new orders
    // for this exact demo race offer and these exact demo buyer accounts.
    for(let i=0;i<buyers.length;i++){
      const state=await buyers[i].state();
      for(const order of state.orders){
        if(order.offerId===offerId&&order.status==='reserved'&&!priorIds[i].has(order.id)){
          safeOrder(order,allowedOffers,before[i].me.id);
          reservations.set(order.id,{client:buyers[i],buyerId:before[i].me.id});
        }
      }
    }
    for(const [orderId,owner] of reservations){
      const order=findOrder(await owner.client.state(),orderId);
      safeOrder(order,allowedOffers,owner.buyerId);
      check(order.offerId===offerId&&order.status==='reserved','Race cleanup found an unexpected demo order state.');
      requireOk(await owner.client.post('/api/actions',{action:'order.cancel',orderId}),'Race reservation cleanup');
    }
    const after=await buyers[0].state();
    check(after.offers.find((o:any)=>o.id===offerId)?.available===1,'Race cleanup did not restore the demo unit to available.');
  }
  if(raceError)throw raceError;
  report('PASS concurrent reservation: webdemo-movenpick-5; one winner, one HTTP 409, winner cancelled, available=1.');
}

export async function testWebDemo(args=process.argv.slice(2),report:(message:string)=>void=console.log){
  assertSmokeTarget(process.env,args);
  const manifest=await readPrivateAccounts();
  check(manifest,'Private demo account file is missing. This smoke test never seeds or resets accounts.');
  const catalog=await buildWebDemoCatalog();
  const allowedOffers=new Set(catalog.offers.map(o=>o.id));
  const publicClient=new DemoHttpSession();
  const publicState=await publicClient.state();
  check(publicState.settings?.feeBps===1000,'Expected the existing 1000 bps platform fee; smoke never changes it.');
  const search=publicState.hotels.filter((h:any)=>h.id.startsWith('webdemo-')&&[h.name,h.thai,h.aliases].join(' ').normalize('NFKC').toLowerCase().includes('movenpick'));
  check(search.length===1&&search[0].id==='webdemo-movenpick'&&search[0].name.startsWith('[DEMO]'),'Demo search could not find the visibly labelled hotel.');
  const comparisons=publicState.offers.filter((o:any)=>o.hotelId===search[0].id&&allowedOffers.has(o.id));
  check(comparisons.length>=3&&new Set(comparisons.map((o:any)=>o.storeId)).size>=3,'Same-hotel comparison requires at least three offers from different demo stores.');
  check(comparisons.every((o:any)=>o.terms?.includes('ไม่มีสิทธิ์เข้าพักจริง')&&o.price>0),'Compared demo offers must clearly deny actual stay rights.');
  check(!publicState.admin&&publicState.orders.length===0&&!JSON.stringify(publicState).includes(voucherMarker),'Public snapshot exposes private demo order/voucher data.');
  report(`PASS search and comparison: webdemo-movenpick; ${comparisons.length} offers, ${new Set(comparisons.map((o:any)=>o.storeId)).size} demo stores.`);
  const clients={buyer:new DemoHttpSession(),buyer2:new DemoHttpSession(),seller:new DemoHttpSession(),admin:new DemoHttpSession()};
  let flowOrderId='';
  let flowCompleted=false;
  let failure:unknown;
  try{
    for(const key of ['buyer','buyer2','seller','admin'] as const){
      const credentials=manifest.accounts.find(a=>a.key===key);
      check(credentials,'A required demo account is missing from the private file.');
      await clients[key].login(credentials);
    }
    report('PASS demo buyer, second buyer, seller and admin logins; Secure cookies and CSRF captured privately.');
    const state=await clients.buyer.state();
    check(state.offers.find((o:any)=>o.id==='webdemo-movenpick-5')?.available===1,'Race demo unit must be available before starting the paid flow.');
    // Reuse our previously completed, clearly marked smoke delivery on repeat runs.
    // This preserves seeded stock and financial history instead of resetting them.
    const previous=state.orders.find((o:any)=>['received','sent'].includes(o.status)&&o.offerId==='webdemo-movenpick-1'&&o.buyerId==='webdemo-buyer'&&o.storeId==='webdemo-store-hello'&&o.delivery?.codes?.length===1&&o.delivery.codes[0].startsWith(voucherMarker));
    if(previous){safeOrder(previous,allowedOffers,'webdemo-buyer');flowOrderId=previous.id;}
    else{
      const offer=state.offers.find((o:any)=>o.id==='webdemo-movenpick-1');
      check(offer&&allowedOffers.has(offer.id)&&offer.storeId==='webdemo-store-hello'&&offer.type==='digital'&&offer.available>=1,'Paid smoke flow requires an available webdemo-movenpick-1 digital unit; it never replenishes stock.');
      const result=requireOk(await clients.buyer.post('/api/actions',{action:'checkout',offerId:offer.id,quantity:1}),'Demo checkout');
      check(typeof result?.orderId==='string'&&/^LGJ-[a-f0-9-]{36}$/.test(result.orderId),'Checkout returned an unexpected order identifier.');
      flowOrderId=result.orderId;
      const reserved=findOrder(await clients.buyer.state(),flowOrderId);
      safeOrder(reserved,allowedOffers,'webdemo-buyer');
      check(reserved.status==='reserved'&&reserved.quantity===1&&reserved.storeId==='webdemo-store-hello','Checkout did not reserve the intended demo unit.');
      check(reserved.delivery.codes.length===0,'An undelivered demo voucher was visible before payment.');
      check((await clients.buyer2.get('/api/vouchers/'+flowOrderId)).status===403,'Second demo buyer could access another buyer’s private voucher.');
      requireOk(await clients.buyer.post('/api/actions',{action:'order.pay',orderId:flowOrderId}),'Simulated demo payment');
      const sellerState=await clients.seller.state();
      const paid=findOrder(sellerState,flowOrderId);
      safeOrder(paid,allowedOffers,'webdemo-buyer');
      check(paid.status==='paid'&&paid.storeId==='webdemo-store-hello','Demo seller did not receive the paid order.');
      const code=voucherMarker+randomUUID();
      requireOk(await clients.seller.post('/api/actions',{action:'order.send',orderId:flowOrderId,codes:[code]}),'Demo seller delivery');
    }
    const voucher=await clients.buyer.get('/api/vouchers/'+flowOrderId);
    check(voucher.status===200&&voucher.data.simulated===true&&voucher.data.vouchers?.length===1&&voucher.data.vouchers[0].startsWith(voucherMarker),'Buyer did not receive the private simulated demo voucher.');
    check((await clients.buyer2.get('/api/vouchers/'+flowOrderId)).status===403,'Second demo buyer could access the delivered private voucher.');
    const beforeReceipt=findOrder(await clients.buyer.state(),flowOrderId);
    safeOrder(beforeReceipt,allowedOffers,'webdemo-buyer');
    check(['sent','received'].includes(beforeReceipt.status),'Demo order was not ready for buyer receipt.');
    requireOk(await clients.buyer.post('/api/actions',{action:'order.receive',orderId:flowOrderId}),'Demo buyer receipt');
    const admin=await clients.admin.state(),order=findOrder(admin,flowOrderId);
    safeOrder(order,allowedOffers,'webdemo-buyer');
    check(order.status==='received'&&order.quantity===1&&order.shippingFee===0&&order.feeBps===1000,'Admin did not see the expected completed digital demo sale.');
    const subtotal=299000,fee=29900,net=269100;
    check(order.subtotal===subtotal&&order.total===subtotal&&order.fee===fee&&order.net===net,'Demo order fee/net arithmetic differs from the 10% fee and seeded 2990 baht price.');
    const entries=admin.admin?.ledger?.filter((entry:any)=>entry.order_id===flowOrderId);
    check(Array.isArray(entries)&&entries.length===3,'Admin ledger must contain one hold, one fee and one payout for the demo order.');
    for(const [kind,amount] of [['hold',subtotal],['fee',fee],['payout',net]] as const){
      const matched=entries.filter((entry:any)=>entry.kind===kind&&entry.store_id==='webdemo-store-hello');
      check(matched.length===1&&Number(matched[0].amount)===amount,'Admin demo ledger amount or uniqueness check failed for '+kind+'.');
    }
    flowCompleted=true;
    report(`PASS simulated checkout, seller private delivery and buyer receipt: webdemo-movenpick-1; fee=${fee} satang, seller net=${net} satang${previous?' (existing marked smoke sale verified)':''}.`);
    await reservationRace([clients.buyer,clients.buyer2],allowedOffers,report);
    const finalPublic=await publicClient.state();
    check(finalPublic.orders.length===0&&!JSON.stringify(finalPublic).includes(voucherMarker),'Final anonymous snapshot exposed private demo vouchers.');
    report('PASS public voucher privacy and admin demo ledger verification. No real hotel, offer or account was mutated.');
  }catch(error){failure=error;}
  finally{
    if(flowOrderId&&!flowCompleted){
      try{
        const pending=findOrder(await clients.buyer.state(),flowOrderId);
        safeOrder(pending,allowedOffers,'webdemo-buyer');
        if(pending.status==='reserved')requireOk(await clients.buyer.post('/api/actions',{action:'order.cancel',orderId:flowOrderId}),'Incomplete demo reservation cleanup');
        else report('INFO incomplete paid/sent demo flow preserved for inspection: webdemo-movenpick-1.');
      }catch{failure??=new WebDemoError('Incomplete demo flow cleanup failed; inspect only the webdemo buyer’s orders.');}
    }
    const logouts=await Promise.allSettled(Object.values(clients).map(client=>client.logout()));
    if(logouts.some(r=>r.status==='rejected'))failure??=new WebDemoError('A demo session could not be logged out after the smoke test.');
  }
  if(failure)throw failure;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  testWebDemo().catch(error=>{
    console.error(error instanceof WebDemoError?error.message:'HTTP demo smoke stopped after a transport or filesystem error; credentials, cookies, CSRF tokens and response bodies were not printed.');
    process.exitCode=1;
  });
}
