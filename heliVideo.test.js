import test from 'node:test';
import assert from 'node:assert/strict';
import {videoSpec,providerJob,HELI_MODELS,publicVideo,createHeliVideoService,VIDEO_CHUNK_BYTES,MAX_VIDEO_BYTES,normalizeVideoRates,videoCreditQuote,videoCreditSettlement,videoCreditsForCost,VIDEO_STYLES} from './tgcloud/lib/nativeAdminModel.js';
import {DatabaseSync} from 'node:sqlite';
import {videoModelDisplayName,normalizeVideoCatalog,bridgeModelAllowed,validateBridgeVideoRequest,audioSpec,AUDIO_MODELS,normalizeAudioRates,videoInputPayload,videoMediaSpec,renderSpec,editShortsProject,createShortsProject} from './tgcloud/lib/videoStudio.js';
import {BALANCE_SQL} from './tgcloud/lib/walletSql.js';
import {downloadSource} from './tgcloud/lib/downloadSource.js';
import {decodeBase64,encodeBase64} from './tgcloud/lib/base64.js';
const key='sk-heli-fixture-12345678',bridgeKey='nmbridge-'+ 'b'.repeat(64),owner=31,model=HELI_MODELS[1].id,requestId='a'.repeat(32);
const spec={model,duration:5,aspect:'9:16',resolution:'',audio:false,prompt:'Slow camera',confirmed:true,requestId,sourceMessage:20};
test('video model allowlist and explicit confirmation',()=>{
 assert.equal(videoSpec(spec,[model]).model,model);
 assert.throws(()=>videoSpec({...spec,confirmed:false},[model]));
 assert.throws(()=>videoSpec({...spec,duration:30},[model]));
 assert.throws(()=>videoSpec({...spec,audio:true},[model]));
 assert.throws(()=>videoSpec(spec,[]));
 assert.equal(providerJob({id:'video_ok',status:'completed',cost_rub:'12.5'}).cost,12.5);
 assert.throws(()=>providerJob({id:'https://evil',status:'completed'}));
 assert.equal(publicVideo({requestId,model,status:'queued',key,source:{fileId:'secret'},spec}).key,undefined);
});
const mapStore=()=>{const m=new Map();return {get:async k=>structuredClone(m.get(k)),set:async(k,v)=>{assert.ok(Buffer.byteLength(JSON.stringify(v))<65536,'KV value exceeds 64 KiB');return m.set(k,structuredClone(v));},delete:async k=>m.delete(k),add:async(k,v)=>{if(m.has(k))return false;m.set(k,v);return true;}};};
const fixture=()=>({kv:mapStore(),cache:mapStore(),jobs:[],sent:[],calls:[],postMode:'ok',pause:false});
let f;
export const kv={get:(...x)=>f.kv.get(...x),set:(...x)=>f.kv.set(...x),delete:(...x)=>f.kv.delete(...x)};
export const cache={get:(...x)=>f.cache.get(...x),add:(...x)=>f.cache.add(...x),delete:(...x)=>f.cache.delete(...x)};
export const tasks={enqueue:async(name,input,options)=>f.jobs.push({name,input,options})};
export class InputFile{constructor(bytes,name,options){Object.assign(this,{bytes,name,options});}}
export class FormData{append(){}}
export class EndpointError extends Error{constructor(message,parameters){super(message);this.parameters=parameters;}}
const jpeg=new Uint8Array([255,216,255,1,2,3,4,5,6,7,8,9]);
export const api={getFileContent:async()=>jpeg,sendDocument:async input=>{f.sent.push(input);return {message_id:42,document:{file_id:'fixture-file'}};}};
export const authorizedAdmin=(cfg,ctx)=>cfg?.allowedIds.includes(ctx?.initData?.user?.id)&&ctx.initData.user.is_bot!==true;
export const memberPreviewMime=b=>b?.[0]===255?'image/jpeg':null;
export const imageDimensions=()=>({width:540,height:960});
export const economyPolicy=async()=>({paused:f.pause,cap:100});
export async function fetch(url,options){
 let path=new URL(url).pathname,body=options.body,method=options.method??'GET',range;
 if(new URL(url).origin==='https://neuromagic.app.n8n.cloud'){
  assert.equal(path,'/webhook/neuromagic-heli-bridge-v1');assert.equal(method,'POST');
  assert.equal(options.headers['X-Neuromagic-Bridge'],bridgeKey);assert.equal(options.headers.Authorization,undefined);assert.equal(options.redirect,'error');
  const b=JSON.parse(body);assert.ok(['key_status','catalog','start','status','cancel','content','content_range','upload'].includes(b.action));
  f.bridgeActions??=[];f.bridgeActions.push(b.action);
  path=({key_status:'/v1/key/status',catalog:'/v1/models',start:'/v1/videos',upload:'/v1/files',status:'/v1/videos/'+b.id,cancel:'/v1/videos/'+b.id+'/cancel',content:'/v1/videos/'+b.id+'/content',content_range:'/v1/videos/'+b.id+'/content'})[b.action];
  if(b.action==='content_range')range={start:b.start,end:b.end};
  method=['start','cancel','upload'].includes(b.action)?'POST':'GET';body=b.payload?JSON.stringify(b.payload):undefined;if(b.action==='start'&&f.bridgeProtocol===2)assert.ok(Number.isSafeInteger(b.maxMinor));if(b.action==='upload'){assert.equal(b.payload.mime,'image/jpeg');assert.equal(b.payload.data,encodeBase64(jpeg));}
 }else{assert.equal(new URL(url).origin,'https://getheli.ru');assert.equal(options.headers.Authorization,'Bearer '+key);}
 f.calls.push({path,method,body,range});
 const ok=data=>({ok:true,status:200,json:async()=>data});
 if(path==='/v1/key/status'&&f.keyRejected)return {ok:false,status:401};
 if(path==='/v1/key/status')return ok({object:'key_status',key_id:'key_fixture',wallet_remaining_rub:1000});
 if(path==='/v1/models'&&f.catalogRejected)return {ok:false,status:503};
 if(path==='/v1/models')return ok({...(f.bridgeProtocol?{bridge_video_protocol:f.bridgeProtocol}:{}),data:[...HELI_MODELS.map(m=>({id:m.id,pricing:{currency:'RUB',per_second:m.min??5,per_second_max:m.max??5,per_input_image:null}})),...AUDIO_MODELS.map(m=>({id:m.id,kind:m.kind,supports_universal_jobs:true,pricing:{currency:'RUB',per_1k_chars:10,per_second:2,per_generation:20}})),...(f.extraModels??[])]});
 if(path==='/v1/files')return ok({id:'file_fixture'});
 if(path==='/v1/videos'){
  if(f.postMode==='unknown')throw Error('network');
  if(f.postMode==='reject')return {ok:false,status:402};
  return ok({id:'video_fixture',status:'queued'});
 }
 if(path.endsWith('/content')){
  if(!range)return {ok:true,body:[new Uint8Array([0,0,0,20,102,116,121,112,0,0,0,0])]};
  const size=f.rangeSize??12,last=Math.min(range.end,size-1);
  assert.ok(range.end-range.start+1<=VIDEO_CHUNK_BYTES);
  const bytes=new Uint8Array(Math.max(0,last-range.start+1));
  if(range.start===0)bytes.set([0,0,0,20,102,116,121,112,0,0,0,0]);
  else bytes[0]=range.start/VIDEO_CHUNK_BYTES;
  const h='bytes '+(f.badRange?range.start+1:range.start)+'-'+last+'/'+size;
  return {ok:true,status:206,headers:{get:n=>n==='content-range'?h:null},body:[bytes]};
 }
 if(path.endsWith('/cancel'))return ok({id:'video_fixture',status:'cancelled'});
 if(path==='/v1/jobs')return ok({id:'job_fixture',status:'queued'});
 if(path==='/v1/jobs/job_fixture')return ok({id:'job_fixture',status:'completed',cost_rub:1});
 if(path==='/v1/jobs/job_fixture/files/0')return {ok:true,body:[new Uint8Array([73,68,51,0,0,0,0,0,0,0,0,0])]};
 if(path==='/v1/videos/video_fixture')return ok({id:'video_fixture',model,status:'completed',cost_rub:f.missingCost?null:50});
 throw Error('unexpected path '+path);
}
test('owner-only integration; source, key check, exactly one paid submission, poll and MP4',async()=>{
 const {videoAdmin,runHeliVideo}=createHeliVideoService({kv,cache,api,fetch,FormData,InputFile,tasks,EndpointError,economyPolicy,downloadSource,decodeBase64,encodeBase64});
  const ctx=id=>({initData:{user:{id}}});
  const setup=async()=>{
   f=fixture();await f.kv.set('private:config',{allowedIds:[owner]});await f.kv.set('lab:source:'+owner,{messageId:20,fileId:'telegram-source',mime:'image/jpeg',at:Date.now()});
   await assert.rejects(videoAdmin({action:'video_connect',key,confirmed:true},ctx(99)),e=>e.parameters.code==='ADMIN_DENIED');
   assert.equal(f.calls.length,0);
   const s=await videoAdmin({action:'video_connect',key,confirmed:true},ctx(owner));assert.equal(s.connected,true);assert.equal(s.balance,1000);assert.ok(!JSON.stringify(s).includes(key));assert.equal(s.catalogAt,null);assert.equal(f.calls.filter(x=>x.path==='/v1/models').length,0);
   const loaded=await videoAdmin({action:'video_catalog'},ctx(owner));assert.ok(loaded.models.some(m=>m.available));assert.ok(loaded.catalogAt);
  };
  await setup();f.catalogRejected=true;
  await assert.rejects(videoAdmin({action:'video_catalog'},ctx(owner)),e=>e.parameters.code==='CATALOG_HELI_HTTP_503');
  assert.equal((await videoAdmin({action:'video_state'},ctx(owner))).connected,true);
  f.keyRejected=true;
  await assert.rejects(videoAdmin({action:'video_connect',key,confirmed:true},ctx(owner)),e=>e.parameters.code==='KEY_HELI_HTTP_401');
  await setup();
  const start=()=>videoAdmin({action:'video_start',...spec},ctx(owner));
  let s=await start();assert.equal(s.job.status,'local_queued');
  await start();assert.equal(f.jobs.length,1);
  await runHeliVideo({id:owner,requestId});
  assert.equal(f.calls.filter(x=>x.path==='/v1/videos').length,1);
  assert.equal(JSON.parse(f.calls.find(x=>x.path==='/v1/videos').body).image_url,'file_fixture');
  await runHeliVideo({id:owner,requestId});await runHeliVideo({id:owner,requestId});
  s=await videoAdmin({action:'video_state'},ctx(owner));assert.equal(s.job.status,'completed');assert.equal(s.job.cost,50);assert.equal(s.job.delivery,'sent');assert.equal(f.sent.length,1);
  assert.equal(f.calls.filter(x=>x.path==='/v1/videos').length,1);
  await setup();f.postMode='unknown';await start();await runHeliVideo({id:owner,requestId});await runHeliVideo({id:owner,requestId});
  s=await videoAdmin({action:'video_state'},ctx(owner));assert.equal(s.job.status,'unknown');assert.equal(f.calls.filter(x=>x.path==='/v1/videos').length,1);
  await assert.rejects(videoAdmin({action:'video_start',...spec,requestId:'b'.repeat(32)},ctx(owner)),e=>e.parameters.code==='VIDEO_ACTIVE');
  await videoAdmin({action:'video_recover',requestId,providerId:'video_fixture',confirmed:true},ctx(owner));
  await runHeliVideo({id:owner,requestId});s=await videoAdmin({action:'video_state'},ctx(owner));assert.equal(s.job.delivery,'sent');
  await setup();f.pause=true;await assert.rejects(start(),e=>e.parameters.code==='VIDEO_PAUSED');
  await setup();f.postMode='reject';await start();await runHeliVideo({id:owner,requestId});s=await videoAdmin({action:'video_state'},ctx(owner));assert.equal(s.job.status,'failed');assert.equal(s.job.code,'HELI_HTTP_402');

});

