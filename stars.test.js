import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {APPROVE_SQL,RECORD_SQL,SETTLE_SQL,MARK_PAID_SQL,MARK_RECEIPT_SQL} from './tgcloud/lib/starsSql.js';
test('Stars checkout single approval, durable receipt, crash replay and duplicate order charge',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE payment_orders(id TEXT PRIMARY KEY,user_id INTEGER,credits INTEGER,stars INTEGER,created_at INTEGER,status TEXT);
 CREATE TABLE payment_receipts(charge_id TEXT PRIMARY KEY,order_id TEXT,user_id INTEGER,currency TEXT,stars INTEGER,credits INTEGER,status TEXT,received_at INTEGER);
 CREATE TABLE wallet_events(id TEXT PRIMARY KEY,user_id INTEGER,kind TEXT,delta INTEGER,source TEXT,reference TEXT,created_at INTEGER);
 INSERT INTO payment_orders VALUES('nm_a',123,5,120,100,'issued');`);
 const run=(s,p)=>Number(db.prepare(s).run(p).changes);
 const approval={approval:'approved:q',order:'nm_a',uid:123,stars:120,oldest:0,now:200};
 assert.equal(run(APPROVE_SQL,{...approval,uid:999}),0);assert.equal(run(APPROVE_SQL,approval),1);assert.equal(run(APPROVE_SQL,{...approval,approval:'approved:q2'}),0);
 const rec={charge:'c',order:'nm_a',uid:123,currency:'XTR',stars:120,credits:5,status:'received',now:201};
 assert.equal(run(RECORD_SQL,rec),1);assert.equal(run(RECORD_SQL,rec),0);
 const params={order:'nm_a',charge:'c'};
 assert.equal(run(SETTLE_SQL,{...params,now:202}),1);
 // Simulate process stopping before either state update.
 assert.equal(run(SETTLE_SQL,{...params,now:203}),0);
 assert.equal(run(MARK_PAID_SQL,params),1);assert.equal(run(MARK_RECEIPT_SQL,params),1);
 assert.equal(run(RECORD_SQL,{...rec,charge:'c2'}),1);assert.equal(run(SETTLE_SQL,{...params,charge:'c2',now:204}),0);
 assert.equal(run(MARK_RECEIPT_SQL,{...params,charge:'c2'}),0);
 assert.equal(db.prepare('SELECT sum(delta) AS b FROM wallet_events').get().b,5);
 assert.equal(db.prepare("SELECT status FROM payment_receipts WHERE charge_id='c'").get().status,'verified');
 db.close();
});
