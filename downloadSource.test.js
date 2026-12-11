import test from 'node:test';
import assert from 'node:assert/strict';
import {downloadSource,MAX_INPUT_BYTES,fileError} from './tgcloud/lib/downloadSource.js';
test('download uses original content without fallback on success',async()=>{
 const bytes=Uint8Array.of(1,2,3);
 assert.deepEqual(await downloadSource({getFileContent:async()=>bytes,getFileStream:async()=>{throw Error('unexpected');}},'id'),bytes);
});
test('transient file read fallback streams same id and bounds memory',async()=>{
 let fallback=0;
 const api={getFileContent:async()=>{throw Error('transient private detail');},getFileStream:async id=>{assert.equal(id,'same');return {file:{file_size:3},body:(async function*(){yield Uint8Array.of(1);yield Uint8Array.of(2,3);})()};}};
 assert.deepEqual(await downloadSource(api,'same',async c=>{assert.equal(c,'FILE_TRANSFER_FAILED');fallback++;}),Uint8Array.of(1,2,3));
 assert.equal(fallback,1);
 await assert.rejects(downloadSource({...api,getFileStream:async()=>({file:{file_size:MAX_INPUT_BYTES+1},body:[]})},'same'),/FILE_TOO_LARGE/);
});
test('permanent and rate limit failures do not retry',async()=>{
 for(const error of [{code:400,description:'Bad Request: wrong file identifier'},{code:429,description:'Too Many Requests'}]){
  let count=0;await assert.rejects(downloadSource({getFileContent:async()=>{throw error;},getFileStream:async()=>{count++;}},'id'));assert.equal(count,0);
 }
 assert.equal(fileError({code:502,description:'private'}),'TG_HTTP_502');
});
