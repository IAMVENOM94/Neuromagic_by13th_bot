import test from 'node:test';
import assert from 'node:assert/strict';
import {makePayload,submitBackground} from './tgcloud/lib/backgroundTransport.js';
test('known-good background transport preserves request fields and JSON response',async()=>{
 const p=makePayload({imageModel:'gpt-image-2.6-sunburst',size:'1008x1792',prompt:'portrait',mime:'image/jpeg',base64:'AQID'});
 assert.equal(p.background,true);assert.equal(p.store,true);assert.equal(Object.hasOwn(p,'stream'),false);
 assert.equal(p.model,'gpt-5.4');assert.equal(p.tools[0].quality,'high');assert.equal(p.tools[0].size,'1008x1792');assert.equal(p.tools[0].output_format,'png');
 assert.equal(p.input[0].content[1].image_url,'data:image/jpeg;base64,AQID');
 let calls=0;
 const r=await submitBackground(async(url,o)=>{calls++;assert.equal(url,'https://api.openai.com/v1/responses');assert.equal(o.method,'POST');assert.deepEqual(Object.keys(o.headers).sort(),['Authorization','Content-Type']);assert.deepEqual(JSON.parse(o.body),p);return {ok:true,json:async()=>({id:'resp_test',status:'queued'})};},'test',p);
 assert.equal((await r.json()).id,'resp_test');assert.equal(calls,1);
});
test('failed or ambiguous POST is never retried',async()=>{
 let calls=0;
 await assert.rejects(submitBackground(async()=>{calls++;throw Error('network');},'test',{}));
 assert.equal(calls,1);
});

import {prepareBackground,encodeJsonUtf8,STREAM_BODY_THRESHOLD} from './tgcloud/lib/backgroundTransport.js';
test('large refinement PNG sends byte-exact UTF-8 JSON with a single streamed POST',async()=>{
 const p=makePayload({imageModel:'gpt-image-2.6-sunburst',size:'1008x1792',prompt:'Меняем фон ✨ — ёж',mime:'image/png',base64:Buffer.alloc(2700000,17).toString('base64')});
 const prepared=prepareBackground(p);
 assert.equal(prepared.transport,'json_bytes');
 assert.ok(prepared.body instanceof Uint8Array);
 assert.equal(prepared.bodyBytes,Buffer.byteLength(JSON.stringify(p)));
 assert.deepEqual(Buffer.from(prepared.body),Buffer.from(JSON.stringify(p)));
 assert.deepEqual(JSON.parse(Buffer.from(prepared.body).toString('utf8')),p);
 let calls=0;
 const r=await submitBackground(async(url,o)=>{
  calls++;assert.equal(o.headers['X-Client-Request-Id'],'nm-test-123');
  assert.equal(o.headers['Content-Type'],'application/json');
  assert.strictEqual(o.body,prepared.body);
  return {ok:true};
 },'test',null,{prepared,clientRequestId:'nm-test-123'});
 assert.ok(r.ok);assert.equal(calls,1);
});
test('small JSON preserves known-good text transport; no fallback paid POST on error',async()=>{
 assert.equal(prepareBackground({prompt:'тест'}).transport,'json_string');
 const p=prepareBackground({text:'a'.repeat(STREAM_BODY_THRESHOLD)});
 let calls=0;await assert.rejects(submitBackground(async()=>{calls++;throw Error('network');},'test',null,{prepared:p}));
 assert.equal(calls,1);
});
test('runtime without native TextEncoder encodes Russian, emoji and replacement correctly',()=>{
 const old=globalThis.TextEncoder;
 try{globalThis.TextEncoder=undefined;
  for(const s of ['text','Русский текст ✨ 🐺','\ud800',JSON.stringify({input:'abc🧡'})])assert.deepEqual(Buffer.from(encodeJsonUtf8(s)),Buffer.from(s,'utf8'));
 }finally{globalThis.TextEncoder=old;}
});

