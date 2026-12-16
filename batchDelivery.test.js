import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {batchDeliveryReceipt,deliveryRecoveryAllowed} from './tgcloud/lib/batchDeliveryModel.js';
test('recover only existing failed or stalled delivery, never an active sender or finished result',()=>{
 const rec={responseId:'resp_x',style:'magic'},job={stage:'Отправка PNG в Telegram',updated:1000},done={stage:'Ошибка'},receipt={fileId:'file',messageId:123};
 assert.equal(deliveryRecoveryAllowed(job,null,rec,null,false,180000),false);
 assert.equal(deliveryRecoveryAllowed(job,null,rec,null,false,181000),true);
 assert.equal(deliveryRecoveryAllowed(job,done,rec,null,true,200000),false);
 assert.equal(deliveryRecoveryAllowed(job,done,null,null,false,200000),false);
 assert.equal(deliveryRecoveryAllowed(job,done,{...rec,terminal:true},null,false,200000),false);
 assert.equal(deliveryRecoveryAllowed(job,{stage:'Готово'},rec,receipt,false,200000),false);
 assert.equal(deliveryRecoveryAllowed(job,{stage:'Готово',code:'PNG_HISTORY_UNCONFIRMED'},rec,receipt,false,200000),true);
 assert.ok(batchDeliveryReceipt(receipt));assert.equal(batchDeliveryReceipt({fileId:'file'}),null);
});
test('batch sends original first and persists receipt before optional work; recovery reads existing response only',()=>{
 const source=readFileSync(new URL('./tgcloud/lib/generation.js',import.meta.url),'utf8'),delivery=source.slice(source.indexOf('export async function deliverBatchPng'),source.indexOf('export async function checkResponse'));
 assert.doesNotMatch(delivery,/api.sendPhoto/);
 assert.ok(delivery.indexOf('api.sendDocument')<delivery.indexOf('kv.set(deliveryKey'));
 assert.ok(delivery.indexOf('kv.set(batchDoneKey')<delivery.indexOf('queueArchive'));
 const poll=readFileSync(new URL('./tgcloud/tasks/pollGeneration.js',import.meta.url),'utf8'),recovery=poll.slice(poll.indexOf('if(batchDeliveryRecovery===true)'),poll.indexOf('if(quality===true)'));
 assert.match(recovery,/v1\/responses\//);assert.doesNotMatch(recovery,/submitBackground|debitPaid|method:'POST'/);
});

test('delivery rechecks durable completion inside lock before Telegram send',()=>{
 const gen=readFileSync(new URL('./tgcloud/lib/generation.js',import.meta.url),'utf8'),delivery=gen.slice(gen.indexOf('export async function deliverBatchPng'),gen.indexOf('export async function checkResponse'));
 assert.ok(delivery.indexOf('await cache.add(lock')<delivery.indexOf('await kv.get(batchDoneKey'));
 assert.ok(delivery.indexOf("done?.stage==='Готово'")<delivery.indexOf('await api.sendDocument'));
 assert.ok(delivery.indexOf('bytes instanceof Uint8Array')<delivery.indexOf('await api.sendDocument'));
});
