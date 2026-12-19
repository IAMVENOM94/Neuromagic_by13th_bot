import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {staffRole,roleAllows,staffChangeSpec,STAFF_CHANGE_SQL,STAFF_LATEST_SQL,STAFF_EVENT_SQL,STAFF_LIST_SQL} from './tgcloud/lib/nativeAdminModel.js';
import {readFileSync} from 'node:fs';
test('delegated staff cannot become owners or gain monetary or configuration rights beyond policy',()=>{
 const cfg={allowedIds:[42],adminIds:[42]},ctx=id=>({initData:{user:{id}}});
 assert.equal(staffRole(cfg,ctx(42),{role:'none'}),'owner');
 assert.equal(staffRole(cfg,ctx(43),{role:'owner'}),null);
 assert.equal(staffRole(cfg,{}, {role:'administrator'}),null);
 assert.equal(staffRole(cfg,ctx(43),{role:'none'}),null);
 assert.equal(staffRole(cfg,ctx(43),{role:'support'}),'support');
 assert.equal(roleAllows('support','finance'),false);assert.equal(roleAllows('support','quality_close'),false);
 assert.equal(roleAllows('moderator','quality_close'),true);assert.equal(roleAllows('moderator','quality_compensate'),false);
 assert.equal(roleAllows('administrator','quality_compensate'),true);
 for(const r of ['administrator','moderator','support'])for(const p of ['gift','pause','settings','lab','staff','export','notices'])assert.equal(roleAllows(r,p),false);
});
test('role changes are append-only, versioned and protect configured owners',()=>{
 const d=new DatabaseSync(':memory:');d.exec("CREATE TABLE staff_role_events(id TEXT PRIMARY KEY,target_id INTEGER,role TEXT,version INTEGER,actor_id INTEGER,request_id TEXT,created_at INTEGER)");
 const input={target:43,role:'support',expectedVersion:0,requestId:'a'.repeat(32),confirmed:true};
 const p=staffChangeSpec(input,42,[42],100);
 assert.equal(Number(d.prepare(STAFF_CHANGE_SQL).run(p).changes),1);
 assert.equal(Number(d.prepare(STAFF_CHANGE_SQL).run(p).changes),0);
 assert.equal(d.prepare(STAFF_LATEST_SQL).get({uid:43}).role,'support');
 const q=staffChangeSpec({...input,role:'none',expectedVersion:1,requestId:'b'.repeat(32)},42,[42],101);
 assert.equal(Number(d.prepare(STAFF_CHANGE_SQL).run(q).changes),1);
 assert.equal(d.prepare(STAFF_LIST_SQL).all()[0].role,'none');
 assert.equal(d.prepare(STAFF_EVENT_SQL).get({id:'43:1'}).request_id,input.requestId);
 assert.throws(()=>staffChangeSpec({...input,target:42},42,[42]));
 assert.throws(()=>staffChangeSpec({...input,role:'owner'},42,[42]));
 assert.throws(()=>staffChangeSpec(input,44,[42]));d.close();
});
test('sensitive endpoints retain owner checks; scoped quality resolution checks action separately',()=>{
 const ops=readFileSync(new URL('./tgcloud/lib/nativeAdminOps.js',import.meta.url),'utf8').replace(/\r\n/g,'\n');
 assert.match(ops,/await requireStaff\(ctx,input.decision==='compensate'\?'quality_compensate':'quality_close'\)/);
 assert.match(ops,/async function adminStaff\(input,ctx\)\{\n const actor=\(await requireStaff\(ctx,'staff'\)\)/);
 for(const n of ['changeAdminPause','updateStudioSettings','adminLab','exportAnalytics','adminNotices'])assert.match(ops.slice(ops.indexOf('export async function '+n),ops.indexOf('export async function '+n)+190),/requireAdmin\(ctx\)/);
});
