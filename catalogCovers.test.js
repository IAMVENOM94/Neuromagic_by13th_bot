import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeCatalogCover} from './tgcloud/lib/nativeAdminModel.js';
import {serverless} from './test-support/serverless.mjs';

// Minimal synthetic JPEG header exercises the bounded header validation; the browser
// smoke test uploads a fully encoded canvas JPEG.
const jpeg=(width=540,height=960)=>Buffer.from([
 255,216,255,192,0,17,8,height>>8,height&255,width>>8,width&255,
 3,1,17,0,2,17,0,3,17,0,255,217
]);
const body=jpeg().toString('base64');
test('catalog upload is bounded to JPEG 540×960 and rejects malformed input',()=>{
 assert.deepEqual([...decodeCatalogCover(body)],[...jpeg()]);
 for(const b of [null,'abc!',jpeg(960,540).toString('base64'),jpeg().subarray(0,-2).toString('base64'),Buffer.alloc(192*1024+1).toString('base64')])assert.throws(()=>decodeCatalogCover(b));
});
test('owner can replace and remove both cover scopes without wallet or provider calls; invalid and unauthorized targets stay private',async()=>{
 const app=await serverless();
 try{
  await app.kv.set('private:config',{allowedIds:[31,32],adminIds:[31],openaiKey:'fixture'});
  const {manageCatalogSample,catalogWork,readCatalogPreview}=await import('./tgcloud/lib/nativeAdminData.js');
  const {api}=await import('./test-support/serverless.mjs');
  api.getFileContent=async file=>{assert.match(file,/^telegram-\d+$/);return new Uint8Array(jpeg());};
  api.deleteMessage=async()=>true;
  const ctx=id=>({initData:{user:{id}}});
  const upload=(preset='',extra={})=>({action:'member_catalog_upload',style:'magic',preset,confirmed:true,body,...extra});
  const options={returnCatalog:false};
  await assert.rejects(manageCatalogSample(upload(),ctx(32),options),/Действие недоступно/);
  await assert.rejects(manageCatalogSample(upload('',{confirmed:false}),ctx(31),options),/Действие недоступно/);
  await assert.rejects(manageCatalogSample(upload('nonexistent'),ctx(31),options),/Действие недоступно/);
  await assert.rejects(manageCatalogSample(upload('',{body:'bad'}),ctx(31),options),/JPEG/);
  assert.equal(app.docs.length,0);
  await manageCatalogSample(upload(),ctx(31),options);
  await manageCatalogSample(upload('wolf'),ctx(31),options);
  await manageCatalogSample(upload('dragon'),ctx(31),options);
  assert.equal((await catalogWork('magic')).fileId,'telegram-1');
  assert.equal((await catalogWork('magic','wolf')).fileId,'telegram-2');
  assert.equal((await catalogWork('magic','dragon')).fileId,'telegram-3');
  const preview=await readCatalogPreview({style:'magic',preset:'wolf'},ctx(32));
  assert.equal(preview.available,true);assert.equal(preview.base64,body);
  await assert.rejects(readCatalogPreview({style:'magic',preset:'wolf'},ctx(32),{adminOnly:true}),/Образ недоступен/);
  await manageCatalogSample({action:'member_catalog_remove',style:'magic',preset:'wolf',confirmed:true},ctx(31),options);
  assert.equal(await catalogWork('magic','wolf'),null);
  assert.equal((await catalogWork('magic','dragon')).fileId,'telegram-3');
  assert.equal((await catalogWork('magic')).fileId,'telegram-1');
  await manageCatalogSample(upload(),ctx(31),options);
  assert.equal((await catalogWork('magic')).fileId,'telegram-4');
  assert.equal(app.jobs.length,0);assert.equal(app.docs.length,4);
  await app.kv.set('private:config',{allowedIds:[31,32],adminIds:[],openaiKey:'fixture'});
  assert.equal(await catalogWork('magic'),null);
 }finally{app.close();}
});
