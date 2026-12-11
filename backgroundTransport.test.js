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
