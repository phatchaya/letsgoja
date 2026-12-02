import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,stat,writeFile,chmod} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {assertSeedTarget,buildWebDemoCatalog,ensurePrivateAccounts,readPrivateAccounts,accountDefinitions} from '../scripts/seed-web-demo';
import {verifyPassword,hashPassword} from '../lib/security';
import {assertSmokeTarget,DemoHttpSession} from '../scripts/test-web-demo';

const production={APP_ENV:'production',NEXT_PUBLIC_APP_URL:'https://letsgoja.app',NEXT_PUBLIC_SUPABASE_URL:'https://nsuftclahdomrlhfkmmg.supabase.co',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_example',DATABASE_URL:'postgresql://postgres:example@db.nsuftclahdomrlhfkmmg.supabase.co:5432/postgres',SUPABASE_PROJECT_REF:'nsuftclahdomrlhfkmmg',SESSION_SECRET:'test-only-secret-with-at-least-32-characters',LINE_MODE:'disabled',PAYMENTS_MODE:'simulated'};

test('production seed requires the designated project and explicit confirmation before any I/O',()=>{
  assert.throws(()=>assertSeedTarget(production,[]),/confirm-production-web-demo/);
  assert.throws(()=>assertSeedTarget({...production,APP_ENV:'local'},['--confirm-production-web-demo']),/APP_ENV=production/);
  assert.throws(()=>assertSeedTarget({...production,DATABASE_URL:'postgresql://postgres:example@db.anotherproject.supabase.co:5432/postgres'},['--confirm-production-web-demo']),/production Supabase project/);
  assert.throws(()=>assertSeedTarget({...production,SUPABASE_PROJECT_REF:'anotherproject'},['--confirm-production-web-demo']),/same project/);
  assert.equal(assertSeedTarget(production,['--confirm-production-web-demo']).appEnv,'production');
});

test('production catalogue keeps every original offer under demo IDs and visibly denies stay rights',async()=>{
  const catalog=await buildWebDemoCatalog(new Date('2026-12-02T00:00:00Z'));
  assert.equal(catalog.hotels.length,10);
  assert.equal(catalog.offers.length,24);
  assert.equal(catalog.offers.reduce((sum,o)=>sum+o.quantity,0),49);
  assert.equal(catalog.offers.filter(o=>o.hotelId==='webdemo-movenpick').length,5);
  for(const h of catalog.hotels){assert.ok(h.id.startsWith('webdemo-'));assert.match(h.data.name,/DEMO/);assert.match(h.data.description,/ไม่มีสิทธิ์เข้าพักจริง/);}
  for(const o of catalog.offers){assert.ok(o.id.startsWith('webdemo-'));assert.ok(o.storeId.startsWith('webdemo-'));assert.match(o.data.terms,/ไม่มีสิทธิ์เข้าพักจริง/);}
});

test('private credentials are unique random passwords, chmod 600, and reused without resetting passwords',async()=>{
  const root=await mkdtemp(join(tmpdir(),'letsgoja-web-demo-'));
  const first=await ensurePrivateAccounts([],root);
  assert.equal(first.accounts.length,8);
  assert.equal(new Set(first.accounts.map(a=>a.password)).size,8);
  assert.ok(first.accounts.every(a=>a.id.startsWith('webdemo-')&&a.email.endsWith('@letsgoja.test')&&a.password.length>=40));
  assert.equal((await stat(join(root,'.wrangler/production-test-accounts.json'))).mode&0o777,0o600);
  const existing=await Promise.all(first.accounts.map(async a=>({id:a.id,email:a.email,role:a.role,password_hash:await hashPassword(a.password)})));
  const second=await ensurePrivateAccounts(existing,root);
  assert.deepEqual(second,first);
  assert.ok(await verifyPassword(second.accounts[0].password,existing[0].password_hash));
  existing[0].password_hash=await hashPassword('different-existing-private-password');
  await assert.rejects(ensurePrivateAccounts(existing,root),/does not match/);
  assert.deepEqual(JSON.parse(await readFile(join(root,'.wrangler/production-test-accounts.json'),'utf8')),first);
});

test('missing credentials for existing accounts stop instead of changing production passwords',async()=>{
  const root=await mkdtemp(join(tmpdir(),'letsgoja-web-demo-missing-'));
  const account=accountDefinitions[0];
  await assert.rejects(ensurePrivateAccounts([{id:account.id,email:account.email,role:account.role,password_hash:'unused'}],root),/already exist.*private account file is missing/);
  assert.equal(await readPrivateAccounts(root),null);
});

test('accounts issued at the previous Worker URL are read for the same project only',async()=>{
  const root=await mkdtemp(join(tmpdir(),'letsgoja-web-demo-cutover-'));
  const manifest=await ensurePrivateAccounts([],root);
  const path=join(root,'.wrangler/production-test-accounts.json');
  assert.equal(manifest.origin,'https://letsgoja.app');
  const previousOrigin='https://letsgoja.helloworld-go-official.workers.dev';
  const legacy={...manifest,origin:previousOrigin};
  await writeFile(path,JSON.stringify(legacy));
  assert.deepEqual((await readPrivateAccounts(root))?.accounts,manifest.accounts);
  assert.throws(()=>assertSmokeTarget({...production,NEXT_PUBLIC_APP_URL:previousOrigin},['--confirm-production-web-demo-test']),/canonical production origin/);
  for(const invalid of [{...legacy,projectRef:'anotherproject'},{...legacy,origin:'https://wrong.example'}]){
    await writeFile(path,JSON.stringify(invalid));
    await assert.rejects(readPrivateAccounts(root),/identity or project/);
  }
});

test('private account reader refuses exposed permissions and an unrelated account identity',async()=>{
  const root=await mkdtemp(join(tmpdir(),'letsgoja-web-demo-invalid-'));
  const manifest=await ensurePrivateAccounts([],root),path=join(root,'.wrangler/production-test-accounts.json');
  await chmod(path,0o644);
  await assert.rejects(readPrivateAccounts(root),/0600/);
  await chmod(path,0o600);
  manifest.accounts[0].email='somebody@example.com';
  await writeFile(path,JSON.stringify(manifest),{mode:0o600});
  await assert.rejects(readPrivateAccounts(root),/identity/);
});

test('HTTP smoke refuses another origin, environment or missing explicit mutation confirmation',()=>{
  assert.throws(()=>assertSmokeTarget(production,[]),/confirm-production-web-demo-test/);
  assert.throws(()=>assertSmokeTarget({...production,APP_ENV:'preview'},['--confirm-production-web-demo-test']),/APP_ENV=production/);
  assert.throws(()=>assertSmokeTarget({...production,NEXT_PUBLIC_APP_URL:'https://letsgoja.com'},['--confirm-production-web-demo-test']),/canonical production origin/);
  assert.throws(()=>assertSmokeTarget({...production,SUPABASE_PROJECT_REF:'anotherproject'},['--confirm-production-web-demo-test']),/designated production project/);
  assert.doesNotThrow(()=>assertSmokeTarget(production,['--confirm-production-web-demo-test']));
});

test('HTTP session sends the captured Secure session cookie and CSRF with the exact Origin',async()=>{
  const definition=accountDefinitions[0],token='a'.repeat(64),csrf='b'.repeat(64);
  let stage=0;
  const transport:typeof fetch=async(input,init)=>{
    const url=String(input),headers=new Headers(init?.headers);
    assert.equal(new URL(url).origin,'https://letsgoja.app');
    assert.equal(init?.redirect,'error');
    if(stage++===0){
      assert.equal(headers.get('origin'),'https://letsgoja.app');
      return Response.json({me:definition,csrf},{headers:{'set-cookie':`letsgoja_session=${token}; Path=/; Secure; HttpOnly; SameSite=Lax`}});
    }
    assert.equal(headers.get('cookie'),'letsgoja_session='+token);
    assert.equal(headers.get('origin'),'https://letsgoja.app');
    assert.equal(headers.get('x-csrf-token'),csrf);
    return Response.json({result:{status:'cancelled'}});
  };
  const client=new DemoHttpSession(transport);
  await client.login({...definition,password:'test-only-random-password-never-printed'});
  const result=await client.post('/api/actions',{action:'order.cancel',orderId:'test-order'});
  assert.equal(result.data.result.status,'cancelled');
});

test('HTTP session rejects a login cookie without production security attributes',async()=>{
  const definition=accountDefinitions[0];
  const transport:typeof fetch=async()=>Response.json({me:definition,csrf:'b'.repeat(64)},{headers:{'set-cookie':'letsgoja_session='+'a'.repeat(64)+'; Path=/; HttpOnly; SameSite=Lax'}});
  await assert.rejects(new DemoHttpSession(transport).login({...definition,password:'test-only-password-never-printed'}),/Secure.*HttpOnly.*SameSite/);
});
