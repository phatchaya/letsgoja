/** Owner-authorized, additive production demo. Never calls migrations or the local seed. */
import {constants} from 'node:fs';
import {chmod,lstat,mkdir,open,readFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import type {PoolClient} from 'pg';
import {tx} from '../lib/db';
import {hashPassword,verifyPassword} from '../lib/security';
import {validateEnvironment,PRODUCTION_APP_ORIGIN,PRODUCTION_PROJECT_REF} from '../lib/env-schema.mjs';

export const WEB_DEMO_ORIGIN=PRODUCTION_APP_ORIGIN;
// This field records where credentials were issued; it is never a request destination.
const manifestOrigins = new Set([WEB_DEMO_ORIGIN, 'https://letsgoja.helloworld-go-official.workers.dev']);
export const WEB_DEMO_PRIVATE_FILE='.wrangler/production-test-accounts.json';
const projectRoot=fileURLToPath(new URL('..',import.meta.url));
export const DEMO_NOTICE='[DEMO / ข้อมูลสาธิต] ไม่มีสิทธิ์เข้าพักจริง ใช้ทดสอบระบบเท่านั้น ชำระเงินและยอดขายเป็นข้อมูลจำลอง';
export class WebDemoError extends Error {}
type Role='buyer'|'seller'|'admin';
const account=(key:string,name:string,role:Role)=>({key,id:'webdemo-'+key,email:'webdemo-'+key+'@letsgoja.test',name:'[DEMO] '+name,role});
export const accountDefinitions=[
  account('buyer','ผู้ซื้อสาธิต','buyer'),account('buyer2','ผู้ซื้อสาธิตคนที่สอง','buyer'),
  account('seller','เจ้าของร้านเที่ยวไปด้วยกัน','seller'),account('seller2','เจ้าของเอเจนซี่ออกไปสักวัน','seller'),
  account('seller-bag','เจ้าของร้านกระเป๋าสองใบ','seller'),account('seller-sea','เจ้าของร้านทะเลข้างทาง','seller'),
  account('seller-kid','เจ้าของร้านพาลูกออกเที่ยว','seller'),account('admin','ผู้ดูแลระบบสาธิต','admin'),
];
type DemoAccount=(typeof accountDefinitions)[number]&{password:string};
export type PrivateAccounts={version:1;projectRef:string;origin:string;createdAt:string;accounts:DemoAccount[]};
type ExistingAccount={id:string;email:string;role:string;password_hash:string};
const stores=[
  {key:'hello',name:'เที่ยวไปด้วยกัน',owner:'seller',type:'blogger'},
  {key:'day',name:'ออกไปสักวัน',owner:'seller2',type:'agency'},
  {key:'bag',name:'กระเป๋าสองใบ',owner:'seller-bag',type:'agency'},
  {key:'sea',name:'ทะเลข้างทาง',owner:'seller-sea',type:'blogger'},
  {key:'kid',name:'พาลูกออกเที่ยว',owner:'seller-kid',type:'blogger'},
].map(s=>({...s,id:'webdemo-store-'+s.key,ownerId:'webdemo-'+s.owner,name:'[DEMO] '+s.name}));

export function assertSeedTarget(values:Record<string,string|undefined>,args:string[]){
  if(values.APP_ENV!=='production')throw new WebDemoError('Web demo seed requires APP_ENV=production. The local seed guard is unchanged.');
  const env=validateEnvironment(values);
  if(values.SUPABASE_PROJECT_REF!==PRODUCTION_PROJECT_REF)throw new WebDemoError('Web demo seed requires the designated SUPABASE_PROJECT_REF.');
  if(!args.includes('--confirm-production-web-demo'))throw new WebDemoError('Add --confirm-production-web-demo to explicitly approve additive demo rows in the designated production project.');
  return env;
}

function validateManifest(value:unknown):PrivateAccounts{
  const data=value as PrivateAccounts;
  if(!data||data.version!==1||data.projectRef!==PRODUCTION_PROJECT_REF||!manifestOrigins.has(data.origin)||!Array.isArray(data.accounts)||data.accounts.length!==accountDefinitions.length)throw new WebDemoError('Private account file has an invalid demo identity or project.');
  for(const definition of accountDefinitions){
    const matches=data.accounts.filter(a=>a.key===definition.key);
    const a=matches[0];
    if(matches.length!==1||!a||a.id!==definition.id||a.email!==definition.email||a.role!==definition.role||a.name!==definition.name||typeof a.password!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(a.password))throw new WebDemoError('Private account file has an invalid demo identity or password format.');
  }
  if(new Set(data.accounts.map(a=>a.password)).size!==data.accounts.length)throw new WebDemoError('Private account passwords must be unique.');
  return data;
}

export async function readPrivateAccounts(root=projectRoot):Promise<PrivateAccounts|null>{
  const directory=resolve(root,'.wrangler');
  try{
    const d=await lstat(directory);
    if(!d.isDirectory()||d.isSymbolicLink())throw new WebDemoError('Private account directory must be a real directory.');
  }catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return null;throw error;}
  let handle;
  try{handle=await open(resolve(root,WEB_DEMO_PRIVATE_FILE),constants.O_RDONLY|constants.O_NOFOLLOW);}
  catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return null;throw error;}
  try{
    const info=await handle.stat();
    if(!info.isFile()||(info.mode&0o777)!==0o600)throw new WebDemoError('Private account file must be a regular file with mode 0600.');
    if(info.size>32768)throw new WebDemoError('Private account file is unexpectedly large.');
    let parsed:unknown;
    try{parsed=JSON.parse(await handle.readFile('utf8'));}catch{throw new WebDemoError('Private account file is invalid JSON.');}
    return validateManifest(parsed);
  }finally{await handle.close();}
}

