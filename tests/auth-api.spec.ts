import {test,expect} from '@playwright/test';

test('login mode must match the account before a session is created',async({playwright,baseURL})=>{
 const ctx=await playwright.request.newContext({baseURL});
 const post=(email:string,loginMode:string)=>ctx.post('/api/auth',{data:{action:'login',email,password:'LetsGoJa!2026',loginMode},headers:{origin:baseURL!}});
 try{
  expect((await post('seller2@letsgoja.test','buyer')).status()).toBe(403);
  expect((await (await ctx.get('/api/state')).json()).me).toBeNull();
  expect((await post('buyer@letsgoja.test','partner')).status()).toBe(403);
  expect((await (await ctx.get('/api/state')).json()).me).toBeNull();
  expect((await post('seller2@letsgoja.test','partner')).ok()).toBeTruthy();
  expect((await (await ctx.get('/api/state')).json()).me.role).toBe('seller');
 }finally{await ctx.dispose();}
});

test('HTTP sessions, LINE identity linking, CSRF and private voucher access',async({playwright,baseURL})=>{
 const a=await playwright.request.newContext({baseURL}),b=await playwright.request.newContext({baseURL});
 const origin=baseURL!;
 const post=async(ctx:typeof a,path:string,data:any,csrf?:string)=>ctx.post(path,{data,headers:{origin,...(csrf?{'x-csrf-token':csrf}:{})}});
 const state=async(ctx:typeof a)=>(await ctx.get('/api/state')).json();
 try{
  expect((await post(a,'/api/auth',{action:'login',email:'buyer@letsgoja.test',password:'wrong',loginMode:'buyer'})).status()).toBe(401);
  const login=await post(a,'/api/auth',{action:'register',email:`api-${Date.now()}@letsgoja.test`,password:'LetsGoJa!2026',name:'ผู้ซื้อทดสอบ API',role:'admin'});expect(login.ok()).toBeTruthy();
  const cookies=(await a.storageState()).cookies;const session=cookies.find(c=>c.name==='letsgoja_session');expect(session?.httpOnly).toBe(true);expect(session?.sameSite).toBe('Lax');
  let s=await state(a);const buyerId=s.me.id;expect(s.me.role).toBe('buyer');
  expect((await post(a,'/api/actions',{action:'settings.save',feeBps:0},s.csrf)).status()).toBe(403);
  expect((await post(a,'/api/auth',{action:'profile',name:'ชื่อทดสอบ',role:'admin'})).status()).toBe(403);
  expect((await a.post('/api/actions',{data:{action:'favorite.toggle',hotelId:'movenpick'},headers:{origin:'https://evil.example','x-csrf-token':s.csrf}})).status()).toBe(403);
  const saved=await post(a,'/api/auth',{action:'profile',name:'นักเดินทางทดสอบ',phone:'0800000001',address:'99 กรุงเทพฯ',role:'admin'},s.csrf);expect(saved.ok()).toBeTruthy();
  s=await state(a);expect(s.me.role).toBe('buyer');
  const availableOffer=s.offers.find((o:any)=>o.available>=1&&o.type==='digital');expect(availableOffer).toBeTruthy();
  const orderResponse=await post(a,'/api/actions',{action:'checkout',offerId:availableOffer.id,quantity:1},s.csrf);expect(orderResponse.ok()).toBeTruthy();const orderId=(await orderResponse.json()).result.orderId;
  expect((await post(b,'/api/auth',{action:'login',email:'buyer2@letsgoja.test',password:'LetsGoJa!2026',loginMode:'buyer'})).ok()).toBeTruthy();
  const sb=await state(b);expect(sb.orders.some((o:any)=>o.id===orderId)).toBe(false);
  expect((await b.get('/api/vouchers/'+orderId)).status()).toBe(403);
  expect((await post(b,'/api/actions',{action:'order.pay',orderId},sb.csrf)).status()).toBe(403);
  const mockToken=(await (await post(a,'/api/line',{action:'mock-token',subject:`line-api-${Date.now()}`})).json()).token;
  const proofResponse=await post(a,'/api/line',{action:'verify',idToken:mockToken});expect(proofResponse.ok()).toBeTruthy();const proof=(await proofResponse.json()).proof;expect(proof).toBeTruthy();
  expect((await post(b,'/api/line',{action:'link',proof,confirm:true},sb.csrf)).status()).toBe(401);
  for(let i=0;i<2;i++)expect((await post(a,'/api/line',{action:'link',proof,confirm:true},s.csrf)).ok()).toBeTruthy();
  expect((await post(b,'/api/line',{action:'verify',idToken:mockToken})).status()).toBe(409);
  await post(a,'/api/auth',{action:'logout'},s.csrf);expect((await state(a)).me).toBeNull();
  const relogin=await post(a,'/api/line',{action:'verify',idToken:mockToken});expect(relogin.ok()).toBeTruthy();expect((await relogin.json()).me.id).toBe(buyerId);
  s=await state(a);expect(s.orders.some((o:any)=>o.id===orderId)).toBe(true);
  expect((await post(a,'/api/actions',{action:'order.cancel',orderId},s.csrf)).ok()).toBeTruthy();
 }finally{await a.dispose();await b.dispose();}
});

test('two authenticated buyer sessions race for one last voucher over HTTP',async({playwright,baseURL})=>{
 const contexts=await Promise.all([playwright.request.newContext({baseURL}),playwright.request.newContext({baseURL})]);
 const post=(i:number,data:any,csrf?:string)=>contexts[i].post('/api/actions',{data,headers:{origin:baseURL!,...(csrf?{'x-csrf-token':csrf}:{})}});
 try{
  for(let i=0;i<2;i++)expect((await contexts[i].post('/api/auth',{data:{action:'login',email:i?'buyer2@letsgoja.test':'buyer@letsgoja.test',password:'LetsGoJa!2026',loginMode:'buyer'},headers:{origin:baseURL!}})).ok()).toBeTruthy();
  const states=await Promise.all(contexts.map(async c=>(await c.get('/api/state')).json()));
  const offer=states[0].offers.find((o:any)=>o.available===1&&o.type==='digital');expect(offer).toBeTruthy();
  const results=await Promise.all([post(0,{action:'checkout',offerId:offer.id,quantity:1},states[0].csrf),post(1,{action:'checkout',offerId:offer.id,quantity:1},states[1].csrf)]);
  expect(results.map(r=>r.status()).sort()).toEqual([200,409]);
  const winner=results[0].ok()?0:1,orderId=(await results[winner].json()).result.orderId;
  for(let i=0;i<2;i++)expect((await post(winner,{action:'order.cancel',orderId},states[winner].csrf)).ok()).toBeTruthy();
  expect((await post(winner,{action:'order.pay',orderId},states[winner].csrf)).status()).toBe(409);
  const after=await (await contexts[0].get('/api/state')).json();expect(after.offers.find((o:any)=>o.id===offer.id).available).toBe(1);
 }finally{await Promise.all(contexts.map(c=>c.dispose()));}
});
