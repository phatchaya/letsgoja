import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword,verifyPassword,safeReturnTo,checkOrigin,checkCsrf } from '../lib/security.ts';

test('password hashing has a unique salt and rejects a wrong password',async()=>{
 const a=await hashPassword('LetsGoJa!2026'),b=await hashPassword('LetsGoJa!2026');
 assert.notEqual(a,b); assert.equal(await verifyPassword('LetsGoJa!2026',a),true); assert.equal(await verifyPassword('bad',a),false);
});
test('return destination remains on the app origin and strips unsafe paths',()=>{
 assert.equal(safeReturnTo('/offers/movenpick-1'),'/offers/movenpick-1');
 for(const value of ['//evil.test','https://evil.test','/\\evil.test','/%2f%2fevil.test']) assert.equal(safeReturnTo(value),'/hotels');
});
test('mutations reject cross-origin and invalid csrf',()=>{
 assert.doesNotThrow(()=>checkOrigin('http://localhost:3001','http://localhost:3001'));
 assert.throws(()=>checkOrigin('http://localhost:3000','http://localhost:3001'));
 assert.throws(()=>checkOrigin(null,'http://localhost:3001'));
 assert.throws(()=>checkCsrf('token-a','token-b')); assert.throws(()=>checkCsrf(null,'token-b'));
 assert.doesNotThrow(()=>checkCsrf('correct','correct'));
});
test('non-ASCII csrf fails with a controlled 403',()=>{
 assert.throws(()=>checkCsrf('é'.repeat(64),'a'.repeat(64)),(error:any)=>error.status===403);
});
