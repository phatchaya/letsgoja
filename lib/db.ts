import pg from 'pg';
import type { PoolClient, QueryResultRow } from 'pg';
import {getEnv} from './env';

const globalDatabase=globalThis as typeof globalThis & {letsgojaPool?:pg.Pool};
/** Only server code imports this module; never expose the PostgreSQL URL to clients.
 * Workers cannot reuse sockets from an earlier request. Cloud operations own and
 * close their pool; a transaction keeps its one connection until commit/rollback.
 * Resolve configuration lazily, after the Worker has received its runtime bindings.
 */
async function withPool<T>(fn:(database:pg.Pool)=>Promise<T>):Promise<T>{
  const env=getEnv(),requestScoped=env.appEnv!=='local';
  const database=requestScoped?new pg.Pool({
    connectionString:env.databaseUrl,max:1,connectionTimeoutMillis:8000,
  }):globalDatabase.letsgojaPool??=new pg.Pool({
    connectionString:env.databaseUrl,max:12,idleTimeoutMillis:10000,connectionTimeoutMillis:8000,
  });
  try{return await fn(database);}
  finally{if(requestScoped)await database.end();}
}
/** Local migration/seed commands use this handle to close their lazy pool. */
export const pool={async end(){
  const database=globalDatabase.letsgojaPool;
  delete globalDatabase.letsgojaPool;
  if(database)await database.end();
}};
export function query<T extends QueryResultRow=any>(text:string,values:any[]=[]){
  return withPool(database=>database.query<T>(text,values));
}
export async function tx<T>(fn:(client:PoolClient)=>Promise<T>):Promise<T>{
  return withPool(async database=>{
    const client=await database.connect();
    try{await client.query('begin');const result=await fn(client);await client.query('commit');return result;}
    catch(error){await client.query('rollback');throw error;}
    finally{client.release();}
  });
}
