import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serverless } from './test-support/serverless.mjs';

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64');
const logo={name:'Мастерская',look:'minimal',layout:'combined',background:'transparent'};

test('owned drafts are restored with no dispatch, and a five-item batch retries only confirmed failure',async t=>{
 const app=await serverless();
 t.after(app.close);
 const {call,kv,account,jobs}=app;
 await kv.set('private:config',{openaiKey:'fixture',allowedIds:[31,32],adminIds:[]});
 await kv.set('economy:policy:v1',{creditMode:true});
 await account.recordDelivered(31,'earlier',{document:{file_id:'my-photo'}},'magic',{mode:'ready'});
 const draft={mode:'editor',fields:{'studio-prompt':'Заменить фон',photo:'data:image/png;base64,private'},extra:['Без надписей'],mid:'earlier',localCount:1};
 await call(31,{action:'member_studio_draft_save',draft});
 const restored=await call(31,{action:'member_studio_draft_get'});
 assert.equal(restored.work.mid,'earlier');
 assert.deepEqual(restored.draft.fields,{'studio-prompt':'Заменить фон'});
 assert.equal((await call(32,{action:'member_studio_draft_get'})).draft,null);
 await assert.rejects(call(32,{action:'member_studio_draft_save',draft}));
 assert.equal(jobs.length,0);
 assert.equal((await account.account(31)).testCredits,0);
 await call(31,{action:'member_studio_draft_delete'});
 assert.equal((await call(31,{action:'member_studio_draft_get'})).draft,null);

 const session='a'.repeat(32);
 const prepared=await call(31,{action:'member_studio_prepare',session,mode:'logo',sources:[],logo,logoCount:5});
 assert.equal(prepared.quote.count,5);
 assert.equal(prepared.quote.total,5);
 const input={action:'member_studio_start',session,confirmed:true};
 const first=await call(31,input);
 const replay=await call(31,input);
 assert.equal(first.mid,replay.mid);
 let children=jobs.filter(j=>j.name==='generate').map(j=>j.input);
 assert.equal(children.length,5);
 assert.equal((await account.account(31)).testCredits,0);
 const {deliverBatchPng,fail}=await import('./tgcloud/lib/generation.js');
 for(const child of children){
  if(child===children[2]){
   await account.releaseGeneration(31,child.messageId);
   await fail(31,child.messageId,'INVALID_INPUT');
  }else await deliverBatchPng(31,child.messageId,png,child.style,child);
 }
 const state=await call(31,{action:'member_studio_status'});
 assert.equal(state.batch.success,4);
 assert.equal(state.batch.finished,5);
 const retry=state.batch.rows[2];
 assert.ok(retry.retryable);
 const retrySession='b'.repeat(32);
 const price=await call(31,{action:'member_studio_retry_prepare',mid:retry.mid,session:retrySession});
 assert.equal(price.quote.total,1);
 await assert.rejects(call(32,{action:'member_studio_retry_prepare',mid:retry.mid,session:retrySession}));
 const again=await call(31,{action:'member_studio_retry_start',confirmed:true,mid:retry.mid,session:retrySession});
 assert.ok(again.started);
 await call(31,{action:'member_studio_retry_start',confirmed:true,mid:retry.mid,session:retrySession});
 children=jobs.filter(j=>j.name==='generate').map(j=>j.input);
 assert.equal(children.length,6);
 assert.deepEqual(children[5].logo,children[2].logo);
 assert.equal((await call(31,{action:'member_studio_status',mid:first.mid})).batch.success,4);
 assert.equal((await call(31,{action:'member_gallery'})).items.length,5);
});

test('single delivery uses only a stored response ID and a confirmed receipt prevents a second send',async t=>{
 const app=await serverless();
 t.after(app.close);
 const {call,kv,cache,docs,jobs}=app;
 const mid='web_fixture';
 await cache.set('lastjob:31',mid);
 await cache.set('job:31:'+mid,{stage:'Ошибка',code:'PNG_DELIVERY_HTTP_502',updated:Date.now()});
 const {default:poll}=await import('./tgcloud/tasks/pollGeneration.js');
 await assert.rejects(call(31,{action:'member_studio_recover_png',mid,confirmed:true}));
 assert.equal(jobs.length,0);
 const responseId='resp_fixture';
 const recipe={mode:'logo',logo,style:'custom'};
 await kv.set('response:31:'+mid,{responseId,style:'custom',started:Date.now(),recipe});
 const requests=[];
 app.network(async (url,options)=>{
  requests.push(options.method??'GET');
  assert.ok(url.endsWith('/'+responseId));
  return {ok:true,json:async()=>({id:responseId,status:'completed',output:[{type:'image_generation_call',result:png.toString('base64')}]})};
 });
 assert.ok((await call(31,{action:'member_studio_recover_png',mid,confirmed:true})).requested);
 await poll(jobs.at(-1).input);
 await poll(jobs.at(-1).input);
 assert.deepEqual(requests,['GET']);
 assert.equal(docs.length,1);
 assert.equal((await call(31,{action:'member_gallery'})).items[0].mid,mid);
 assert.equal((await app.db.get('SELECT count(*) AS n FROM wallet_events')).n,0);
});
