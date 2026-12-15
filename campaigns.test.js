import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {promoSpec,REDEEM_SQL,AUDIENCE_SQL,CLAIM_SEND_SQL,campaignText} from './tgcloud/lib/campaignModel.js';
import {metricEntry,METRIC_INSERT_SQL,METRIC_DELIVER_SQL,METRIC_GROUP_SQL} from './tgcloud/lib/generationMetricsModel.js';
test('promo cap, expiry, disabled and per-user uniqueness enforced atomically',()=>{
 const d=new DatabaseSync(':memory:');d.exec("CREATE TABLE promo_codes(code TEXT PRIMARY KEY,credits,max_uses,expires_at,enabled); CREATE TABLE wallet_events(id TEXT PRIMARY KEY,user_id,kind,delta,source,reference,created_at); INSERT INTO promo_codes VALUES('MAGIC',5,2,1000,1),('STOP',5,2,1000,0)");
 const r=d.prepare(REDEEM_SQL);const use=(uid,code='MAGIC',now=1)=>Number(r.run({uid,code,now}).changes);
 assert.equal(use(1),1);assert.equal(use(1),0);assert.equal(use(2),1);assert.equal(use(3),0);assert.equal(use(3,'STOP'),0);assert.equal(use(4,'MAGIC',1001),0);
 assert.equal(d.prepare('SELECT sum(delta) AS n FROM wallet_events').get().n,10);assert.throws(()=>promoSpec({code:'ABC',credits:1,limit:1,days:1}));d.close();
});
test('broadcast recipients require consent before campaign, no resend after claim',()=>{
 const d=new DatabaseSync(':memory:');d.exec("CREATE TABLE broadcast_subscribers(user_id PRIMARY KEY,enabled,changed_at); CREATE TABLE broadcast_campaigns(id PRIMARY KEY,created_at); CREATE TABLE broadcast_deliveries(id PRIMARY KEY,campaign_id,user_id,status,created_at); INSERT INTO broadcast_subscribers VALUES(1,1,1),(2,0,1),(3,1,20); INSERT INTO broadcast_campaigns VALUES('c',10)");
 const list=()=>d.prepare(AUDIENCE_SQL).all({campaign:'c'}).map(x=>x.user_id);assert.deepEqual(list(),[1]);
 const claim=d.prepare(CLAIM_SEND_SQL);assert.equal(Number(claim.run({id:'c:1',campaign:'c',uid:1,now:21}).changes),1);assert.equal(Number(claim.run({id:'c:1',campaign:'c',uid:1,now:21}).changes),0);assert.deepEqual(list(),[]);
 assert.equal(Number(claim.run({id:'c:2',campaign:'c',uid:2,now:21}).changes),0);assert.equal(campaignText(' '),null);d.close();
});
test('terminal metrics count once, record missing token coverage and delivery separately',()=>{
 const d=new DatabaseSync(':memory:');d.exec("CREATE TABLE generation_metrics(id TEXT PRIMARY KEY,style,status,base_tokens,image_tokens,created_at,delivered)");
 const a=metricEntry(1,'x','magic',{status:'completed',usage:{total_tokens:12}},10);assert.equal(a[':image'],-1);
 const r=d.prepare(METRIC_INSERT_SQL);r.run(a);r.run(a);r.run(metricEntry(2,'x','magic',{status:'failed'},11));d.prepare(METRIC_DELIVER_SQL).run({id:'1:x'});
 const s=d.prepare(METRIC_GROUP_SQL).get({since:0,until:20});assert.equal(s.terminal,2);assert.equal(s.delivered,1);assert.equal(s.base_tokens,12);assert.equal(s.base_reported,1);assert.equal(s.image_reported,0);d.close();
});
