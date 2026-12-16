import test from 'node:test';
import assert from 'node:assert/strict';
import {labPreviewSpec,labRunAllowed,labRunActive,labPublicRun,labPhotoSpec,buildPrompt,LAB_START_WINDOW,LAB_POLL_WINDOW} from './tgcloud/lib/styles.js';
import {defaultStudioSettings} from './tgcloud/lib/economyModel.js';
import {readFileSync} from 'node:fs';
const form={style:'magic',preset:'auto',intensity:'medium',details:'Сохранить лицо',extra:'Emerald moonlight',compareStyle:false,modelA:'gpt-image-2.6-sunburst',modelB:'gpt-image-example'};
test('lab uses exact production builder, immutable same-prompt comparison and optional published-vs-draft',()=>{
 const s=defaultStudioSettings();s.styleExtras.magic='Golden moonlight';
 const a=labPreviewSpec(form,s,form.modelA);
 assert.equal(a.samePrompt,true);assert.equal(a.promptA,buildPrompt('magic',form.details,'auto','medium',form.extra));assert.equal(a.promptB,a.promptA);
 const b=labPreviewSpec({...form,compareStyle:true},s,form.modelA);
 assert.equal(b.samePrompt,false);assert.match(b.promptA,/Golden moonlight/);assert.match(b.promptB,/Emerald moonlight/);assert.match(b.promptB,/UNIVERSAL ANATOMY/);
 assert.equal(s.styleExtras.magic,'Golden moonlight');
 assert.throws(()=>labPreviewSpec({...form,modelB:'https://evil.invalid'},s,form.modelA));
 assert.throws(()=>labPreviewSpec({...form,preset:'nonexistent'},s,form.modelA));
});
test('lab accepts only explicit private own-photo caption, limits source size',()=>{
 const m={chat:{type:'private',id:42},from:{id:42},caption:'/lab_photo',message_id:1,photo:[{file_id:'photo',file_size:100}]};
 assert.equal(labPhotoSpec(m,100).fileId,'photo');
 assert.equal(labPhotoSpec({...m,from:{id:9}},100),null);
 assert.equal(labPhotoSpec({...m,caption:''},100),null);
 assert.equal(labPhotoSpec({...m,photo:[{file_id:'photo',file_size:11*1024*1024}]},100),null);
});
test('slots cannot replay, expiry blocks delayed work, public status does not leak provider IDs',()=>{
 const s={id:'a'.repeat(32),createdAt:100};
 assert.equal(labRunAllowed(s,'a',null,101),true);
 assert.equal(labRunAllowed(s,'a',{status:'uncertain'},101),false);
 assert.equal(labRunAllowed(s,'a',null,100+LAB_START_WINDOW),false);
 assert.equal(labRunActive({status:'submitted',createdAt:100},100+LAB_POLL_WINDOW),false);
 const p=labPublicRun({status:'submitted',model:'gpt-image-test',createdAt:100,updatedAt:101,responseId:'resp_private',providerFileId:'file-private',code:'secret body'},102);
 assert.equal(p.status,'submitted');assert.equal(p.responseId,undefined);assert.equal(p.providerFileId,undefined);assert.equal(p.code,undefined);
});
test('lab worker uses separate storage and only one generation POST path; frontend parses in existing suite',()=>{
 const s=readFileSync(new URL('./tgcloud/lib/nativeAdminOps.js',import.meta.url),'utf8'),part=s.slice(s.indexOf('export async function runLabWorker'));
 assert.equal(part.split('submitBackground(').length-1,1);
 assert.ok(part.indexOf("status:'submitting'")<part.indexOf('submitBackground('));
 assert.match(part,/context\.r\.status!=='queued'/);
 assert.doesNotMatch(part,/debitPaid\(|recordDelivered\(|queueArchive\(|recordMetric\(/);
});

import {styleDefinitions,patchStyleRegistry,normalizeStyleRegistry,withStyleSnapshot,styleFields,styles} from './tgcloud/lib/styles.js';
test('new collection stays private until explicit publication and can be tested using production builder',()=>{
 const id='st_1234abcd',draft={action:'lab_style_save',id,expectedCatalogVersion:0,creating:true,name:'Лунное сияние',description:'Ночная коллекция',prompt:'Distinctive silver fog and moonlight.'};
 const empty=normalizeStyleRegistry(null),created=patchStyleRegistry(empty,draft);
 assert.equal(empty.version,0);assert.equal(created.version,1);
 assert.equal(Object.hasOwn(styleDefinitions(created),id),false);assert.equal(styleDefinitions(created,true)[id].name,draft.name);
 const settings=defaultStudioSettings(),input={...form,style:id,extra:'',compareStyle:true,catalogDraft:true};
 const preview=labPreviewSpec(input,settings,form.modelA,created);
 assert.match(preview.promptB,/Distinctive silver fog and moonlight/);
 assert.match(preview.promptB,/IDENTITY LOCK/);assert.match(preview.promptB,/UNIVERSAL ANATOMY/);
 assert.throws(()=>labPreviewSpec({...input,catalogDraft:false},settings,form.modelA,created));
 assert.throws(()=>patchStyleRegistry(created,{action:'lab_style_publish',id,expectedCatalogVersion:1}));
 const live=patchStyleRegistry(created,{action:'lab_style_publish',id,expectedCatalogVersion:1,confirmed:true});
 assert.equal(styleDefinitions(live)[id].name,draft.name);
 assert.equal(preview.promptB,buildPrompt(id,input.details,'auto','medium','',styleDefinitions(live)));
});
test('rename and revise existing styles preserves IDs, presets, active snapshot and original user text',()=>{
 const original=styleDefinitions(null).magic;
 let reg=patchStyleRegistry(null,{action:'lab_style_save',id:'magic',expectedCatalogVersion:0,name:'Новое название',description:'Лес',prompt:'New luminous forest.'});
 assert.equal(styleDefinitions(reg).magic.name,original.name);
 const preview=labPreviewSpec({...form,catalogDraft:true,compareStyle:true},defaultStudioSettings(),form.modelA,reg);
 assert.ok(preview.promptA.includes(original.prompt));assert.match(preview.promptB,/New luminous forest/);
 reg=patchStyleRegistry(reg,{action:'lab_style_publish',id:'magic',expectedCatalogVersion:1,confirmed:true});
 assert.equal(styleDefinitions(reg).magic.name,'Новое название');
 assert.equal(Object.keys(styleDefinitions(reg)).length,Object.keys(styles).length);
 const frozen=withStyleSnapshot(styleDefinitions(reg),'magic',{...original,description:''});
 const prompt=buildPrompt('magic',['Журнальная ретушь лиц.','Сохрани одежду.'],'wolf','high','',frozen);
 assert.ok(prompt.includes(original.prompt));assert.ok(prompt.endsWith('Журнальная ретушь лиц.\nСохрани одежду.'));
 assert.throws(()=>patchStyleRegistry(reg,{action:'lab_style_save',id:'magic',expectedCatalogVersion:1,name:'stale',prompt:'x'}));
 assert.throws(()=>styleFields({name:'bad\nname',prompt:'test'}));
 assert.throws(()=>patchStyleRegistry(reg,{action:'lab_style_save',id:'custom',expectedCatalogVersion:2,name:'test',prompt:'test'}));
 const next=patchStyleRegistry(reg,{action:'lab_style_save',id:'magic',expectedCatalogVersion:2,name:'Черновик',prompt:'test'});
 const discarded=patchStyleRegistry(next,{action:'lab_style_discard',id:'magic',expectedCatalogVersion:3,confirmed:true});
 assert.equal(styleDefinitions(discarded).magic.name,'Новое название');assert.equal(discarded.entries.magic.draft,null);
});
