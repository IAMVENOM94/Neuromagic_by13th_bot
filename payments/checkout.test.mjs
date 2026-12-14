import {externalMetadata} from '../tgcloud/lib/externalModel.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {openStore,createOrder,checkoutPayload,bindPayment,processNotification,balance,LIVE_CHECKOUT} from './checkout.mjs';
const shop='123',id='2419a771-000f-5000-9000-1edaf29243f2';
function fixture(){
 const db=openStore(),key=randomUUID(),o=createOrder(db,123,'start',key);
 const payment={id,status:'succeeded',paid:true,test:false,recipient:{account_id:shop},amount:{value:'149.00',currency:'RUB'},refunded_amount:{value:'0.00',currency:'RUB'},metadata:externalMetadata(o),payment_method:{type:'sbp'}};
 return {db,key,o,payment,event:{type:'notification',event:'payment.succeeded',object:{id,amount:{value:'999.00'}}}};
}
test('live remains disabled and order price is server-owned; repeated request is same order',()=>{
 const {db,key,o}=fixture();
 assert.equal(LIVE_CHECKOUT,false);
 assert.equal(o.amount_minor,14900);assert.equal(o.credits,5);
 assert.equal(createOrder(db,123,'start',key).id,o.id);
 assert.throws(()=>createOrder(db,123,'vip',key),/REQUEST_CONFLICT/);
 assert.equal(checkoutPayload(o,'https://example.com').amount.value,'149.00');
 assert.throws(()=>checkoutPayload(o,'http://example.com'),/INVALID_RETURN_ORIGIN/);
 db.close();
});
test('webhook rechecks provider and credits once; fiscal task is not a receipt',async()=>{
 const {db,o,payment,event}=fixture();bindPayment(db,o.id,id);
 const client={payment:async requested=>{assert.equal(requested,id);return payment;}};
 const results=await Promise.all([processNotification(db,event,client,shop),processNotification(db,event,client,shop)]);
 assert.deepEqual(results.map(x=>x.status).sort(),['already_credited','credited']);
 assert.equal(balance(db,123),5);assert.equal(balance(db,124),0);
 assert.equal(db.prepare('SELECT count(*) n FROM receipt_tasks').get().n,1);
 assert.equal(db.prepare('SELECT status FROM receipt_tasks').get().status,'required');
 db.close();
});
test('unknown or false notifications never add credits',async()=>{
 const {db,o,payment,event}=fixture();
 assert.equal((await processNotification(db,event,{payment:async()=>{throw Error('unexpected network');}},shop)).status,'unknown_payment');
 bindPayment(db,o.id,id);
 for(const p of [{...payment,amount:{value:'148.00',currency:'RUB'}},{...payment,status:'pending'},{...payment,test:true},{...payment,metadata:{order_id:'fake'}},{...payment,refunded_amount:{value:'1.00',currency:'RUB'}}]){
  assert.equal((await processNotification(db,event,{payment:async()=>p},shop)).status,'review');
 }
 assert.equal(balance(db,123),0);
 const other=createOrder(db,124,'start',randomUUID());assert.throws(()=>bindPayment(db,other.id,id));
 db.close();
});