test('n8n bridge: separate token, data URL, fixed paths, successful MP4 and no repeated paid request',async()=>{
 const {videoAdmin,runHeliVideo}=createHeliVideoService({kv,cache,api,fetch,FormData,InputFile,tasks,EndpointError,economyPolicy,downloadSource,decodeBase64,encodeBase64});
 const ctx={initData:{user:{id:owner}}};
 const setup=async()=>{
  f=fixture();await f.kv.set('private:config',{allowedIds:[owner]});await f.kv.set('lab:source:'+owner,{messageId:20,fileId:'telegram-source',mime:'image/jpeg',at:Date.now()});
  await assert.rejects(videoAdmin({action:'video_connect',key:'nmbridge-short',confirmed:true},ctx),e=>e.parameters.code==='VIDEO_KEY_FORMAT');
  const s=await videoAdmin({action:'video_connect',key:bridgeKey,confirmed:true},ctx);
  assert.equal(s.transport,'bridge');assert.equal(s.balance,1000);assert.ok(!JSON.stringify(s).includes(bridgeKey));
  await videoAdmin({action:'video_catalog'},ctx);
 };
 await setup();
 await videoAdmin({action:'video_start',...spec},ctx);
 await runHeliVideo({id:owner,requestId});
 const posted=f.calls.find(x=>x.path==='/v1/videos');
 assert.equal(JSON.parse(posted.body).image_url,'data:image/jpeg;base64,'+encodeBase64(jpeg));
 assert.equal(f.calls.some(x=>x.path==='/v1/files'),false);
 await runHeliVideo({id:owner,requestId});await runHeliVideo({id:owner,requestId});
 assert.deepEqual(f.bridgeActions,['key_status','catalog','start','status','content_range']);
 assert.equal((await videoAdmin({action:'video_state'},ctx)).job.delivery,'sent');assert.equal(f.sent.length,1);
 await setup();f.postMode='unknown';await videoAdmin({action:'video_start',...spec},ctx);
 await runHeliVideo({id:owner,requestId});await runHeliVideo({id:owner,requestId});
 assert.equal((await videoAdmin({action:'video_state'},ctx)).job.status,'unknown');assert.equal(f.bridgeActions.filter(x=>x==='start').length,1);
});

