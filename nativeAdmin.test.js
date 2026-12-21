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
 assert.equal(MEMBER_WEB_URL,ADMIN_WEB_URL+'?view=profile&v=wallet1');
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

import {completeAccount} from './tgcloud/lib/accountModel.js';
import {memberPreviewMime,MEMBER_PREVIEW_LIMIT} from './tgcloud/lib/nativeAdminModel.js';
test('gallery versions link only exact own source file and old works remain compatible',()=>{
 let a=completeAccount(null,'root',{fileId:'original',style:'magic',at:10,previewFileId:'private-preview'});
 a=completeAccount(a,'v2',{fileId:'edit2',sourceFileId:'original',style:'custom',at:20});
 a=completeAccount(a,'v3',{fileId:'edit3',sourceFileId:'edit2',style:'custom',at:30});
 a=completeAccount(a,'v4',{fileId:'branch',sourceFileId:'original',style:'custom',at:40});
 a=completeAccount(a,'independent',{fileId:'new',sourceFileId:'another-users-file',style:'custom',at:50});
 const byId=Object.fromEntries(memberHistory(a).map(w=>[w.mid,w]));
 assert.equal(byId.root.version,1);assert.equal(byId.root.previewAvailable,true);
 assert.equal(byId.v2.rootMid,'root');assert.equal(byId.v2.parentMid,'root');assert.equal(byId.v2.version,2);
 assert.equal(byId.v3.parentMid,'v2');assert.equal(byId.v3.version,3);
 assert.equal(byId.v4.parentMid,'root');assert.equal(byId.v4.version,4);
 assert.equal(byId.independent.rootMid,'independent');assert.equal(byId.independent.version,1);
 assert.doesNotMatch(JSON.stringify(byId),/private-preview|another-users-file|sourceFileId/);
 assert.equal(memberWork(a,'v2').fileId,'edit2');
 assert.equal(memberPreviewMime(Uint8Array.of(255,216,255,1,1,1,1,1,1,1,1,1)),'image/jpeg');
 assert.equal(memberPreviewMime(new Uint8Array(MEMBER_PREVIEW_LIMIT+1)),null);
 assert.equal(memberPreviewMime(new Uint8Array(20)),null);
});
test('gallery previews use owner-scoped bounded reads, never public Telegram URLs',()=>{
 const data=readFileSync(new URL('./tgcloud/lib/nativeAdminData.js',import.meta.url),'utf8');
 const code=data.slice(data.indexOf('export async function readMemberPreview'),data.indexOf('export async function manageCatalogSample'));
 assert.match(code,/const \{id\}=await requireMember\(ctx\)/);
 assert.match(code,/ownedGalleryWork\(id,input.mid/);
 assert.match(code,/total>limit/);assert.match(code,/telegramOriginalChunk\(work\.fileId,offset\)/);
 assert.doesNotMatch(code,/input\.fileId|api\.sendDocument|api\.telegram\.org/);
 const js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8');
 assert.match(js,/action:'member_preview',mid:item.mid/);
 assert.match(js,/memberVersionFilter=root;renderMemberGallery/);
 assert.doesNotMatch(js,/localStorage|sessionStorage/);
});

test('catalog previews only expose explicitly selected owner works and management is owner-only',()=>{
 const source=readFileSync(new URL('./tgcloud/lib/nativeAdminData.js',import.meta.url),'utf8');
 const publish=source.slice(source.indexOf('export async function manageCatalogSample'));
 assert.match(publish,/if\(!admin\|\|input\?\.confirmed!==true/);
 assert.match(publish,/ownedGalleryWork\(id,input.mid/);
 assert.match(publish,/work\.style!==input\.style/);
 assert.match(publish,/\{owner:id,mid:work\.mid\}/);
 const reader=source.slice(source.indexOf('async function catalogWork'),source.indexOf('export async function manageCatalogSample'));
 assert.match(reader,/adminIds\(cfg\)\.includes\(item.owner\)/);
 assert.match(reader,/ownedGalleryWork\(item.owner,item.mid/);
 assert.match(reader,/work\?\.style===style/);
 const js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8');
 assert.match(js,/choose.onclick=\(\)=>studioChooseCatalog\(style.id,select.value\)/);assert.match(js,/action:'member_catalog_preview'/);
 assert.match(js,/согласие изображённого человека/);
});

import {MEMBER_PREVIEW_CHUNK,MEMBER_ORIGINAL_LIMIT,previewChunk,validPreviewOffset,validArchivePreviewUrl} from './tgcloud/lib/nativeAdminModel.js';
test('legacy images can be transferred in bounded authenticated chunks',()=>{
 const first=new Uint8Array(MEMBER_PREVIEW_CHUNK);first.set([137,80,78,71,13,10,26,10]);
 const total=MEMBER_PREVIEW_CHUNK+42;
 assert.deepEqual(previewChunk(first,0,total),{offset:0,total,nextOffset:MEMBER_PREVIEW_CHUNK,mime:'image/png'});
 assert.deepEqual(previewChunk(new Uint8Array(42),MEMBER_PREVIEW_CHUNK,total),{offset:MEMBER_PREVIEW_CHUNK,total,nextOffset:null,mime:null});
 assert.equal(previewChunk(first,0,MEMBER_ORIGINAL_LIMIT+1),null);
 assert.equal(previewChunk(first,1,total),null);
 assert.equal(validPreviewOffset(-1),false);
 assert.equal(validArchivePreviewUrl('https://downloader.disk.yandex.ru/preview/test?size=M'),true);
 for(const url of ['https://evil.example/preview/test','https://downloader.disk.yandex.ru.evil.example/preview/test','https://downloader.disk.yandex.ru@evil.example/preview/test','http://downloader.disk.yandex.ru/preview/test'])assert.equal(validArchivePreviewUrl(url),false);
});
test('gallery layout has fixed image aspect and equally aligned actions, and never exposes archive authorization',()=>{
 const css=readFileSync(new URL('./admin-web/admin.css',import.meta.url),'utf8'),js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8'),html=readFileSync(new URL('./admin-web/index.html',import.meta.url),'utf8'),data=readFileSync(new URL('./tgcloud/lib/nativeAdminData.js',import.meta.url),'utf8');
 assert.match(css,/\.portrait-title\{[^}]*height:2\.7em/);
 assert.match(css,/\.portrait-action\{[^}]*margin-top:auto!important/);
 assert.match(css,/\.portrait-preview,\.catalog-cover\{[^}]*aspect-ratio:9\/16/);
 assert.match(js,/action:'member_preview',mid:item.mid/);
 assert.match(js,/loadPrivatePreview\(/);assert.match(js,/x.nextOffset!==end/);
 assert.match(html,/img-src data: blob:/);assert.match(html,/admin\.js\?v=wallet1/);
 assert.match(data,/consent\.epoch!==row\.epoch/);assert.match(data,/const image=await fetch\(data\.preview\);/);
 assert.doesNotMatch(data,/return[^\n]*archive\.token|return[^\n]*data\.preview/);
});

import {DatabaseSync} from 'node:sqlite';
import {PERSONAL_LIST_SQL,PERSONAL_GET_SQL,PERSONAL_CREATE_SQL,PERSONAL_UPDATE_SQL,PERSONAL_DELETE_SQL} from './tgcloud/lib/nativeAdminModel.js';
test('personal style storage enforces ownership, create idempotency, revisions and per-account limit',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE personal_styles(key TEXT PRIMARY KEY,user_id INTEGER,id TEXT,name TEXT,prompt TEXT,version INTEGER,updated_at INTEGER)');
 const create=db.prepare(PERSONAL_CREATE_SQL),update=db.prepare(PERSONAL_UPDATE_SQL),del=db.prepare(PERSONAL_DELETE_SQL),get=db.prepare(PERSONAL_GET_SQL),list=db.prepare(PERSONAL_LIST_SQL);
 const row={uid:42,id:'a'.repeat(32),name:'Лунный портрет',prompt:'Лунный свет. Сохрани лицо.',now:1};
 assert.equal(create.run(row).changes,1);assert.equal(create.run(row).changes,0);
 assert.equal(get.get({uid:43,id:row.id}),undefined);
 assert.equal(update.run({...row,uid:43,version:1}).changes,0);
 assert.equal(update.run({...row,version:1,name:'Новый образ',now:2}).changes,1);
 assert.equal(update.run({...row,version:1}).changes,0);
 assert.equal(del.run({uid:43,id:row.id,version:2}).changes,0);
 assert.equal(del.run({uid:42,id:row.id,version:1}).changes,0);
 assert.equal(del.run({uid:42,id:row.id,version:2}).changes,1);
 for(let i=0;i<20;i++)assert.equal(create.run({...row,id:i.toString(16).padStart(32,'0')}).changes,1);
 assert.equal(create.run(row).changes,0);assert.equal(list.all({uid:42}).length,20);assert.equal(list.all({uid:43}).length,0);
 assert.equal(create.run({...row,uid:43}).changes,1);db.close();
});
test('saved styles use verified account, free CRUD and existing confirmed generation',()=>{
 const source=readFileSync(new URL('./tgcloud/lib/nativeAdminData.js',import.meta.url),'utf8'),code=source.slice(source.indexOf('export async function managePersonalStyle'),source.indexOf('import {studioSessionId'));
 assert.match(code,/const \{id\}=await requireMember\(ctx\)/);assert.match(code,/const params=\{':uid':id,':id':input.id\}/);
 assert.doesNotMatch(code,/reserveGeneration|submitBackground|openaiKey/);
 const callback=readFileSync(new URL('./tgcloud/handlers/callback_query.js',import.meta.url),'utf8');
 assert.match(callback,/db.get\(PERSONAL_GET_SQL,\{':uid':id,':id':key\}\)/);
 const html=readFileSync(new URL('./admin-web/index.html',import.meta.url),'utf8');
 assert.match(html,/id="personal-editor"/);
});

import {BATCH_INPUT_ADD,BATCH_INPUT_LIST,BATCH_INPUT_CLEAR,BATCH_INPUT_PRUNE} from './tgcloud/lib/photoFlow.js';
test('batch intake SQL limits concurrent album uploads, ignores duplicates and scopes all reads and deletes',()=>{
 const d=new DatabaseSync(':memory:');
 d.exec('CREATE TABLE batch_inputs(id TEXT PRIMARY KEY,user_id INTEGER,batch_id TEXT,mid TEXT,file_id TEXT,mime TEXT,created_at INTEGER)');
 const add=d.prepare(BATCH_INPUT_ADD),list=d.prepare(BATCH_INPUT_LIST),clear=d.prepare(BATCH_INPUT_CLEAR);
 const p={uid:42,batch:'batch_abc123'},row={...p,mid:'101',file:'private-file',mime:'image/jpeg',now:1};
 assert.equal(add.run(row).changes,1);assert.equal(add.run(row).changes,0);
 for(let i=2;i<=5;i++)assert.equal(add.run({...row,mid:String(100+i)}).changes,1);
 assert.equal(add.run({...row,mid:'106'}).changes,0);
 assert.equal(list.all(p).length,5);assert.equal(list.all({...p,uid:43}).length,0);
 assert.equal(add.run({...row,uid:43,now:100}).changes,1);
 assert.equal(clear.run({...p,uid:44}).changes,0);assert.equal(clear.run(p).changes,5);
 assert.equal(list.all({...p,uid:43}).length,1);
 assert.equal(d.prepare(BATCH_INPUT_PRUNE).run({before:101}).changes,1);
 d.close();
});
test('member batch action opens native studio with legacy bot fallback',()=>{
 assert.equal(memberMenuAction('batch').callback,'photo_batch');
 const html=readFileSync(new URL('./admin-web/index.html',import.meta.url),'utf8'),js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8');
 assert.match(html,/id="member-batch"/);assert.match(js,/\$\('member-batch'\)\.onclick=\(\)=>\{if\(studioBusy\|\|memberBusy\)return;.*studioBatch=studioFiles\.length>1\|\|!studioBatch;.*studioOpenWorkspace\(\);if\(studioBatch&&!studioFiles.length&&!studioWork\)\$\('studio-file'\)\.click\(\)/);
});

test('registry mutation stays behind owner-only laboratory endpoint and catalog reads published names only',()=>{
 const ops=readFileSync(new URL('./tgcloud/lib/nativeAdminOps.js',import.meta.url),'utf8'),economy=readFileSync(new URL('./tgcloud/lib/economy.js',import.meta.url),'utf8'),data=readFileSync(new URL('./tgcloud/lib/nativeAdminData.js',import.meta.url),'utf8');
 const lab=ops.slice(ops.indexOf('export async function adminLab'));
 assert.ok(lab.indexOf('await requireAdmin(ctx)')<lab.indexOf('await saveStyleRegistry(id,input)'));
 assert.match(economy,/await kv.set\(STYLE_REGISTRY_KEY\+':previous',before\)/);
 assert.match(data,/catalog:await memberCatalog\(definitions\)/);
 assert.match(data,/Object.keys\(definitions\).filter\(id=>id!=='custom'&&visibleStyle\(id,definitions\)\)/);
 const html=readFileSync(new URL('./admin-web/index.html',import.meta.url),'utf8');
 assert.match(html,/id="style-manager"/);assert.match(html,/id="style-publish"/);
});

test('lab exposes editable substyles and owner-only cover publication using existing scoped sample controls',()=>{
 const ops=readFileSync(new URL('./tgcloud/lib/nativeAdminOps.js',import.meta.url),'utf8'),html=readFileSync(new URL('./admin-web/index.html',import.meta.url),'utf8'),data=readFileSync(new URL('./tgcloud/lib/nativeAdminData.js',import.meta.url),'utf8');
 const lab=ops.slice(ops.indexOf('export async function adminLab'));
 assert.ok(lab.indexOf('await requireAdmin(ctx)')<lab.indexOf('await manageCatalogSample('));
 assert.match(data,/visiblePresetList\(style,definitions\)/);
 for(const id of ['style-hidden','style-order','style-variants','style-variant-add','style-cover-save'])assert.ok(html.includes('id="'+id+'"'));
});

import {METRIC_VARIANT_GROUP,METRIC_VARIANT_INSERT,metricVariant} from './tgcloud/lib/generationMetricsModel.js';
test('variant analytics count only terminal metrics and preserve unknown historical attribution',()=>{
 const db=new DatabaseSync(':memory:');db.exec("CREATE TABLE generation_metrics(id TEXT PRIMARY KEY,style TEXT,status TEXT,delivered INTEGER,created_at INTEGER); CREATE TABLE generation_variants(id TEXT PRIMARY KEY,preset TEXT); INSERT INTO generation_metrics VALUES('a','magic','completed',1,5),('b','magic','failed',0,6),('c','magic','completed',1,7),('d','magic','completed',1,1)");
 const ins=db.prepare(METRIC_VARIANT_INSERT);assert.equal(ins.run({id:'a',preset:'dragon'}).changes,1);assert.equal(ins.run({id:'a',preset:'wolf'}).changes,0);ins.run({id:'b',preset:'dragon'});ins.run({id:'unrecorded',preset:'wolf'});const rows=db.prepare(METRIC_VARIANT_GROUP).all({since:3,until:10});assert.equal(rows.length,2);assert.equal(rows.find(x=>x.preset==='dragon').terminal,2);assert.equal(rows.find(x=>x.preset==='dragon').delivered,1);assert.equal(rows.find(x=>x.preset==='unknown').terminal,1);assert.equal(metricVariant('invalid-preset!'),'unknown');db.close();
});

test('member editor handoff is an allowlisted chat action',()=>{assert.equal(memberMenuAction('editor').callback,'photo_editor');const html=readFileSync(new URL('./admin-web/index.html',import.meta.url),'utf8');assert.match(html,/id="member-editor"/);});

import {studioSessionId,studioSources,studioChunkInfo,studioQuote,sameStudioPrice,STUDIO_UPLOAD_CHUNK,STUDIO_UPLOAD_MAX,STUDIO_CHUNK_WRITE,STUDIO_CHUNK_READ,STUDIO_CHUNK_ONE,STUDIO_CHUNK_DELETE,STUDIO_CHUNK_PRUNE} from './tgcloud/lib/nativeAdminModel.js';
test('native studio accepts bounded owner-scoped sources, not arbitrary Telegram file IDs',()=>{
 const upload={kind:'upload',mime:'image/jpeg',bytes:STUDIO_UPLOAD_MAX,fileId:'untrusted'};
 assert.deepEqual(studioSources([upload]),[{kind:'upload',mime:'image/jpeg',bytes:STUDIO_UPLOAD_MAX}]);
 assert.deepEqual(studioSources([{kind:'history',mid:'web_abc',fileId:'untrusted'}]),[{kind:'history',mid:'web_abc'}]);
 assert.throws(()=>studioSources([upload,upload,upload]));assert.throws(()=>studioSources([{kind:'history',mid:'x'},upload]));assert.throws(()=>studioSources([{kind:'upload',mime:'text/html',bytes:100}]));
 assert.equal(studioSessionId('a'.repeat(32)),true);assert.equal(studioSessionId('../secret'),false);
 const body=Buffer.alloc(STUDIO_UPLOAD_CHUNK).toString('base64'),slot={kind:'upload',bytes:STUDIO_UPLOAD_CHUNK+12};
 assert.equal(studioChunkInfo(slot,0,body),STUDIO_UPLOAD_CHUNK);assert.equal(studioChunkInfo(slot,STUDIO_UPLOAD_CHUNK,Buffer.alloc(12).toString('base64')),12);
 assert.throws(()=>studioChunkInfo(slot,1,body));assert.throws(()=>studioChunkInfo(slot,0,'AAAA'));
});
test('native studio price quote covers batch cost, source split and exclusive wallet-only credit use',()=>{
 const q=studioQuote(3,false,2,false,true,4,2);assert.deepEqual(q,{price:3,exclusive:false,charged:true,count:2,total:6,free:4,paid:2,affordable:true});
 assert.equal(sameStudioPrice(q,studioQuote(3,false,2,false,true,3,3)),false);
 assert.equal(sameStudioPrice(q,studioQuote(4,false,2,false,true,4,4)),false);
 assert.equal(studioQuote(3,true,2,false,false,20,5).affordable,false);
 assert.equal(studioQuote(5,true,5,true,true,0,0).total,0);
});
test('upload fragments are replay-safe, scoped to user and session and can be expired',()=>{
 const d=new DatabaseSync(':memory:');d.exec('CREATE TABLE studio_upload_chunks(id TEXT PRIMARY KEY,user_id INTEGER,session_id TEXT,slot INTEGER,offset INTEGER,body TEXT,created_at INTEGER)');
 const row={uid:42,session:'a'.repeat(32),slot:0,offset:0,body:'AAAA',now:1};const ins=d.prepare(STUDIO_CHUNK_WRITE);
 assert.equal(ins.run(row).changes,1);assert.equal(ins.run({...row,body:'BBBB'}).changes,0);
 const params={uid:42,session:row.session,slot:0,offset:0};
 assert.equal(d.prepare(STUDIO_CHUNK_ONE).get(params).body,'AAAA');assert.equal(d.prepare(STUDIO_CHUNK_ONE).get({...params,uid:43}),undefined);
 assert.equal(d.prepare(STUDIO_CHUNK_READ).all(params).length,1);assert.equal(d.prepare(STUDIO_CHUNK_DELETE).run({uid:43,session:row.session}).changes,0);
 assert.equal(d.prepare(STUDIO_CHUNK_PRUNE).run({before:2}).changes,1);d.close();
});
test('studio routes through verified user context, confirms quote before reservation and does not take arbitrary file IDs',()=>{
 const source=readFileSync(new URL('./tgcloud/lib/nativeAdminData.js',import.meta.url),'utf8'),code=source.slice(source.indexOf('export async function memberStudio'),source.indexOf('import {nativeStarsShop'));
 assert.match(code,/const id=verifiedMemberId\(ctx\)/);assert.match(code,/const \{id,admin,p\}=await requireMember\(ctx\)/);
 assert.match(code,/ownedGalleryWork\(id,sources\[0\]\.mid\)/);
 assert.match(code,/if\(input.confirmed!==true\)/);
 const start=code.slice(code.indexOf("if(action==='member_studio_start')"));
 assert.ok(start.indexOf('sameStudioPrice(draft.quote,quote)')<start.indexOf('await writeStudioLaunch(id,draft.session'));
 assert.ok(start.indexOf('await writeStudioLaunch(id,draft.session')<start.indexOf('await launchStudioSingle(id,s,quote,key)'));
 assert.match(source,/const reservation=await reserveGeneration\(id,mid,[\s\S]*?await tasks.enqueue\('generate'/);
 assert.doesNotMatch(code,/input\.fileId|input\.userId|input\.chatId/);
 const js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8'),html=readFileSync(new URL('./admin-web/index.html',import.meta.url),'utf8');
 for(const id of ['studio-file','studio-prepare','studio-start','studio-progress','studio-home'])assert.ok(html.includes('id="'+id+'"'));
 assert.match(js,/member_studio_prepare/);assert.match(js,/member_studio_start/);assert.match(js,/member_studio_chunk/);
 assert.doesNotMatch(js,/localStorage|sessionStorage/);
});

test('native portrait creation selects a tool locally without closing the app or sending a chat handoff',()=>{
 const js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8'),html=readFileSync(new URL('./admin-web/index.html',import.meta.url),'utf8');
 assert.match(html,/id="member-create"[^>]*data-studio-mode="ready"/);
 const init=js.slice(js.indexOf('function initStudio(){'),js.indexOf('function renderMember(x){'));
 assert.match(init,/b.onclick=\(\)=>\{if\(studioBusy\|\|memberBusy\)return;studioModeSet\(b.dataset.studioMode\);studioOpenWorkspace\(\);\}/);
 const member=js.slice(js.indexOf('function initMember(){'));
 assert.doesNotMatch(member,/\['member-create','create'\]|\['member-editor','editor'\]|\['member-batch','batch'\]/);
 assert.match(js,/studioChoosePersonal\(row.id\)/);assert.match(js,/studioUseWork\(w\)/);
});

test('portrait CTA remains local and opens the photo picker',()=>{
 const js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8'),html=readFileSync(new URL('./admin-web/index.html',import.meta.url),'utf8');
 assert.match(html,/id="studio-create-portrait"/);
 assert.match(js,/\$\('studio-create-portrait'\)\.onclick=\(\)=>\{if\(studioBusy\|\|memberBusy\)return;memberTab\('home'\);studioModeSet\('ready'\);studioOpenWorkspace\(\);if\(!studioFiles.length&&!studioWork\)\$\('studio-file'\)\.click\(\)/);
});

test('member logo is local, compact and has readable fallback without external image requests',()=>{
 const html=readFileSync(new URL('./admin-web/index.html',import.meta.url),'utf8'),js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8'),css=readFileSync(new URL('./admin-web/admin.css',import.meta.url),'utf8'),logo=readFileSync(new URL('./admin-web/neuromagic-brand.webp',import.meta.url));
 assert.match(html,/id="member-brand-logo" src="\/neuromagic-brand.webp\?v=13" alt="Нейромагия · by 13th"/);
 assert.match(html,/img-src data: blob: 'self';/);
 assert.equal(logo.toString('ascii',0,4),'RIFF');assert.equal(logo.toString('ascii',8,12),'WEBP');assert.ok(logo.length<300000);
 assert.match(js,/brand.addEventListener\('error',\(\)=>\{brand.hidden=true;brandHeader.classList.remove\('brand-ready'\)/);
 assert.match(css,/\.member-mode #app-brand-header.brand-ready \.brand-fallback\{display:none\}/);
});
test('photo landing separates workspace from home and uses published catalog covers only',()=>{
 const js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8'),html=readFileSync(new URL('./admin-web/index.html',import.meta.url),'utf8');
 assert.match(html,/id="studio-landing"[\s\S]*id="studio-workspace" hidden/);
 const landing=js.slice(js.indexOf('function studioShowLanding(){'),js.indexOf('function memberButtons(disabled)'));
 assert.match(landing,/\$\('studio-workspace'\).hidden=true/);
 assert.match(landing,/\$\('studio-workspace'\).hidden=false/);
 assert.match(landing,/sampleAvailable/);
 assert.match(landing,/action:'member_catalog_preview'/);
 assert.doesNotMatch(landing,/member_preview|memberData\.history|studioClearSource\(|studioInvalidate\(|member_studio_start/);
});
import {nativeStarsOrderId,nativeStarsInvoiceSpec,validNativeInvoiceLink,nativeStarsStatus} from './tgcloud/lib/paymentModel.js';
test('native Stars orders use exact server prices and owner-scoped settlement',()=>{
 const id=nativeStarsOrderId(42,'a'.repeat(32)),o={id,user_id:42,package_id:'start',stars:120,credits:5,created_at:100,status:'issued'};
 const spec=nativeStarsInvoiceSpec(o);assert.equal(spec.currency,'XTR');assert.equal(spec.payload,id);assert.equal(spec.prices[0].amount,120);assert.equal(spec.chat_id,undefined);
 assert.equal(nativeStarsStatus(o,null,43,200),null);assert.equal(nativeStarsStatus(o,null,42,99).status,'expired');assert.equal(nativeStarsStatus({...o,status:'paid'},null,42,200).status,'pending');
 const event={id:'purchase:stars:'+id,user_id:42,delta:5,kind:'purchase',source:'stars'};
 assert.equal(nativeStarsStatus(o,event,42,200).status,'credited');assert.equal(nativeStarsStatus(o,{...event,delta:4},42,200).status,'issued');
 assert.ok(validNativeInvoiceLink('https://t.me/$abc123'));assert.ok(!validNativeInvoiceLink('https://evil.example/$abc'));assert.throws(()=>nativeStarsOrderId(42,'invalid'));
});
test('native wallet opens invoice inside Mini App without client credit grants',()=>{
 const js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8'),code=readFileSync(new URL('./tgcloud/lib/payments.js',import.meta.url),'utf8');
 assert.match(js,/tg.openInvoice\(x.link/);assert.match(js,/member_payment_status/);assert.match(code,/api.createInvoiceLink\(nativeStarsInvoiceSpec\(order\)\)/);
 const native=code.slice(code.indexOf('export async function nativeStarsInvoice'));assert.match(native,/canBuyStars/);assert.match(native,/pkg.stars!==input.stars/);assert.doesNotMatch(native,/creditVerifiedOrder|SETTLE_SQL/);
});

 test('native growth actions are scoped to verified member and reuse atomic referral and promo ledger',()=>{
 const js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8'),html=readFileSync(new URL('./admin-web/index.html',import.meta.url),'utf8');
 const data=readFileSync(new URL('./tgcloud/lib/nativeAdminData.js',import.meta.url),'utf8');
 const endpoint=readFileSync(new URL('./tgcloud/endpoints/adminDashboard.js',import.meta.url),'utf8');
 const actions=data.slice(data.indexOf('export async function memberCabinetAction'),data.indexOf('const memberCaseStatus'));
 assert.match(actions,/const \{id,admin\}=await requireMember\(ctx\)/);
 assert.match(actions,/registerReferral\(id\)/);assert.match(actions,/reconcileReferralBonuses\(id\)/);
 assert.match(actions,/db.run\(REDEEM_SQL/);assert.match(actions,/user_id=:uid/);assert.match(actions,/if\(admin\)throw memberError/);
 assert.doesNotMatch(actions,/input\.(uid|userId|credits)/);
 for(const action of ['member_referral','member_promo']){assert.ok(endpoint.includes(action));assert.ok(js.includes(action));}
 assert.match(html,/id="member-referral-link" readonly/);assert.match(html,/id="member-promo-apply"/);
 assert.doesNotMatch(js,/\['member-referral','referral'\]/);
 });

import {nativeRubOrderId,nativeRubInvoiceSpec,nativeRubStatus} from './tgcloud/lib/rubTelegramModel.js';
test('native RUB invoice uses existing provider receipt spec and verified owner ledger',()=>{
 const id=nativeRubOrderId(42,'a'.repeat(32));const o={id,user_id:42,package_id:'start',credits:5,amount_minor:14900,currency:'RUB',provider:'telegram_yookassa',status:'issued',created_at:100};
 const c={providerToken:'123:LIVE:fake_test',receiptMode:'external',enabled:true};
 const spec=nativeRubInvoiceSpec(o,c);assert.equal(spec.currency,'RUB');assert.equal(spec.payload,id);assert.equal(spec.prices[0].amount,14900);assert.equal(spec.chat_id,undefined);assert.equal(spec.start_parameter,undefined);
 assert.equal(nativeRubStatus(o,null,43,200),null);assert.equal(nativeRubStatus(o,null,42,200).status,'issued');assert.equal(nativeRubStatus({...o,status:'paid'},null,42,200).status,'pending');
 const event={id:'purchase:rub:'+id,user_id:42,delta:5,kind:'purchase',source:'rub'};assert.equal(nativeRubStatus(o,event,42,200).status,'credited');assert.equal(nativeRubStatus(o,{...event,delta:4},42,200).status,'issued');
 assert.throws(()=>nativeRubOrderId(42,'bad'));assert.throws(()=>nativeRubInvoiceSpec(o,{...c,enabled:false}));
 const js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8'),html=readFileSync(new URL('./admin-web/index.html',import.meta.url),'utf8'),server=readFileSync(new URL('./tgcloud/lib/rubTelegram.js',import.meta.url),'utf8');
 assert.match(html,/id="wallet-method-rub"/);assert.match(js,/member_payment_rub_invoice/);assert.match(server,/api.createInvoiceLink\(nativeRubInvoiceSpec\(fresh,c,admin\)\)/);
});

test('native profile keeps settings and support owner-scoped with explicit confirmation',()=>{
 const js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8'),html=readFileSync(new URL('./admin-web/index.html',import.meta.url),'utf8'),data=readFileSync(new URL('./tgcloud/lib/nativeAdminData.js',import.meta.url),'utf8'),entry=readFileSync(new URL('./tgcloud/endpoints/adminDashboard.js',import.meta.url),'utf8');
 for(const a of ['member_preferences','member_archive_set','member_news_set','member_retention_request','member_support_send']){assert.ok(entry.includes(a));assert.ok(js.includes(a));}
 assert.match(data,/setArchivePreference\(id,input.enabled\)/);assert.match(data,/INSERT INTO erasure_requests/);assert.match(data,/FROM support_tickets WHERE user_id=:uid/);assert.match(data,/input.confirmed!==true/);assert.match(html,/<section\b[^>]*\bid="member-pref-confirm"[^>]*\bhidden(?=\s|>)[^>]*>/);assert.match(html,/id="member-support-text" maxlength="1500"/);
});

import {memberFavoriteIds,updateMemberFavorites} from './tgcloud/lib/nativeAdminModel.js';
test('favorites accept only retained owned works and are idempotent',()=>{
 let a=completeAccount(null,'root',{fileId:'original',style:'magic',at:10});
 a=completeAccount(a,'v2',{fileId:'edit',sourceFileId:'original',style:'custom',at:20});
 assert.deepEqual(memberFavoriteIds(a,['root','root','other']),['root']);
 assert.deepEqual(updateMemberFavorites(a,['root'],'v2',true),['root','v2']);
 assert.deepEqual(updateMemberFavorites(a,['root'],'root',true),['root']);
 assert.deepEqual(updateMemberFavorites(a,['root'],'root',false),[]);
 assert.throws(()=>updateMemberFavorites(a,[],'other',true));assert.throws(()=>updateMemberFavorites(a,[],'root','true'));
 const js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8'),html=readFileSync(new URL('./admin-web/index.html',import.meta.url),'utf8');
 assert.ok(js.includes('member_favorite_set'));assert.ok(html.includes('id="member-gallery-search"'));assert.ok(html.includes('id="member-gallery-favorites"'));
});

test('native file picker appends each new selection and keeps earlier files on invalid combined limits',()=>{
 const js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8');
 const match=js.match(/function studioMergeFiles\([^]*?\n\}/);assert.ok(match);
 const merge=new Function(match[0]+';return studioMergeFiles;')();
 const a={name:'a.jpg',type:'image/jpeg',size:100},b={name:'b.png',type:'image/png',size:120};
 assert.deepEqual(merge([a],[b],1000,2000),[a,b]);assert.deepEqual(merge([],[a,b],1000,2000),[a,b]);
 assert.equal(merge([a,b,a,b,a],[b],1000,2000),null);assert.equal(merge([a],[b],1000,200),null);assert.equal(merge([a],[{...b,type:'text/plain'}],1000,2000),null);
 assert.match(js,/studioFiles=merged/);assert.match(js,/x.quote.count!==count/);assert.match(js,/expectedCount!==studioQuoteData.count/);
 const worker=readFileSync(new URL('./tgcloud/lib/generation.js',import.meta.url),'utf8');const batch=worker.slice(worker.indexOf('export async function startBatch'),worker.indexOf('export async function fail'));
 assert.ok(batch.indexOf("tasks.enqueue('generate',child)")<batch.indexOf('items.map((item,i)=>item.textOnly?Promise.resolve():queueArchive'));assert.match(batch,/Promise.all\(children.map/);
 assert.match(worker,/PNG_DELIVERY_UNCONFIRMED/);
});


test('original gallery download is authenticated, excludes previews and retains chat fallback',()=>{
 const data=readFileSync(new URL('./tgcloud/lib/nativeAdminData.js',import.meta.url),'utf8');
 const js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8');
 const route=data.slice(data.indexOf('export async function readMemberPreview'),data.indexOf('async function smallImage'));
 assert.match(route,/requireMember\(ctx\)/);assert.match(route,/ownedGalleryWork\(id,input.mid\)/);assert.match(route,/input.original===true\?'original':'private'/);
 assert.ok(data.includes("offset===0&&category!=='original'"));assert.ok(data.includes("part.mime==='image/png'"));
 const fn=js.slice(js.indexOf('async function downloadGalleryOriginal'),js.indexOf('function memberGalleryFilters'));
 assert.match(fn,/action:'member_preview',mid:w.mid,original:true,offset/);assert.match(fn,/x.nextOffset!==/);assert.match(fn,/URL.createObjectURL/);assert.match(fn,/URL.revokeObjectURL/);assert.doesNotMatch(fn,/member_studio_start|member_payment_/);
 assert.ok(js.includes("Получить в чате"));assert.ok(js.includes("action:'member_work',mid:w.mid"));
});


test('private fullscreen gallery uses current filtered items and invalidates stale requests',()=>{
 const js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8'),html=readFileSync(new URL('./admin-web/index.html',import.meta.url),'utf8'),css=readFileSync(new URL('./admin-web/admin.css',import.meta.url),'utf8');
 assert.ok(html.includes('<dialog id="gallery-viewer"'));assert.ok(html.includes('aria-labelledby="gallery-viewer-title"'));
 assert.ok(js.includes('openGalleryViewer(items,w.mid,seq)'));assert.ok(js.includes('galleryViewer={items:items.slice(),index,seq}'));
 assert.ok(js.includes('index<0||index>=galleryViewer.items.length'));assert.ok(js.includes('galleryViewerSeq===token&&seq===memberGallerySeq'));
 assert.ok(js.includes("loadPrivatePreview({action:'member_preview',mid:w.mid},image,current)"));assert.ok(js.includes('downloadGalleryOriginal(w,download,seq,status,current)'));
 assert.ok(js.includes('closeGalleryViewer();memberGallerySeq++'));assert.ok(js.includes("dialog.addEventListener('close'"));
 assert.ok(css.includes('#gallery-viewer-image img'));assert.ok(css.includes('object-fit:contain'));
});


test('comparison reads only owned archived originals or exact previous versions and pairs new uploads by job ID',()=>{
 const data=readFileSync(new URL('./tgcloud/lib/nativeAdminData.js',import.meta.url),'utf8'),js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8'),worker=readFileSync(new URL('./tgcloud/lib/generation.js',import.meta.url),'utf8');
 const route=data.slice(data.indexOf('export async function readMemberPreview'),data.indexOf('async function smallImage'));
 assert.ok(route.includes('input.compare===true'));assert.ok(route.includes('work.parentMid'));assert.ok(route.includes("archivedPreview(id,work,'original')"));assert.doesNotMatch(route,/input\.fileId|input\.parentMid/);
 assert.ok(data.includes("kind=:kind"));assert.ok(data.includes("consent.epoch!==row.epoch"));assert.ok(data.includes("queueArchive(id,mid,'original',s.mime,s.fileId)"));
 assert.ok(worker.includes("queueArchive(id,children[i],'original',item.mime,item.fileId)"));
 assert.ok(js.includes("compare:true"));assert.ok(js.includes('galleryCompareSeq'));assert.ok(js.includes('ctx.clip()'));assert.ok(js.includes("$('gallery-compare-range').oninput=drawGalleryCompare"));
});


import {memberComparisonFile} from './tgcloud/lib/nativeAdminModel.js';
test('comparison keeps a private source reference with each delivered history item and supports old recipes',()=>{
 const raw=completeAccount(null,'new_work',{fileId:'result-png',sourceFileId:'source-jpeg',style:'magic',at:10});
 const work=memberWork(raw,'new_work');
 assert.equal(memberComparisonFile(work,null),'source-jpeg');
 assert.equal(memberComparisonFile(work,{fileId:'older-recipe'}),'source-jpeg');
 assert.equal(memberComparisonFile({fileId:'result-png'},{fileId:'legacy-source'}),'legacy-source');
 assert.equal(memberComparisonFile({fileId:'result-png'},{fileId:'result-png'}),null);
 assert.equal(memberComparisonFile({fileId:'result-png',sourceFileId:'x'.repeat(1025)},null),null);
 assert.equal(memberComparisonFile(null,{fileId:'foreign'}),null);
 assert.doesNotMatch(JSON.stringify(memberHistory(raw)),/source-jpeg|sourceFileId/);
 const data=readFileSync(new URL('./tgcloud/lib/nativeAdminData.js',import.meta.url),'utf8');
 const route=data.slice(data.indexOf('export async function readMemberPreview'),data.indexOf('async function smallImage'));
 assert.ok(route.includes("kv.get('recipe:'+id+':'+work.mid"));assert.ok(route.includes("readOwnedPreview(id,{fileId:file},'compare-source',id,offset)"));
 assert.doesNotMatch(route,/input\.fileId/);assert.ok(data.includes("category!=='compare-source'"));
});


import {stickerSettings,stickerPrompt} from './tgcloud/lib/photoFlow.js';
import {makePayload as stickerPayload} from './tgcloud/lib/backgroundTransport.js';
test('sticker mode validates controls and isolates square transparent PNG from portraits',()=>{
 const s=stickerSettings({look:'comic',outline:'white',phrase:'Привет!'});
 assert.match(stickerPrompt(s,[]),/Привет!/);assert.match(stickerPrompt(s,[]),/white die-cut/);
 assert.throws(()=>stickerSettings({...s,look:'unknown'}));assert.throws(()=>stickerSettings({...s,phrase:'x'.repeat(81)}));
 const common={imageModel:'gpt-image-test',prompt:'test',mime:'image/png',base64:'AQID'};
 assert.equal(stickerPayload({...common,size:'1024x1024',background:'transparent'}).tools[0].background,'transparent');
 assert.equal(stickerPayload({...common,size:'1008x1792'}).tools[0].background,undefined);
 const a=completeAccount(null,'sticker_1',{fileId:'result',kind:'sticker',style:'custom',at:10});
 assert.equal(memberHistory(a)[0].kind,'sticker');
 const worker=readFileSync(new URL('./tgcloud/lib/generation.js',import.meta.url),'utf8');
 assert.ok(worker.includes("mode:'sticker',sticker:item.sticker||s.sticker"));
});


test('static sticker export uses verified PNG bytes, alpha and Telegram dimensions and limits',()=>{
 const js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8');
 const rect=js.slice(js.indexOf('function stickerExportRect('),js.indexOf('async function encodeStickerExport('));
 const fit=Function(rect+';return stickerExportRect;')();
 assert.deepEqual(fit(1024,1024),{w:512,h:512,x:0,y:0});
 assert.deepEqual(fit(1000,500),{w:512,h:256,x:0,y:128});
 assert.deepEqual(fit(500,1000),{w:256,h:512,x:128,y:0});
 assert.throws(()=>fit(0,1024));assert.throws(()=>fit(10000,10000));
 assert.ok(js.includes('STICKER_EXPORT_LIMIT=512*1024'));assert.ok(js.includes('blob.size<=STICKER_EXPORT_LIMIT'));
 assert.ok(js.includes('blob.type!==mime'));assert.ok(js.includes("canvas.getContext('2d',{alpha:true})"));
 assert.doesNotMatch(js,/throw Error\('STICKER_OPAQUE'\)/);
 assert.ok(js.includes('blob=await encodeStickerExport(blob,format)'));
 assert.ok(js.includes("format!==null&&(w.kind!=='sticker'"));
});


import {deflateSync} from 'node:zlib';
import {stickerPngTransparency} from './tgcloud/lib/generationDiagnostics.js';
test('sticker alpha gate checks decoded pixels and transparent margins, not just color type',()=>{
 const chunk=(type,data)=>{const head=Buffer.alloc(8);head.writeUInt32BE(data.length);head.write(type,4);let crc=0xffffffff;for(const v of Buffer.concat([head.subarray(4),data])){crc^=v;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}const tail=Buffer.alloc(4);tail.writeUInt32BE((crc^0xffffffff)>>>0);return Buffer.concat([head,data,tail]);};
 const png=(type,alpha,level=6,filter=0)=>{const n=32,bpp=type===6?4:3,header=Buffer.alloc(13);header.writeUInt32BE(n,0);header.writeUInt32BE(n,4);header[8]=8;header[9]=type;
  const raw=Buffer.alloc(n*(n*bpp+1));for(let y=0;y<n;y++){let last=Buffer.alloc(bpp);const offset=y*(n*bpp+1);raw[offset]=filter;for(let x=0;x<n;x++){const p=[255,100,50,alpha(x,y)];for(let k=0;k<bpp;k++){raw[offset+1+x*bpp+k]=(p[k]-(filter===1?last[k]:0))&255;last[k]=p[k];}}}
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(raw,{level})),chunk('IEND',Buffer.alloc(0))]);};
 const margin=(x,y)=>x>3&&x<28&&y>3&&y<28?255:0;
 for(const level of [0,1,6,9])for(const filter of [0,1])assert.equal(stickerPngTransparency(png(6,margin,level,filter)),'');
 assert.equal(stickerPngTransparency(png(6,()=>255)),'STICKER_BACKGROUND_NOT_TRANSPARENT');
 assert.equal(stickerPngTransparency(png(6,()=>0)),'STICKER_BACKGROUND_NOT_TRANSPARENT');
 assert.equal(stickerPngTransparency(png(2,()=>255)),'STICKER_BACKGROUND_NOT_TRANSPARENT');
 assert.equal(stickerPngTransparency(png(6,(x,y)=>x===15&&y===15?0:255)),'STICKER_BACKGROUND_NOT_TRANSPARENT');
 assert.equal(stickerPngTransparency(Buffer.from('not PNG')),'STICKER_PNG_UNVERIFIED');
});
test('custom sticker styles preserve mandatory alpha and cannot be empty',()=>{
 const input={look:'custom',outline:'white',phrase:'Привет!',customStylePrompt:'Аниме'};
 assert.equal(stickerSettings(input).transparentRequired,true);
 assert.match(stickerPrompt(input,[]),/Аниме/);assert.match(stickerPrompt(input,[]),/NON-NEGOTIABLE OUTPUT/);
 assert.throws(()=>stickerSettings({...input,customStylePrompt:''}));
 const code=readFileSync(new URL('./tgcloud/lib/generation.js',import.meta.url),'utf8');
 assert.doesNotMatch(code,/stickerPngTransparency|repairStickerBackground/);
 assert.ok(code.includes("if(recipe?.mode!=='sticker'&&recipe?.mode!=='logo')try{const sent=await api.sendPhoto"));
});


import {stickerPackName,stickerPackTitle,stickerPackRows} from './tgcloud/lib/nativeAdminModel.js';
test('sticker pack names and titles are bounded and server-owned',()=>{
 const session='a'.repeat(32),name=stickerPackName(session,'Neuromagic_by13th_bot');
 assert.match(name,/^nm[a-f0-9]+_by_neuromagic_by13th_bot$/);assert.ok(name.length<=64);
 assert.ok(stickerPackName(session,'a'.repeat(32)).length<=64);
 assert.throws(()=>stickerPackName('../bad','bot123'));assert.throws(()=>stickerPackTitle(' '));assert.throws(()=>stickerPackTitle('x'.repeat(65)));
 assert.equal(stickerPackTitle('  Реакции  '),'Реакции');assert.equal(stickerPackRows([{name,title:'test',status:'ready'},{name:'https://evil',title:'bad',status:'ready'}]).length,1);
 const data=readFileSync(new URL('./tgcloud/lib/nativeAdminData.js',import.meta.url),'utf8'),code=data.slice(data.indexOf('export async function memberStickerPack'));
 assert.ok(code.includes('const {id}=await requireMember(ctx)'));assert.ok(code.includes("work?.kind!=='sticker'"));
 assert.doesNotMatch(code,/stickerPngTransparency/);assert.ok(code.includes("memberPreviewMime(bytes,STICKER_PACK_BYTES)!=='image/png'"));assert.ok(code.includes('api.uploadStickerFile'));assert.ok(code.includes('api.createNewStickerSet'));assert.ok(code.includes('api.addStickerToSet'));
 assert.ok(code.indexOf('await kv.set(packOpKey(id,draft.session),pending')<code.indexOf('await api.createNewStickerSet'));
 assert.doesNotMatch(code,/reserveGeneration|submitBackground|debitPaid/);
});


import {repairStickerBackground} from './tgcloud/lib/generationDiagnostics.js';
test('flat exterior is repaired without erasing enclosed white details, unsuitable images fail closed',()=>{
 const chunk=(type,data)=>{const head=Buffer.alloc(8);head.writeUInt32BE(data.length);head.write(type,4);let crc=0xffffffff;for(const v of Buffer.concat([head.subarray(4),data])){crc^=v;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}const tail=Buffer.alloc(4);tail.writeUInt32BE((crc^0xffffffff)>>>0);return Buffer.concat([head,data,tail]);};
 const png=(background,art=true)=>{const n=64,header=Buffer.alloc(13);header.writeUInt32BE(n,0);header.writeUInt32BE(n,4);header[8]=8;header[9]=2;const raw=Buffer.alloc(n*(n*3+1));for(let y=0;y<n;y++)for(let x=0;x<n;x++){const inside=x>10&&x<53&&y>10&&y<53,detail=x>24&&x<39&&y>24&&y<39;const p=art&&inside?(detail?[255,255,255]:[90,35,55]):background;raw.set(p,y*(n*3+1)+1+x*3);}return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);};
 for(const bg of [[255,255,255],[0,255,0],[255,0,255]]){
  const before=png(bg),after=repairStickerBackground(before,'white');assert.ok(after);assert.equal(stickerPngTransparency(after),'');
  const decoded=stickerPngTransparency(after,true);const pixel=(x,y)=>Array.from(decoded.rgba.subarray((y*64+x)*4,(y*64+x)*4+4));
  assert.deepEqual(pixel(0,0),[0,0,0,0]);assert.deepEqual(pixel(32,32),[255,255,255,255]);assert.deepEqual(pixel(20,20),[90,35,55,255]);
 }
 assert.equal(repairStickerBackground(png([255,255,255],false),'white'),null);
 assert.equal(repairStickerBackground(png([120,120,120]),'white'),null);
});


import {stickerApiResult,stickerSetCount,stickerSetContains} from './tgcloud/lib/nativeAdminModel.js';
test('pack selection accumulates distinct works and publishes sequentially into the same set',()=>{
 const js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8');
 const fn=js.slice(js.indexOf('function mergePackWorks('),js.indexOf('function packLink('));
 const merge=Function('const PACK_SELECTION_LIMIT=10;'+fn+';return mergePackWorks;')();
 const a={mid:'a'},b={mid:'b'};assert.deepEqual(merge(merge([],a),b),[a,b]);assert.deepEqual(merge([a,b],a),[a,b]);
 const ten=Array.from({length:10},(_,i)=>({mid:String(i)}));assert.equal(merge(ten,a),ten);
 assert.ok(js.includes('for(const [index,work] of selected.entries())'));assert.ok(js.includes('name=x.name;packTargetName=name'));
 assert.ok(js.includes('packWorks=packWorks.filter(v=>v.mid!==work.mid)'));
 const set={name:'test',stickers:[{file_unique_id:'u1'},{file_id:'f2'}]};
 assert.equal(stickerApiResult({result:true}),true);assert.equal(stickerSetCount({result:set},'test'),2);assert.throws(()=>stickerSetCount(set,'wrong'));
 assert.equal(stickerSetContains(set,{file_unique_id:'u1'}),true);assert.equal(stickerSetContains(set,{file_id:'f2'}),true);assert.equal(stickerSetContains(set,{file_id:'other'}),false);
 const data=readFileSync(new URL('./tgcloud/lib/nativeAdminData.js',import.meta.url),'utf8');assert.ok(data.includes('stickerAddition(prior,after,uploaded)'));assert.ok(data.includes('stickerApiResult(ok)!==true'));
});


test('sticker originals are delivered unchanged; alpha heuristics never block export or pack publication',()=>{
 const gen=readFileSync(new URL('./tgcloud/lib/generation.js',import.meta.url),'utf8'),js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8'),data=readFileSync(new URL('./tgcloud/lib/nativeAdminData.js',import.meta.url),'utf8');
 assert.doesNotMatch(gen,/stickerPngTransparency|repairStickerBackground/);assert.doesNotMatch(data,/stickerPngTransparency/);assert.doesNotMatch(js,/STICKER_OPAQUE/);
 assert.ok(js.includes("input.original===true?canvas.toDataURL('image/png')"));assert.ok(gen.includes("if(recipe?.mode!=='sticker'&&recipe?.mode!=='logo')try{const sent=await api.sendPhoto"));
 assert.ok(data.includes('getUint32(16)!==512'));assert.ok(data.includes('input.bytes>STICKER_PACK_BYTES'));
});


test('pack deletion is explicit, scoped and only removes registry after Telegram confirmation; thumbnails use authenticated snapshots',()=>{
 const data=readFileSync(new URL('./tgcloud/lib/nativeAdminData.js',import.meta.url),'utf8'),js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8'),html=readFileSync(new URL('./admin-web/index.html',import.meta.url),'utf8');
 const del=data.slice(data.indexOf("if(action==='member_pack_delete')"),data.indexOf("if(action==='member_pack_check')"));
 assert.ok(del.includes('packs.find(v=>v.name===input.name)'));assert.ok(del.includes('input.confirmed!==true'));
 assert.ok(del.indexOf('await api.deleteStickerSet')<del.indexOf('packs=packs.filter'));assert.ok(del.includes('deleted!==true'));assert.doesNotMatch(del,/account:v1|queueArchive/);
 const view=data.slice(data.indexOf("if(action==='member_pack_contents'||"),data.indexOf('return packLocked',data.indexOf("if(action==='member_pack_contents'||")));
 assert.ok(view.includes('packKey(id)'));assert.ok(view.includes('packViewKey(id,input.session)'));assert.ok(view.includes('view?.name===own.name'));assert.doesNotMatch(view,/input\.fileId/);
 assert.ok(view.includes('items.map(v=>({index:v.index,emoji:v.emoji,static:v.static,preview:!!v.thumbId}))'));
 assert.ok(js.includes("packThumb({action:'member_preview',mid:work.mid,original:true}"));assert.ok(js.includes("action:'member_pack_preview',name:p.name,session,index:item.index"));
 assert.ok(js.includes("action:'member_pack_delete',name:p.name,confirmed:true"));assert.ok(html.includes('id="sticker-pack-grid"'));
});


import {stickerAddition,stickerSetIds,stickerPackPublic} from './tgcloud/lib/nativeAdminModel.js';
test('pack counts use live Telegram data and confirm the actual added sticker identity',()=>{
 const set=(...ids)=>({name:'test',title:'Test',stickers:ids.map(file_unique_id=>({file_unique_id}))});
 const old=set('a','b','c','d'),six=set('a','b','c','d','e','f');
 assert.equal(stickerPackPublic({name:'test',title:'Test',status:'ready',count:6},old).count,4);
 assert.equal(stickerPackPublic({name:'test',title:'Test',status:'ready',count:6},null).count,null);
 assert.deepEqual(stickerAddition(old,set('a','b','c','d','e'),{file_unique_id:'upload'}),{id:'u:e',duplicate:false});
 assert.equal(stickerAddition(old,six,{file_unique_id:'upload'}),null);
 assert.equal(stickerAddition(old,set('a','b','c','z','e'),{file_unique_id:'upload'}),null);
 assert.deepEqual(stickerAddition(old,old,{file_unique_id:'d'}),{id:'u:d',duplicate:true});
 assert.equal(stickerAddition(old,old,{file_unique_id:'upload'}),null);
 assert.deepEqual(stickerSetIds(old),['u:a','u:b','u:c','u:d']);
 assert.deepEqual(stickerPackPublic({name:'test',title:'Test',status:'ready',members:[{mid:'work1',id:'u:a'},{mid:'work2',id:'u:f'}]},old).missing,['work2']);
});


import {stickerPackErrorKind,stickerPackErrorText} from './tgcloud/lib/nativeAdminModel.js';
test('stale pack deletion distinguishes explicit absence from permission, rate limits and transport failures',()=>{
 for(const description of ['Bad Request: STICKERSET_INVALID','Bad Request: sticker set not found','sticker set is invalid'])assert.equal(stickerPackErrorKind({code:400,description}),'PACK_NOT_FOUND');
 assert.equal(stickerPackErrorKind({code:400,description:'Bad Request: invalid request'}),'PACK_TELEGRAM_400');
 assert.equal(stickerPackErrorKind({code:400,description:'sticker set was not created by the bot'}),'PACK_PERMISSION');
 assert.equal(stickerPackErrorKind({code:403,description:'Forbidden'}),'PACK_PERMISSION');
 assert.equal(stickerPackErrorKind({code:429,description:'Too Many Requests'}),'PACK_RATE_LIMIT');
 assert.equal(stickerPackErrorKind({code:500,description:'STICKERSET_INVALID'}),'PACK_UNKNOWN');
 assert.equal(stickerPackErrorKind(Error('STICKERSET_INVALID')),'PACK_UNKNOWN');
 assert.match(stickerPackErrorText('PACK_PERMISSION'),/только созданные им наборы/);
 const data=readFileSync(new URL('./tgcloud/lib/nativeAdminData.js',import.meta.url),'utf8'),del=data.slice(data.indexOf("if(action==='member_pack_delete')"),data.indexOf("if(action==='member_pack_check')"));
 assert.ok(del.includes('input.confirmed!==true'));assert.ok(del.includes('await api.getStickerSet({name:p.name})'));
 assert.ok(del.includes("stickerPackErrorKind(check)==='PACK_NOT_FOUND'"));assert.ok(del.indexOf('if(!alreadyAbsent)throw')<del.indexOf('packs=packs.filter'));
});


import {logoSettings,logoPrompt} from './tgcloud/lib/photoFlow.js';
test('logo studio supports text-only generation and isolated logo history',()=>{
 const settings={name:'Мой бренд',look:'minimal',layout:'combined',background:'transparent',palette:'Gold',tagline:'Привет'};
 assert.match(logoPrompt(settings,[]),/Мой бренд/);assert.match(logoPrompt(settings,[],true),/attached reference/);
 assert.throws(()=>logoSettings({...settings,name:''}));assert.throws(()=>logoSettings({...settings,look:'custom'}));
 const payload=stickerPayload({imageModel:'gpt-image-test',size:'1024x1024',prompt:logoPrompt(settings,[]),background:'transparent',textOnly:true});
 assert.equal(payload.tools[0].action,'generate');assert.equal(payload.input[0].content.length,1);assert.equal(payload.tools[0].background,'transparent');
 const account=completeAccount(null,'logo_1',{fileId:'result',kind:'logo',brand:'Мой бренд',style:'custom',at:10});
 assert.equal(memberHistory(account)[0].kind,'logo');assert.equal(memberHistory(account)[0].brand,'Мой бренд');
 const data=readFileSync(new URL('./tgcloud/lib/nativeAdminData.js',import.meta.url),'utf8'),worker=readFileSync(new URL('./tgcloud/tasks/generate.js',import.meta.url),'utf8');
 assert.ok(data.includes("draft.sources[0].kind==='text'?{textOnly:true}"));assert.ok(worker.includes("['logo','sticker'].includes(s.mode)&&s.textOnly===true&&!s.fileId"));
});


test('stickers support text-only illustration and typography without image input',()=>{
 const base={look:'comic',outline:'white',phrase:''};
 assert.match(stickerPrompt(base,['Кот в космосе'],false),/without assuming any supplied photograph/);
 assert.match(stickerPrompt(base,[],true),/Use the supplied image/);
 assert.throws(()=>stickerPrompt(base,[],false));
 const typ={...base,composition:'text',phrase:'Мут на сутки'};
 assert.match(stickerPrompt(typ,[],false),/Typography-only sticker/);
 assert.match(stickerPrompt(typ,[],false),/Мут на сутки/);
 assert.throws(()=>stickerSettings({...typ,phrase:''}));
 assert.throws(()=>stickerSettings({...typ,composition:'unknown'}));
 const payload=stickerPayload({imageModel:'gpt-image-test',size:'1024x1024',prompt:stickerPrompt(typ,[],false),background:'transparent',textOnly:true});
 assert.equal(payload.tools[0].action,'generate');assert.equal(payload.input[0].content.length,1);assert.equal(payload.tools[0].background,'transparent');
 const data=readFileSync(new URL('./tgcloud/lib/nativeAdminData.js',import.meta.url),'utf8'),js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8');
 assert.ok(data.includes("['logo','sticker'].includes(input.mode)"));assert.ok(data.includes("settings.sticker.composition==='text'&&sources[0].kind!=='text'"));
 assert.ok(js.includes('const count=studioResultCount()'));assert.ok(js.includes('expectedCount=studioResultCount()'));
});




import {MEMBER_ANIMATION_LIMIT} from './tgcloud/lib/nativeAdminModel.js';
test('GIF previews allow the delivered animation size and keep animated bytes intact',()=>{
 const first=new Uint8Array(MEMBER_PREVIEW_CHUNK);first.set(Buffer.from('GIF89a'));
 const total=MEMBER_ORIGINAL_LIMIT+MEMBER_PREVIEW_CHUNK;
 assert.equal(previewChunk(first,0,total),null);
 assert.equal(previewChunk(first,0,total,null,true).mime,'image/gif');
 assert.equal(previewChunk(first,0,MEMBER_ANIMATION_LIMIT+1,null,true),null);
 const offset=Math.ceil(MEMBER_ORIGINAL_LIMIT/MEMBER_PREVIEW_CHUNK)*MEMBER_PREVIEW_CHUNK;
 assert.equal(validPreviewOffset(offset),false);assert.equal(validPreviewOffset(offset,true),true);
 assert.equal(previewChunk(new Uint8Array(MEMBER_PREVIEW_CHUNK),offset,offset+MEMBER_PREVIEW_CHUNK,null,true).nextOffset,null);
 const js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8'),loader=js.slice(js.indexOf('function loadPrivatePreview'),js.indexOf('function pumpMemberPreviews'));
 assert.ok(loader.includes('reader.readAsDataURL(blob)'));
 assert.ok(loader.includes("mime!=='image/gif'"));assert.doesNotMatch(loader,/revokeObjectURL/);
 assert.ok(loader.includes('input.animation===true?PREVIEW_ANIMATION_BYTES:PREVIEW_MAX_BYTES'));
 const data=readFileSync(new URL('./tgcloud/lib/nativeAdminData.js',import.meta.url),'utf8');
 assert.ok(data.includes("validPreviewOffset(offset,category==='animation')"));
 assert.ok(data.includes("allowGif?MEMBER_ANIMATION_LIMIT:MEMBER_ORIGINAL_LIMIT"));
});



test('animation creation and video export are disabled while existing GIF history remains readable',()=>{
 const js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8'),html=readFileSync(new URL('./admin-web/index.html',import.meta.url),'utf8');
 assert.doesNotMatch(js,/openStickerAnimationBrief|encodeVideoSticker|startStickerAnimation|Оживить/);assert.doesNotMatch(html,/animation-brief-dialog|animation-export-webm/);
 const worker=readFileSync(new URL('./tgcloud/tasks/generate.js',import.meta.url),'utf8'),data=readFileSync(new URL('./tgcloud/lib/nativeAdminData.js',import.meta.url),'utf8');
 assert.ok(worker.includes("if(s.mode==='sticker_animation')return preflightFail('ANIMATION_DISABLED')"));assert.doesNotMatch(worker,/animationSeconds|stickerAnimationPrompt/);
 assert.ok(data.includes("if(draft.settings.mode==='sticker_animation')throw studioError"));assert.ok(data.includes("sticker_format:'static'"));assert.doesNotMatch(data,/videoStickerContainer|stickerAnimationSettings/);
 const a=completeAccount(null,'sticker_a',{fileId:'original',kind:'sticker',style:'custom',at:10});
 const done=completeAccount(a,'animated_a',{fileId:'gif',sourceFileId:'original',kind:'sticker_animation',style:'custom',at:11});
 assert.equal(done.history[0].rootMid,'animated_a');assert.equal(memberHistory(done)[0].kind,'sticker_animation');
});


import {stickerPhraseBatch} from './tgcloud/lib/photoFlow.js';
test('phrase batches independently validate 2–5 stickers and dispatch text-only children',()=>{
 const base={look:'comic',outline:'white',composition:'text',phrase:''};
 const list=stickerPhraseBatch(base,[' Мут на сутки ','Мяу мяу','Го в Зеро?!']);
 assert.deepEqual(list.map(s=>s.phrase),['Мут на сутки','Мяу мяу','Го в Зеро?!']);
 assert.ok(list.every(s=>s.look==='comic'&&s.outline==='white'&&s.transparentRequired));
 for(const bad of [[],['one'],['one',' one '],['one',''],['one','x'.repeat(81)],Array.from({length:6},(_,i)=>String(i))])assert.throws(()=>stickerPhraseBatch(base,bad));
 assert.match(stickerPrompt(list[1],[],false),/Мяу мяу/);assert.doesNotMatch(stickerPrompt(list[1],[],false),/Мут на сутки/);
 const gen=readFileSync(new URL('./tgcloud/lib/generation.js',import.meta.url),'utf8'),data=readFileSync(new URL('./tgcloud/lib/nativeAdminData.js',import.meta.url),'utf8'),js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8');
 assert.ok(gen.includes("stickerPhraseBatch(s.sticker,s.stickerPhrases).map(sticker=>({textOnly:true,sticker}))"));
 assert.ok(gen.includes("item.textOnly?{textOnly:true}"));assert.ok(gen.includes("sticker:item.sticker||s.sticker"));
 assert.ok(data.includes("if(phraseBatch)s.stickerPhrases=draft.sources.map(v=>v.phrase)"));assert.ok(data.includes('settings,count,definitions'));
 assert.ok(js.includes("studioPhraseBatch()?studioPhraseLines().length"));assert.ok(js.includes("stickerPhrases:phrases"));
 const done=completeAccount(null,'text_a',{fileId:'result',kind:'sticker',phrase:'Мяу мяу',style:'custom',at:10});
 assert.equal(memberHistory(done)[0].phrase,'Мяу мяу');
});


import {stickerPhotoBatch} from './tgcloud/lib/photoFlow.js';
test('photo sticker batches keep each photo paired with its own phrase',()=>{
 const base={look:'comic',outline:'white',composition:'illustration',phrase:''};
 const photos=Array.from({length:5},(_,i)=>({mid:String(i+1),fileId:'file-'+i,mime:'image/jpeg'}));
 const phrases=['Один','Два','Три','Четыре','Пять'];
 const items=stickerPhotoBatch(base,photos,phrases);
 assert.deepEqual(items.map(v=>[v.fileId,v.sticker.phrase]),photos.map((v,i)=>[v.fileId,phrases[i]]));
 assert.match(stickerPrompt(items[3].sticker,[],true),/Четыре/);assert.doesNotMatch(stickerPrompt(items[3].sticker,[],true),/Один/);
 for(const invalid of [phrases.slice(1),[...phrases.slice(0,4),''],[...phrases.slice(0,4),'Один']])assert.throws(()=>stickerPhotoBatch(base,photos,invalid));
 assert.throws(()=>stickerPhotoBatch({...base,composition:'text'},photos,phrases));
 const gen=readFileSync(new URL('./tgcloud/lib/generation.js',import.meta.url),'utf8'),data=readFileSync(new URL('./tgcloud/lib/nativeAdminData.js',import.meta.url),'utf8'),js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8');
 assert.ok(gen.includes('stickerPhotoBatch(s.sticker,s.batchItems,s.stickerPhotoPhrases)'));assert.ok(gen.includes('sticker:item.sticker||s.sticker'));
 assert.ok(data.includes('if(paired)s.stickerPhotoPhrases=draft.sources.map(v=>v.phrase)'));assert.ok(js.includes('studioPhotoPhraseMap.delete(file)'));assert.ok(js.includes('stickerPhotoPhrases:photoPhrases'));
});


import {logoConceptBatch} from './tgcloud/lib/photoFlow.js';
test('logo concept batch preserves brand constraints with independent design directions',()=>{
 const base={name:'Мой бренд',look:'minimal',layout:'combined',background:'transparent',palette:'Gold',tagline:'Привет'};
 const rows=logoConceptBatch(base,5);assert.deepEqual(rows.map(v=>v.concept),[1,2,3,4,5]);
 assert.ok(rows.every(v=>v.name===base.name&&v.palette===base.palette&&v.background===base.background&&v.layout===base.layout));
 const prompts=rows.map(v=>logoPrompt(v,[],false));assert.equal(new Set(prompts).size,5);assert.match(prompts[4],/Concept direction 5/);assert.doesNotMatch(prompts[4],/Concept direction 1:/);
 for(const n of [0,1,6,2.5,'3'])assert.throws(()=>logoConceptBatch(base,n));
 assert.throws(()=>logoSettings({...base,concept:6}));
 const gen=readFileSync(new URL('./tgcloud/lib/generation.js',import.meta.url),'utf8'),data=readFileSync(new URL('./tgcloud/lib/nativeAdminData.js',import.meta.url),'utf8'),js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8');
 assert.ok(gen.includes('logoConceptBatch(s.logo,s.logoCount).map(logo=>({textOnly:true,logo}))'));assert.ok(gen.includes("mode:'logo',logo:item.logo"));assert.ok(data.includes('else if(logoBatch)s.logoCount=draft.sources.length'));assert.ok(js.includes('logoCount:count'));
});


test('scoped logo editing preserves source and rejects text-only or concept batches',()=>{
 const raw={editScope:'colors',background:'preserve',name:'Мой бренд'};
 const settings=logoSettings(raw);assert.equal(settings.name,'Мой бренд');
 const prompt=logoPrompt(settings,['Замени красный на золотой'],true);assert.match(prompt,/Precisely edit the attached existing logo/);assert.match(prompt,/Change only the requested colors/);assert.match(prompt,/Замени красный на золотой/);assert.doesNotMatch(prompt,/Design from scratch|Concept direction/);
 assert.throws(()=>logoPrompt(settings,['Правка'],false));assert.throws(()=>logoPrompt(settings,[],true));assert.throws(()=>logoConceptBatch(settings,3));
 assert.throws(()=>logoSettings({...raw,editScope:'unknown'}));assert.throws(()=>logoSettings({...raw,background:'transparent'}));assert.throws(()=>logoSettings({...raw,newName:'Новое'}));
 assert.match(logoPrompt({editScope:'text',newName:'НОВОЕ'},['Новая надпись'],true),/НОВОЕ/);assert.match(logoPrompt({editScope:'background',background:'transparent'},['Убери фон'],true),/true transparent PNG/);
 const data=readFileSync(new URL('./tgcloud/lib/nativeAdminData.js',import.meta.url),'utf8'),js=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8');assert.ok(data.includes("settings.logo.editScope&&(sources.length!==1"));assert.ok(data.includes("settings.logo.newName||work.brand"));assert.ok(js.includes("studio-logo-action').value='edit'"));
});

test('sticker wishes control visual composition and caption placement without changing exact phrase',()=>{
 const typ={look:'comic',outline:'white',composition:'text',phrase:'Мут на сутки'};
 const wish='Сделай руку, которая держит текст, буквы объёмные';
 const prompt=stickerPrompt(typ,[wish,'Пальцы обхватывают надпись'],false);
 assert.match(prompt,/Typography-first sticker/);
 assert.match(prompt,/hands, characters, props, objects/);
 assert.doesNotMatch(prompt,/no people, faces, characters, objects/);
 assert.match(prompt,/USER WISHES FOR THE RESULT — REQUIRED VISUAL DIRECTIONS/);
 assert.ok(prompt.includes(wish));
 assert.ok(prompt.includes('Пальцы обхватывают надпись'));
 assert.ok(prompt.includes(JSON.stringify(typ.phrase)));
 assert.match(prompt,/Do not print the instruction text/);
 assert.match(prompt,/NON-NEGOTIABLE OUTPUT/);
 assert.match(stickerPrompt(typ,[],false),/Typography-only sticker/);
 const plain={...typ,composition:'illustration',phrase:''};
 const fromBrief=stickerPrompt(plain,['Рука держит надпись «Привет»'],false);
 assert.match(fromBrief,/if the user explicitly requests visible wording, render that wording exactly/);
 assert.ok(fromBrief.includes('Рука держит надпись «Привет»'));
 assert.match(stickerPrompt(plain,[],true),/No text or watermark/);
 const photo=stickerPrompt({...typ,composition:'illustration'},[wish],true);
 assert.match(photo,/Preserve recognizable individual facial features/);
 assert.ok(photo.includes(wish));
 const batch=stickerPhraseBatch(typ,['Первая','Вторая']);
 assert.ok(batch.every(item=>stickerPrompt(item,[wish],false).includes(wish)));
 const payload=stickerPayload({imageModel:'gpt-image-test',size:'1024x1024',prompt,background:'transparent',textOnly:true});
 assert.equal(payload.input[0].content[0].text,prompt);
});
