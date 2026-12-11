import test from 'node:test';
import assert from 'node:assert/strict';
import {archiveSpec,uploadArchive,validUploadLink,consentValid,retryable,archiveError} from './tgcloud/lib/archiveModel.js';
test('archive paths are scoped and deterministic',()=>{
 const s=archiveSpec(123,456,'original','image/jpeg');
 assert.equal(s.path,'app:/Neuromagic/123/originals/original_456.jpg');
 assert.equal(archiveSpec(123,'r987','result','image/png').path,'app:/Neuromagic/123/results/result_r987.png');
 assert.throws(()=>archiveSpec(123,'../x','original','image/png'));
 assert.throws(()=>archiveSpec(123,'1','result','image/jpeg'));
 assert.equal(consentValid({enabled:true,version:1,epoch:'x'}),true);
 assert.equal(consentValid({enabled:false,version:1,epoch:'x'}),false);
 assert.equal(validUploadLink('https://uploader1.disk.yandex.net/upload/x'),true);
 assert.equal(validUploadLink('https://evil.test/x'),false);
});
test('upload verifies folder conflicts and result size; OAuth never sent to upload link',async()=>{
 const spec=archiveSpec(123,456,'original','image/jpeg'),bytes=Uint8Array.of(1,2,3);
 let uploads=0;
 const mock=async(url,o={})=>{
  if(url.includes('/resources/upload?'))return {ok:true,json:async()=>({href:'https://uploader1.disk.yandex.net/upload/x'})};
  if(url.includes('uploader1')){uploads++;assert.equal(o.method,'PUT');assert.equal(o.headers.Authorization,undefined);assert.deepEqual(o.body,bytes);return {ok:true,status:201};}
  if(o.method==='PUT')return {ok:false,status:409};
  if(url.includes('fields='))return {ok:true,json:async()=>({type:'file',size:3})};
  return {ok:true,json:async()=>({type:'dir'})};
 };
 await uploadArchive(mock,'secret',spec,bytes,'image/jpeg');
 assert.equal(uploads,1);
 await assert.rejects(uploadArchive(mock,'secret',spec,bytes,'image/jpeg',async()=>false),/ARCHIVE_CONSENT_REVOKED/);
 assert.equal(uploads,1);
 assert.equal(retryable('DISK_HTTP_503'),true);assert.equal(retryable('DISK_HTTP_401'),false);
 assert.equal(archiveError(Error('private secret')),'ARCHIVE_TEMPORARY');
});
