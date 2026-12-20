import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serverless } from './test-support/serverless.mjs';

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64');
const logo={name:'Мастерская',look:'minimal',layout:'combined',background:'transparent'};

test('owned drafts are restored with no dispatch, and a five-item batch retries only confirmed failure',async t=>{
 const app=await serverless();
 t.after(app.close);
 const {call,kv,account,jobs}=app;
 await kv.set('private:config',{openaiKey:'fixture',allowedIds:[31,32],adminIds:[]});
 await kv.set('economy:policy:v1',{creditMode:true});
 await account.recordDelivered(31,'earlier',{document:{file_id:'my-photo'}},'magic',{mode:'ready'});
 const draft={mode:'editor',fields:{'studio-prompt':'Заменить фон',photo:'data:image/png;base64,private'},extra:['Без надписей'],mid:'earlier',localCount:1};
 await call(31,{action:'member_studio_draft_save',draft});
 const restored=await call(31,{action:'member_studio_draft_get'});
 assert.equal(restored.work.mid,'earlier');
 assert.deepEqual(restored.draft.fields,{'studio-prompt':'Заменить фон'});
 assert.equal((await call(32,{action:'member_studio_draft_get'})).draft,null);
 await assert.rejects(call(32,{action:'member_studio_draft_save',draft}));
 assert.equal(jobs.length,0);
 assert.equal((await account.account(31)).testCredits,0);
 await call(31,{action:'member_studio_draft_delete'});
 assert.equal((await call(31,{action:'member_studio_draft_get'})).draft,null);

 const session='a'.repeat(32);
 const prepared=await call(31,{action:'member_studio_prepare',session,mode:'logo',sources:[],logo,logoCount:5});
 assert.equal(prepared.quote.count,5);
 assert.equal(prepared.quote.total,5);
 const input={action:'member_studio_start',session,confirmed:true};
 const first=await call(31,input);
 const replay=await call(31,input);
 assert.equal(first.mid,replay.mid);
 let children=jobs.filter(j=>j.name==='generate').map(j=>j.input);
 assert.equal(children.length,5);
 assert.equal((await account.account(31)).testCredits,0);
 const {deliverBatchPng,fail}=await import('./tgcloud/lib/generation.js');
 for(const child of children){
  if(child===children[2]){
   await account.releaseGeneration(31,child.messageId);
   await fail(31,child.messageId,'INVALID_INPUT');
  }else await deliverBatchPng(31,child.messageId,png,child.style,child);
 }
 const state=await call(31,{action:'member_studio_status'});
 assert.equal(state.batch.success,4);
 assert.equal(state.batch.finished,5);
 const retry=state.batch.rows[2];
 assert.ok(retry.retryable);
 const retrySession='b'.repeat(32);
 const price=await call(31,{action:'member_studio_retry_prepare',mid:retry.mid,session:retrySession});
 assert.equal(price.quote.total,1);
 await assert.rejects(call(32,{action:'member_studio_retry_prepare',mid:retry.mid,session:retrySession}));
 const again=await call(31,{action:'member_studio_retry_start',confirmed:true,mid:retry.mid,session:retrySession});
 assert.ok(again.started);
 await call(31,{action:'member_studio_retry_start',confirmed:true,mid:retry.mid,session:retrySession});
 children=jobs.filter(j=>j.name==='generate').map(j=>j.input);
 assert.equal(children.length,6);
 assert.deepEqual(children[5].logo,children[2].logo);
 assert.equal((await call(31,{action:'member_studio_status',mid:first.mid})).batch.success,4);
 assert.equal((await call(31,{action:'member_gallery'})).items.length,5);
});

