import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serverless } from './test-support/serverless.mjs';

test('Gallery 2.0 indexes old and new work, pages after reopening, and scopes all operations',async t=>{
 const app=await serverless();
 t.after(app.close);
 const {call,db,kv,account,docs,jobs}=app;
 const legacy={mid:'legacy',fileId:'private-legacy',style:'magic',preset:'auto',at:10};
 await kv.set('account:v1:31',{history:[legacy]});
 await kv.set('member:favorites:v1:31',['legacy']);
 await call(31,{action:'member_gallery'});
 await call(31,{action:'member_gallery'});
 assert.equal((await db.get('SELECT count(*) AS n FROM gallery_works')).n,1);
 for(let i=0;i<120;i++){
  await account.recordDelivered(31,'work_'+i,{document:{file_id:'private-'+i}},'magic',{mode:'ready'});
 }
 assert.equal((await account.account(31)).history.length,20);
 const seen=[];
 let cursor=null;
 do{
  const page=await call(31,{action:'member_gallery',cursor});
  assert.ok(page.items.length<=24);
  assert.doesNotMatch(JSON.stringify(page),/private-/);
  seen.push(...page.items.map(w=>w.mid));
  cursor=page.cursor;
 }while(cursor);
 assert.equal(new Set(seen).size,121);
 assert.equal(seen.at(-1),'legacy');
 assert.equal((await call(31,{action:'member_gallery',favorites:true})).items[0].mid,'legacy');
 assert.equal((await call(31,{action:'member_gallery',order:'oldest'})).items[0].mid,'legacy');

 const project='personal_project';
 await call(31,{action:'member_gallery_project',project,create:true,name:'Январь'});
 await call(31,{action:'member_gallery_project',project,name:'Зимние портреты'});
 const mids=['legacy','work_0'];
 await call(31,{action:'member_gallery_move',project,mids,confirmed:true});
 await call(31,{action:'member_gallery_cover',mid:'legacy'});
 const folder=await call(31,{action:'member_gallery',project,search:'портрет'});
 assert.equal(folder.projects[0].name,'Зимние портреты');
 assert.equal(folder.projects[0].cover,'legacy');
 assert.deepEqual(new Set((await call(31,{action:'member_gallery',project})).items.map(w=>w.mid)),new Set(mids));
 for(const input of [
  {action:'member_work',mid:'legacy'},
  {action:'member_preview',mid:'legacy'},
  {action:'member_favorite_set',mid:'legacy',enabled:false},
  {action:'member_gallery_project',project,name:'Чужой проект'},
  {action:'member_gallery_version',mid:'work_0'},
  {action:'member_gallery_move',project:null,mids,confirmed:true}
 ])await assert.rejects(call(32,{...input,userId:31}));
 assert.deepEqual((await call(32,{action:'member_gallery',project,userId:31})).items,[]);
 assert.equal(docs.length,0);

 await account.recordDelivered(31,'v2',{document:{file_id:'private-v2'}},'magic',{fileId:'private-legacy'});
 await account.recordDelivered(31,'v3',{document:{file_id:'private-v3'}},'magic',{fileId:'private-v2'});
 await call(31,{action:'member_gallery_version',mid:'legacy'});
 const selected=(await call(31,{action:'member_gallery',project})).items.find(w=>w.rootMid==='legacy');
 assert.equal(selected.mid,'legacy');
 await call(31,{action:'member_work',mid:'legacy'});
 assert.equal(docs[0].document,'private-legacy');
 await account.recordDelivered(31,'v4',{document:{file_id:'private-v4'}},'magic',{fileId:'private-legacy'});
 const versions=(await call(31,{action:'member_gallery',root:'legacy'})).items;
 assert.deepEqual(Object.fromEntries(versions.map(w=>[w.mid,w.parentMid])),{legacy:null,v2:'legacy',v3:'v2',v4:'legacy'});
 assert.equal(versions.find(w=>w.mid==='v4').version,4);
 assert.equal((await db.get('SELECT count(*) AS n FROM wallet_events')).n,0);
 assert.equal(jobs.length,0);
 await call(31,{action:'member_gallery_trash',mids,confirmed:true});
 assert.equal((await call(31,{action:'member_gallery',trash:true})).items.length,2);
 await assert.rejects(call(31,{action:'member_preview',mid:'legacy'}));
 await call(31,{action:'member_gallery_restore',mids,confirmed:true});
 assert.equal((await call(31,{action:'member_gallery',trash:true})).items.length,0);
});
