import pg from 'pg';
import type { PoolClient, QueryResultRow } from 'pg';
import {getEnv} from './env';
import {databaseConnectionOptions,isCloudflareWorker} from './database-config';

const globalDatabase=globalThis as typeof globalThis & {letsgojaPool?:pg.Pool};
const endingPools=new WeakSet<pg.Pool>();
function createPool(config:pg.PoolConfig){
  const database=new pg.Pool(config);
  // pg emits idle-client failures on the pool, separately from query rejections.
  // Keep this listener installed while late pg-cloudflare socket reads settle.
  database.on('error',(error:Error&{code?:string})=>{
    if(endingPools.has(database)&&error instanceof TypeError&&error.message==='This socket has been closed.')return;
    const code=typeof error?.code==='string'&&/^(?:[A-Z0-9]{5}|E[A-Z0-9_]{1,39})$/.test(error.code)?error.code:undefined;
    const name=['Error','TypeError','RangeError','AggregateError','SyntaxError','TimeoutError','AbortError'].includes(error?.name)?error.name:'Error';
    // Never log the error object/message: pg can attach a credential-bearing client.
    console.error('LetsGoJa database pool background error:',code??name);
  });
  return database;
}
function endPool(database:pg.Pool){
  endingPools.add(database);
  return database.end();
}
/** Only server code imports this module; never expose the PostgreSQL URL to clients.
 * Workers cannot reuse sockets from an earlier request. Cloud operations own and
 * close their pool; a transaction keeps its one connection until commit/rollback.
 * Resolve configuration lazily, after the Worker has received its runtime bindings.
 */
async function withPool<T>(fn:(database:pg.Pool)=>Promise<T>):Promise<T>{
  const env=getEnv(),requestScoped=isCloudflareWorker()||env.appEnv!=='local';
  const connection=databaseConnectionOptions(env);
  const database=requestScoped?createPool({
    ...connection,max:1,connectionTimeoutMillis:8000,
  }):globalDatabase.letsgojaPool??=createPool({
    ...connection,max:12,idleTimeoutMillis:10000,connectionTimeoutMillis:8000,
  });
  try{return await fn(database);}
  finally{if(requestScoped)await endPool(database);}
}
/** Local migration/seed commands use this handle to close their lazy pool. */
export const pool={async end(){
  const database=globalDatabase.letsgojaPool;
  delete globalDatabase.letsgojaPool;
  if(database)await endPool(database);
}};
export function query<T extends QueryResultRow=any>(text:string,values:any[]=[]){
  return withPool(database=>database.query<T>(text,values));
}
export async function withClient<T>(fn:(client:PoolClient)=>Promise<T>):Promise<T>{
  return withPool(async database=>{
    const client=await database.connect();
    try{return await fn(client);}
    finally{client.release();}
  });
}
export async function inTransaction<T>(client:PoolClient,fn:(client:PoolClient)=>Promise<T>):Promise<T>{
  await client.query('begin');
  try{const result=await fn(client);await client.query('commit');return result;}
  catch(error){await client.query('rollback');throw error;}
}
export async function tx<T>(fn:(client:PoolClient)=>Promise<T>):Promise<T>{
  return withClient(client=>inTransaction(client,fn));
}
