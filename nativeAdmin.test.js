import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {authorizedAdmin,adminPage,ADMIN_WEB_URL} from './tgcloud/lib/nativeAdminModel.js';
test('only Telegram verified context and current configured admin grant access',()=>{
 const cfg={allowedIds:[42,43],adminIds:[42]};
 assert.equal(authorizedAdmin(cfg,{initData:{user:{id:42}}}),true);
 for(const ctx of [{},{userId:42},{initData:{user:{id:43}}},{initData:{user:{id:'42'}}},{initData:{user:{id:42,is_bot:true}}}])assert.equal(authorizedAdmin(cfg,ctx),false);
 assert.equal(authorizedAdmin({allowedIds:[43],adminIds:[42]},{initData:{user:{id:42}}}),false);
});
test('native directory paginates without truncating users',()=>{
 assert.deepEqual(adminPage(0,0),{page:0,pages:1,offset:0});
 assert.deepEqual(adminPage(1,41),{page:1,pages:3,offset:20});
 assert.deepEqual(adminPage(999,41),{page:2,pages:3,offset:40});
 assert.equal(adminPage(-1,41).page,0);
 assert.match(ADMIN_WEB_URL,/^https:\/\/app\d+\.tgcloud\.ai\/$/);
});
test('native frontend calls Telegram SDK; no external snapshot or admin secret',()=>{
 const js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8');
 assert.match(js,/Serverless\.call\('adminDashboard',\{page\},finish\)/);
 assert.doesNotMatch(js,/api\/admin\/publish|adminSyncSecret|\/api\/admin\/dashboard/);
 const source=readFileSync(new URL('./tgcloud/lib/nativeAdminData.js',import.meta.url),'utf8');
 assert.ok(source.indexOf('if(!authorizedAdmin(cfg,ctx))')<source.indexOf('db.get(q.count)'));
});
