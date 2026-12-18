import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {defaultStudioSettings,patchStudioSettings,snapshotParams,readSettingsSnapshot,restoreSettingsSnapshot,snapshotDiff,selectNewPackage,SETTINGS_BACKUP_INSERT,SETTINGS_BACKUP_ONE,SETTINGS_BACKUP_LIST,SETTINGS_BACKUP_COUNT} from './tgcloud/lib/economyModel.js';
import {readFileSync} from 'node:fs';
test('immutable normalized snapshots preserve original version and omit unrelated data',()=>{
 const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE studio_settings_backups(version INTEGER PRIMARY KEY,payload TEXT,created_at INTEGER,actor_id INTEGER,kind TEXT)');
 const s={...defaultStudioSettings(),openaiKey:'SECRET',allowedIds:[42],paused:true,paid:999};
 const p=snapshotParams(s,42,'automatic',100);
 assert.doesNotMatch(p[':payload'],/SECRET|allowedIds|paused|paid/);
 const ins=db.prepare(SETTINGS_BACKUP_INSERT);
 assert.equal(Number(ins.run(p).changes),1);
 assert.equal(Number(ins.run({...p,':now':200,':kind':'manual'}).changes),0);
 const row=db.prepare(SETTINGS_BACKUP_ONE).get({version:0});
 assert.deepEqual(readSettingsSnapshot(row),defaultStudioSettings());
 assert.equal(row.created_at,100);
 assert.equal(db.prepare(SETTINGS_BACKUP_COUNT).get().n,1);
 assert.equal(db.prepare(SETTINGS_BACKUP_LIST).all({offset:0}).length,1);
 assert.throws(()=>readSettingsSnapshot({...row,payload:'null'}));
 assert.throws(()=>readSettingsSnapshot({...row,version:2}));db.close();
});
test('restore only chosen style preserves tariffs and model, full restore never reuses tariff version',()=>{
 const old=defaultStudioSettings();old.styleExtras.magic='Gold';
 let cur=patchStudioSettings(old,{section:'tariff',tariff:{...old.tariffs[0],stars:300},confirmed:true,expectedVersion:0},42);
 cur=patchStudioSettings(cur,{section:'style',style:'magic',extra:'Blue',confirmed:true,expectedVersion:1},42);
 cur=patchStudioSettings(cur,{section:'model',model:'gpt-image-test',confirmed:true,expectedVersion:2},42);
 assert.deepEqual(snapshotDiff(cur,old),{model:true,tariffs:['start'],styles:['magic']});
 const input={confirmed:true,backupVersion:0,expectedVersion:3,scope:'style',style:'magic'};
 const style=restoreSettingsSnapshot(cur,old,input,42);
 assert.equal(style.styleExtras.magic,'Gold');assert.equal(style.tariffs[0].stars,300);assert.equal(style.model,'gpt-image-test');assert.equal(style.tariffVersion,1);assert.equal(style.version,4);
 const full=restoreSettingsSnapshot(cur,old,{...input,scope:'all'},42);
 assert.equal(full.version,4);assert.equal(full.tariffVersion,2);assert.equal(full.tariffs[0].stars,120);assert.equal(full.model,'');
 assert.equal(selectNewPackage(full,'start:1','stars'),null);
 assert.equal(selectNewPackage(full,'start:2','stars').stars,120);
 assert.throws(()=>restoreSettingsSnapshot(cur,old,{...input,expectedVersion:2},42),/STALE/);
 assert.throws(()=>restoreSettingsSnapshot(cur,old,{...input,scope:'private:config'},42));
});
test('all normal settings writes and restore archive before KV mutation and require owner',()=>{
 const s=readFileSync(new URL('./tgcloud/lib/economy.js',import.meta.url),'utf8');
 for(const name of ['saveStudioSettings','applySettingsBackup']){
  const part=s.slice(s.indexOf('export async function '+name));
  assert.ok(part.indexOf('await ensureSettingsBackup(current')>=0);
  assert.ok(part.indexOf('await ensureSettingsBackup(current')<part.indexOf('await kv.set(STUDIO_SETTINGS_KEY,updated)'));
 }
 const ops=readFileSync(new URL('./tgcloud/lib/nativeAdminOps.js',import.meta.url),'utf8').replace(/\r\n/g,'\n');
 assert.match(ops,/export async function adminBackups\(input,ctx\)\{\n const admin=await requireAdmin\(ctx\)/);
});
