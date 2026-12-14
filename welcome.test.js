import test from 'node:test';
import assert from 'node:assert/strict';
import {grantWelcome,normalizeAccount,grantGift,reserveAccount,releaseAccount,claimAccount,completeAccount,quota} from './tgcloud/lib/accountModel.js';
test('welcome gives exactly five credits once, survives normal state transitions and never renews daily',()=>{
 const first=grantWelcome(null);
 assert.equal(first.ok,true);
 assert.equal(first.account.testCredits,5);
 assert.equal(grantWelcome(first.account).ok,false);
 let a=first.account;const now=Date.UTC(2026,11,14,10);
 for(let i=0;i<5;i++){
  const r=reserveAccount(a,'welcome'+i,now,true);
  assert.ok(r.ok);assert.equal(r.account.jobs[0].credit,true);assert.equal(r.account.jobs[0].paid,false);
  a=claimAccount(r.account,'welcome'+i).account;
  a=completeAccount(a,'welcome'+i,{fileId:'f'+i,style:'magic',at:now});
 }
 assert.equal(a.testCredits,0);assert.equal(quota(a,now+86400000).remaining,5);
 assert.equal(grantWelcome(normalizeAccount({...a,history:[]})).ok,false);
 assert.equal(reserveAccount(a,'six',now+86400000,true).reason,'no_credits');
 assert.ok(reserveAccount(a,'paid',now+86400000,true,false,1).ok);
});
test('existing gifts and history preserved; preflight restores one credit without resetting welcome marker',()=>{
 const old=grantGift({completed:2,history:[{mid:'old',fileId:'f'}]},3,10,'gift1').account;
 let a=grantWelcome(old).account;assert.equal(a.testCredits,8);assert.equal(a.completed,2);assert.equal(a.history.length,1);
 a=reserveAccount(a,'new',Date.now(),true).account;
 assert.equal(a.testCredits,7);
 a=releaseAccount(a,'new').account;assert.equal(a.testCredits,8);
 assert.equal(grantWelcome(a).ok,false);
 assert.equal(grantGift(a,2,10,'gift2').account.welcomeGranted,true);
});

import {grantWelcomeStored} from './tgcloud/lib/welcomeStore.js';
test('storage grant persists marker and balance together, retry after failed write is safe',async()=>{
 const data=new Map(),locks=new Map();let fail=true;
 const kv={get:async k=>data.get(k)||null,set:async(k,v)=>{if(fail)throw Error('STORAGE');data.set(k,structuredClone(v));}};
 const cache={add:async(k,v)=>{if(locks.has(k))return false;locks.set(k,v);return true;},get:async k=>locks.get(k),delete:async k=>locks.delete(k)};
 await assert.rejects(grantWelcomeStored({kv,cache},'a','l'),/STORAGE/);
 assert.equal(locks.size,0);assert.equal(data.size,0);fail=false;
 assert.equal((await grantWelcomeStored({kv,cache},'a','l')).granted,true);
 assert.equal(data.get('a').testCredits,5);
 assert.equal((await grantWelcomeStored({kv,cache},'a','l')).granted,false);
 assert.equal(data.get('a').testCredits,5);
});
