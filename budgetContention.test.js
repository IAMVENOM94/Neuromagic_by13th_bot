import test from 'node:test';
import assert from 'node:assert/strict';
import {withEconomyLock,budgetRetryDelay} from './tgcloud/lib/budgetContention.js';
import {reserveGlobal,settleGlobal} from './tgcloud/lib/economyModel.js';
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
 assert.equal(budgetRetryDelay('busy',0),2);
 unblock();assert.equal((await first).value.ok,true);
 const next=await withEconomyLock(cache,async()=>{const r=reserveGlobal(ledger,policy,'202:b',now);ledger=r.ledger;return r;});
 assert.equal(next.value.ok,true);
 assert.deepEqual(ledger.entries.map(e=>e.job),['101:a','202:b']);
 assert.ok(ledger.entries.every(e=>e.status==='reserved'));
 assert.ok(settleGlobal(ledger,ledger.day,'202:b',{status:'completed'}).ok);
 assert.equal(reserveGlobal(ledger,policy,'101:a',now).reason,'duplicate');
});
test('only pre-reservation contention is retried and waiting does not spend a second credit',()=>{
 for(let i=0;i<20;i++)assert.ok(budgetRetryDelay('busy',i)>0);
 assert.equal(budgetRetryDelay('busy',20),null);
 for(const reason of ['duplicate','paused','global_cap','estimated_budget','timeout'])assert.equal(budgetRetryDelay(reason,0),null);
 const r=reserveAccount({testCredits:2},'a',Date.now(),true);
 assert.equal(r.account.testCredits,1);
 assert.equal(reserveAccount(r.account,'a',Date.now(),true).reason,'duplicate');
 assert.equal(releaseAccount(r.account,'a').account.testCredits,2);
});
