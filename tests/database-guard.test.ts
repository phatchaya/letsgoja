import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';

const previewEnv={...process.env,APP_ENV:'preview',NEXT_PUBLIC_APP_URL:'https://preview.letsgoja.example',NEXT_PUBLIC_SUPABASE_URL:'https://testpreview123.supabase.co',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_example',DATABASE_URL:'postgresql://postgres:example@db.testpreview123.supabase.co:5432/postgres',SUPABASE_PROJECT_REF:'testpreview123',SESSION_SECRET:'local-test-secret-with-at-least-32-characters',LINE_MODE:'disabled',PAYMENTS_MODE:'simulated'};
for(const task of ['migrate','seed'])test(`${task} refuses a cloud environment before executing database queries`,()=>{
  const code=`import {${task}} from './scripts/${task}.ts'; import {pool} from './lib/db.ts'; try { await ${task}(); process.exitCode=9; } catch(error) { console.error(error.message); process.exitCode=4; } finally { await pool.end(); }`;
  const result=spawnSync(process.execPath,['--import','tsx','--input-type=module','-e',code],{cwd:process.cwd(),env:previewEnv,encoding:'utf8',timeout:10000});
  assert.equal(result.status,4,result.stderr);assert.match(result.stderr,/APP_ENV=local/);assert.ok(!result.stderr.includes('getaddrinfo'));
});
