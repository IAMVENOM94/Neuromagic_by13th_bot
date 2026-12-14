import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {rubConfig,rubOrder,rubInvoice,rubCheckout,rubReceipt,ISSUE_RUB_SQL,APPROVE_RUB_SQL,RECORD_RUB_SQL,SETTLE_RUB_SQL,MARK_RUB_PAID_SQL,MARK_RUB_RECEIPT_SQL} from './tgcloud/lib/rubTelegramModel.js';
test('direct RUB invoice uses live provider and explicit fiscal configuration',()=>{
 const cfg={providerToken:'123:LIVE:example',receiptMode:'yookassa',vatCode:1,paymentMode:'full_prepayment',enabled:true};
 const o=rubOrder(12,'start','345',1000),i=rubInvoice(o,cfg);
 assert.equal(i.currency,'RUB');assert.equal(i.prices[0].amount,14900);
 assert.equal(i.need_email,true);assert.equal(JSON.parse(i.provider_data).receipt.items[0].amount.value,'149.00');
 assert.equal(rubConfig({...cfg,providerToken:'123:TEST:example'}),null);
 assert.equal(rubConfig({...cfg,vatCode:undefined}),null);
 const q={id:'q',from:{id:12},currency:'RUB',total_amount:14900,invoice_payload:o.id};
 assert.ok(rubCheckout(o,q,1001));assert.ok(!rubCheckout(o,{...q,total_amount:100},1001));assert.ok(!rubCheckout(o,{...q,from:{id:13}},1001));assert.ok(!rubCheckout(o,q,4000000));
 assert.ok(rubReceipt(12,{currency:'RUB',total_amount:14900,invoice_payload:o.id,provider_payment_charge_id:'charge',telegram_payment_charge_id:'telegram'}));
});
test('rub receipt must match approval; retries and duplicate charge never add more credits',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE external_orders(id TEXT PRIMARY KEY,user_id INTEGER,package_id TEXT,credits INTEGER,amount_minor INTEGER,currency TEXT,provider TEXT,status TEXT,created_at INTEGER); CREATE TABLE external_receipts(provider_payment_id TEXT PRIMARY KEY,order_id TEXT,provider TEXT,amount_minor INTEGER,currency TEXT,status TEXT,received_at INTEGER); CREATE TABLE wallet_events(id TEXT PRIMARY KEY,user_id INTEGER,kind TEXT,delta INTEGER,source TEXT,reference TEXT,created_at INTEGER);');
 const o=rubOrder(12,'start','345',1000);
 const issue={order:o.id,uid:12,package:'start',credits:o.credits,amount:o.amount_minor,now:1000};
 db.prepare(ISSUE_RUB_SQL).run(issue);
 const receipt={order:o.id,charge:'charge',uid:12,amount:o.amount_minor,now:1002};
 assert.equal(Number(db.prepare(RECORD_RUB_SQL).run(receipt).changes),0);
 db.prepare(APPROVE_RUB_SQL).run({approval:'approved:q',order:o.id,uid:12,amount:o.amount_minor,oldest:0,now:1001});
 assert.equal(Number(db.prepare(RECORD_RUB_SQL).run({...receipt,uid:13}).changes),0);
 assert.equal(Number(db.prepare(RECORD_RUB_SQL).run(receipt).changes),1);
 const settle={order:o.id,charge:'charge',now:1003};
 assert.equal(Number(db.prepare(SETTLE_RUB_SQL).run(settle).changes),1);
 db.prepare(MARK_RUB_PAID_SQL).run({order:o.id,charge:'charge'});db.prepare(MARK_RUB_RECEIPT_SQL).run({order:o.id,charge:'charge'});
 assert.equal(Number(db.prepare(SETTLE_RUB_SQL).run(settle).changes),0);
 db.prepare(RECORD_RUB_SQL).run({...receipt,charge:'another'});
 assert.equal(Number(db.prepare(SETTLE_RUB_SQL).run({...settle,charge:'another'}).changes),0);
 assert.equal(db.prepare('SELECT sum(delta) AS n FROM wallet_events').get().n,5);
 db.close();
});

test('retired SINGLE is hidden and cannot create new invoices; approved payments remain valid',()=>{
 assert.throws(()=>rubOrder(12,'single','345',1000),/INVALID_RUB_ORDER/);
 const legacy={id:'nr_12_345',user_id:12,package_id:'single',credits:1,amount_minor:3900,currency:'RUB',provider:'telegram_yookassa',status:'issued',created_at:1000};
 const q={id:'q',from:{id:12},currency:'RUB',total_amount:3900,invoice_payload:legacy.id};
 assert.equal(rubCheckout(legacy,q,1001),false);
 assert.equal(rubCheckout({...legacy,status:'approved:q'},q,1001),true);
 assert.throws(()=>rubInvoice(legacy,{providerToken:'123:LIVE:example',receiptMode:'external',enabled:true}),/RUB_NOT_READY/);
});

import {rubRows} from './tgcloud/lib/shopModel.js';
test('admin live test above minimum amount is restricted to admin at invoice creation and checkout',()=>{
 const cfg={providerToken:'123:LIVE:example',receiptMode:'external',enabled:true};
 assert.throws(()=>rubOrder(12,'admin_test','345',1000),/INVALID_RUB_ORDER/);
 const o=rubOrder(12,'admin_test','345',1000,true);
 assert.equal(o.amount_minor,10000);assert.equal(o.credits,1);
 assert.throws(()=>rubInvoice(o,cfg),/RUB_NOT_READY/);
 assert.equal(rubInvoice(o,cfg,true).prices[0].amount,10000);
 const q={id:'q',from:{id:12},currency:'RUB',total_amount:10000,invoice_payload:o.id};
 assert.equal(rubCheckout(o,q,1001),false);
 assert.equal(rubCheckout(o,q,1001,true),true);
 assert.equal(rubCheckout(o,{...q,from:{id:13}},1001,true),false);
 assert.equal(rubCheckout({...o,amount_minor:1},{...q,total_amount:1},1001,true),false);
 assert.equal(rubRows(true).flat().some(b=>b.callback_data==='rub_buy:admin_test'),false);
 assert.equal(rubRows(true,true).flat().some(b=>b.callback_data==='rub_buy:admin_test'),true);
 assert.equal(rubRows(false,true).flat().some(b=>b.callback_data==='rub_buy:admin_test'),false);
});

import {invoiceErrorCode} from './tgcloud/lib/rubTelegramModel.js';
test('old one-ruble admin invoices cannot be newly approved; error messages are redacted',()=>{
 const o=rubOrder(12,'admin_test','old',1000,true);
 const old={...o,amount_minor:100};
 const q={id:'q',from:{id:12},currency:'RUB',total_amount:100,invoice_payload:o.id};
 assert.equal(rubCheckout(old,q,1001,true),false);
 assert.equal(rubCheckout({...old,status:'approved:q'},q,1001,true),true);
 assert.equal(invoiceErrorCode(new Error('Bad Request: CURRENCY_TOTAL_AMOUNT_INVALID')),'RUB_AMOUNT_LIMIT');
 assert.equal(invoiceErrorCode(new Error('secret token here')),'RUB_INVOICE_UNCONFIRMED');
});