test('large completed video: assemble authenticated ranges, retry delivery only and block oversized files',async()=>{
 const {videoAdmin,runHeliVideo}=createHeliVideoService({kv,cache,api,fetch,FormData,InputFile,tasks,EndpointError,economyPolicy,downloadSource,decodeBase64,encodeBase64});
 const ctx={initData:{user:{id:owner}}},run=()=>runHeliVideo({id:owner,requestId});
 const setup=async()=>{
  f=fixture();await f.kv.set('private:config',{allowedIds:[owner]});await f.kv.set('lab:source:'+owner,{messageId:20,fileId:'telegram-source',mime:'image/jpeg',at:Date.now()});
  await videoAdmin({action:'video_connect',key:bridgeKey,confirmed:true},ctx);await videoAdmin({action:'video_catalog'},ctx);
  await videoAdmin({action:'video_start',...spec},ctx);await run();
 };
 await setup();f.rangeSize=30300301;f.badRange=true;await run();
 let s=await videoAdmin({action:'video_state'},ctx);assert.equal(s.job.status,'completed');assert.equal(s.job.delivery,'failed');assert.equal(s.job.code,'HELI_VIDEO_CONTENT');assert.equal(f.sent.length,0);
 f.badRange=false;await videoAdmin({action:'video_resume',requestId},ctx);await run();await run();
 s=await videoAdmin({action:'video_state'},ctx);assert.equal(s.job.delivery,'sent');assert.equal(f.sent.length,1);assert.equal(f.sent[0].document.bytes.length,30300301);
 assert.equal(f.sent[0].document.bytes[VIDEO_CHUNK_BYTES],1);assert.equal(f.sent[0].document.bytes[2*VIDEO_CHUNK_BYTES],2);
 const gets=f.calls.filter(x=>x.range);assert.deepEqual(gets.slice(-3).map(x=>x.range.start),[0,VIDEO_CHUNK_BYTES,2*VIDEO_CHUNK_BYTES]);
 assert.equal(f.calls.filter(x=>x.path==='/v1/videos').length,1);
 await setup();f.rangeSize=MAX_VIDEO_BYTES+1;await run();
 s=await videoAdmin({action:'video_state'},ctx);assert.equal(s.job.delivery,'failed');assert.equal(s.job.code,'HELI_VIDEO_SIZE');assert.equal(f.calls.filter(x=>x.range).length,1);assert.equal(f.sent.length,0);
});

