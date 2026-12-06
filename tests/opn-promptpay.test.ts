import test from 'node:test';
import assert from 'node:assert/strict';
import {createTestCharge,validCharge,safeQrUrl,retrieveTestCharge,retrieveTestEvent} from '../lib/opn-promptpay';
import {normalizeSerial,sealSerial,openSerial} from '../lib/voucher-serial';

const order='LGJ-11111111-1111-4111-8111-111111111111';
const charge={object:'charge',id:'chrg_test_abc123',livemode:false,amount:12345,currency:'THB',status:'pending',paid:false,metadata:{order_id:order},source:{type:'promptpay',scannable_code:{image:{download_uri:'https://api.omise.co/charges/chrg_test_abc123/documents/docu_test_abc123/downloads/ABC123'}}}};

test('Opn test charge binds order, satang amount, PromptPay, test mode and QR host',()=>{
  assert.equal(validCharge(charge,order,12345),true);
  for(const wrong of [{...charge,amount:12346},{...charge,livemode:true},{...charge,metadata:{order_id:'another'}},{...charge,source:{type:'card'}},{...charge,currency:'JPY'}])assert.equal(validCharge(wrong,order,12345),false);
  assert.equal(safeQrUrl(charge),charge.source.scannable_code.image.download_uri);
  assert.throws(()=>safeQrUrl({...charge,source:{...charge.source,scannable_code:{image:{download_uri:'https://evil.test/charges/chrg_test_abc123/documents/docu_test_abc123/downloads/ABC123'}}}}));
});

test('Opn adapter sends the exact server amount and test key without exposing it in the QR',async()=>{
  const previous=process.env.OPN_TEST_SECRET_KEY,original=globalThis.fetch;
  process.env.OPN_TEST_SECRET_KEY='skey_test_unittest123';
  try{
    globalThis.fetch=async(input,init)=>{
      assert.equal(input,'https://api.omise.co/charges');
      assert.equal(init?.headers && (init.headers as Record<string,string>).Authorization,'Basic '+Buffer.from('skey_test_unittest123:').toString('base64'));
      const body=new URLSearchParams(String(init?.body));
      assert.equal(body.get('amount'),'12345');assert.equal(body.get('currency'),'THB');assert.equal(body.get('source[type]'),'promptpay');assert.equal(body.get('metadata[order_id]'),order);
      return Response.json(charge);
    };
    const result=await createTestCharge(order,12345,new Date('2026-12-05T02:15:00Z'));
    assert.equal(result.chargeId,charge.id);assert.equal(result.qrUrl,charge.source.scannable_code.image.download_uri);
    assert.ok(!result.qrUrl.includes('skey_test_'));
  }finally{globalThis.fetch=original;if(previous===undefined)delete process.env.OPN_TEST_SECRET_KEY;else process.env.OPN_TEST_SECRET_KEY=previous;}
});

test('provider IDs are validated before a retrieval request',async()=>{
  await assert.rejects(retrieveTestCharge('chrg_live_abc'),{status:400});
  await assert.rejects(retrieveTestEvent('evnt_live_abc'),{status:400});
});

test('per-unit serial encryption uses authenticated unit binding and hides plaintext',()=>{
  const previous=process.env.VOUCHER_SERIAL_ENCRYPTION_KEY;
  process.env.VOUCHER_SERIAL_ENCRYPTION_KEY='serial-test-key-with-more-than-32-characters';
  try{
    const value=normalizeSerial('ABC-123');const sealed=sealSerial(value,'unit-a');
    assert.ok(!sealed.sealed.includes(value));assert.equal(openSerial(sealed.sealed,'unit-a'),value);
    assert.throws(()=>openSerial(sealed.sealed,'unit-b'));
    assert.equal(sealSerial(value,'unit-b').fingerprint,sealed.fingerprint);
  }finally{if(previous===undefined)delete process.env.VOUCHER_SERIAL_ENCRYPTION_KEY;else process.env.VOUCHER_SERIAL_ENCRYPTION_KEY=previous;}
});
