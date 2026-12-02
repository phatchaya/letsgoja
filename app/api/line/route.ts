import {randomBytes,randomUUID} from 'node:crypto';
import {query,tx} from '../../../lib/db';
import {getSession,requireSession,createSession} from '../../../lib/auth';
import {getEnv} from '../../../lib/env';
import {issueMockToken,verifyLineToken} from '../../../lib/line-identity';
import {AppError} from '../../../lib/security';
import {authorizedMutation,body,failure,json,sameOrigin} from '../../../lib/http';

export async function POST(request:Request){try{
 sameOrigin(request);const input=await body(request),env=getEnv();
 const options={appEnv:env.appEnv,lineMode:env.lineMode,secret:env.sessionSecret,channel:env.lineMode==='mock'?'letsgoja-local':process.env.LINE_LOGIN_CHANNEL_ID||'',provider:process.env.LINE_PROVIDER_ID};
 if(input.action==='mock-token')return json({token:issueMockToken(String(input.subject||'line-demo-a'),options)});
 if(input.action==='verify'){
  const identity=await verifyLineToken(String(input.idToken||''),options);
  const current=await getSession();
  const found=await query('SELECT user_id FROM line_identities WHERE provider=$1 AND subject=$2',[identity.provider,identity.subject]);
  if(found.rows[0]){
   if(current&&current.user.id!==found.rows[0].user_id)throw new AppError('LINE นี้เชื่อมกับบัญชีอื่นแล้ว กรุณาออกจากบัญชีเว็บก่อน',409);
   await createSession(found.rows[0].user_id);const session=await requireSession();return json({linked:true,me:session.user,csrf:session.csrf});
  }
  if(!current)return json({linked:false,requiresLogin:true});
  // Proof is opaque, short lived, and bound to the authenticated web session.
  const proof=randomBytes(32).toString('hex');
  await query("DELETE FROM line_proofs WHERE expires_at<now()-interval '1 day'");
  await query("INSERT INTO line_proofs(id,session_hash,provider,subject,expires_at) VALUES($1,$2,$3,$4,now()+interval '5 minutes')",[proof,current.hash,identity.provider,identity.subject]);
  return json({linked:false,proof});
 }
 if(input.action==='link'){
  const current=await authorizedMutation(request);
  if(input.confirm!==true||typeof input.proof!=='string')throw new AppError('กรุณายืนยันการเชื่อมบัญชี');
  await tx(async c=>{
   const result=await c.query('SELECT * FROM line_proofs WHERE id=$1 FOR UPDATE',[input.proof]),proof=result.rows[0];
   if(!proof||proof.session_hash!==current.hash||new Date(proof.expires_at).getTime()<=Date.now())throw new AppError('คำขอเชื่อม LINE หมดอายุ กรุณาเริ่มใหม่',401);
   if(proof.used_by&&proof.used_by!==current.user.id)throw new AppError('คำขอถูกใช้แล้ว',409);
   const linked=await c.query('SELECT user_id FROM line_identities WHERE provider=$1 AND (subject=$2 OR user_id=$3) FOR UPDATE',[proof.provider,proof.subject,current.user.id]);
   if(linked.rows.some(row=>row.user_id!==current.user.id))throw new AppError('LINE นี้เชื่อมกับบัญชีอื่นแล้ว บัญชีทั้งสองยังคงเดิม',409);
   try{await c.query('INSERT INTO line_identities(provider,subject,user_id) VALUES($1,$2,$3) ON CONFLICT(provider,subject) DO NOTHING',[proof.provider,proof.subject,current.user.id]);}
   catch(e){if((e as {code?:string}).code==='23505')throw new AppError('บัญชีนี้เชื่อมกับ LINE อื่นแล้ว',409);throw e;}
   const saved=await c.query('SELECT user_id FROM line_identities WHERE provider=$1 AND subject=$2',[proof.provider,proof.subject]);
   if(saved.rows[0]?.user_id!==current.user.id)throw new AppError('LINE นี้เชื่อมกับบัญชีอื่นแล้ว',409);
   await c.query('UPDATE line_proofs SET used_by=$1 WHERE id=$2',[current.user.id,input.proof]);
   if(!proof.used_by)await c.query('INSERT INTO audit_logs(id,actor_id,action,target_id,reason) VALUES($1,$2,$3,$4,$5)',[randomUUID(),current.user.id,'line.link',current.user.id,'ผู้ใช้ยืนยันการเชื่อมบัญชี']);
  });
  return json({linked:true,me:current.user,csrf:current.csrf});
 }
 return json({error:'ไม่พบคำสั่ง LINE'},400);
}catch(e){return failure(e);}}
