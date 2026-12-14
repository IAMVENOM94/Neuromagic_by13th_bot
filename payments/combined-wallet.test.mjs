import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {openStore,createOrder,checkoutPayload} from './checkout.mjs';
import {createLiveClient,beginLiveCheckout} from './live-checkout.mjs';
import {externalMetadata} from '../tgcloud/lib/externalModel.js';
import {reconcileExternal} from '../tgcloud/lib/externalSettlement.js';
import {SETTLE_SQL} from '../tgcloud/lib/starsSql.js';
import {BALANCE_SQL,DEBIT_SQL,PURCHASE_HISTORY_SQL} from '../tgcloud/lib/walletSql.js';
import {LIVE_SALES,starsPackages,starsLabel} from '../tgcloud/lib/paymentModel.js';
const shop='123';
function fixture(){
 const store=openStore(),order=createOrder(store,42,'start',randomUUID());
 const payment={id:randomUUID(),status:'succeeded',paid:true,test:false,recipient:{account_id:shop},amount:{value:'149.00',currency:'RUB'},refunded_amount:{value:'0.00',currency:'RUB'},payment_method:{type:'sbp'},metadata:externalMetadata(order)};
 // Bot database uses the same schema as deployed, rather than the separate storefront database.
 const db=openStore();db.exec(`DROP TABLE receipt_tasks; DROP TABLE external_receipts; DROP TABLE external_orders;
 CREATE TABLE external_orders(id TEXT PRIMARY KEY,user_id INTEGER,package_id TEXT,credits INTEGER,amount_minor INTEGER,currency TEXT,provider TEXT,status TEXT,created_at INTEGER);
 CREATE TABLE external_receipts(provider_payment_id TEXT PRIMARY KEY,order_id TEXT,provider TEXT,amount_minor INTEGER,currency TEXT,status TEXT,received_at INTEGER);
 CREATE TABLE payment_orders(id TEXT PRIMARY KEY,user_id INTEGER,credits INTEGER,stars INTEGER,created_at INTEGER,status TEXT);
 CREATE TABLE payment_receipts(charge_id TEXT PRIMARY KEY,order_id TEXT,user_id INTEGER,currency TEXT,stars INTEGER,credits INTEGER,status TEXT,received_at INTEGER);
 INSERT INTO payment_orders VALUES('nm_a',42,15,320,100,'approved:q');
 INSERT INTO payment_receipts VALUES('stars_charge','nm_a',42,'XTR',320,15,'received',100);`);
 const adapter={run:async(s,p)=>({rowsAffected:Number(db.prepare(s).run(p).changes)}),get:async(s,p)=>db.prepare(s).get(p)};
 return {store,order,payment,db,adapter};
}
test('hard gates prohibit real invoice and SBP POST/GET reconciliation',async()=>{
 const {store,order,payment,adapter,db}=fixture();
 assert.equal(LIVE_SALES,false);assert.ok(starsPackages.every(p=>p.stars===p.draftStars&&p.stars>0&&starsLabel(p).includes('⭐')));
 assert.equal(checkoutPayload(order,'https://example.com').payment_method_data.type,'sbp');
 assert.equal(checkoutPayload(order,'https://example.com',{sandbox:true}).payment_method_data.type,'bank_card');
 assert.throws(()=>createLiveClient({shopId:shop,secret:'live_not_a_real_secret',fetchImpl:()=>assert.fail('network')}),/DISABLED/);
 assert.deepEqual(await beginLiveCheckout(store,42,order.id,null,'https://example.com'),{status:'disabled'});
 assert.deepEqual(await reconcileExternal({db:adapter,shopId:shop,paymentId:payment.id,readPayment:()=>assert.fail('network')}),{status:'disabled'});
 db.close();store.close();
});
test('Stars and verified external SBP share one spendable ledger, replay and conflicts cannot mint credits',async()=>{
 const {store,payment,db,adapter}=fixture();
 db.prepare(SETTLE_SQL).run({order:'nm_a',charge:'stars_charge',now:100});
 const sync=(p=payment,a=adapter)=>reconcileExternal({db:a,shopId:shop,paymentId:p.id,readPayment:async()=>p,enabled:true});
 for(const patch of [{test:true},{paid:false},{payment_method:{type:'bank_card'}},{metadata:{...payment.metadata,credits:'99'}},{amount:{currency:'USD',value:'149.00'}},{refunded_amount:{currency:'RUB',value:'1.00'}}])assert.equal((await sync({...payment,...patch})).status,'review');
 // Crash after receipt/order persistence but before credit: retry recovers once.
 const broken={...adapter,run:async(s,p)=>{if(s.includes('INSERT INTO wallet_events'))throw Error('interrupted');return adapter.run(s,p);}};
 await assert.rejects(sync(payment,broken),/interrupted/);
 assert.equal((await sync()).status,'credited');assert.equal((await sync()).status,'already_credited');
 assert.equal((await sync({...payment,id:randomUUID()})).status,'review');
 assert.equal((await sync({...payment,metadata:{...payment.metadata,order_id:randomUUID()}})).status,'review');
 assert.equal(db.prepare(BALANCE_SQL).get({uid:42}).balance,20);
 db.prepare(DEBIT_SQL).run({id:'job1',uid:42,job:'job1',now:Date.now()});
 assert.equal(db.prepare(BALANCE_SQL).get({uid:42}).balance,19);
 const history=db.prepare(PURCHASE_HISTORY_SQL).all({uid:42});assert.deepEqual(history.map(r=>r.source).sort(),['rub','stars']);
 assert.equal(db.prepare(PURCHASE_HISTORY_SQL).all({uid:43}).length,0);
 assert.equal(db.prepare('SELECT count(*) n FROM external_receipts').get().n,1);
 db.close();store.close();
});

test('external worker retries a lost acknowledgement without a second credit or a separate live wallet',async()=>{
 const {store,order,payment,adapter,db}=fixture();
 const {bindPayment}=await import('./checkout.mjs');
 const {deliverExternalPayment}=await import('./live-checkout.mjs');
 bindPayment(store,order.id,payment.id);
 const client={shopId:shop,payment:async()=>payment};
 const deliver=async({paymentId})=>reconcileExternal({db:adapter,shopId:shop,paymentId,enabled:true,readPayment:client.payment});
 assert.equal((await deliverExternalPayment(store,payment.id,{client,deliver})).status,'disabled');
 await assert.rejects(deliverExternalPayment(store,payment.id,{client,enabled:true,deliver:async x=>{await deliver(x);throw Error('ack lost');}}),/ack lost/);
 assert.equal((await deliverExternalPayment(store,payment.id,{client,deliver,enabled:true})).status,'already_credited');
 assert.equal((await deliverExternalPayment(store,payment.id,{client,deliver,enabled:true})).status,'already_credited');
 assert.equal(db.prepare(BALANCE_SQL).get({uid:42}).balance,5);
 assert.equal(store.prepare(BALANCE_SQL).get({uid:42}).balance,0);
 assert.equal(store.prepare('SELECT status FROM wallet_delivery').get().status,'delivered');
 assert.equal(store.prepare('SELECT count(*) n FROM receipt_tasks').get().n,1);
 store.close();db.close();
});