test('live catalog prices and approved whole-credit settlement',()=>{
 const model='kling-video/v3/pro/image-to-video';
 const rates=normalizeVideoRates([{id:model,pricing:{currency:'RUB',per_second:19.56,per_second_max:19.56,per_input_image:null}},{id:'invalid',pricing:{currency:'USD',per_second:1}}]);
 const q=videoCreditQuote({model,duration:10,resolution:''},rates);
 assert.equal(q.maxMinor,19560);assert.equal(q.reserveCredits,14);assert.equal(videoCreditsForCost(15650),11);
 assert.deepEqual(videoCreditSettlement(14,'completed',156.5),{chargedCredits:11,refundCredits:3,overQuote:false,costMinor:15650});
 assert.deepEqual(videoCreditSettlement(14,'failed',null),{chargedCredits:0,refundCredits:14,overQuote:false});
 assert.equal(videoCreditSettlement(14,'unknown',null),null);
 assert.equal(videoCreditSettlement(14,'completed',null),null);
 assert.equal(videoCreditSettlement(14,'completed',500).chargedCredits,14);
 assert.equal(videoCreditSettlement(14,'completed',500).overQuote,true);
 assert.throws(()=>videoCreditQuote({model,duration:10},{}));
 assert.equal(normalizeVideoRates([{id:model,pricing:{currency:'USD',per_second:1}}])[model],undefined);
 assert.deepEqual(VIDEO_STYLES,[]);
});

test('text-to-video needs no source and posts no image',async()=>{
 const {videoAdmin,runHeliVideo}=createHeliVideoService({kv,cache,api,fetch,FormData,InputFile,tasks,EndpointError,economyPolicy,downloadSource,decodeBase64,encodeBase64});
 const ctx={initData:{user:{id:owner}}};
 f=fixture();await f.kv.set('private:config',{allowedIds:[owner]});
 await videoAdmin({action:'video_connect',key:bridgeKey,confirmed:true},ctx);
 await videoAdmin({action:'video_catalog'},ctx);
 const textModel=HELI_MODELS.find(m=>m.inputKind==='text');
 const s=await videoAdmin({action:'video_start',...spec,model:textModel.id,sourceMessage:undefined,prompt:'A misty moonlit forest'},ctx);
 assert.equal(s.job.status,'local_queued');
 await runHeliVideo({id:owner,requestId});
 const body=JSON.parse(f.calls.find(x=>x.path==='/v1/videos').body);
 assert.equal(body.model,textModel.id);assert.equal(body.image_url,undefined);
 assert.equal(f.calls.some(x=>x.path==='/v1/files'),false);
});

test('Shorts projects save versions and link each paid scene without charging user credits',async()=>{
 const {videoAdmin,runHeliVideo}=createHeliVideoService({kv,cache,api,fetch,FormData,InputFile,tasks,EndpointError,economyPolicy,downloadSource,decodeBase64,encodeBase64});
 const ctx={initData:{user:{id:owner}}},projectId='c'.repeat(32);
 f=fixture();await f.kv.set('private:config',{allowedIds:[owner]});
 const create={action:'video_project_create',projectId,template:'custom',duration:30};
 await assert.rejects(videoAdmin(create,{initData:{user:{id:99}}}),e=>e.parameters.code==='ADMIN_DENIED');
 let result=await videoAdmin(create,ctx),p=result.projects.selected;
 assert.equal(f.calls.length,0);assert.equal(p.scenes.length,3);assert.equal(p.scenes.reduce((n,s)=>n+s.duration,0),30);assert.equal(p.description,'');assert.ok(p.scenes.every(s=>!s.prompt&&!s.voice&&!s.caption));
 assert.equal((await videoAdmin(create,ctx)).projects.items.length,1);
 p.scenes[0].caption='Новый титр';p.scenes[0].prompt='A slow dolly over a moonlit forest';p.scenes[0].runs=[{requestId:'fake',cost:9000}];
 const edit={action:'video_project_save',projectId,version:p.version,name:p.name,title:p.title,description:p.description,scenes:p.scenes};
 result=await videoAdmin(edit,ctx);p=result.projects.selected;assert.equal(p.version,2);assert.equal(p.scenes[0].caption,'Новый титр');assert.deepEqual(p.scenes[0].runs,[]);
 await assert.rejects(videoAdmin(edit,ctx),e=>e.parameters.code==='SHORTS_STALE');
 await videoAdmin({action:'video_connect',key:bridgeKey,confirmed:true},ctx);await videoAdmin({action:'video_catalog'},ctx);
 const scene=p.scenes[0],start={action:'video_start',...spec,model:scene.model,prompt:scene.prompt,duration:scene.duration,projectId,sceneId:scene.id,projectVersion:p.version};
 await assert.rejects(videoAdmin({...start,prompt:'different'},ctx),e=>e.parameters.code==='SHORTS_INVALID');assert.equal(f.calls.filter(x=>x.path==='/v1/videos').length,0);
 await videoAdmin(start,ctx);await runHeliVideo({id:owner,requestId});await runHeliVideo({id:owner,requestId});
 result=await videoAdmin({action:'video_state'},ctx);const run=result.projects.selected.scenes[0].runs[0];
 assert.equal(run.status,'completed');assert.equal(run.delivery,'sent');assert.equal(run.telegramMessageId,42);assert.equal(run.cost,50);assert.equal(result.job.projectId,projectId);assert.equal(result.job.sceneId,scene.id);
 assert.equal(f.calls.filter(x=>x.path==='/v1/videos').length,1);assert.equal(result.projects.selected.scenes[1].runs.length,0);
 await videoAdmin({action:'video_project_delete',projectId,confirmed:true},ctx);assert.equal((await videoAdmin({action:'video_state'},ctx)).projects.items.length,0);
});