/** Existing passwords are verified, never replaced. A missing private file is not a reset request. */
export async function ensurePrivateAccounts(existing:ExistingAccount[],root=projectRoot):Promise<PrivateAccounts>{
  let manifest=await readPrivateAccounts(root);
  if(!manifest&&existing.length)throw new WebDemoError('Demo accounts already exist but the private account file is missing; stop and recover that file instead of resetting passwords.');
  if(!manifest){
    manifest={version:1,projectRef:PRODUCTION_PROJECT_REF,origin:WEB_DEMO_ORIGIN,createdAt:new Date().toISOString(),accounts:accountDefinitions.map(a=>({...a,password:randomBytes(32).toString('base64url')}))};
    const directory=resolve(root,'.wrangler');
    await mkdir(directory,{recursive:true,mode:0o700});
    const info=await lstat(directory);
    if(!info.isDirectory()||info.isSymbolicLink())throw new WebDemoError('Private account directory must be a real directory.');
    const handle=await open(resolve(root,WEB_DEMO_PRIVATE_FILE),constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
    try{await handle.writeFile(JSON.stringify(manifest,null,2)+'\n');await handle.sync();}
    finally{await handle.close();}
    await chmod(resolve(root,WEB_DEMO_PRIVATE_FILE),0o600);
  }
  for(const row of existing){
    const definition=manifest.accounts.find(a=>a.id===row.id&&a.email===row.email&&a.role===row.role);
    if(!definition)throw new WebDemoError('An existing account conflicts with a reserved demo identity; no rows were overwritten.');
    if(!await verifyPassword(definition.password,row.password_hash))throw new WebDemoError('An existing demo password does not match the private account file; no passwords were reset.');
  }
  return manifest;
}

export async function buildWebDemoCatalog(now=new Date()){
  const memory=new Map<string,string>();
  const context:any={window:{},Date,Intl,localStorage:{getItem:(key:string)=>memory.get(key)??null,setItem:(key:string,value:string)=>memory.set(key,value)}};
  vm.runInNewContext(await readFile(resolve(projectRoot,'mockup/catalog.js'),'utf8'),context,{timeout:2000});
  const catalog=context.window.Catalog as {hotels:any[];offers:any[]};
  if(catalog.hotels.length!==10||catalog.offers.length!==24)throw new WebDemoError('Review the changed source catalogue before seeding production demo data.');
  const day=Math.floor((now.getTime()+7*3600000)/86400000);
  const date=(offset:number)=>new Date((day+offset)*86400000).toISOString().slice(0,10);
  const original=['HelloWorld','ออกไปสักวัน','กระเป๋าสองใบ','ทะเลข้างทาง','พาลูกออกเที่ยว'];
  const hotels=catalog.hotels.map(h=>({id:'webdemo-'+h.id,data:{...h,id:'webdemo-'+h.id,name:'[DEMO] '+h.name,thai:'[สาธิต] '+h.thai,description:DEMO_NOTICE+' — '+h.description,img:'/images/'+h.id+'.webp'}}));
  const offers=catalog.offers.map(o=>{
    const store=stores[original.indexOf(o.seller)];
    if(!store)throw new WebDemoError('Unknown seller in source demo catalogue.');
    const index=Number(o.id.slice(o.id.lastIndexOf('-')+1))-1;
    return {id:'webdemo-'+o.id,hotelId:'webdemo-'+o.hotelId,storeId:store.id,room:o.room,price:o.price*100,quantity:o.qty,type:o.type,expires:date([210,272,302][index%3]),data:{nights:o.nights,guests:o.guests,breakfast:o.breakfast,weekend:o.weekend,terms:DEMO_NOTICE+' — '+o.terms,review:DEMO_NOTICE+' — '+o.review,reviewOwner:store.name,source:DEMO_NOTICE+' (หลักฐานจำลองส่วนตัว)',blackouts:[date(90)],mandatoryFees:o.terms.includes('500 บาท')?50000:0,shippingFee:o.type==='paper'?5000:0,children:'ค่าเตียงเสริมและอาหารเช้าเด็กขึ้นอยู่กับอายุ กรุณาสอบถามโรงแรม',bookingNotice:'โทรจองล่วงหน้าอย่างน้อย 7 วัน',transfer:DEMO_NOTICE+' ไม่มีการโอนสิทธิ์เข้าพักจริง'}};
  });
  let stayOffset=14;
  while([5,6].includes(new Date((day+stayOffset)*86400000).getUTCDay()))stayOffset++;
  return {hotels,offers,stores,date,stayDate:date(stayOffset)};
}

/** Does not migrate, update, delete, replenish existing stock, or modify the fee setting. */
export async function seedWebDemoRows(client:PoolClient,catalog:Awaited<ReturnType<typeof buildWebDemoCatalog>>,manifest:PrivateAccounts){
  for(const a of manifest.accounts)await client.query('insert into users(id,email,password_hash,name,role,phone,address) values($1,$2,$3,$4,$5,$6,$7) on conflict do nothing',[a.id,a.email,await hashPassword(a.password),a.name,a.role,'0800000000','[DEMO] ที่อยู่สาธิต ไม่จัดส่งจริง']);
  for(const s of catalog.stores){
    const old=(await client.query('select owner_id,name from stores where id=$1',[s.id])).rows[0];
    if(old&&(old.owner_id!==s.ownerId||!old.name.startsWith('[DEMO]')))throw new WebDemoError('An existing store conflicts with a reserved demo identity.');
    await client.query("insert into stores(id,owner_id,name,type,status,bio,review_url,review_owner,coordinator,source) values($1,$2,$3,$4,'approved',$5,$6,$3,$7,$5) on conflict do nothing",[s.id,s.ownerId,s.name,s.type,DEMO_NOTICE,'https://example.com/webdemo/'+s.key,'[DEMO] ผู้ประสานงานสาธิต']);
  }
  for(const h of catalog.hotels){
    const old=(await client.query('select data from hotels where id=$1',[h.id])).rows[0];
    if(old&&(old.data.id!==h.id||!old.data.name?.startsWith('[DEMO]')))throw new WebDemoError('An existing hotel conflicts with a reserved demo identity.');
    await client.query('insert into hotels(id,data) values($1,$2) on conflict do nothing',[h.id,JSON.stringify(h.data)]);
  }
  for(const o of catalog.offers){
    const old=(await client.query('select hotel_id,store_id,data from offers where id=$1',[o.id])).rows[0];
    if(old&&(old.hotel_id!==o.hotelId||old.store_id!==o.storeId||!old.data.terms?.startsWith('[DEMO /')))throw new WebDemoError('An existing offer conflicts with a reserved demo identity.');
    const inserted=await client.query("insert into offers(id,hotel_id,store_id,status,room,price,quantity,type,expires,data,private_cost) values($1,$2,$3,'approved',$4,$5,$6,$7,$8,$9,$10) on conflict do nothing returning id",[o.id,o.hotelId,o.storeId,o.room,o.price,o.quantity,o.type,o.expires,JSON.stringify(o.data),Math.round(o.price*0.8)]);
    if(inserted.rowCount)for(let n=1;n<=o.quantity;n++){
      const unitId=o.id+'-unit-'+n;
      const existing=(await client.query('select offer_id from voucher_units where id=$1',[unitId])).rows[0];
      if(existing&&existing.offer_id!==o.id)throw new WebDemoError('An existing voucher unit conflicts with a reserved demo identity.');
      await client.query('insert into voucher_units(id,offer_id) values($1,$2) on conflict do nothing',[unitId,o.id]);
    }
  }
  const example=catalog.offers.find(o=>o.id==='webdemo-movenpick-1')!;
  const rateId='webdemo-movenpick-rate';
  const old=(await client.query('select hotel_id,created_by,source from direct_rates where id=$1',[rateId])).rows[0];
  if(old&&(old.hotel_id!==example.hotelId||old.created_by!=='webdemo-admin'||!old.source.startsWith('[DEMO /')))throw new WebDemoError('An existing rate conflicts with a reserved demo identity.');
  await client.query('insert into direct_rates(id,hotel_id,room,price,stay_date,valid_until,source,data,created_by) values($1,$2,$3,450000,$4,$5,$6,$7,$8) on conflict do nothing',[rateId,example.hotelId,example.room,catalog.stayDate,catalog.date(30),DEMO_NOTICE,JSON.stringify({nights:1,guests:2,breakfast:true,weekend:false,blackouts:[],mandatoryComplete:true,children:example.data.children,bookingNotice:example.data.bookingNotice,transfer:example.data.transfer}),'webdemo-admin']);
}

export async function seedWebDemo(args=process.argv.slice(2)){
  assertSeedTarget(process.env,args);
  const catalog=await buildWebDemoCatalog();
  await tx(async client=>{
    await client.query("select pg_advisory_xact_lock(hashtext('letsgoja-production-webdemo-v1'))");
    const setting=(await client.query('select fee_bps from settings where id=1')).rows[0];
    if(!setting||setting.fee_bps!==1000)throw new WebDemoError('Expected the existing 1000 bps fee setting; it will not be inserted or changed.');
    const existing=(await client.query('select id,email,role,password_hash from users where id=any($1::text[]) or email=any($2::text[])',[accountDefinitions.map(a=>a.id),accountDefinitions.map(a=>a.email)])).rows;
    // Verify private credentials and all account conflicts before inserting anything.
    const manifest=await ensurePrivateAccounts(existing);
    await seedWebDemoRows(client,catalog,manifest);
  });
  return {hotels:catalog.hotels.length,offers:catalog.offers.length,initialUnits:catalog.offers.reduce((n,o)=>n+o.quantity,0),accounts:accountDefinitions.length};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  seedWebDemo().then(counts=>console.log(`Production DEMO catalogue ready: ${counts.hotels} hotels, ${counts.offers} offers, ${counts.initialUnits} initial units, ${counts.accounts} accounts. Existing rows and transactions preserved. Private credentials: ${WEB_DEMO_PRIVATE_FILE} (0600); passwords are never printed.`)).catch(error=>{
    console.error(error instanceof WebDemoError||error?.name==='EnvironmentError'?error.message:`Web demo seed stopped: database/filesystem operation failed (${String(error?.code||'unknown').replace(/[^A-Z0-9_]/gi,'')}).`);
    process.exitCode=1;
  });
}
