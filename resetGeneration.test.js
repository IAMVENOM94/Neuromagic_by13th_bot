import test from 'node:test';
import assert from 'node:assert/strict';
import {resetLocal,activeJob,resetRows} from './tgcloud/lib/resetModel.js';
import {memberRows} from './tgcloud/lib/uiModel.js';
import {publicAction} from './tgcloud/lib/catalogModel.js';
function setup(){const c=new Map([['busy:1','42'],['busy:2','88']]),k=new Map([['response:1:42',{responseId:'resp_x'}],['account:v1:1',{testCredits:10}]]);return {c,k,cache:{get:async x=>c.get(x),set:async(x,v)=>c.set(x,v),delete:async x=>c.delete(x)},kv:{get:async x=>k.get(x),set:async(x,v)=>k.set(x,v)}};}
test('reset blocks old worker, preserves response, credits and other user',async()=>{
 const x=setup();assert.equal(await activeJob(x,1,'42'),true);
 assert.equal(await resetLocal(x,1,'42',1000),'reset');assert.equal(await activeJob(x,1,'42'),false);
 assert.equal(x.c.get('busy:2'),'88');assert.equal(x.k.get('response:1:42').responseId,'resp_x');assert.equal(x.k.get('account:v1:1').testCredits,10);
 x.c.set('busy:1','43');assert.equal(await activeJob(x,1,'43'),true);assert.equal(await resetLocal(x,1,'42'),'changed');assert.equal(x.c.get('busy:1'),'43');
});
test('reset route is member-only and always present on generation screens',()=>{
 assert.equal(publicAction('generation_reset'),false);assert.equal(resetRows()[0][0].callback_data,'generation_reset');
 assert.ok(memberRows(false).flat().some(b=>b.callback_data==='generation_reset'));
});