test('single delivery uses only a stored response ID and a confirmed receipt prevents a second send',async t=>{
 const app=await serverless();
 t.after(app.close);
 const {call,kv,cache,docs,jobs}=app;
 const mid='web_fixture';
 await cache.set('lastjob:31',mid);
 await cache.set('job:31:'+mid,{stage:'Ошибка',code:'PNG_DELIVERY_HTTP_502',updated:Date.now()});
 const {default:poll}=await import('./tgcloud/tasks/pollGeneration.js');
 await assert.rejects(call(31,{action:'member_studio_recover_png',mid,confirmed:true}));
 assert.equal(jobs.length,0);
 const responseId='resp_fixture';
 const recipe={mode:'logo',logo,style:'custom'};
 await kv.set('response:31:'+mid,{responseId,style:'custom',started:Date.now(),recipe});
 const requests=[];
 app.network(async (url,options)=>{
  requests.push(options.method??'GET');
  assert.ok(url.endsWith('/'+responseId));
  return {ok:true,json:async()=>({id:responseId,status:'completed',output:[{type:'image_generation_call',result:png.toString('base64')}]})};
 });
 assert.ok((await call(31,{action:'member_studio_recover_png',mid,confirmed:true})).requested);
 await poll(jobs.at(-1).input);
 await poll(jobs.at(-1).input);
 assert.deepEqual(requests,['GET']);
 assert.equal(docs.length,1);
 assert.equal((await call(31,{action:'member_gallery'})).items[0].mid,mid);
 assert.equal((await app.db.get('SELECT count(*) AS n FROM wallet_events')).n,0);
});

test('a photo shoot uses one brief, distinct shots, one project and independent deliverables',async t=>{
 const app=await serverless();
 t.after(app.close);
 const {call,account,jobs}=app;
 await account.recordDelivered(31,'source',{document:{file_id:'original-photo'}},'magic',{mode:'ready'});
 const session='c'.repeat(32);
 const input={action:'member_studio_prepare',session,mode:'shoot',sources:[{kind:'history',mid:'source'}],
  details:['Вечерний свет и тёмное пальто'],shots:['Крупный портрет','В полный рост'],projectName:'Сумерки',ratio:'4:5'};
 await assert.rejects(call(32,input));
 await assert.rejects(call(31,{...input,shots:['Один кадр','один кадр']}));
 const {quote}=await call(31,input);
 assert.equal(quote.count,2);
 assert.equal(quote.total,0);
 const started=await call(31,{action:'member_studio_start',session,confirmed:true});
 assert.equal(started.count,2);
 const {deliverBatchPng}=await import('./tgcloud/lib/generation.js');
 const children=jobs.filter(j=>j.name==='generate').map(j=>j.input);
 assert.equal(children.length,2);
 for(const [i,child] of children.entries()){
  assert.equal(child.fileId,'original-photo');
  assert.equal(child.details[1],input.details[0]);
  assert.match(child.details[2],new RegExp(input.shots[i]));
  assert.equal(child.ratio,'4:5');
  await deliverBatchPng(31,child.messageId,png,child.style,child);
 }
 const project=await call(31,{action:'member_gallery',project:'shoot_'+session});
 assert.equal(project.projects[0].name,'Сумерки');
 assert.equal(project.items.length,2);
});

test('quality status, timeout and a complaint stay scoped to the work owner',async t=>{
 const app=await serverless();
 t.after(app.close);
 const {call,account,db,jobs}=app;
 await account.recordDelivered(31,'assessed',{document:{file_id:'result'}},'magic',{mode:'ready'});
 const input={action:'member_gallery_review',mid:'assessed'};
 assert.equal((await call(31,input)).status,'absent');
 await assert.rejects(call(32,input));
 await db.run("INSERT INTO quality_auto_reviews (id,day,status,created_at,updated_at,flags,base_tokens) VALUES ('31:assessed','2026-12-18','submitted',0,0,'',-1)");
 assert.equal((await call(31,input)).status,'timeout');
 await db.run("UPDATE quality_auto_reviews SET status='passed',flags='invalid' WHERE id='31:assessed'");
 assert.equal((await call(31,input)).status,'failed');
 await db.run("UPDATE quality_auto_reviews SET status='issues',flags=:flags WHERE id='31:assessed'",{':flags':JSON.stringify({
  face:'ok',anatomy:'ok',makeup:'not_applicable',request:'ok',artifacts:'ok',legibility:'issue'
 })});
 assert.equal((await call(31,input)).criteria.find(c=>c.value==='issue').name,'читаемость надписи');
 const complaint={...input,action:'member_gallery_complaint',reason:'style',confirmed:true};
 assert.equal((await call(31,complaint)).complaint,'open');
 await call(31,complaint);
 assert.equal((await db.get('SELECT count(*) AS n FROM quality_cases')).n,1);
 assert.equal(jobs.length,0);
});

