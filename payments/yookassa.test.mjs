import {externalMetadata} from '../tgcloud/lib/externalModel.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createReadClient,verifyExternalPayment} from './yookassa.mjs';
const id='2419a771-000f-5000-9000-1edaf29243f2';
test('authentication check is read-only and exposes no payment records',async()=>{
 const client=createReadClient({shopId:'123',secret:'test_example_12345',fetchImpl:async(url,o)=>{assert.equal(url,'https://api.yookassa.ru/v3/payments?limit=1');assert.equal(o.method,'GET');assert.equal(o.redirect,'error');assert.equal(o.headers.Authorization,'Basic '+Buffer.from('123:test_example_12345').toString('base64'));return {ok:true,json:async()=>({type:'list',items:[{private:'not returned'}]})};}});
 assert.deepEqual(await client.check(),{authenticated:true});
 await assert.rejects(client.payment('../payments'),/PAYMENT_ID/);
});
test('rejects unauthorized without exposing provider response',async()=>{
 const client=createReadClient({shopId:'123',secret:'test_example_12345',fetchImpl:async()=>({ok:false,status:401,json:async()=>{throw Error('must not inspect');}})});
 await assert.rejects(client.check(),/^Error: YOOKASSA_HTTP_401$/);
});
test('only exact successful live non-refunded order payment matches',()=>{
 const o={id:'2419a771-000f-5000-9000-1edaf29243f3',package_id:'start',provider:'yookassa',status:'pending',currency:'RUB',amount_minor:14900,credits:5,user_id:123,provider_payment_id:id};
 const p={id,status:'succeeded',paid:true,test:false,recipient:{account_id:'123'},amount:{value:'149.00',currency:'RUB'},refunded_amount:{value:'0.00',currency:'RUB'},metadata:externalMetadata(o),payment_method:{type:'sbp'}};
 assert.equal(verifyExternalPayment(o,p,'123'),true);
 for(const x of [{status:'waiting_for_capture'},{paid:false},{test:true},{amount:{value:'148.99',currency:'RUB'}},{amount:{value:'149.00',currency:'USD'}},{refunded_amount:{value:'1.00',currency:'RUB'}},{metadata:{order_id:'other'}},{recipient:{account_id:'999'}},{id:'other'}])assert.equal(verifyExternalPayment(o,{...p,...x},'123'),false);
 assert.equal(verifyExternalPayment({...o,provider_payment_id:undefined},p,'123'),false);
});
