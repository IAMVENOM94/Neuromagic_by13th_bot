// Separate sandbox client. Reject live keys before any network call.
import {createReadClient,paymentIdValid} from '../payments/yookassa.mjs';
import {externalMetadata} from '../tgcloud/lib/externalModel.js';
import {checkoutPayload,bindPayment,settleVerified} from '../payments/checkout.mjs';
export function createSandboxClient({shopId,secret,fetchImpl=fetch}){
 if(typeof secret!=='string'||!/^test_\S{8,}$/.test(secret))throw Error('SANDBOX_KEY_REQUIRED');
 const read=createReadClient({shopId,secret,fetchImpl});
 return {...read,shopId,async create(orderId,payload){
  if(!paymentIdValid(orderId))throw Error('INVALID_ORDER');
  let r;try{r=await fetchImpl('https://api.yookassa.ru/v3/payments',{method:'POST',headers:{Authorization:'Basic '+Buffer.from(shopId+':'+secret).toString('base64'),'Idempotence-Key':orderId,'Content-Type':'application/json'},body:JSON.stringify(payload),redirect:'error',signal:AbortSignal.timeout(20000)});}catch{throw Error('SANDBOX_NETWORK');}
  if(!r.ok)throw Error('SANDBOX_HTTP_'+r.status);
  const p=await r.json();if(p?.test!==true)throw Error('SANDBOX_RESPONSE');
  return p;
 }};
}
function matches(o,p,shopId){
 return paymentIdValid(p?.id)&&p.test===true&&p.recipient?.account_id===shopId&&Object.entries(externalMetadata(o)).every(([k,v])=>p.metadata?.[k]===v)&&p.amount?.currency==='RUB'&&p.amount.value===(o.amount_minor/100).toFixed(2);
}
export function checkoutLink(raw){
 try{const u=new URL(raw);return u.protocol==='https:'&&!u.username&&!u.password&&(!u.port||u.port==='443')&&['yoomoney.ru','yookassa.ru'].some(d=>u.hostname===d||u.hostname.endsWith('.'+d))?u.href:null;}catch{return null;}
}
export function initSandbox(db){
 db.exec('CREATE TABLE IF NOT EXISTS sandbox_attempts(order_id TEXT PRIMARY KEY REFERENCES external_orders(id), payload TEXT NOT NULL, started_at INTEGER NOT NULL)');
}
export async function beginSandbox(db,o,client,origin,now=Date.now()){
 if(!client)return {status:'not_configured'};
 if(o.status==='paid'||o.status==='cancelled')return {status:o.status};
 let p;
 if(o.provider_payment_id){p=await client.payment(o.provider_payment_id);}
 else{
  // Write exact body and first-attempt time BEFORE POST. Reuse order ID/key
  // on timeout; never retry an uncertain create after the idempotency window.
  db.prepare('INSERT INTO sandbox_attempts VALUES(?,?,?) ON CONFLICT(order_id) DO NOTHING').run(o.id,JSON.stringify(checkoutPayload(o,origin,{sandbox:true})),now);
  const a=db.prepare('SELECT * FROM sandbox_attempts WHERE order_id=?').get(o.id);
  if(now-a.started_at>=23*3600000)return {status:'review'};
  p=await client.create(o.id,JSON.parse(a.payload));
  if(!matches(o,p,client.shopId))return {status:'review'};
  o=bindPayment(db,o.id,p.id);
 }
 return reconcileSandbox(db,o,p,client.shopId);
}
export function reconcileSandbox(db,o,p,shopId){
 if(!matches(o,p,shopId)||p.id!==o.provider_payment_id)return {status:'review'};
 if(p.status==='succeeded')return settleVerified(db,o.id,p,shopId,Date.now(),true);
 if(p.status==='canceled'){
  db.prepare("UPDATE external_orders SET status='cancelled' WHERE id=? AND status='pending'").run(o.id);
  return {status:'cancelled'};
 }
 if(p.status==='pending')return {status:'pending',url:checkoutLink(p.confirmation?.confirmation_url)};
 return {status:'review'};
}
