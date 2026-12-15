import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {salesWindow,summarizeSales,SALES_GROUP_SQL,SALES_RECENT_SQL,ERROR_INSERT_SQL,ERROR_PRUNE_SQL,ERROR_RECENT_SQL,errorEntry,changePause,pauseView} from './tgcloud/lib/adminOpsModel.js';
import {policy,unmeteredAdmission} from './tgcloud/lib/economyModel.js';
import {readFileSync} from 'node:fs';
test('sales count exact credited verified purchases only; split currencies and tests',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE payment_orders(id,user_id,package_id,stars,credits,status); CREATE TABLE payment_receipts(order_id,charge_id,user_id,currency,stars,credits,status); CREATE TABLE external_orders(id,user_id,package_id,amount_minor,credits,status,currency,provider); CREATE TABLE external_receipts(order_id,provider_payment_id,amount_minor,currency,provider,status); CREATE TABLE wallet_events(id,user_id,delta,kind,source,reference,created_at);");
 db.exec("INSERT INTO payment_orders VALUES('s',1,'start',120,5,'paid'),('t',2,'stars_test',1,1,'paid'),('bad',1,'vip',960,60,'paid'); INSERT INTO payment_receipts VALUES('s','c',1,'XTR',120,5,'verified'),('t','ct',2,'XTR',1,1,'verified'),('bad','cb',1,'XTR',960,60,'verified'); INSERT INTO external_orders VALUES('r',1,'start',14900,5,'paid','RUB','telegram_yookassa'); INSERT INTO external_receipts VALUES('r','cr',14900,'RUB','telegram_yookassa','verified'); INSERT INTO wallet_events VALUES('purchase:stars:s',1,5,'purchase','stars','c',100),('purchase:stars:t',2,1,'purchase','stars','ct',200),('purchase:rub:r',1,5,'purchase','rub','cr',300);");
 const s=summarizeSales(db.prepare(SALES_GROUP_SQL).all({since:0,until:1000}));
 assert.deepEqual(s.stars,{purchases:1,amount:120,credits:5});assert.equal(s.testStars.amount,1);assert.equal(s.rub.amount,14900);
 assert.equal(db.prepare(SALES_RECENT_SQL).all({since:150,until:1000}).length,2);
 db.close();
});
test('Moscow calendar date windows and no fabricated amounts',()=>{
 const now=Date.parse('2026-12-15T21:30:00Z');assert.equal(salesWindow(1,now).since,Date.parse('2026-12-15T21:00:00Z'));assert.equal(salesWindow(7,now).since,Date.parse('2026-12-09T21:00:00Z'));assert.throws(()=>salesWindow(99,now));
});
test('pause is explicit and versioned, preserves payment and budget policy',()=>{
 const p=policy({publicAccess:true,starsEnabled:true,budgetCents:100,reserveCents:10});
 const q=changePause(p,true,{admin:42,source:'miniapp',expectedPaused:false,expectedVersion:0,now:1});
 assert.equal(q.paused,true);assert.equal(q.budgetCents,100);assert.equal(q.starsEnabled,true);assert.equal(unmeteredAdmission(q),false);
 assert.equal(policy(q).pauseAudit.version,1);assert.throws(()=>changePause(q,false,{admin:42,source:'miniapp',expectedPaused:false,expectedVersion:0}),/PAUSE_STALE/);
 const r=changePause(q,false,{admin:42,source:'bot',now:2});assert.equal(pauseView(r).audit.version,2);assert.equal(r.paused,false);
 assert.equal(changePause(r,false),r);assert.throws(()=>changePause(r,true,{admin:42,source:'miniapp'}),/PAUSE_INVALID/);
});
test('journal is deduplicated and sanitized and can prune old entries',()=>{
 const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE generation_errors(id TEXT PRIMARY KEY,user_id INTEGER,mid TEXT,code TEXT,created_at INTEGER)');
 const a=errorEntry(1,'job','SUBMIT_ERROR',100),b=errorEntry(1,'new','PRIVATE message',200);
 db.prepare(ERROR_INSERT_SQL).run(a);db.prepare(ERROR_INSERT_SQL).run(a);db.prepare(ERROR_INSERT_SQL).run(b);
 assert.equal(db.prepare(ERROR_RECENT_SQL).all({since:0}).length,2);assert.equal(db.prepare(ERROR_RECENT_SQL).all({since:0})[0].code,'UNKNOWN');
 db.prepare(ERROR_PRUNE_SQL).run({since:150});assert.equal(db.prepare(ERROR_RECENT_SQL).all({since:0}).length,1);db.close();
 assert.equal(errorEntry(1,'invalid id','A',1),null);
});
test('ops endpoints check verified admin context before reads or mutation',()=>{
 const s=readFileSync(new URL('./tgcloud/lib/nativeAdminOps.js',import.meta.url),'utf8');assert.ok(s.indexOf("await requireStaff(ctx,'finance')")<s.indexOf('db.all(SALES_GROUP_SQL'));assert.match(s,/const id=await requireAdmin\(ctx\)/);
});
