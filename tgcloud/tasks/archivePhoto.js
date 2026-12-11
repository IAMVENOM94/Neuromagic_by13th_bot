import {api,db,kv,cache,tasks,fetch} from 'sdk';
import {sql} from 'sdk/db';
import {archiveSpec,uploadArchive,archiveError,retryable,MAX_ARCHIVE_BYTES} from '../lib/archiveModel.js';
import {archiveConfig,mayArchive} from '../lib/archive.js';
export default async function({id}){
 if(typeof id!=='string'||!/^\d+:(original|result):[A-Za-z0-9_-]{1,100}$/.test(id))return;
 const lock='archive:worker:'+id;
 if(!await cache.add(lock,'1',{ttl:900}))return;
 try{
 const r=await db.get(sql`SELECT * FROM archive_items WHERE id=${id}`);
 if(!r||!['pending','failed'].includes(r.status)||r.attempts>=3||!r.file_id)return;
 const active=()=>mayArchive(r.user_id,r.epoch);
 if(!await active()){await db.run(sql`UPDATE archive_items SET status='cancelled',file_id='',updated_at=${Date.now()} WHERE id=${id}`);return;}
 const claim=await db.run(sql`UPDATE archive_items SET status='uploading',attempts=attempts+1,updated_at=${Date.now()} WHERE id=${id} AND status IN ('pending','failed') AND attempts<3`);
 if(claim.rowsAffected!==1)return;
 try{
  const cfg=await archiveConfig();if(!cfg?.token)throw Error('ARCHIVE_NOT_CONFIGURED');
  let bytes;try{bytes=await api.getFileContent(r.file_id);}catch{throw Error('ARCHIVE_FILE_READ');}
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>MAX_ARCHIVE_BYTES)throw Error('ARCHIVE_SIZE');
  const spec=archiveSpec(r.user_id,r.mid,r.kind,r.mime);
  if(!await active())throw Error('ARCHIVE_CONSENT_REVOKED');
  await uploadArchive(fetch,cfg.token,spec,bytes,r.mime,active);
  await db.run(sql`UPDATE archive_items SET status='saved',file_id='',code='',updated_at=${Date.now()} WHERE id=${id}`);
 }catch(e){
  const code=archiveError(e),again=retryable(code)&&r.attempts+1<3;
  if(code==='ARCHIVE_CONSENT_REVOKED')await db.run(sql`UPDATE archive_items SET status='cancelled',file_id='',code=${code},updated_at=${Date.now()} WHERE id=${id}`);
  else{
   await db.run(sql`UPDATE archive_items SET status=${again?'pending':'failed'},code=${code},updated_at=${Date.now()} WHERE id=${id}`);
   if(again)try{await tasks.enqueue('archivePhoto',{id},{delay:60*(r.attempts+1)});}catch{}
  }
 }
 }finally{try{await cache.delete(lock);}catch{}}
}