test('recommendations use an explicit published preference and remove it on opt-out',async t=>{
 const app=await serverless();
 t.after(app.close);
 const {call,kv,jobs}=app;
 assert.deepEqual((await call(31,{action:'member_preferences'})).recommendations,{enabled:false});
 await assert.rejects(call(31,{action:'member_recommendation_set',enabled:true,style:'custom'}));
 assert.deepEqual((await call(31,{action:'member_recommendation_set',enabled:true,style:'magic'})).recommendations,{enabled:true,style:'magic'});
 assert.deepEqual((await call(32,{action:'member_preferences'})).recommendations,{enabled:false});
 await call(31,{action:'member_recommendation_set',enabled:false,style:'magic'});
 assert.equal(await kv.get('member:recommend:v1:31'),undefined);
 assert.equal(jobs.length,0);
});

test('editor signs only owned references and keeps role order in a single Responses payload',async t=>{
 const app=await serverless();
 t.after(app.close);
 const {call,account,jobs}=app;
 for(const [mid,file] of [['original','png-main'],['pose','png-pose'],['dress','png-dress']]){
  await account.recordDelivered(31,mid,{document:{file_id:file}},'magic',{mode:'ready'});
 }
 await account.recordDelivered(32,'someone_else',{document:{file_id:'foreign-png'}},'magic',{mode:'ready'});
 const session='f'.repeat(32);
 const refs=[{mid:'pose',role:'pose'},{mid:'dress',role:'clothing'}];
 const input={action:'member_studio_prepare',session,mode:'editor',sources:[{kind:'history',mid:'original'}],
  tool:'restore',details:['Убрать царапину'],ratio:'16:9',references:refs};
 await assert.rejects(call(31,{...input,references:[{mid:'someone_else',role:'face'}]}));
 await assert.rejects(call(31,{...input,references:[{mid:'dress',role:'pose'},{mid:'pose',role:'pose'}]}));
 await assert.rejects(call(31,{...input,mask:{url:'ignored'}}));
 await assert.rejects(call(31,{...input,ratio:'5:7'}));
 const draft={mode:'editor',fields:{},extra:[],mid:'original',localCount:0,references:refs};
 await call(31,{action:'member_studio_draft_save',draft});
 assert.deepEqual((await call(31,{action:'member_studio_draft_get'})).draft.references.map(({mid,role})=>({mid,role})),refs);
 assert.equal((await call(31,input)).quote.count,1);
 await call(31,{action:'member_studio_start',session,confirmed:true});
 const [job]=jobs.filter(j=>j.name==='generate');
 assert.deepEqual(job.input.references,[{role:'pose',fileId:'png-pose'},{role:'clothing',fileId:'png-dress'}]);
 assert.equal(job.input.sourceMid,'original');
 const {makePayload}=await import('./tgcloud/lib/backgroundTransport.js');
 const {PHOTO_SIZES,imageDimensions}=await import('./tgcloud/lib/photoFlow.js');
 assert.deepEqual(imageDimensions(png,'image/png'),{width:1,height:1});
 assert.equal(imageDimensions(png,'image/webp'),null);
 const payload=makePayload({imageModel:'gpt-image-2.6-sunburst',size:PHOTO_SIZES[job.input.ratio],prompt:'Восстанови фото',
  mime:'image/png',base64:'original',references:job.input.references.map(r=>({label:r.role,mime:'image/png',base64:r.fileId}))});
 assert.equal(payload.tools[0].size,'1792x1008');
 assert.equal(payload.input[0].content[1].image_url,'data:image/png;base64,original');
 assert.deepEqual(payload.input[0].content.slice(2).map(i=>i.text??i.image_url),[
  'pose','data:image/png;base64,png-pose','clothing','data:image/png;base64,png-dress'
 ]);
});


