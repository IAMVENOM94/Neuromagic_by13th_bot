import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {requestSpec,validRequestId,CREATE_REQUEST_SQL,CANCEL_REQUEST_SQL,USER_REQUESTS_SQL} from './tgcloud/lib/orderRequestModel.js';
import {publicAction} from './tgcloud/lib/catalogModel.js';
test('unpaid requests bind user and server-side price, allow one active, prevent duplicate and unauthorized cancellation',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE order_requests(id TEXT PRIMARY KEY,user_id INTEGER,package_id TEXT,credits INTEGER,amount_minor INTEGER,currency TEXT,status TEXT,created_at INTEGER)');
 const run=(s,p)=>Number(db.prepare(s).run(p).changes);
 const make=(uid,cb)=>{const s=requestSpec(uid,'start',String(cb),100000);return {id:s.id,uid,package:s.packageId,credits:s.credits,amount:s.amountMinor,now:s.createdAt,since:0};};
 const p=make(123,1);
 assert.equal(p.amount,14900);assert.equal(run(CREATE_REQUEST_SQL,p),1);assert.equal(run(CREATE_REQUEST_SQL,p),0);
 assert.equal(run(CREATE_REQUEST_SQL,make(123,2)),0);
 assert.equal(run(CANCEL_REQUEST_SQL,{id:p.id,uid:999}),0);
 assert.equal(db.prepare(USER_REQUESTS_SQL).all({uid:999}).length,0);
 assert.equal(run(CANCEL_REQUEST_SQL,{id:p.id,uid:123}),1);
 assert.equal(run(CREATE_REQUEST_SQL,p),0);
 for(let i=2;i<=5;i++){const n=make(123,i);assert.equal(run(CREATE_REQUEST_SQL,n),1);assert.equal(run(CANCEL_REQUEST_SQL,{id:n.id,uid:123}),1);}
 assert.equal(run(CREATE_REQUEST_SQL,make(123,6)),0);
 assert.equal(run(CREATE_REQUEST_SQL,make(999,7)),1);
 assert.equal(validRequestId('rq_123'),true);assert.equal(publicAction('request:start'),true);assert.equal(publicAction('admin_orders'),false);assert.equal(publicAction('buy:start'),false);
 assert.throws(()=>requestSpec(123,'invalid','99'));
 db.close();
});
