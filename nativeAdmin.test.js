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
 assert.ok(source.indexOf('if(!access)throw')<source.indexOf('db.get(q.count)'));
});

import {verifiedMemberId,memberWork,memberHistory,memberMenuAction,MEMBER_WEB_URL} from './tgcloud/lib/nativeAdminModel.js';
test('member cabinet accepts verified context only and projects own history without file IDs',()=>{
 assert.equal(verifiedMemberId({initData:{user:{id:42}}}),42);
 for(const ctx of [{},{userId:42},{initData:{user:{id:'42'}}},{initData:{user:{id:42,is_bot:true}}}])assert.equal(verifiedMemberId(ctx),null);
 const raw={history:[{mid:'a1',fileId:'private-file-id',style:'magic',preset:'auto',at:10}]};
 assert.equal(memberWork(raw,'a1').fileId,'private-file-id');
 assert.equal(memberWork(raw,'someone-else'),null);
 assert.deepEqual(memberHistory(raw),[{mid:'a1',style:'magic',preset:'auto',at:10}]);
 assert.equal(JSON.stringify(memberHistory(raw)).includes('private-file-id'),false);
 assert.equal(memberMenuAction('__proto__'),null);assert.equal(memberMenuAction('admin'),null);assert.equal(memberMenuAction('shop').callback,'shop');
 assert.equal(MEMBER_WEB_URL,ADMIN_WEB_URL+'?view=profile');
});
test('member UI is reachable and actions use authenticated endpoint with fixed own chat',()=>{
 const js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8'),html=readFileSync(new URL('./admin-web/index.html',import.meta.url),'utf8');
 assert.match(js,/if\(memberMode\)initMember\(\);else load\(0\)/);
 assert.match(html,/id="member-cabinet"/);
 const data=readFileSync(new URL('./tgcloud/lib/nativeAdminData.js',import.meta.url),'utf8');
 assert.match(data,/const id=verifiedMemberId\(ctx\)/);assert.match(data,/chat_id:id,document:work\.fileId/);
 assert.doesNotMatch(data,/input\.fileId|chat_id:input\./);
 const entry=readFileSync(new URL('./tgcloud/lib/uiModel.js',import.meta.url),'utf8');assert.match(entry,/web_app:\{url:MEMBER_WEB_URL\}/);
});
