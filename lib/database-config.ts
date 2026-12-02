import type { PoolConfig } from 'pg';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import type { AppEnvironment } from './env';
import { EnvironmentError } from './env-schema.mjs';
import { supabaseRootCa } from './supabase-ca';

export function isCloudflareWorker(){
  return typeof navigator!=='undefined'&&navigator.userAgent==='Cloudflare-Workers';
}

/** Apply TLS after the environment guard has selected the correct project. */
export function databaseConnectionOptions(env:{appEnv:AppEnvironment;databaseUrl:string}):PoolConfig{
  if(isCloudflareWorker()){
    // Synchronous request context only: never initialize a Wrangler proxy in Node.
    const bindings=getCloudflareContext().env as {LETSGOJA_DB?:{connectionString?:string}};
    const connectionString=bindings.LETSGOJA_DB?.connectionString;
    if(typeof connectionString!=='string'||!connectionString.trim()){
      throw new EnvironmentError('LETSGOJA_DB Hyperdrive binding is required in Cloudflare Workers.');
    }
    // Hyperdrive supplies the internal transport; it verifies origin TLS using
    // its configured CA. Do not apply the external Supabase TLS options here.
    return {connectionString};
  }
  const url=new URL(env.databaseUrl);
  // pg's connection-string parser replaces an explicit ssl object when sslmode
  // is present. Keep trust and hostname verification under server-code control.
  url.searchParams.delete('sslmode');
  return {
    connectionString:url.toString(),
    ssl:env.appEnv==='local'?false:{
      ca:supabaseRootCa,rejectUnauthorized:true,servername:url.hostname,
    },
  };
}
