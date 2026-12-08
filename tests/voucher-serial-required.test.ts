import test from 'node:test';
import assert from 'node:assert/strict';
import {requiredVoucherSerials,serialFingerprint,sealSerial} from '../lib/voucher-serial';
import {adminDeliveryHistory,adminVoucherStock} from '../lib/admin-stock';

test('real voucher files require one distinct printed number each',()=>{
  assert.deepEqual(requiredVoucherSerials(['NO-1',' NO-2 '],2),['NO-1','NO-2']);
  assert.throws(()=>requiredVoucherSerials(['NO-1',''],2),/เลข No/);
  assert.throws(()=>requiredVoucherSerials(['NO-1'],2),/เลข No/);
  assert.throws(()=>requiredVoucherSerials(['NO-1',' NO-1 '],2),/ซ้ำ/);
});

test('exact serial search uses the same private fingerprint as registration',()=>{
  const previous=process.env.VOUCHER_SERIAL_ENCRYPTION_KEY;
  process.env.VOUCHER_SERIAL_ENCRYPTION_KEY='test-secret-with-at-least-32-characters';
  try{
    assert.equal(serialFingerprint('NO-42'),sealSerial('NO-42','unit-42').fingerprint);
    assert.notEqual(serialFingerprint('NO-42'),serialFingerprint('NO-43'));
  }finally{if(previous===undefined)delete process.env.VOUCHER_SERIAL_ENCRYPTION_KEY;else process.env.VOUCHER_SERIAL_ENCRYPTION_KEY=previous;}
});

test('admin stock and delivery search reject invalid status and control characters before querying',async()=>{
  await assert.rejects(()=>adminVoucherStock({status:'unknown'}),/สถานะไม่ถูกต้อง/);
  await assert.rejects(()=>adminVoucherStock({no:'NO-1\n'}),/เลข No\.ไม่ถูกต้อง/);
  await assert.rejects(()=>adminDeliveryHistory({q:'LGJ\x00'}),/คำค้นไม่ถูกต้อง/);
});
