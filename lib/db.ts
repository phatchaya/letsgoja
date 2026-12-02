import pg from 'pg';
import type { PoolClient, QueryResultRow } from 'pg';
import {getEnv} from './env';

const globalDatabase=globalThis as typeof globalThis & {letsgojaPool?:pg.Pool};
/** Only server code imports this module; never expose the PostgreSQL URL to clients. */
export const pool=globalDatabase.letsgojaPool??new pg.Pool({
  connectionString:getEnv().databaseUrl,max:12,idleTimeoutMillis:10000,connectionTimeoutMillis:8000,
});
if(process.env.NODE_ENV!=='production')globalDatabase.letsgojaPool=pool;
export function query<T extends QueryResultRow=any>(text:string,values:any[]=[]){return pool.query<T>(text,values);}
export async function tx<T>(fn:(client:PoolClient)=>Promise<T>):Promise<T>{
  const client=await pool.connect();
  try{await client.query('begin');const result=await fn(client);await client.query('commit');return result;}
  catch(error){await client.query('rollback');throw error;}
  finally{client.release();}
}
