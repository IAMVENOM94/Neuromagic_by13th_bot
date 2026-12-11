import test from 'node:test';
import assert from 'node:assert/strict';
import {captureResponseId} from './tgcloud/lib/responseStream.js';
const sse=(parts)=>({headers:{get:()=> 'text/event-stream'},body:(async function*(){for(const p of parts)yield Uint8Array.from(Buffer.from(p));})()});
test('background ID is captured and persisted before stream exit',async()=>{
 const parts=['event: response.created\r\nda','ta: {"type":"response.created","response":{"id":"resp_abc","output":[]}}\r\n\r','\n'];
 let id;assert.equal(await captureResponseId(sse(parts),async x=>{id=x;}),'resp_abc');assert.equal(id,'resp_abc');
});
test('JSON fallback is the same response, not a resubmission',async()=>{
 let id;await captureResponseId({headers:{get:()=> 'application/json'},json:async()=>({id:'resp_json'})},async x=>{id=x;});assert.equal(id,'resp_json');
});
test('broken stream does not invent an ID',async()=>{
 await assert.rejects(captureResponseId(sse(['data: {"type":"response.created"']),async()=>assert.fail()),/MISSING_RESPONSE_ID/);
 await assert.rejects(captureResponseId(sse(['data: {"type":"error"}\n\n']),async()=>assert.fail()),/STREAM_API_ERROR/);
});