test('owner wallet holds once, reconciles delayed cost, never posts twice, rejection restores',async()=>{
 const sql=new DatabaseSync(':memory:');
 sql.exec("CREATE TABLE wallet_events(id TEXT PRIMARY KEY,user_id INTEGER NOT NULL,kind TEXT NOT NULL,delta INTEGER NOT NULL,source TEXT NOT NULL,reference TEXT NOT NULL,created_at INTEGER NOT NULL); INSERT INTO wallet_events VALUES('initial',31,'credit',20,'paid','order',1)");
 const db={get:async(s,p)=>sql.prepare(s).get(p),run:async(s,p)=>sql.prepare(s).run(p)};
 const balance=()=>sql.prepare(BALANCE_SQL).get({uid:owner}).balance;
 const {videoAdmin,runHeliVideo}=createHeliVideoService({kv,cache,api,fetch,FormData,InputFile,tasks,EndpointError,economyPolicy,downloadSource,decodeBase64,encodeBase64,db});
 const ctx={initData:{user:{id:owner}}},run=rid=>runHeliVideo({id:owner,requestId:rid});
 f=fixture();await f.kv.set('private:config',{allowedIds:[owner]});await f.kv.set('lab:source:'+owner,{messageId:20,fileId:'telegram-source',mime:'image/jpeg',at:Date.now()});
 await videoAdmin({action:'video_connect',key,confirmed:true},ctx);const c=await videoAdmin({action:'video_catalog'},ctx);
 const rate=c.models.find(m=>m.id===model).rate,q=videoCreditQuote(spec,{[model]:rate});
 const inpt={action:'video_start',...spec,billingMode:'wallet',expectedMaxMinor:q.maxMinor,expectedCredits:q.reserveCredits,parallel:true};
 await assert.rejects(videoAdmin({...inpt,expectedCredits:0},ctx),e=>e.parameters.code==='VIDEO_PRICE_CHANGED');
 await videoAdmin(inpt,ctx);await run(requestId);assert.equal(balance(),20-q.reserveCredits);
 f.missingCost=true;await run(requestId);let status=await videoAdmin({action:'video_state'},ctx);assert.equal(status.job.walletSettled,false);assert.equal(status.job.walletError,'VIDEO_WALLET_COST_UNKNOWN');
 f.missingCost=false;await videoAdmin({action:'video_resume',requestId},ctx);await run(requestId);await run(requestId);
 status=await videoAdmin({action:'video_state'},ctx);assert.equal(status.job.walletSettled,true);assert.equal(balance(),16);assert.equal(f.sent.length,1);assert.equal(f.calls.filter(x=>x.path==='/v1/videos').length,1);
 const second='d'.repeat(32);f.postMode='reject';await videoAdmin({...inpt,requestId:second},ctx);await run(second);assert.equal(balance(),16);
 sql.close();
});

test('direct audio job uses confirmed model price, sends MP3, exposes no raw file identifier',async()=>{
 const {videoAdmin,runHeliVideo}=createHeliVideoService({kv,cache,api,fetch,FormData,InputFile,tasks,EndpointError,economyPolicy,downloadSource,decodeBase64,encodeBase64});
 const ctx={initData:{user:{id:owner}}};f=fixture();await f.kv.set('private:config',{allowedIds:[owner]});
 await videoAdmin({action:'video_connect',key,confirmed:true},ctx);const s=await videoAdmin({action:'video_audio_catalog'},ctx);
 const m=AUDIO_MODELS[0],input={requestId,model:m.id,voice:'Sarah',text:'Привет!',confirmed:true},q=audioSpec(input,{[m.id]:s.audioModels.find(x=>x.id===m.id).rate}).quote;
 await videoAdmin({action:'video_audio_start',...input,expectedMaxMinor:q.maxMinor,expectedCredits:q.reserveCredits},ctx);
 await runHeliVideo({id:owner,requestId});await runHeliVideo({id:owner,requestId});
 const out=await videoAdmin({action:'video_state'},ctx);assert.equal(out.job.mediaType,'audio');assert.equal(out.job.delivery,'sent');assert.equal(f.sent[0].document.options.type,'audio/mpeg');assert.equal(out.job.assetReady,true);assert.ok(!JSON.stringify(out).includes('fixture-file'));
 assert.equal(f.calls.filter(x=>x.path==='/v1/jobs').length,1);
});

