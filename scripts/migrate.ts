import {readFile,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {pool,tx} from '../lib/db';
import {getEnv} from '../lib/env';

export async function migrate(){
  if(getEnv().appEnv!=='local')throw new Error('This release permits migrations only with APP_ENV=local. Cloud migration requires a separately authorized owner workflow.');
  const dir=resolve(process.cwd(),'supabase/migrations');
  await tx(async c=>{
    await c.query("select pg_advisory_xact_lock(hashtext('letsgoja-migration'))");
    await c.query('create table if not exists public.app_migrations(name text primary key,applied_at timestamptz not null default now())');
    for(const name of (await readdir(dir)).filter(f=>f.endsWith('.sql')).sort()){
      if((await c.query('select 1 from public.app_migrations where name=$1',[name])).rowCount)continue;
      await c.query(await readFile(resolve(dir,name),'utf8'));
      await c.query('insert into public.app_migrations(name) values($1)',[name]);
      console.log('Applied',name);
    }
    await c.query('alter table public.app_migrations enable row level security');
    await c.query('revoke all on public.app_migrations from public');
    await c.query(`do $$ begin
      if exists(select 1 from pg_roles where rolname='anon') then revoke all on public.app_migrations from anon; end if;
      if exists(select 1 from pg_roles where rolname='authenticated') then revoke all on public.app_migrations from authenticated; end if;
    end $$`);
  });
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))migrate().then(()=>pool.end()).catch(e=>{console.error(e);process.exitCode=1;return pool.end();});
