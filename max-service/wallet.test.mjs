import test from 'node:test';
import assert from 'node:assert/strict';
import {MaxWallet} from './wallet.mjs';

// Test-only serializable store. Commits only on success and serializes concurrent callers.
function testStore(){
  let data={accounts:new Map(),jobs:new Map(),ledger:new Map()}, pending=Promise.resolve();
  return {transaction(fn){
    const run=pending.then(async()=>{
      const next=structuredClone(data);
      const key=(a,b)=>a+':'+b;
      const tx={
        getAccount:async id=>next.accounts.get(id),putAccount:async(id,row)=>next.accounts.set(id,row),
        getJob:async(id,j)=>next.jobs.get(key(id,j)),putJob:async(id,j,row)=>next.jobs.set(key(id,j),row),
        getLedger:async(id,j)=>next.ledger.get(key(id,j)),
        putLedger:async(id,j,row)=>{const k=key(id,j);if(next.ledger.has(k))throw new Error('DUPLICATE');next.ledger.set(k,row);}
      };
      const result=await fn(tx);data=next;return structuredClone(result);
    });
    pending=run.catch(()=>{});return run;
  }};
}
const make=()=>new MaxWallet(testStore());
const photo={kind:'photo',request:{style:'custom'},cost:2,allowBonus:true};
test('separate MAX user namespaces, no implicit balance or Telegram identity',async()=>{
  const w=make();
  await w.credit('1','payment',{paid:5});
  assert.deepEqual(await w.account('2'),{paid:0,bonus:0});
  assert.deepEqual(await w.account('1'),{paid:5,bonus:0});
  await assert.rejects(w.account('tg:1'),{code:'INVALID_MAX_ID'});
});
test('credit idempotency and conflicting amount rejected',async()=>{
  const w=make();
  const results=await Promise.all(Array.from({length:10},()=>w.credit('1','payment',{paid:5})));
  assert.equal(results.filter(x=>!x.duplicate).length,1);
  assert.deepEqual(await w.account('1'),{paid:5,bonus:0});
  await assert.rejects(w.credit('1','payment',{paid:6}),{code:'IDEMPOTENCY_CONFLICT'});
});
test('concurrent reserves cannot overspend',async()=>{
  const w=make();await w.credit('1','payment',{paid:3});
  const result=await Promise.allSettled([w.reserve('1','a',photo),w.reserve('1','b',photo)]);
  assert.equal(result.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(result.find(x=>x.status==='rejected').reason.code,'INSUFFICIENT_FUNDS');
  assert.deepEqual(await w.account('1'),{paid:1,bonus:0});
});
test('retry same job never double debits; changed request rejected',async()=>{
  const w=make();await w.credit('1','payment',{paid:4});
  await w.reserve('1','a',photo);
  assert.equal((await w.reserve('1','a',photo)).duplicate,true);
  await assert.rejects(w.reserve('1','a',{...photo,request:{style:'other'}}),{code:'IDEMPOTENCY_CONFLICT'});
  assert.deepEqual(await w.account('1'),{paid:2,bonus:0});
});
test('video cannot use restricted introductory credits',async()=>{
  const w=make();await w.credit('1','welcome',{bonus:5});
  await assert.rejects(w.reserve('1','video',{...photo,kind:'video'}),{code:'INSUFFICIENT_FUNDS'});
  await w.reserve('1','photo',photo);
  assert.deepEqual(await w.account('1'),{paid:0,bonus:3});
});
test('claim once, failed job refunds original sources exactly once',async()=>{
  const w=make();await w.credit('1','grant',{paid:5,bonus:1});
  await w.reserve('1','a',photo);
  const a=await Promise.all([w.claim('1','a'),w.claim('1','a')]);
  assert.equal(a.filter(x=>x.claimed).length,1);
  const s=await Promise.all([w.settle('1','a','failed'),w.settle('1','a','failed')]);
  assert.equal(s.filter(x=>!x.duplicate).length,1);
  assert.deepEqual(await w.account('1'),{paid:5,bonus:1});
  await assert.rejects(w.settle('1','a','succeeded'),{code:'INVALID_TRANSITION'});
});
test('success stays charged; running cannot be cancelled by client',async()=>{
  const w=make();await w.credit('1','grant',{paid:5});
  await w.reserve('1','a',photo);await w.claim('1','a');
  await assert.rejects(w.settle('1','a','cancelled'),{code:'INVALID_TRANSITION'});
  await w.settle('1','a','succeeded');await w.settle('1','a','succeeded');
  assert.deepEqual(await w.account('1'),{paid:3,bonus:0});
  await assert.rejects(w.settle('1','a','failed'),{code:'INVALID_TRANSITION'});
});
test('cancel before claim refunds only once and prevents start',async()=>{
  const w=make();await w.credit('1','grant',{paid:3});await w.reserve('1','a',photo);
  await w.settle('1','a','cancelled');await w.settle('1','a','cancelled');
  assert.equal((await w.claim('1','a')).claimed,false);
  assert.deepEqual(await w.account('1'),{paid:3,bonus:0});
});