test('advanced inputs, custom voice permission and private render selection',()=>{
 const transition=HELI_MODELS.find(m=>m.inputKind==='keyframes');
 assert.deepEqual(videoInputPayload(transition,{first:'file_one',last:'file_two'}),{first_image_url:'file_one',end_image_url:'file_two'});assert.throws(()=>videoInputPayload(transition,{first:'file_one'}));
 const msg={message_id:1,chat:{type:'private',id:owner},from:{id:owner},video:{file_id:'video_file',file_size:100,duration:5,mime_type:'video/mp4'}};
 assert.equal(videoMediaSpec(msg,'video').duration,5);assert.equal(videoMediaSpec({...msg,from:{id:99}},'video'),null);
 const m=AUDIO_MODELS.find(x=>x.customVoice),rates=normalizeAudioRates([{id:m.id,kind:m.kind,supports_universal_jobs:true,pricing:{currency:'RUB',per_1k_chars:10}}]);
 const audio={requestId,model:m.id,voice:'vh_abc',text:'Hello',confirmed:true};
 assert.throws(()=>audioSpec(audio,rates,[{id:'vh_abc'}]));assert.ok(audioSpec({...audio,consent:true},rates,[{id:'vh_abc'}]).quote.reserveCredits>0);
 const input={requestId,confirmed:true,aspect:'9:16',resolution:720,fit:'contain',clips:[{requestId,start:0,end:5,caption:'test',volume:1}],tracks:[]};
 assert.throws(()=>renderSpec(input,[]));assert.equal(renderSpec(input,[{requestId,status:'completed',delivery:'sent',assetFileId:'verified'}]).clips[0].fileId,'verified');
 const p=createShortsProject(requestId,'custom',15);const scenes=[p.scenes[1],{...p.scenes[0],id:'s_'+'e'.repeat(16)}];assert.equal(editShortsProject(p,{...p,scenes}).scenes.length,2);
});

const catalogFixture=(id,extra={})=>({id,kind:'video',category:'text-to-video',endpoint:'/v1/videos',video:{durations:[4,8],aspect_ratios:['16:9','9:16'],resolutions:['720p'],generate_audio:false},pricing:{currency:'RUB',per_second:2},...extra});
test('Heli model labels retain brand, version and operation instead of technical paths',()=>{
 const examples=[
  ['blackforestlabs/flux-3/keyframes-to-video/draft','image','FLUX 3 Draft — ключевые кадры'],
  ['ltx-2.3-quality/image-to-video','image','LTX 2.3 Quality — из фото'],
  ['vidu/q2/image-to-video/pro','image','Vidu Q2 Pro — из фото'],
  ['framepack','image','FramePack — из фото'],
  ['framepack/f1','image','FramePack F1 — из фото'],
  ['framepack/flf2v','image','FramePack — первый и последний кадр'],
  ['longcat-video/image-to-video/480p','image','LongCat Video 480p — из фото'],
  ['minimax/video-01-subject-reference','image','MiniMax Video 01 — референс персонажа'],
  ['minimax/video-01-director/image-to-video','image','MiniMax Video 01 Director — из фото'],
  ['ltx-2.3-quality/ingredient','image','LTX 2.3 Quality — референсы элементов'],
  ['ltx-2.3-22b/image-to-video/lora','image','LTX 2.3 22B LoRA — из фото'],
  ['ltx-2.3-quality/image-to-video/lora','image','LTX 2.3 Quality LoRA — из фото'],
  ['ltx-2.3-22b/distilled/image-to-video/lora','image','LTX 2.3 22B Distilled LoRA — из фото'],
  ['kling-video/v3/pro/text-to-video','text','Kling 3.0 Pro — из текста'],
  ['workflow-utilities/auto-subtitle','utility','Видеоредактор — автоматические субтитры'],
  ['example/new-model-4k/text-to-video','text','Example New Model 4K — из текста']
 ];
 const labels=examples.map(([id,mode,expected])=>{const name=videoModelDisplayName(id,mode);assert.equal(name,expected);assert.ok(!name.includes('/'));return name;});
 assert.equal(new Set(labels).size,labels.length);
 assert.equal(publicVideo({requestId,model:'framepack/f1',modelConfig:{inputKind:'image'},status:'completed'}).modelName,'FramePack F1 — из фото');
});
test('existing cached Heli catalog displays friendly names without fetching or mutating saved models',async()=>{
 const {videoAdmin}=createHeliVideoService({kv,cache,api,fetch,FormData,InputFile,tasks,EndpointError,economyPolicy,downloadSource,decodeBase64,encodeBase64});
 f=fixture();const ctx={initData:{user:{id:owner}}},call=input=>videoAdmin(input,ctx);
 await f.kv.set('private:config',{allowedIds:[owner]});
 const raw=normalizeVideoCatalog([catalogFixture('vidu/q2/image-to-video/pro',{category:'image-to-video'})])[0];
 const revision=Date.now(),chunkKey='heli-video:catalog:'+owner+':'+revision+':0';
 await f.kv.set('private:heli-video:key:'+owner,{key,keyId:'key_fixture',catalogAt:revision,catalogRef:{revision,chunks:1},rates:{}});
 await f.kv.set(chunkKey,[{...raw,name:raw.id}]);
 const s=await call({action:'video_state'});
 assert.deepEqual(s.models,[{...raw,name:'Vidu Q2 Pro — из фото'}]);
 assert.equal((await f.kv.get(chunkKey))[0].name,raw.id);
 assert.equal(f.calls.length,0);
});
test('full video catalog: validated metadata, modes, pricing units, and unsupported operations',()=>{
 const rows=Array.from({length:387},(_,i)=>catalogFixture('fixture/model-'+i+'/text-to-video'));
 rows.push(catalogFixture('ffmpeg-api/merge-videos',{pricing:{currency:'RUB',per_compute_second:2}}),
 catalogFixture('fixture/compute/text-to-video',{pricing:{currency:'RUB',per_second:2,billing_unit:'compute_second'}}),
 catalogFixture('fixture/missing/text-to-video',{video:{}}),
 catalogFixture('fixture/foreign/text-to-video',{endpoint:'/v1/jobs'}),
 catalogFixture('fixture/unknown',{category:'unknown'}),
 catalogFixture('fixture/ref/reference-to-video',{category:'reference-to-video'}),
 catalogFixture('workflow-utilities/auto-subtitle',{category:'video-utility',video:{},pricing:{currency:'RUB',per_minute:12}}),
 catalogFixture('ffmpeg-api/merge-audio-video',{category:'video-utility',video:{},pricing:{currency:'RUB',per_second:1}}),
 catalogFixture('constructor'),catalogFixture({toString:()=> 'not-a-string'}),catalogFixture('fixture/speech',{kind:'speech'}));
 const models=normalizeVideoCatalog(rows),m=models[0],get=id=>models.find(x=>x.id===id);
 assert.equal(models.filter(x=>x.available).length,390);
 assert.equal(models.filter(x=>x.id.startsWith('fixture/model-')).length,387);
 for(const id of ['ffmpeg-api/merge-videos','fixture/compute/text-to-video','fixture/missing/text-to-video','fixture/foreign/text-to-video','fixture/unknown'])assert.equal(get(id).available,false,id);
 assert.equal(get('constructor'),undefined);assert.equal(get('fixture/speech'),undefined);
 const input={...spec,model:m.id,duration:4,resolution:'720p',aspect:'16:9'};
 const allowed=models.filter(x=>x.available).map(x=>x.id);
 assert.equal(videoCreditQuote(videoSpec(input,allowed,models),{[m.id]:m.rate},models).maxMinor,800);
 for(const extra of [{duration:5},{aspect:'1:1'},{resolution:''},{resolution:'1080p'},{audio:true},{model:'fixture/unknown'}])assert.throws(()=>videoSpec({...input,...extra},allowed,models));
 assert.deepEqual(videoInputPayload(get('fixture/ref/reference-to-video'),{first:'file_ref'}),{reference_image_urls:['file_ref']});
 const subtitle=get('workflow-utilities/auto-subtitle'),soundtrack=get('ffmpeg-api/merge-audio-video');
 assert.equal(videoCreditQuote({model:subtitle.id,duration:31},{[subtitle.id]:subtitle.rate},models).maxMinor,1200);
 assert.deepEqual(videoInputPayload(subtitle,{video:'file_clip'}),{video_url:'file_clip'});
 assert.deepEqual(videoInputPayload(soundtrack,{video:'file_clip',audio:'file_track'}),{video_url:'file_clip',audio_url:'file_track'});
});
test('387 account models: chunked owner-only catalog, exact price confirmation, queued model snapshot',async()=>{
 const {videoAdmin,runHeliVideo}=createHeliVideoService({kv,cache,api,fetch,FormData,InputFile,tasks,EndpointError,economyPolicy,downloadSource,decodeBase64,encodeBase64});
 const ctx={initData:{user:{id:owner}}},call=input=>videoAdmin(input,ctx);
 f=fixture();f.extraModels=Array.from({length:387},(_,i)=>catalogFixture('fixture/model-'+i+'/text-to-video'));
 await f.kv.set('private:config',{allowedIds:[owner]});
 await call({action:'video_connect',key,confirmed:true});
 await assert.rejects(videoAdmin({action:'video_catalog'},{initData:{user:{id:99}}}),e=>e.parameters.code==='ADMIN_DENIED');
 let s=await call({action:'video_catalog'});
 assert.equal(s.models.filter(x=>x.id.startsWith('fixture/model-')&&x.available).length,387);
 const selected=s.models.find(x=>x.id==='fixture/model-386/text-to-video');
 const request={...spec,action:'video_start',model:selected.id,duration:4,resolution:'720p',aspect:'16:9'};
 await assert.rejects(call(request),e=>e.parameters.code==='VIDEO_PRICE_CHANGED');
 await assert.rejects(call({...request,expectedMaxMinor:799,expectedCredits:1}),e=>e.parameters.code==='VIDEO_PRICE_CHANGED');
 s=await call({...request,expectedMaxMinor:800,expectedCredits:1});
 assert.equal(s.job.status,'local_queued');
 f.extraModels=[];await call({action:'video_catalog'});
 await runHeliVideo({id:owner,requestId});
 await runHeliVideo({id:owner,requestId});
 const posts=f.calls.filter(x=>x.path==='/v1/videos'&&x.method==='POST');
 assert.equal(posts.length,1);assert.deepEqual(JSON.parse(posts[0].body),{model:selected.id,duration:4,aspect_ratio:'16:9',prompt:'Slow camera',resolution:'720p'});
 s=await call({action:'video_state'});assert.equal(s.job.delivery,'sent');
});

