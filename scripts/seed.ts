import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import {randomBytes,scryptSync} from 'node:crypto';
import {pool,tx} from '../lib/db';
import {migrate} from './migrate';
import {getEnv} from '../lib/env';

export const DEMO_PASSWORD='LetsGoJa!2026';
export async function seed(){
  if(getEnv().appEnv!=='local')throw new Error('Demo accounts and known passwords may only be seeded with APP_ENV=local.');
  const memory=new Map<string,string>();
  const context:any={window:{},Date,Intl,localStorage:{getItem:(k:string)=>memory.get(k)??null,setItem:(k:string,v:string)=>memory.set(k,v)}};
  vm.runInNewContext(await readFile(resolve(process.cwd(),'mockup/catalog.js'),'utf8'),context);
  const catalog=context.window.Catalog;
  const stores=[
    {key:'hello',name:'เที่ยวไปด้วยกัน',owner:'seller',type:'blogger'},
    {key:'day',name:'ออกไปสักวัน',owner:'seller2',type:'agency'},
    {key:'bag',name:'กระเป๋าสองใบ',owner:'seller-bag',type:'agency'},
    {key:'sea',name:'ทะเลข้างทาง',owner:'seller-sea',type:'blogger'},
    {key:'kid',name:'พาลูกออกเที่ยว',owner:'seller-kid',type:'blogger'}
  ];
  const original=['HelloWorld','ออกไปสักวัน','กระเป๋าสองใบ','ทะเลข้างทาง','พาลูกออกเที่ยว'];
  const today=Math.floor((Date.now()+7*3600000)/86400000),date=(offset:number)=>new Date((today+offset)*86400000).toISOString().slice(0,10);
  await tx(async c=>{
    await c.query("select pg_advisory_xact_lock(hashtext('letsgoja-seed'))");
    const users=[['buyer','buyer','ผู้ซื้อสาธิต','buyer'],['buyer2','buyer2','ผู้ซื้อคนที่สอง','buyer'],['seller','seller','เจ้าของร้านเที่ยวไปด้วยกัน','seller'],['seller2','seller2','เจ้าของเอเจนซี่ออกไปสักวัน','seller'],['admin','admin','ผู้ดูแลระบบ','admin'],...stores.slice(2).map(s=>[s.owner,s.owner,s.name,'seller'])];
    for(const [userId,email,name,role] of users){
      const salt=randomBytes(16).toString('hex'),hash=salt+':'+scryptSync(DEMO_PASSWORD,salt,64).toString('hex');
      await c.query('insert into users(id,email,password_hash,name,role,phone,address) values($1,$2,$3,$4,$5,$6,$7) on conflict do nothing',[userId,email+'@letsgoja.test',hash,name,role,'0800000000','99 ถนนตัวอย่าง กรุงเทพฯ 10110']);
    }
    for(const s of stores)await c.query("insert into stores(id,owner_id,name,type,status,bio,review_url,review_owner,coordinator,source) values($1,$2,$3,$4,'approved',$5,$6,$3,$7,$8) on conflict do nothing",['store-'+s.key,s.owner,s.name,s.type,'ร้านวอยเชอร์โรงแรมและรีวิวท่องเที่ยว ข้อมูลจำลองสำหรับทดสอบ','https://example.com/review/'+s.key,'ผู้ประสานงานสาธิต','โรงแรมออกให้เพื่อรีวิว (หลักฐานจำลองส่วนตัว)']);
    for(const hotel of catalog.hotels)await c.query('insert into hotels(id,data) values($1,$2) on conflict do nothing',[hotel.id,JSON.stringify({...hotel,img:'/images/'+hotel.id+'.webp'})]);
    for(const offer of catalog.offers){
      const store=stores[original.indexOf(offer.seller)],index=Number(offer.id.slice(offer.id.lastIndexOf('-')+1))-1;
      const data={nights:offer.nights,guests:offer.guests,breakfast:offer.breakfast,weekend:offer.weekend,terms:offer.terms,review:offer.review,reviewOwner:store.name,source:'โรงแรมออกให้เพื่อรีวิว (หลักฐานจำลองส่วนตัว)',blackouts:[date(90)],mandatoryFees:offer.terms.includes('500 บาท')?50000:0,shippingFee:offer.type==='paper'?5000:0,children:'ค่าเตียงเสริมและอาหารเช้าเด็กขึ้นอยู่กับอายุ กรุณาสอบถามโรงแรม',bookingNotice:'โทรจองล่วงหน้าอย่างน้อย 7 วัน',transfer:'โอนสิทธิ์ได้ตามเงื่อนไขโรงแรม'};
      const salePrice=offer.price*100,privateCost=Math.round(salePrice*0.8);
      const inserted=await c.query("insert into offers(id,hotel_id,store_id,status,room,price,quantity,type,expires,data,private_cost) values($1,$2,$3,'approved',$4,$5,$6,$7,$8,$9,$10) on conflict do nothing returning id",[offer.id,offer.hotelId,'store-'+store.key,offer.room,salePrice,offer.qty,offer.type,date([210,272,302][index%3]),JSON.stringify(data),privateCost]);
      if(inserted.rowCount)for(let n=1;n<=offer.qty;n++)await c.query('insert into voucher_units(id,offer_id) values($1,$2) on conflict do nothing',[offer.id+'-unit-'+n,offer.id]);
    }
    const example=catalog.offers.find((o:any)=>o.id==='movenpick-1');
    await c.query(`insert into direct_rates(id,hotel_id,room,price,stay_date,valid_until,source,data,created_by) values('demo-movenpick-rate','movenpick',$1,450000,$2,$3,$4,$5,'admin') on conflict do nothing`,[example.room,date(14),date(30),'ข้อมูลราคาจำลองจากโรงแรม ไม่ใช่ราคาจริง',JSON.stringify({nights:1,guests:2,breakfast:true,weekend:false,blackouts:[],mandatoryComplete:true,children:'ค่าเตียงเสริมและอาหารเช้าเด็กขึ้นอยู่กับอายุ กรุณาสอบถามโรงแรม',bookingNotice:'โทรจองล่วงหน้าอย่างน้อย 7 วัน',transfer:'โอนสิทธิ์ได้ตามเงื่อนไขโรงแรม'})]);
  });
  console.log('Seed ready: 10 hotels, 24 offers, 49 initial vouchers; existing transactions preserved.');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))migrate().then(seed).then(()=>pool.end()).catch(e=>{console.error(e);process.exitCode=1;return pool.end();});
