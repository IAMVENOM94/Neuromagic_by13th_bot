import test from 'node:test';
import assert from 'node:assert/strict';
import {balanceSummary,balanceLines} from './tgcloud/lib/balanceModel.js';
import {grantWelcome,grantGift,reserveAccount} from './tgcloud/lib/accountModel.js';
test('wallet includes gifted and welcome credits even when purchase ledger is zero',()=>{
 const a=grantWelcome(null).account;
 const b=balanceSummary(a,0);
 assert.equal(b.free,5);assert.equal(b.paid,0);assert.equal(b.total,5);assert.equal(b.today,5);
 assert.match(balanceLines(a,0),/Всего на балансе: 5/);
 const g=grantGift(a,5,10,'gift1').account;
 assert.equal(balanceSummary(g,3).total,13);
 assert.equal(balanceSummary(g,3).today,5);
});
test('remaining daily quota differs from total credits, admin and unknown paid balance are explicit',()=>{
 const now=Date.UTC(2026,11,14,10);
 const a=reserveAccount(grantWelcome(null).account,'one',now,true).account;
 const b=balanceSummary(a,15,false,now);
 assert.equal(b.free,4);assert.equal(b.total,19);assert.equal(b.today,4);
 assert.equal(balanceSummary(a,null,false,now).total,null);
 assert.equal(balanceSummary(a,0,true,now).today,null);
 assert.match(balanceLines(a,0,true,now),/без личного лимита/);
});
