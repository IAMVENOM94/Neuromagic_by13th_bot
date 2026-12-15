import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {directorySearch,normalizeSearch,indexParams,INDEX_UPSERT_SQL,INDEX_BACKFILL_SQL,safePurchases,safeLastJob} from './tgcloud/lib/adminDirectoryModel.js';
import {readFileSync} from 'node:fs';
test('global search crosses pages, parameterizes queries and includes all known IDs',()=>{
 const d=new DatabaseSync(':memory:');
 for(const t of ['referral_users','payment_orders','payment_receipts','external_orders','order_requests','archive_items'])d.exec('CREATE TABLE '+t+'(user_id INTEGER)');
 d.exec('CREATE TABLE wallet_events(user_id INTEGER,delta INTEGER);CREATE TABLE admin_identity_index(user_id INTEGER PRIMARY KEY,username TEXT,updated_at INTEGER)');
 for(let i=1;i<=45;i++)d.prepare('INSERT INTO referral_users VALUES(?)').run(i);
 d.prepare(INDEX_UPSERT_SQL).run(indexParams(44,{username:'Magic_User'},100));
 let q=directorySearch([],'@MAGIC');
 assert.equal(d.prepare(q.count).get(q.params).n,1);
 assert.equal(d.prepare(q.page).all({...q.params,limit:20,offset:0})[0].user_id,44);
 q=directorySearch([],'45');assert.equal(d.prepare(q.count).get(q.params).n,1);
 assert.deepEqual({...d.prepare(q.coverage).get()},{indexed:1,total:45});
 d.prepare(INDEX_BACKFILL_SQL).run({uid:44,name:'stale'});
 assert.equal(d.prepare('SELECT username FROM admin_identity_index WHERE user_id=44').get().username,'magic_user');
 d.prepare(INDEX_UPSERT_SQL).run(indexParams(44,{username:''},101));
 q=directorySearch([],'@magic');assert.equal(d.prepare(q.count).get(q.params).n,0);
 assert.throws(()=>normalizeSearch("' OR 1=1 --"));d.close();
});
test('card output omits charge reference and unrecognized job stage',()=>{
 const x=safePurchases([{source:'stars',delta:5,created_at:1,amount:120,currency:'XTR',reference:'PRIVATE'}]);
 assert.equal(x[0].reference,undefined);
 assert.deepEqual(safeLastJob({stage:'PRIVATE text',updated:1,code:'raw private'}),{stage:'Другой этап',updated:1,code:null});
 const s=readFileSync(new URL('./tgcloud/lib/nativeAdminDirectory.js',import.meta.url),'utf8');
 assert.match(s,/const \{cfg,configured\}=await requireAdmin\(ctx\),uid/);
});
