import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serverless } from './test-support/serverless.mjs';

const ctx=id=>({initData:{user:{id}}});
const first='1'.repeat(32),second='2'.repeat(32);

test('support and erasure requests stay scoped, support staff can reply, and no files are removed',async t=>{
 const app=await serverless();
 t.after(app.close);
 const {call,db,kv,account,messages}=app;
 await kv.set('private:config',{openaiKey:'fixture',allowedIds:[31,32,33,34],adminIds:[33],retentionPolicy:{plannedDays:90}});
 await db.run("INSERT INTO staff_role_events VALUES ('support-34',34,'support',1,33,'fixture',1)");
 await account.recordDelivered(31,'synth',{document:{file_id:'private-file'}},'magic',{mode:'ready'});
 const create={action:'member_support_send',requestId:first,confirmed:true,text:'Не получается открыть фото.',mid:'synth'};
 await assert.rejects(call(32,create));
 assert.equal((await call(31,create)).status,'sent');
 assert.equal((await call(31,create)).ticket.id,first);
 assert.deepEqual((await call(32,{action:'member_support_list'})).tickets,[]);
 await assert.rejects(call(32,{action:'admin_casework_list'}));
 const queue=await call(34,{action:'admin_casework_list'});
 assert.equal(queue.tickets.length,1);
 const reply={action:'admin_casework_reply',userId:31,id:first,reply:'Можно получить оригинал в чате.',version:queue.tickets[0].version,confirmed:true};
 assert.ok((await call(34,reply)).saved);
 await assert.rejects(call(34,reply));
 assert.equal((await call(31,{action:'member_support_list'})).tickets[0].reply,reply.reply);

 const estimate=await call(31,{action:'member_retention_estimate',scope:'all'});
 assert.equal(estimate.gallery,1);assert.equal(estimate.plannedDays,90);
 const erasure={action:'member_retention_request',scope:'all',requestId:second,confirmed:true};
 assert.deepEqual((await call(31,erasure)).request,{scope:'all',estimate:1,status:'pending'});
 await call(31,erasure);
 assert.equal((await db.get('SELECT count(*) AS n FROM erasure_requests')).n,1);
 assert.equal((await call(32,{action:'member_retention_estimate',scope:'all'})).requests.length,0);
 const adminReview={action:'admin_casework_review',userId:31,id:second,confirmed:true};
 assert.ok((await call(34,adminReview)).saved);
 assert.equal((await call(31,{action:'member_retention_estimate',scope:'all'})).requests[0].status,'reviewed');
 assert.equal((await call(31,{action:'member_gallery'})).items.length,1);
 assert.equal(messages.length,0);
});

test('certificate and campaign credits require explicit gates and enforce expiry and idempotency',async t=>{
 const app=await serverless();
 t.after(app.close);
 const {call,db,kv}=app;
 const config={openaiKey:'fixture',allowedIds:[31,32,33],adminIds:[33]};
 await kv.set('private:config',config);
 const input={action:'admin_offer_draft',kind:'certificate',credits:3,limit:10,days:2,code:'GIFT-A'};
 await assert.rejects(call(31,input));
 const x=await call(33,input);
 assert.equal(x.offers[0].enabled,0);
 assert.equal(x.offers[0].max_uses,1);
 const redeem={action:'member_offer_redeem',code:'GIFT-A',confirmed:true};
 assert.equal((await call(31,redeem)).status,'disabled');
 await kv.set('private:config',{...config,studioOffersEnabled:true});
 assert.equal((await call(31,redeem)).status,'unavailable');
 await db.run("UPDATE studio_offers SET enabled=1 WHERE code='GIFT-A'");
 assert.equal((await call(31,redeem)).status,'credited');
 assert.equal((await call(31,redeem)).status,'already');
 assert.equal((await call(32,redeem)).status,'unavailable');
 assert.equal((await db.get('SELECT sum(delta) AS credits FROM wallet_events')).credits,3);
 await call(33,{...input,code:'EXPIRED',kind:'campaign'});
 await db.run("UPDATE studio_offers SET enabled=1,expires_at=1 WHERE code='EXPIRED'");
 assert.equal((await call(32,{...redeem,code:'EXPIRED'})).status,'unavailable');
});

test('campaign preview respects opt-out and frequency without sending a message',async t=>{
 const app=await serverless();
 t.after(app.close);
 const {db,messages}=app;
 const {createCampaign,readCampaigns}=await import('./tgcloud/lib/campaigns.js');
 await db.run('INSERT INTO broadcast_subscribers VALUES (31,1,1),(32,0,1),(34,1,1)');
 await db.run('INSERT INTO broadcast_deliveries VALUES (:id,:campaign,34,:status,:now)',
  {':id':'older:34',':campaign':'older',':status':'sent',':now':Date.now()});
 await createCampaign({id:first,body:'Новый творческий конкурс'},ctx(31));
 const preview=await readCampaigns({action:'preview',id:first},ctx(31));
 assert.equal(preview.eligible,1);
 assert.equal(preview.batchSize,1);
 assert.equal(messages.length,0);
});

test('finance metrics distinguish periods, sources, credits restored and unknown API cost',async t=>{
 const app=await serverless();
 t.after(app.close);
 const {db}=app;
 const {readAnalytics}=await import('./tgcloud/lib/nativeAdminOps.js');
 const now=Date.now()-1,old=now-9*86400000;
 await db.run("INSERT INTO generation_metrics VALUES ('31:new','custom','completed',5,9,:now,1),('32:old','magic','completed',5,9,:old,1)",{':now':now,':old':old});
 await db.run("INSERT INTO generation_services VALUES ('31:new','shoot')");
 await db.run("INSERT INTO wallet_events VALUES ('fixture-spend',31,'generation',-2,'paid','fixture',:now),('fixture-restore',31,'preflight_restore',2,'paid','fixture',:now)",{':now':now});
 await db.run("INSERT INTO payment_orders VALUES ('order',31,'start',5,100,:now,'paid'),('pending',31,'start',5,100,:now,'issued')",{':now':now});
 await db.run("INSERT INTO payment_receipts VALUES ('charge','order',31,'XTR',100,5,'verified',:now)",{':now':now});
 await db.run("INSERT INTO wallet_events VALUES ('purchase:stars:order',31,'purchase',5,'stars','charge',:now)",{':now':now});
 const week=await readAnalytics({days:7},ctx(31));
 assert.equal(week.economics.activation,1);
 assert.equal(week.trend.reduce((sum,row)=>sum+row.stars,0),100);
 assert.equal(week.economics.services[0].mode,'shoot');
 assert.equal(week.economics.wallet.find(row=>row.kind==='preflight_restore').credits,2);
 assert.equal(week.economics.payments.find(row=>row.state==='issued').count,1);
 assert.equal(week.economics.payments.find(row=>row.state==='credited').count,1);
 assert.equal(week.economics.cost.knownRubMinor,null);
 assert.equal(week.economics.cost.rubBeforeFees,null);
 await db.run("INSERT INTO generation_costs VALUES ('31:new',75,'synthetic invoice')");
 assert.equal((await readAnalytics({days:7},ctx(31))).economics.cost.knownRubMinor,75);
 assert.equal((await readAnalytics({days:30},ctx(31))).economics.activation,2);
 await assert.rejects(readAnalytics({days:7},ctx(32)));
});
