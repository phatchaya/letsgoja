import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {getEnv} from '../lib/env';
import {pool,query,tx} from '../lib/db';

const name='202612070001_manual_voucher_allocation.sql';
async function main(){
  if(process.argv[2]!=='--confirm-letsgoja-production-manual-allocation')throw new Error('Explicit production confirmation required');
  const env=getEnv();
  if(env.appEnv!=='production'||env.appUrl!=='https://letsgoja.app'||!env.supabaseUrl.includes('nsuftclahdomrlhfkmmg.supabase.co'))throw new Error('Wrong production target');
  const sql=await readFile(resolve('supabase/migrations',name),'utf8');
  await tx(async c=>{
    await c.query("set local lock_timeout='5s'");
    await c.query("set local statement_timeout='30s'");
    await c.query("select pg_advisory_xact_lock(hashtext('letsgoja-migration'))");
    const applied=await c.query('select 1 from app_migrations where name=$1',[name]);
    if(applied.rowCount){console.log('Already applied',name);return;}
    await c.query(sql);
    await c.query('insert into app_migrations(name) values($1)',[name]);
    console.log('Applied',name);
  });
  const checked=await query("select name from app_migrations where name=$1",[name]);
  const column=await query("select column_name,column_default from information_schema.columns where table_schema='public' and table_name='orders' and column_name='allocation_mode'");
  if(checked.rowCount!==1||column.rowCount!==1)throw new Error('Migration verification failed');
  console.log('Verified',name);
}
main().catch(error=>{console.error(error.message);process.exitCode=1;}).finally(()=>pool.end());