test('staff administrator has zero-price generation without owner authorization; revocation re-quotes',async t=>{
 const app=await serverless();t.after(app.close);
 const {call,kv,db,account,jobs}=app;
 await kv.set('private:config',{openaiKey:'fixture',allowedIds:[31,32,33,34],adminIds:[31]});
 await kv.set('economy:policy:v1',{creditMode:true,publicAccess:true});
 const {staffChangeSpec,STAFF_CHANGE_SQL,roleAllows,unlimitedGenerationForRole}=await import('./tgcloud/lib/nativeAdminModel.js');
 const {registerReferral}=await import('./tgcloud/lib/referrals.js');
 const {adminStaff}=await import('./tgcloud/lib/nativeAdminOps.js');
 const ctx=id=>({initData:{user:{id}}});
 for(const id of [32,33,34])assert.ok(await registerReferral(id));
 const request=(target,role,expectedVersion,n)=>({action:'staff_change',target,role,expectedVersion,requestId:n.repeat(32),confirmed:true});
 await adminStaff(request(32,'administrator',0,'a'),ctx(31));
 await adminStaff(request(33,'moderator',0,'b'),ctx(31));
 await adminStaff(request(34,'support',0,'c'),ctx(31));
 assert.equal(await account.isAdmin(32),false);
 assert.deepEqual(await account.generationAccessFor(32),{role:'administrator',unlimited:true});
 for(const id of [33,34])assert.equal(await account.hasUnlimitedGeneration(id),false);
 assert.equal(await account.hasUnlimitedGeneration(31),true);
 assert.equal(unlimitedGenerationForRole('none'),false);
 assert.equal(unlimitedGenerationForRole('owner'),true);
 assert.equal(roleAllows('administrator','staff'),false);assert.equal(roleAllows('administrator','settings'),false);
 await assert.rejects(adminStaff(request(33,'administrator',1,'d'),ctx(32)));
 assert.throws(()=>staffChangeSpec(request(31,'administrator',0,'d'),31,[31]));
 await kv.set('account:v1:32',{testCredits:7,welcomeGranted:true});
 const profile=await call(32,{action:'member_profile'});
 assert.equal(profile.teamRole,'administrator');assert.equal(profile.balance.admin,true);assert.equal(profile.catalogOwner,false);
 await assert.rejects(call(32,{action:'member_catalog_publish',confirmed:true,style:'magic',preset:'auto',mid:'private'}));
 const prep={action:'member_studio_prepare',session:'a'.repeat(32),mode:'logo',sources:[],logo,logoCount:2};
 const q=await call(32,prep);
 assert.equal(q.quote.total,0);assert.equal(q.quote.charged,false);assert.equal(q.quote.count,2);
 assert.equal((await account.reserveGeneration(32,'single1',3,true,false)).ok,true);
 assert.equal((await account.reserveBatchGeneration(32,['batch1','batch2'],5,true,false)).ok,true);
 assert.equal((await account.account(32)).testCredits,7);
 const a=await account.account(32);
 assert.ok(a.jobs.every(j=>j.admin===true&&!j.paid&&!j.credit));
 assert.equal((await db.get('SELECT count(*) AS n FROM wallet_events')).n,0);
 const info=await adminStaff({action:'staff_lookup',target:32},ctx(31));
 assert.equal(info.unlimited,true);assert.equal(info.usage.started,3);assert.equal(info.usage.knownRubMinor,null);
 await adminStaff(request(32,'none',1,'e'),ctx(31));
 assert.deepEqual(await account.generationAccessFor(32),{role:null,unlimited:false});
 assert.equal((await account.reserveGeneration(32,'stale1',1,false,false)).reason,'price_changed');
 assert.equal((await account.reserveBatchGeneration(32,['stale2','stale3'],1,false,false)).reason,'price_changed');
 const old=await call(32,{action:'member_studio_start',session:prep.session,confirmed:true});
 assert.equal(old.started,false);assert.equal(old.quote.charged,true);assert.ok(old.quote.total>0);
 assert.equal(jobs.filter(j=>j.name==='generate').length,0);
 assert.equal((await account.account(32)).testCredits,7);
 const updated=await call(32,{action:'member_profile'});assert.equal(updated.balance.admin,false);assert.equal(updated.teamRole,null);
});
