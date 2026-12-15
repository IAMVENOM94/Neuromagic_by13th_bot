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
