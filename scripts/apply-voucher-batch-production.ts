import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {getEnv} from '../lib/env';
import {pool,query,tx} from '../lib/db';

const names=['202612080001_room_types.sql','202612080002_order_lots.sql'];
async function main(){
  if(process.argv[2]!=='--confirm-letsgoja-production-voucher-batch')throw new Error('Explicit production confirmation required');
  const env=getEnv();
  if(env.appEnv!=='production'||env.appUrl!=='https://letsgoja.app'||!env.supabaseUrl.includes('nsuftclahdomrlhfkmmg.supabase.co'))throw new Error('Wrong production target');
  await tx(async c=>{
    await c.query("set local lock_timeout='5s'"); await c.query("set local statement_timeout='30s'");
    await c.query("select pg_advisory_xact_lock(hashtext('letsgoja-migration'))");
    for(const name of names){
      if((await c.query('select 1 from app_migrations where name=$1',[name])).rowCount)continue;
      await c.query(await readFile(resolve('supabase/migrations',name),'utf8'));
      await c.query('insert into app_migrations(name) values($1)',[name]);
      console.log('Applied',name);
    }
  });
  for(const name of names){if((await query('select 1 from app_migrations where name=$1',[name])).rowCount!==1)throw new Error('Migration verification failed: '+name);}
  const room=await query("select 1 from information_schema.tables where table_schema='public' and table_name='room_types'");
  const lots=await query("select 1 from information_schema.tables where table_schema='public' and table_name='order_lots'");
  if(!room.rowCount||!lots.rowCount)throw new Error('Voucher batch tables missing after migration');
  console.log('Verified voucher batch migrations');
}
main().catch(error=>{console.error(error.message);process.exitCode=1;}).finally(()=>pool.end());
