// External website payment core. No production POST or public route is enabled.
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {RUB_PACKAGES} from '../tgcloud/lib/catalogModel.js';
import {CREDIT_EXTERNAL_SQL} from '../tgcloud/lib/walletSql.js';
import {paymentIdValid,verifyExternalPayment} from './yookassa.mjs';
import {EXTERNAL_SALES,externalMetadata} from '../tgcloud/lib/externalModel.js';
export const LIVE_CHECKOUT=EXTERNAL_SALES;
export function checkoutPayload(order,returnOrigin,{sandbox=false}={}){
 const u=new URL(returnOrigin);
 if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('INVALID_RETURN_ORIGIN');
 if(!Number.isSafeInteger(order.amount_minor)||order.amount_minor<=0||!paymentIdValid(order.id))throw Error('INVALID_ORDER');
 return {amount:{value:(order.amount_minor/100).toFixed(2),currency:'RUB'},capture:true,payment_method_data:{type:sandbox?'bank_card':'sbp'},
 confirmation:{type:'redirect',return_url:new URL('/orders/'+order.id,u).href},
 description:'Нейромагия: '+order.credits+' генераций',metadata:externalMetadata(order)};
}
export function openStore(filename=':memory:'){
 const db=new DatabaseSync(filename);
 db.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS external_orders(id TEXT PRIMARY KEY,user_id INTEGER NOT NULL,package_id TEXT NOT NULL,credits INTEGER NOT NULL,amount_minor INTEGER NOT NULL,currency TEXT NOT NULL,provider TEXT NOT NULL,status TEXT NOT NULL,created_at INTEGER NOT NULL,provider_payment_id TEXT UNIQUE,request_key TEXT NOT NULL,UNIQUE(user_id,request_key));
 CREATE TABLE IF NOT EXISTS external_receipts(provider_payment_id TEXT PRIMARY KEY,order_id TEXT NOT NULL REFERENCES external_orders(id),provider TEXT NOT NULL,amount_minor INTEGER NOT NULL,currency TEXT NOT NULL,status TEXT NOT NULL,received_at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS wallet_events(id TEXT PRIMARY KEY,user_id INTEGER NOT NULL,kind TEXT NOT NULL,delta INTEGER NOT NULL,source TEXT NOT NULL,reference TEXT NOT NULL,created_at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS receipt_tasks(order_id TEXT PRIMARY KEY REFERENCES external_orders(id),status TEXT NOT NULL,created_at INTEGER NOT NULL);
 `);
 return db;
}
export function createOrder(db,authenticatedUserId,packageId,requestKey,now=Date.now()){
 const p=RUB_PACKAGES.find(x=>x.id===packageId);
 if(!p||!Number.isSafeInteger(authenticatedUserId)||authenticatedUserId<=0||!paymentIdValid(requestKey))throw Error('INVALID_ORDER');
 // Price and credits are always resolved on the server, never from browser data.
 db.prepare("INSERT INTO external_orders(id,user_id,package_id,credits,amount_minor,currency,provider,status,created_at,request_key) VALUES(?,?,?,?,?,'RUB','yookassa','draft',?,?) ON CONFLICT(user_id,request_key) DO NOTHING").run(randomUUID(),authenticatedUserId,p.id,p.credits,p.draftRub*100,now,requestKey);
 const o=db.prepare('SELECT * FROM external_orders WHERE user_id=? AND request_key=?').get(authenticatedUserId,requestKey);
 if(o.package_id!==packageId)throw Error('REQUEST_CONFLICT');
 return o;
}
export function bindPayment(db,orderId,providerPaymentId){
 if(!paymentIdValid(providerPaymentId)||!paymentIdValid(orderId))throw Error('INVALID_PAYMENT');
 db.prepare("UPDATE external_orders SET provider_payment_id=?,status='pending' WHERE id=? AND status='draft' AND provider_payment_id IS NULL").run(providerPaymentId,orderId);
 const o=db.prepare('SELECT * FROM external_orders WHERE id=?').get(orderId);
 if(!o||o.provider_payment_id!==providerPaymentId)throw Error('PAYMENT_BIND_CONFLICT');
 return o;
}
export function settleVerified(db,orderId,payment,shopId,now=Date.now(),expectedTest=false){
 db.exec('BEGIN IMMEDIATE');
 try{
  const o=db.prepare('SELECT * FROM external_orders WHERE id=?').get(orderId);
  if(!verifyExternalPayment(o,payment,shopId,expectedTest)){db.exec('ROLLBACK');return {status:'review'};}
  db.prepare("INSERT INTO external_receipts VALUES(?,?,'yookassa',?,'RUB','verified',?) ON CONFLICT(provider_payment_id) DO NOTHING").run(payment.id,o.id,o.amount_minor,now);
  const rec=db.prepare('SELECT * FROM external_receipts WHERE provider_payment_id=?').get(payment.id);
  if(rec.order_id!==o.id||rec.status!=='verified'||rec.amount_minor!==o.amount_minor||rec.currency!=='RUB'||rec.provider!=='yookassa')throw Error('RECEIPT_CONFLICT');
  db.prepare("UPDATE external_orders SET status='paid' WHERE id=? AND status='pending'").run(o.id);
  const credit=db.prepare(CREDIT_EXTERNAL_SQL).run({order:o.id,charge:payment.id,now});
  const event=db.prepare("SELECT * FROM wallet_events WHERE id=?").get('purchase:rub:'+o.id);
  if(!event||event.user_id!==o.user_id||event.delta!==o.credits||event.reference!==payment.id||event.kind!=='purchase')throw Error('WALLET_CONFLICT');
  // Durable reminder/outbox, NOT a fiscal receipt. NPD registration must be connected before live sales.
  db.prepare("INSERT INTO receipt_tasks VALUES(?,'required',?) ON CONFLICT(order_id) DO NOTHING").run(o.id,now);
  db.exec('COMMIT');
  return {status:credit.changes===1?'credited':'already_credited',credits:o.credits};
 }catch(e){try{db.exec('ROLLBACK');}catch{}throw e;}
}
// Notification fields are never trusted for settlement. Only a known payment
// ID can trigger an authenticated API read. HTTP routing/rate limiting are deployment concerns.
export async function processNotification(db,event,readClient,shopId,expectedTest=false){
 if(event?.type!=='notification'||event.event!=='payment.succeeded'||!paymentIdValid(event.object?.id))return {status:'ignored'};
 const o=db.prepare('SELECT id FROM external_orders WHERE provider_payment_id=?').get(event.object.id);
 if(!o)return {status:'unknown_payment'};
 const payment=await readClient.payment(event.object.id);
 return settleVerified(db,o.id,payment,shopId,Date.now(),expectedTest);
}
export function balance(db,authenticatedUserId){
 return db.prepare('SELECT coalesce(sum(delta),0) AS balance FROM wallet_events WHERE user_id=?').get(authenticatedUserId).balance;
}
