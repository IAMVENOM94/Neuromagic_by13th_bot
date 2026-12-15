import test from 'node:test';
import assert from 'node:assert/strict';
import {makePayload,submitBackground} from './tgcloud/lib/backgroundTransport.js';
test('known-good background transport preserves request fields and JSON response',async()=>{
 const p=makePayload({imageModel:'gpt-image-2.6-sunburst',size:'1008x1792',prompt:'portrait',mime:'image/jpeg',base64:'AQID'});
 assert.equal(p.background,true);assert.equal(p.store,true);assert.equal(Object.hasOwn(p,'stream'),false);
 assert.equal(p.model,'gpt-5.4-mini');assert.equal(p.tools[0].quality,'high');assert.equal(p.tools[0].size,'1008x1792');assert.equal(p.tools[0].output_format,'png');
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