import {uploadVisionFile,deleteVisionFile,useVisionFile,FILE_UPLOAD_THRESHOLD,terminalResponse} from './tgcloud/lib/visionFile.js';
test('large images use temporary Files API with exact bytes before a small single generation POST',async()=>{
 class Form{constructor(){this.entries=[];}append(k,v){this.entries.push([k,v]);}}
 class File{constructor(bytes,name,options){Object.assign(this,{bytes,name,options});}}
 const bytes=Uint8Array.from({length:2700000},(_,i)=>i&255);
 let uploads=0,submissions=0,deletions=0;
 const mock=async(url,o)=>{
  if(url.endsWith('/v1/files')){
   uploads++;assert.equal(o.method,'POST');assert.equal(o.headers['Content-Type'],undefined);
   const fields=new Map(o.body.entries);assert.equal(fields.get('purpose'),'vision');assert.equal(fields.get('expires_after[seconds]'),'3600');
   assert.strictEqual(fields.get('file').bytes,bytes);assert.equal(fields.get('file').options.type,'image/png');
   return {ok:true,json:async()=>({id:'file-test123',bytes:bytes.length,expires_at:Math.floor(Date.now()/1000)+3600})};
  }
  if(url.endsWith('/v1/responses')){
   submissions++;const p=JSON.parse(o.body);assert.deepEqual(p.input[0].content[1],{type:'input_image',file_id:'file-test123',detail:'high'});assert.equal(p.background,true);assert.ok(o.body.length<20000);
   return {ok:true};
  }
  deletions++;assert.equal(url,'https://api.openai.com/v1/files/file-test123');assert.equal(o.method,'DELETE');return {ok:true};
 };
 assert.equal(useVisionFile(FILE_UPLOAD_THRESHOLD-1),false);assert.equal(useVisionFile(bytes.length),true);
 const fileId=await uploadVisionFile({fetch:mock,FormData:Form,InputFile:File},'test',bytes,'image/png');
 const payload=makePayload({imageModel:'gpt-image-2.6-sunburst',size:'1008x1792',prompt:'Профессиональная ретушь ✨',fileId});
 assert.ok((await submitBackground(mock,'test',payload)).ok);
 assert.equal(terminalResponse({status:'queued'}),false);assert.equal(terminalResponse({status:'completed'}),true);
 assert.equal(await deleteVisionFile(mock,'test',fileId),true);assert.deepEqual([uploads,submissions,deletions],[1,1,1]);
});
test('failed file preparation cannot send generation POST and bad metadata triggers deletion',async()=>{
 class Form{append(){}}
 class File{}
 let calls=[];
 const fetch=async(url,o)=>{calls.push(url);return url.endsWith('/v1/files')?{ok:true,json:async()=>({id:'file-bad',bytes:2})}:{ok:true};};
 await assert.rejects(uploadVisionFile({fetch,FormData:Form,InputFile:File},'test',Uint8Array.of(1,2),'image/png'),/FILE_UPLOAD_METADATA/);
 assert.deepEqual(calls,['https://api.openai.com/v1/files','https://api.openai.com/v1/files/file-bad']);
});

import {makeDirectEditPayload,submitDirectEdit,normalizeDirectEditResult} from './tgcloud/lib/backgroundTransport.js';
test('direct edit uses exactly the user text and uploaded file, no intermediate model',async()=>{
 const prompt='Журнальная ретушь лиц.\nУсиль макияж.\nЧастотное разложение.';
 const p=makeDirectEditPayload({imageModel:'gpt-image-2.6-sunburst',size:'1008x1792',prompt,fileId:'file-test123'});
 assert.deepEqual(p,{model:'gpt-image-2.6-sunburst',images:[{file_id:'file-test123'}],prompt,size:'1008x1792',quality:'high',output_format:'png',n:1});
 let calls=0;
 const r=await submitDirectEdit(async(url,o)=>{calls++;assert.equal(url,'https://api.openai.com/v1/images/edits');assert.equal(o.method,'POST');assert.deepEqual(JSON.parse(o.body),p);return {ok:true};},'test',{prepared:prepareBackground(p),clientRequestId:'nm-direct-test'});
 assert.ok(r.ok);assert.equal(calls,1);
});
test('direct image result reuses delivery shape and accounts only image tokens',()=>{
 assert.deepEqual(normalizeDirectEditResult({data:[{b64_json:'AQID'}],usage:{total_tokens:50}}),{status:'completed',output:[{type:'image_generation_call',result:'AQID'}],tool_usage:{image_gen:{total_tokens:50}}});
 assert.deepEqual(normalizeDirectEditResult({data:[]}),{status:'completed',output:[]});
});
test('direct edit never retries a failed POST',async()=>{
 let calls=0;
 await assert.rejects(submitDirectEdit(async()=>{calls++;throw Error('network');},'test',{prepared:prepareBackground({})}));
 assert.equal(calls,1);
});

import {PROMPT_RELAY_INSTRUCTIONS} from './tgcloud/lib/backgroundTransport.js';
test('background relay keeps exact original user text and explicitly requests verbatim forwarding',()=>{
 const prompt='Журнальная ретушь лиц.\nУсиль макияж.\nЧастотное разложение.';
 const p=makePayload({imageModel:'gpt-image-2.6-sunburst',size:'1008x1792',prompt,fileId:'file-test'});
 assert.equal(p.input[0].content[0].text,prompt);
 assert.equal(p.instructions,PROMPT_RELAY_INSTRUCTIONS);
 assert.match(p.instructions,/verbatim/);
 assert.match(p.instructions,/Do not paraphrase/);
 assert.equal(p.background,true);
 assert.equal(p.tools[0].model,'gpt-image-2.6-sunburst');
});
