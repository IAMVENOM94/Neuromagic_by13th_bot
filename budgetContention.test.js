import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {withEconomyLock} from './tgcloud/lib/budgetContention.js';
import {reserveGlobal,settleGlobal,unmeteredAdmission} from './tgcloud/lib/economyModel.js';
import {reserveAccount,releaseAccount} from './tgcloud/lib/accountModel.js';
test('two users share only the short accounting lock, not the OpenAI generation',async()=>{
 const data=new Map();
 const cache={add:async(k,v)=>{if(data.has(k))return false;data.set(k,v);return true;},get:async k=>data.get(k),delete:async k=>data.delete(k)};
 let ledger;const policy={creditMode:true,cap:25},now=Date.UTC(2026,11,14,10);
 let unblock,entered;
 const gate=new Promise(r=>unblock=r),ready=new Promise(r=>entered=r);
 const first=withEconomyLock(cache,async()=>{
  const r=reserveGlobal(ledger,policy,'101:a',now);ledger=r.ledger;entered();await gate;return r;
 });
 await ready;
 const second=await withEconomyLock(cache,async()=>{throw Error('must not execute');});
 assert.equal(second.acquired,false);
 unblock();assert.equal((await first).value.ok,true);
 const next=await withEconomyLock(cache,async()=>{const r=reserveGlobal(ledger,policy,'202:b',now);ledger=r.ledger;return r;});
 assert.equal(next.value.ok,true);
 assert.deepEqual(ledger.entries.map(e=>e.job),['101:a','202:b']);
 assert.ok(ledger.entries.every(e=>e.status==='reserved'));
 assert.ok(settleGlobal(ledger,ledger.day,'202:b',{status:'completed'}).ok);
 assert.equal(reserveGlobal(ledger,policy,'101:a',now).reason,'duplicate');
});
test('contention ends the current attempt without automatic generation requeue or duplicate debit',()=>{
 const source=readFileSync(new URL('./tgcloud/tasks/generate.js',import.meta.url),'utf8');
 assert.doesNotMatch(source,/budgetRetryDelay|budgetAttempt|tasks\.enqueue/);
 assert.match(source,/return preflightFail\(budget\.reason==='busy'\?'BUDGET_ECONOMY_BUSY'/);
 const r=reserveAccount({testCredits:2},'a',Date.now(),true);
 assert.equal(r.account.testCredits,1);
 assert.equal(reserveAccount(r.account,'a',Date.now(),true).reason,'duplicate');
 const restored=releaseAccount(r.account,'a');
 assert.equal(restored.account.testCredits,2);
 assert.equal(releaseAccount(restored.account,'a').ok,false);
});
test('paid production does not enter the shared accounting lock when budget is disabled',()=>{
 assert.ok(unmeteredAdmission({creditMode:true,cap:25,budgetCents:0}));
 const source=readFileSync(new URL('./tgcloud/lib/economy.js',import.meta.url),'utf8');
 const block=source.slice(source.indexOf('export async function reserveBudget'),source.indexOf('export async function settleBudget'));
 assert.ok(block.indexOf('if(unmeteredAdmission(current))return')>=0);
 assert.ok(block.indexOf('if(unmeteredAdmission(current))return')<block.indexOf('await withEconomyLock'));
});
