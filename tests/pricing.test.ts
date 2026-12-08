import test from 'node:test';
import assert from 'node:assert/strict';
import { sellerComparison, directComparison, amounts } from '../lib/pricing.ts';

const now = new Date('2026-12-02T05:00:00Z');
const offer = {hotelId:'movenpick',room:'Deluxe',nights:1,guests:2,breakfast:true,weekend:false,expires:'2027-03-01',price:285000,shippingFee:0,mandatoryFees:0,blackouts:[],children:'สอบถามโรงแรม',bookingNotice:'7 วัน',transfer:'โอนได้'};
const sales = (quantity:number,storeId='one',receivedAt='2026-12-01T18:00:00Z',price=280000) => ({snapshot:offer,quantity,storeId,receivedAt,createdAt:'2026-11-01T05:00:00Z',unitPrice:price,status:'received'});

test('fee is charged on positive profit and excludes shipping',()=>{
  assert.deepEqual(amounts(285000,2,5000,1000,200000),{subtotal:570000,shippingFee:5000,total:575000,fee:17000,net:558000});
});
test('fee is zero when cost equals or exceeds sale price',()=>{
  assert.equal(amounts(285000,2,5000,1000,285000).fee,0);
  assert.equal(amounts(285000,2,5000,1000,300000).fee,0);
});
test('profit commission aggregates all voucher units before rounding',()=>{
  assert.equal(amounts(285000,3,0,1000,275000).fee,3000);
});
test('order totals outside PostgreSQL money capacity return a validation error',()=>{
  assert.throws(()=>amounts(100000000,1000,0,1000,0),(error:any)=>error.status===400&&/สูงเกิน/.test(error.message));
});
test('seller median requires five vouchers from at least two stable stores',()=>{
  assert.equal(sellerComparison({reference:offer,offers:[],sales:[sales(4),sales(1,'two')],now}).median,280000);
  assert.equal(sellerComparison({reference:offer,offers:[],sales:[sales(4)],now}).median,null);
  assert.equal(sellerComparison({reference:offer,offers:[],sales:[sales(3),sales(1,'two')],now}).median,null);
  assert.equal(sellerComparison({reference:offer,offers:[],sales:[sales(5)],now}).median,null);
});
test('seller weighted median counts each voucher, not each order',()=>{
  assert.equal(sellerComparison({reference:offer,offers:[],sales:[sales(4,'one',undefined,200000),sales(1,'two',undefined,500000)],now}).median,200000);
});
test('Bangkok 60 day window excludes age 60 and includes age 59',()=>{
  const a = sellerComparison({reference:offer,offers:[],sales:[sales(4,'one'),{...sales(1,'two','2026-10-03T17:00:00Z'),createdAt:'2026-09-01T00:00:00Z'}],now});
  const b = sellerComparison({reference:offer,offers:[],sales:[sales(4,'one'),{...sales(1,'two','2026-10-02T17:00:00Z'),createdAt:'2026-09-01T00:00:00Z'}],now});
  assert.equal(a.salesCount,5); assert.equal(b.salesCount,4);
});
test('expiry band uses 30 inclusive and completed sale expiry at purchase',()=>{
  const near = {...offer,expires:'2027-01-01'};
  const standard = {...offer,expires:'2027-01-02'};
  const result=sellerComparison({reference:near,offers:[{...near,available:1,status:'approved'},{...standard,available:1,status:'approved'},{...near,available:0,status:'approved'}],sales:[],now});
  assert.equal(result.offers.length,1); assert.equal(result.expiryBand,'near');
});
test('direct quote compares full matched trip and hides stale or incomplete savings',()=>{
  const rate={...offer,price:450000,stayDate:'2026-12-20',validUntil:'2026-12-31',mandatoryComplete:true};
  assert.deepEqual(directComparison(offer,rate,now).savings,{amount:165000,percent:37});
  assert.equal(directComparison(offer,{...rate,validUntil:'2026-12-01'},now).savings,null);
  assert.equal(directComparison(offer,{...rate,mandatoryComplete:false},now).savings,null);
  assert.equal(directComparison({...offer,blackouts:['2026-12-20']},rate,now).savings,null);
  assert.equal(directComparison({...offer,mandatoryFees:null},rate,now).savings,null);
  assert.equal(directComparison(offer,{...rate,guests:3},now).savings,null);
  assert.equal(directComparison({...offer,price:500000},rate,now).savings,null);
  assert.deepEqual(directComparison({...offer,shippingFee:5000},rate,now).savings,{amount:160000,percent:36});
});
test('cancelled and refunded records never enter realized sale median',()=>{
  const compared=sellerComparison({reference:offer,offers:[],sales:[sales(4),{...sales(10,'two'),status:'refunded'},{...sales(10,'three'),status:'cancelled'}],now});
  assert.equal(compared.salesCount,4);assert.equal(compared.median,null);
});
test('direct comparison requires explicit matching children, booking and transfer terms on both sides',()=>{
  const rate={...offer,price:450000,stayDate:'2026-12-20',validUntil:'2026-12-31',mandatoryComplete:true};
  for(const key of ['children','bookingNotice','transfer']){
    assert.equal(directComparison(offer,{...rate,[key]:undefined},now).savings,null,key+' missing on reference');
    assert.equal(directComparison(offer,{...rate,[key]:''},now).savings,null,key+' empty on reference');
    assert.equal(directComparison({...offer,[key]:undefined},rate,now).savings,null,key+' missing on voucher');
    assert.equal(directComparison({...offer,[key]:''},rate,now).savings,null,key+' empty on voucher');
    assert.equal(directComparison(offer,{...rate,[key]:'ต่างเงื่อนไข'},now).savings,null,key+' mismatch');
  }
});
test('a direct quote must be usable on the voucher dates and stay days', () => {
  const rate = { ...offer, price: 450000, stayDate: '2026-12-20', validUntil: '2026-12-31', mandatoryComplete: true };
  const allowed = { ...offer, validFrom: '2026-12-20', stayDays: ['sun', 'mon'] };
  assert.equal(directComparison(allowed, rate, now).eligible, true);
  assert.equal(directComparison({ ...allowed, validFrom: '2026-12-21' }, rate, now).eligible, false);
  assert.equal(directComparison({ ...allowed, stayDays: ['mon'] }, rate, now).eligible, false);
  assert.equal(directComparison({ ...allowed, stayExclusions: 'เฉพาะช่วงที่โรงแรมกำหนด' }, rate, now).eligible, false);
});
