/** Opn Payments PromptPay adapter. Test keys only; no live account or settlement support. */
export type OpnCharge = {
  object?: string; id?: string; livemode?: boolean; amount?: number; currency?: string;
  status?: string; paid?: boolean; expires_at?: string;
  metadata?: {order_id?: string};
  source?: {type?: string; scannable_code?: {image?: {download_uri?: string}}};
};

const chargeIdPattern = /^chrg_test_[a-z0-9]+$/;
const eventIdPattern = /^evnt_test_[a-z0-9]+$/;

function testKey() {
  const key=process.env.OPN_TEST_SECRET_KEY || '';
  if(!/^skey_test_[a-z0-9]+$/i.test(key)) throw Object.assign(new Error('ยังไม่ได้ตั้งค่ากุญแจทดสอบของผู้ให้บริการ'),{status:503});
  return key;
}

async function opn(path:string,form?:URLSearchParams):Promise<any> {
  const response=await fetch('https://api.omise.co'+path,{
    method:form?'POST':'GET',
    headers:{Authorization:'Basic '+Buffer.from(testKey()+':').toString('base64'),...(form?{'Content-Type':'application/x-www-form-urlencoded'}:{})},
    body:form?.toString(),cache:'no-store',signal:AbortSignal.timeout(10000),
  });
  if(!response.ok)throw Object.assign(new Error('ผู้ให้บริการชำระเงินทดสอบไม่พร้อม กรุณาลองอีกครั้ง'),{status:503});
  return response.json();
}

export function safeQrUrl(charge:OpnCharge):string {
  const uri=charge.source?.scannable_code?.image?.download_uri;
  if(!chargeIdPattern.test(charge.id||'')||typeof uri!=='string')throw Object.assign(new Error('ผู้ให้บริการไม่ส่ง QR ที่ถูกต้อง'),{status:503});
  let url:URL;
  try{url=new URL(uri);}catch{throw Object.assign(new Error('QR ของผู้ให้บริการไม่ถูกต้อง'),{status:503});}
  if(url.origin!=='https://api.omise.co'||!url.pathname.startsWith('/charges/'+charge.id+'/documents/')||!/^\/charges\/chrg_test_[a-z0-9]+\/documents\/docu(_test)?_[a-z0-9]+\/downloads\/[A-Za-z0-9]+$/.test(url.pathname)||url.search||url.hash)
    throw Object.assign(new Error('QR ของผู้ให้บริการไม่ถูกต้อง'),{status:503});
  return uri;
}

export function validCharge(charge:OpnCharge,orderId:string,amount:number) {
  return charge.object==='charge'&&chargeIdPattern.test(charge.id||'')&&charge.livemode===false&&charge.amount===amount&&charge.currency?.toUpperCase()==='THB'&&charge.metadata?.order_id===orderId&&charge.source?.type==='promptpay';
}

export async function createTestCharge(orderId:string,amount:number,expiresAt:Date) {
  const form=new URLSearchParams({amount:String(amount),currency:'THB','source[type]':'promptpay','metadata[order_id]':orderId,expires_at:expiresAt.toISOString(),description:'LetsGoJa test '+orderId});
  const charge=await opn('/charges',form) as OpnCharge;
  if(!validCharge(charge,orderId,amount)||charge.status!=='pending')throw Object.assign(new Error('ผู้ให้บริการสร้างรายการทดสอบไม่สำเร็จ'),{status:503});
  return {chargeId:charge.id!,qrUrl:safeQrUrl(charge)};
}

export async function retrieveTestCharge(chargeId:string):Promise<OpnCharge> {
  if(!chargeIdPattern.test(chargeId))throw Object.assign(new Error('รหัสรายการชำระไม่ถูกต้อง'),{status:400});
  return opn('/charges/'+chargeId);
}

export async function retrieveTestEvent(eventId:string):Promise<{id?:string;object?:string;key?:string;livemode?:boolean;data?:{id?:string}}> {
  if(!eventIdPattern.test(eventId))throw Object.assign(new Error('รหัสเหตุการณ์ไม่ถูกต้อง'),{status:400});
  return opn('/events/'+eventId);
}
