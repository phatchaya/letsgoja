import test from 'node:test';
import assert from 'node:assert/strict';
import {issueMockToken,verifyLineToken} from '../lib/line-identity.ts';
const options={appEnv:'local',lineMode:'mock',secret:'test-secret-with-32-or-more-characters',channel:'letsgoja-local'};
test('LINE mock verifies subject, signature and audience',async()=>{
 assert.deepEqual(await verifyLineToken(issueMockToken('line-demo-a',options),options),{provider:'letsgoja-local-mock',subject:'line-demo-a'});
 await assert.rejects(()=>verifyLineToken(issueMockToken('a',options,-60),options));
 await assert.rejects(()=>verifyLineToken(issueMockToken('a',{...options,channel:'other'}),options));
 await assert.rejects(()=>verifyLineToken('invalid',options));
 const valid=issueMockToken('a',options);
 await assert.rejects(()=>verifyLineToken(valid.split('.')[0]+'.'+'é'.repeat(43),options),(error:any)=>error.status===401);
 await assert.rejects(()=>verifyLineToken('',options));
});
test('LINE mock is blocked outside local independently of NODE_ENV',async()=>{
 for(const appEnv of ['preview','production']){
  assert.throws(()=>issueMockToken('a',{...options,appEnv}));
  await assert.rejects(()=>verifyLineToken(issueMockToken('a',options),{...options,appEnv}));
 }
});
test('real LINE verifies raw ID token at server endpoint and checks claims',async()=>{
 const real={...options,lineMode:'real',provider:'my-provider'};
 const request=async(url:string|URL|Request,init?:RequestInit)=>{
  assert.equal(String(url),'https://api.line.me/oauth2/v2.1/verify');
  assert.equal(new URLSearchParams(String(init?.body)).get('client_id'),'letsgoja-local');
  return Response.json({sub:'verified-sub',aud:'letsgoja-local',iss:'https://access.line.me',exp:Math.floor(Date.now()/1000)+60});
 };
 assert.deepEqual(await verifyLineToken('raw-id-token',real,request as typeof fetch),{provider:'my-provider',subject:'verified-sub'});
 await assert.rejects(()=>verifyLineToken('raw-id-token',real,(async()=>Response.json({sub:'x',aud:'wrong',exp:99999999999})) as typeof fetch));
});
