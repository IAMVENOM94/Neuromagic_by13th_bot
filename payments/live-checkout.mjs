// Server-only external checkout. No runtime configuration can open the gate.
import {createReadClient,paymentIdValid} from './yookassa.mjs';
import {LIVE_CHECKOUT,checkoutPayload,bindPayment} from './checkout.mjs';
import {externalMetadata} from '../tgcloud/lib/externalModel.js';
export function createLiveClient({shopId,secret,fetchImpl=fetch}){
 if(!LIVE_CHECKOUT)throw Error('LIVE_CHECKOUT_DISABLED');
 if(typeof secret!=='string'||!/^live_\S{8,}$/.test(secret))throw Error('LIVE_KEY_REQUIRED');
 const read=createReadClient({shopId,secret,fetchImpl});
 return {...read,shopId,async create(orderId,payload){
  if(!LIVE_CHECKOUT||!paymentIdValid(orderId)||payload?.payment_method_data?.type!=='sbp')throw Error('INVALID_LIVE_CHECKOUT');
  const r=await fetchImpl('https://api.yookassa.ru/v3/payments',{method:'POST',headers:{Authorization:'Basic '+Buffer.from(shopId+':'+secret).toString('base64'),'Idempotence-Key':orderId,'Content-Type':'application/json'},body:JSON.stringify(payload),redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!r.ok)throw Error('YOOKASSA_HTTP_'+r.status);
  return r.json();
 }};
}
// Caller supplies an authenticated, verified account (not a browser-supplied ID).
// Persist the exact request and key before POST; never retry after the provider window.
export async function beginLiveCheckout(db,authenticatedUserId,orderId,client,origin,now=Date.now()){
 if(!LIVE_CHECKOUT)return {status:'disabled'};
 const o=db.prepare('SELECT * FROM external_orders WHERE id=? AND user_id=?').get(orderId,authenticatedUserId);
 if(!o||!client)return {status:'review'};
 if(o.status==='paid'||o.status==='cancelled')return {status:o.status};
 db.exec('CREATE TABLE IF NOT EXISTS live_attempts(order_id TEXT PRIMARY KEY REFERENCES external_orders(id),payload TEXT NOT NULL,started_at INTEGER NOT NULL)');
 let p;
 if(o.provider_payment_id)p=await client.payment(o.provider_payment_id);
 else{
  db.prepare('INSERT INTO live_attempts VALUES(?,?,?) ON CONFLICT(order_id) DO NOTHING').run(o.id,JSON.stringify(checkoutPayload(o,origin)),now);
  const a=db.prepare('SELECT * FROM live_attempts WHERE order_id=?').get(o.id);
  if(now-a.started_at>=23*3600000)return {status:'review'};
  p=await client.create(o.id,JSON.parse(a.payload));
 }
 if(!paymentIdValid(p?.id)||p.test!==false||p.recipient?.account_id!==client.shopId||p.amount?.currency!=='RUB'||p.amount.value!==(o.amount_minor/100).toFixed(2)||!Object.entries(externalMetadata(o)).every(([k,v])=>p.metadata?.[k]===v)||o.provider_payment_id&&o.provider_payment_id!==p.id)return {status:'review'};
 if(!o.provider_payment_id)bindPayment(db,o.id,p.id);
 if(p.status==='succeeded')return {status:'verify',paymentId:p.id};
 if(p.status==='canceled'){db.prepare("UPDATE external_orders SET status='cancelled' WHERE id=? AND status='pending'").run(o.id);return {status:'cancelled'};}
 if(p.status!=='pending')return {status:'review'};
 try{const u=new URL(p.confirmation?.confirmation_url);if(u.protocol==='https:'&&!u.username&&!u.password&&(!u.port||u.port==='443')&&['yookassa.ru','yoomoney.ru'].some(d=>u.hostname===d||u.hostname.endsWith('.'+d)))return {status:'pending',url:u.href};}catch{}
 return {status:'review'};
}

// External worker delivers only verified payment IDs to the private bot task.
// The bot independently reads YooKassa again, and is the sole real wallet writer.
// Persist receipt delivery before sending; retry same payment if acknowledgement is lost.
import {verifyExternalPayment} from '../tgcloud/lib/externalModel.js';
export async function deliverExternalPayment(db,paymentId,{client,deliver,enabled=LIVE_CHECKOUT,now=Date.now()}={}){
 if(!enabled)return {status:'disabled'};
 if(!paymentIdValid(paymentId)||!client||typeof deliver!=='function')return {status:'review'};
 const o=db.prepare('SELECT * FROM external_orders WHERE provider_payment_id=?').get(paymentId);
 if(!o)return {status:'unknown_payment'};
 const p=await client.payment(paymentId);
 if(!verifyExternalPayment(o,p,client.shopId,false))return {status:'review'};
 db.exec('CREATE TABLE IF NOT EXISTS wallet_delivery(order_id TEXT PRIMARY KEY REFERENCES external_orders(id),payment_id TEXT UNIQUE NOT NULL,status TEXT NOT NULL,created_at INTEGER NOT NULL)');
 db.prepare("INSERT INTO wallet_delivery VALUES(?,?,'pending',?) ON CONFLICT(order_id) DO NOTHING").run(o.id,paymentId,now);
 const delivery=db.prepare('SELECT * FROM wallet_delivery WHERE order_id=?').get(o.id);
 if(delivery.payment_id!==paymentId)return {status:'review'};
 if(delivery.status==='delivered')return {status:'already_credited'};
 const r=await deliver({paymentId});
 if(!['credited','already_credited'].includes(r?.status)||r.userId!==o.user_id||r.credits!==o.credits)return {status:'review'};
 db.exec('BEGIN IMMEDIATE');
 try{
  db.prepare("UPDATE wallet_delivery SET status='delivered' WHERE order_id=? AND payment_id=?").run(o.id,paymentId);
  db.prepare("UPDATE external_orders SET status='paid' WHERE id=? AND status='pending'").run(o.id);
  db.prepare("INSERT INTO receipt_tasks VALUES(?,'required',?) ON CONFLICT(order_id) DO NOTHING").run(o.id,now);
  db.exec('COMMIT');
 }catch(e){try{db.exec('ROLLBACK');}catch{}throw e;}
 return {status:r.status};
}