test('documented root models use public card constraints only when live metadata is absent',()=>{
 const rows=normalizeVideoCatalog([
  catalogFixture('google/veo-3.1-fast',{category:'video',video:{}}),
  catalogFixture('bytedance/seedance-2.6',{category:'video',video:{durations:[9],resolutions:['1080p'],aspect_ratios:['9:16'],supports_audio:false}}),
  catalogFixture('runway/gen-4.5',{category:'video',video:{},pricing:{currency:'USD',per_second:2}}),
  catalogFixture('fixture/root',{category:'video',video:{durations:[4],resolutions:['720p'],aspect_ratios:['9:16'],mode:'image-to-video'}})
 ]);
 assert.deepEqual(rows[0].durations,[4,6,8]);assert.equal(rows[0].inputKind,'text');assert.equal(rows[0].available,true);assert.equal(rows[0].requireResolution,true);
 assert.deepEqual(rows[1].durations,[9]);assert.equal(rows[1].audio,false);assert.equal(rows[1].available,true);
 assert.equal(rows[2].available,false);assert.equal(rows[3].inputKind,'image');assert.equal(rows[3].available,true);
});

test('bridge v2 uses the real API video.audio flag and validates live price and canonical inputs',()=>{
 const rows=[catalogFixture('fixture/ref/reference-to-video',{category:'image-to-video',video:{durations:[4,8],aspect_ratios:['4:3','9:16'],resolutions:['720p','1080p'],audio:true}}),
 catalogFixture('ffmpeg-api/compose',{category:'video-to-video'}),catalogFixture('fixture/other/text-to-video',{endpoint:'/v1/jobs'})];
 const [m,unsafe,other]=normalizeVideoCatalog(rows);
 assert.equal(m.audio,true);assert.equal(bridgeModelAllowed(m,1),false);assert.equal(bridgeModelAllowed(m,2),true);assert.equal(bridgeModelAllowed(unsafe,2),false);assert.equal(bridgeModelAllowed(other,2),false);
 const p={model:m.id,duration:4,aspect_ratio:'4:3',resolution:'1080p',prompt:'A scene',generate_audio:true,reference_image_urls:['file_ref']};
 assert.deepEqual(validateBridgeVideoRequest(rows,p,800),p);
 assert.throws(()=>validateBridgeVideoRequest(rows,p,799));
 assert.throws(()=>validateBridgeVideoRequest(rows,p,undefined));
 assert.throws(()=>validateBridgeVideoRequest(rows,{...p,reference_image_urls:['https://private.example/ref']},800));
 assert.throws(()=>validateBridgeVideoRequest(rows,{...p,extra_body:{unexpected:true}},800));
 assert.throws(()=>validateBridgeVideoRequest(rows,{...p,duration:5},800));
 assert.throws(()=>validateBridgeVideoRequest(rows,{...p,model:'ffmpeg-api/compose'},800));
 assert.throws(()=>validateBridgeVideoRequest([{...rows[0],pricing:{currency:'RUB',per_second:3}}],p,800));
});
test('bridge v2 advertises expanded catalog and uploads image, then starts once with confirmed price',async()=>{
 const {videoAdmin,runHeliVideo}=createHeliVideoService({kv,cache,api,fetch,FormData,InputFile,tasks,EndpointError,economyPolicy,downloadSource,decodeBase64,encodeBase64});
 const ctx={initData:{user:{id:owner}}},call=input=>videoAdmin(input,ctx);
 f=fixture();f.extraModels=Array.from({length:372},(_,i)=>catalogFixture('fixture/model-'+i+'/text-to-video'));
 f.extraModels.push(catalogFixture('fixture/ref/reference-to-video',{category:'image-to-video'}));
 await f.kv.set('private:config',{allowedIds:[owner]});await f.kv.set('lab:source:'+owner,{messageId:20,fileId:'telegram-source',mime:'image/jpeg',at:Date.now()});
 await call({action:'video_connect',key:bridgeKey,confirmed:true});
 let s=await call({action:'video_catalog'});assert.equal(s.models.filter(m=>m.available).length,13);
 f.bridgeProtocol=2;s=await call({action:'video_catalog'});
 assert.equal(s.bridgeProtocol,2);assert.equal(s.models.filter(m=>m.id.startsWith('fixture/')&&m.available).length,373);
 const req={...spec,action:'video_start',model:'fixture/ref/reference-to-video',duration:4,resolution:'720p',aspect:'16:9'};
 await assert.rejects(call(req),e=>e.parameters.code==='VIDEO_PRICE_CHANGED');
 await call({...req,expectedMaxMinor:800,expectedCredits:1});await runHeliVideo({id:owner,requestId});await runHeliVideo({id:owner,requestId});
 const post=f.calls.filter(c=>c.path==='/v1/videos');assert.equal(post.length,1);assert.deepEqual(JSON.parse(post[0].body).reference_image_urls,['file_fixture']);assert.equal(f.bridgeActions.filter(x=>x==='upload').length,1);assert.equal(f.bridgeActions.filter(x=>x==='start').length,1);
 s=await call({action:'video_state'});assert.equal(s.job.delivery,'sent');
});
test('generated n8n code gates routes, provider pricing and media without invoking external services',async()=>{
 const {validateRoute,validateStart,convertUpload}=await import('./scripts/build-heli-bridge.mjs');
 const runRoute=b=>new Function('$input',validateRoute)({first:()=>({json:{body:b}})})[0].json;
 const row=catalogFixture('fixture/text/text-to-video');
 const p={model:row.id,duration:4,aspect_ratio:'16:9',resolution:'720p',prompt:'A scene'};
 const route=runRoute({action:'start',payload:p,maxMinor:800});assert.ok(route.valid&&route.isStart);
 const runStart=(r,body)=>new Function('$input','$',validateStart)({first:()=>({json:{statusCode:200,body:{data:body}}})},()=>({first:()=>({json:r})}))[0].json;
 assert.deepEqual(runStart(route,[row]),{valid:true,path:'/videos',method:'POST',payload:p});
 assert.equal(runStart({...route,maxMinor:799},[row]).valid,false);
 assert.equal(runRoute({action:'proxy',url:'https://example.com'}).valid,false);
 const bytes=Buffer.from(jpeg),upload=runRoute({action:'upload',payload:{mime:'image/jpeg',data:bytes.toString('base64')}});
 const converted=new Function('$input','Buffer',convertUpload)({first:()=>({json:upload})},Buffer)[0];
 assert.equal(converted.binary.data.data,bytes.toString('base64'));assert.equal(converted.json.valid,true);
 assert.equal(runRoute({action:'upload',payload:{mime:'text/html',data:bytes.toString('base64')}}).valid,false);
});
