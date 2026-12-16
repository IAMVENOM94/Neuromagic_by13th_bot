import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {readStudioBatchSource} from './tgcloud/lib/studioUploadSource.js';
import {STUDIO_CHUNK_WRITE,STUDIO_UPLOAD_CHUNK} from './tgcloud/lib/nativeAdminModel.js';
test('each batch worker reads only its own validated original, without downloading again',async()=>{
 const d=new DatabaseSync(':memory:');
 try{
  d.exec('CREATE TABLE studio_upload_chunks(id TEXT PRIMARY KEY,user_id INTEGER,session_id TEXT,slot INTEGER,offset INTEGER,body TEXT,created_at INTEGER)');
  const ins=d.prepare(STUDIO_CHUNK_WRITE),session='a'.repeat(32),id=42;
  const images=[Buffer.alloc(STUDIO_UPLOAD_CHUNK+12,1),Buffer.alloc(24,2)];
  for(const [slot,bytes] of images.entries()){
   bytes.set([137,80,78,71,13,10,26,10]);
   for(let offset=0;offset<bytes.length;offset+=STUDIO_UPLOAD_CHUNK)ins.run({uid:id,session,slot,offset,body:bytes.subarray(offset,offset+STUDIO_UPLOAD_CHUNK).toString('base64'),now:1});
  }
  const db={all:async(sql,params)=>d.prepare(sql).all(params)};
  for(const [slot,bytes] of images.entries()){
   const mid='batch_'+session+'-p'+(slot+1),source={session,slot,bytes:bytes.length};
   assert.deepEqual(await readStudioBatchSource(db,id,mid,'image/png',source),new Uint8Array(bytes));
   await assert.rejects(readStudioBatchSource(db,43,mid,'image/png',source),/STUDIO_SOURCE_INCOMPLETE/);
   await assert.rejects(readStudioBatchSource(db,id,mid,'image/png',{...source,slot:1-slot}),/STUDIO_SOURCE_INVALID/);
  }
  d.prepare('DELETE FROM studio_upload_chunks WHERE slot=0 AND offset>0').run();
  await assert.rejects(readStudioBatchSource(db,id,'batch_'+session+'-p1','image/png',{session,slot:0,bytes:images[0].length}),/STUDIO_SOURCE_INCOMPLETE/);
 }finally{d.close();}
});
test('batch uploads survive seal and launch; only private worker uses pointer before provider work',()=>{
 const endpoint=readFileSync(new URL('./tgcloud/lib/nativeAdminData.js',import.meta.url),'utf8'),generation=readFileSync(new URL('./tgcloud/lib/generation.js',import.meta.url),'utf8'),worker=readFileSync(new URL('./tgcloud/tasks/generate.js',import.meta.url),'utf8');
 assert.match(endpoint,/if\(draft.sources.length===1\)try\{await db.run\(STUDIO_CHUNK_SLOT_DELETE/);
 assert.match(endpoint,/if\(!multi\)await db.run\(STUDIO_CHUNK_DELETE/);
 assert.match(generation,/studioUpload:s.studioUploads\[i\]/);
 assert.ok(worker.indexOf('bytes=await readStudioBatchSource')<worker.indexOf('stage=\'BUDGET\''));
 assert.match(worker,/return preflightFail\(e\?\.message==='STUDIO_SOURCE_INCOMPLETE'/);
});
