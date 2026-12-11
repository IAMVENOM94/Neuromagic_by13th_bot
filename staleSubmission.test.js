import test from 'node:test';
import assert from 'node:assert/strict';
import {releaseStaleSubmission} from './tgcloud/lib/staleSubmission.js';
function setup(rec=null,lock='221'){
 const m=new Map([['busy:1',lock],['lastjob:1','221'],['job:1:221',{stage:'Отправка запроса OpenAI',updated:0}]]);
 return {m,cache:{get:async k=>m.get(k),set:async(k,v)=>m.set(k,v),delete:async k=>m.delete(k)},kv:{get:async k=>k.startsWith('response:')?rec:null}};
}
test('only exact stale local lock is released; no payment or API calls',async()=>{
 const x=setup();assert.equal(await releaseStaleSubmission(x,1,'221',700000),'released');assert.equal(x.m.has('busy:1'),false);assert.equal(x.m.get('job:1:221').code,'SUBMISSION_UNKNOWN');
});
test('preserve response ID, different job and fresh submission',async()=>{
 const r=setup({responseId:'resp_x'});assert.equal(await releaseStaleSubmission(r,1,'221',700000),'response_available');assert.equal(r.m.get('busy:1'),'221');
 const d=setup(null,'222');assert.equal(await releaseStaleSubmission(d,1,'221',700000),'different_job');
 const f=setup();assert.equal(await releaseStaleSubmission(f,1,'221',1000),'not_stale');
});
