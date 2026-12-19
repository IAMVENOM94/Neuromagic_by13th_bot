import test from 'node:test';
import assert from 'node:assert/strict';
import {newPhotoDraft,waitingDraft,selectPhotoMode,clearPhotoMode,photoModeKeyboard,photoScreen,validPhotoMode} from './tgcloud/lib/photoFlow.js';
import {STUDIO_SECTIONS,serviceRows,photoMenuRows,memberRows} from './tgcloud/lib/uiModel.js';
import {styles,buildPrompt,styleKeyboard,addDetail} from './tgcloud/lib/styles.js';
const file={messageId:123,fileId:'telegram-file',mime:'image/jpeg'};
test('studio has an extensible service menu, only real services exposed',()=>{
 assert.deepEqual(STUDIO_SECTIONS.map(s=>s.id),['photo','video','music']);
 assert.deepEqual(serviceRows().flat().map(x=>x.callback_data),['create']);
 assert.equal(memberRows().flat()[0].text,'✦ Открыть Нейромагию');assert.ok(memberRows().flat()[0].web_app.url.includes('view=profile'));assert.ok(!memberRows().flat().some(b=>b.callback_data==='create'));
 assert.deepEqual(photoMenuRows().slice(0,2).flat().map(x=>x.callback_data),['photo_ready','photo_custom']);
});
test('photo-first or menu-first creates the same two independent paths',()=>{
 const raw=newPhotoDraft(file);assert.equal(raw.step,'mode');
 assert.deepEqual(photoModeKeyboard(123).inline_keyboard.slice(0,2).flat().map(b=>b.callback_data),['m:123:ready','m:123:custom']);
 for(const mode of ['ready','custom']){
  const waiting=waitingDraft(mode,'001'),direct=selectPhotoMode(raw,mode),fromMenu=newPhotoDraft(file,waiting);
  assert.deepEqual(direct,fromMenu);assert.equal(fromMenu.fileId,file.fileId);assert.equal(fromMenu.messageId,file.messageId);
  assert.equal(fromMenu.step,mode==='ready'?'style':'details');
 }
 assert.equal(newPhotoDraft(file,{step:'confirm',mode:'custom'}).step,'mode');
 assert.equal(validPhotoMode('__proto__'),false);assert.throws(()=>selectPhotoMode(raw,'video'));assert.throws(()=>selectPhotoMode({},'ready'));
});
test('ready styles exclude the custom mode, own request uses same photo and no preset',()=>{
 const draft=selectPhotoMode(newPhotoDraft(file),'ready');
 const buttons=styleKeyboard(file.messageId).inline_keyboard.flat();
 assert.equal(buttons.filter(b=>b.callback_data.startsWith('s:')).length,Object.keys(styles).length-1);
 assert.ok(!buttons.some(b=>b.callback_data.endsWith(':custom')));assert.ok(photoScreen(draft));
 const old={...draft,style:'magic',preset:'wolf',details:['red'],intensity:'high',panelId:456};
 const changed=selectPhotoMode(old,'custom');assert.equal(changed.style,'custom');assert.equal(changed.preset,undefined);assert.deepEqual(changed.details,[]);assert.equal(changed.panelId,456);assert.equal(photoScreen(changed),null);
 const reset=clearPhotoMode({...changed,details:addDetail(changed.details,'Мягкий свет')});assert.equal(reset.step,'mode');assert.equal(reset.fileId,old.fileId);assert.equal(reset.style,undefined);
});
test('custom request never applies an author style or intensity defaults; identity protections stay',()=>{
 const brief='Обычная цветокоррекция, не менять одежду';
 const p=buildPrompt('custom',brief,'','high');assert.match(p,/CUSTOM REQUEST/);assert.match(p,/Preserve unrequested pose, clothing, background and composition/);assert.ok(p.includes(brief));
 assert.doesNotMatch(p,/Spectacular full transformation|enchanted night forest|TRANSFORMATION INTENSITY/);assert.match(p,/IDENTITY LOCK/);assert.match(p,/BODY LOCK/);assert.match(p,/HAIR LOCK/);
 assert.match(buildPrompt('magic','','wolf','high'),/Spectacular full transformation/);
});

import {refinementDraft,RETOUCH_BRIEF,stickerRefinementPrompt} from './tgcloud/lib/photoFlow.js';
test('retouch uses custom edit, explicit confirmation and original photo; refinement uses delivered PNG',()=>{
 const d=selectPhotoMode(newPhotoDraft(file),'retouch');
 assert.equal(d.step,'confirm');assert.equal(d.style,'custom');assert.deepEqual(d.details,[RETOUCH_BRIEF]);
 assert.equal(newPhotoDraft(file,waitingDraft('retouch','1')).step,'confirm');
 assert.ok(photoMenuRows().flat().some(b=>b.callback_data==='photo_retouch'));
 const e=refinementDraft({fileId:'delivered-png'},'123');
 assert.equal(e.fileId,'delivered-png');assert.equal(e.mime,'image/png');assert.equal(e.step,'details');assert.equal(e.style,'custom');assert.deepEqual(e.details,[]);
 assert.throws(()=>refinementDraft({},'123'));
});

test('professional retouch uses only its explicit mode brief without keyword injection',()=>{
 for(const draft of [selectPhotoMode(newPhotoDraft(file),'retouch'),newPhotoDraft(file,waitingDraft('retouch','1'))]){
  assert.ok(RETOUCH_BRIEF.length<=500);
  const p=buildPrompt(draft.style,draft.details);
  assert.ok(p.includes(RETOUCH_BRIEF));
  assert.doesNotMatch(p,/EXPLICIT EDITORIAL FACE RETOUCH|FINAL RETOUCH CHECK/);
  assert.match(p,/IDENTITY LOCK/);
  assert.equal(draft.step,'confirm');
 }
});

test('refining delivered work applies arbitrary edits without preset keywords',()=>{
 const cases=['Удали фонарь из правой руки','Замени плащ на зелёный, остальное не трогай','Исправь пальцы и длину предплечья','Сделай макияж выразительнее','Отдали камеру, сохрани лица','Добавь на задний план маленькую лису','Журнальная ретушь лиц'];
 for(const brief of cases){
  const d=refinementDraft({fileId:'delivered-png'},'321');
  d.details=addDetail(d.details,brief);
  const p=buildPrompt(d.style,d.details,d.preset,d.intensity);
  assert.equal(d.fileId,'delivered-png');
  assert.match(p,/FREE-FORM EDIT EXECUTION/);
  assert.match(p,/without requiring predefined keywords or a preset/);
  assert.match(p,/do not preserve an error that the user explicitly asks to correct/);
  assert.ok(p.endsWith(brief));
  assert.match(p,/IDENTITY LOCK/);
  assert.doesNotMatch(p,/TRANSFORMATION INTENSITY/);
 }
 const d=refinementDraft({fileId:'latest-result'},'321');
 d.details=['Плащ красный','Нет, плащ зелёный','Убери фонарь'];
 const p=buildPrompt(d.style,d.details);
 assert.ok(p.endsWith('Плащ красный\nНет, плащ зелёный\nУбери фонарь'));
 assert.match(p,/latest explicit instruction wins/);
 assert.doesNotMatch(buildPrompt('magic','Убери фонарь','wolf'),/FREE-FORM EDIT EXECUTION/);
});

import {isRefinement,buildRefinementPrompt,acceptsFreeformDetails} from './tgcloud/lib/styles.js';
import {makePayload,PROMPT_RELAY_INSTRUCTIONS} from './tgcloud/lib/backgroundTransport.js';
test('refinement forwards only user text and the selected finished image',()=>{
 const d=refinementDraft({fileId:'delivered-png'},'321');
 assert.equal(isRefinement(d),true);
 assert.equal(isRefinement({style:'custom',messageId:123}),false);
 assert.equal(isRefinement({style:'custom',messageId:'r321',refinement:true}),true);
 assert.equal(isRefinement({style:'magic',messageId:'edit321'}),false);
 for(const brief of ['Журнальная ретушь лиц','Убери фонарь','Исправь руку','Измени цвет плаща','Частотное разложение']){
  assert.equal(buildRefinementPrompt([brief]),brief);
 }
 const edits=['журнальная ретушь лиц','Усиление макияжа.','Частотное разложение'];
 const prompt=buildRefinementPrompt(edits);
 assert.equal(prompt,edits.join('\n'));
 const payload=makePayload({imageModel:'gpt-image-test',size:'1008x1792',prompt,mime:'image/png',base64:'AQID'});
 assert.deepEqual(payload.input,[{role:'user',content:[{type:'input_text',text:edits.join('\n')},{type:'input_image',image_url:'data:image/png;base64,AQID',detail:'high'}]}]);
 assert.equal(payload.tools[0].action,'edit');
 assert.equal(buildRefinementPrompt(['Журнальная ретушь лиц','Без ретуши']),'Журнальная ретушь лиц\nБез ретуши');
 assert.throws(()=>buildRefinementPrompt([]),/EMPTY_REFINEMENT/);
});

import {readFileSync as readSource} from 'node:fs';
test('normal result refinement uses background Responses without direct POST',()=>{
 const draft=refinementDraft({fileId:'delivered-png'},'321');
 assert.equal(draft.refinement,true);
 assert.equal(isRefinement(draft),true);
 assert.equal(isRefinement({...draft,messageId:'r321'}),true);
 assert.equal(isRefinement(selectPhotoMode(clearPhotoMode(draft),'custom')),false);
 assert.equal(isRefinement(selectPhotoMode(newPhotoDraft(file),'custom')),false);
 const worker=readSource(new URL('./tgcloud/tasks/generate.js',import.meta.url),'utf8');
 assert.match(worker,/prepareBackground\(makePayload\(/);
 assert.doesNotMatch(worker,/submitDirectEdit|makeDirectEditPayload|usesDirectEdit/);
 assert.match(worker,/await submitBackground\(/);
 assert.match(worker,/refinement\?buildRefinementPrompt\(s\.details\)/);
});

test('all styles accept free-form clarifications and keep original text in background requests',()=>{
 const details=['Журнальная ретушь лиц.','Усиление макияжа.','Частотное разложение.\nСохрани одежду.'];
 for(const style of Object.keys(styles)){
  const draft={style,step:'confirm',details, messageId:123};
  assert.equal(acceptsFreeformDetails(draft),true);
  assert.equal(acceptsFreeformDetails({...draft,step:'details'}),true);
  assert.equal(acceptsFreeformDetails({...draft,step:'style'}),false);
  const prompt=buildPrompt(style,details);
  assert.ok(prompt.endsWith(details.join('\n')));
  const payload=makePayload({imageModel:'gpt-image-2.6-sunburst',size:'1008x1792',prompt,fileId:'file-test'});
  assert.equal(payload.input[0].content[0].text,prompt);
  assert.equal(payload.model,'gpt-5.4');
  assert.equal(payload.tools[0].model,'gpt-image-2.6-sunburst');
  assert.equal(payload.background,true);
  assert.equal(payload.instructions,PROMPT_RELAY_INSTRUCTIONS);
 }
 assert.equal(acceptsFreeformDetails({step:'confirm',style:'__proto__'}),false);
 const handler=readSource(new URL('./tgcloud/handlers/message.js',import.meta.url),'utf8');
 assert.match(handler,/if \(acceptsFreeformDetails\(s,definitions\) && m.text/);
});

import {CATALOG_STYLES,catalogChoice,catalogWaitingDraft} from './tgcloud/lib/photoFlow.js';
test('catalog accepts the existing seven author styles and carries the chosen preset to intensity',()=>{
 assert.equal(CATALOG_STYLES.length,7);
 for(const style of CATALOG_STYLES)assert.deepEqual(catalogChoice(style,'auto'),{style,preset:'auto'});
 assert.equal(catalogChoice('custom','auto'),null);
 assert.equal(catalogChoice('magic','bad'),null);
 assert.equal(catalogChoice('__proto__','auto'),null);
 const wait=catalogWaitingDraft('magic','dragon','cb1');
 const draft=newPhotoDraft({messageId:123,fileId:'file-photo',mime:'image/jpeg'},wait);
 assert.equal(draft.style,'magic');assert.equal(draft.preset,'dragon');assert.equal(draft.step,'intensity');
 assert.equal(draft.fileId,'file-photo');assert.equal(draft.details.length,0);
 assert.throws(()=>catalogWaitingDraft('custom','auto','cb1'));
});

import {personalStyleFields,personalWaitingDraft,validPersonalStyleId} from './tgcloud/lib/photoFlow.js';
test('personal prompt survives the photo handoff without keyword templates or generation',()=>{
 const row={id:'a'.repeat(32),name:'Лунный портрет',prompt:'Сохрани лицо.\nЛунный свет и серебристый туман.'};
 const wait=personalWaitingDraft(row,'cb123');
 const draft=newPhotoDraft(file,wait);
 assert.equal(draft.style,'custom');assert.equal(draft.step,'confirm');assert.equal(draft.personalStyleName,row.name);
 assert.deepEqual(draft.details,[row.prompt]);
 assert.ok(buildPrompt(draft.style,draft.details).endsWith(row.prompt));
 assert.deepEqual(personalStyleFields(row),{name:row.name,prompt:row.prompt});
 assert.equal(validPersonalStyleId('__proto__'),false);
 assert.throws(()=>personalStyleFields({...row,prompt:'x'.repeat(501)}));
 assert.throws(()=>personalStyleFields({...row,name:'a\nb'}));
 assert.equal(clearPhotoMode(draft).personalStyleId,undefined);
 assert.equal(selectPhotoMode(draft,'custom').personalStyleId,undefined);
});

import {batchDraft,batchPhoto,batchItems} from './tgcloud/lib/photoFlow.js';
import {reserveBatchAccount,claimAccount,releaseAccount,normalizeAccount} from './tgcloud/lib/accountModel.js';
import {activeJob,batchChildIds,batchRunKey,batchDoneKey,batchParent,resetLocal} from './tgcloud/lib/resetModel.js';
test('batch draft validates 2–5 distinct input messages and keeps common settings',()=>{
 const rows=Array.from({length:5},(_,i)=>({mid:String(101+i),fileId:'file'+i,mime:'image/jpeg'}));
 const parent='batch_abc123';
 assert.equal(batchItems(rows.slice(0,1)),null);assert.equal(batchItems([...rows,rows[0]]),null);
 assert.equal(batchItems([rows[0],rows[0]]),null);
 assert.equal(batchPhoto({...rows[0],mime:'application/pdf'}),null);
 const draft=batchDraft(parent,rows);
 assert.equal(draft.messageId,parent);assert.equal(draft.fileId,rows[0].fileId);assert.equal(draft.step,'mode');
 assert.deepEqual(selectPhotoMode(draft,'ready').batchItems,rows);
 assert.deepEqual(clearPhotoMode(selectPhotoMode(draft,'custom')).batchItems,rows);
 assert.ok(photoMenuRows().flat().some(b=>b.callback_data==='photo_batch'));
 assert.throws(()=>batchDraft('bad',rows));assert.throws(()=>batchChildIds(parent,6));
});
test('batch reservation is all-or-nothing for free and paid credits and each child claims independently',()=>{
 const mids=batchChildIds('batch_abc123',3),raw={testCredits:1,started:0,welcomeGranted:true};
 const failed=reserveBatchAccount(raw,mids,1000,true,false,1);
 assert.equal(failed.ok,false);assert.equal(failed.reason,'no_credits');assert.equal(failed.account.testCredits,1);assert.equal(failed.account.jobs.length,0);assert.equal(failed.account.started,0);
 const accepted=reserveBatchAccount(raw,mids,1000,true,false,2);
 assert.equal(accepted.ok,true);assert.equal(accepted.account.testCredits,0);assert.equal(accepted.account.started,3);
 assert.equal(accepted.account.jobs.filter(j=>j.credit).length,1);assert.equal(accepted.account.jobs.filter(j=>j.paid).length,2);
 assert.equal(reserveBatchAccount(accepted.account,mids,1000,true,false,10).ok,false);
 assert.equal(reserveBatchAccount(raw,[mids[0],mids[0]],1000,true,false,10).ok,false);
 const claim=claimAccount(accepted.account,mids[0]);assert.equal(claim.ok,true);assert.equal(claimAccount(claim.account,mids[0]).ok,false);
 assert.equal(releaseAccount(claim.account,mids[0]).ok,false);
 assert.equal(releaseAccount(claim.account,mids[1]).ok,true);
 const admin=reserveBatchAccount(null,mids,1000,true,true,0);assert.equal(admin.ok,true);assert.equal(admin.account.jobs.every(j=>j.admin&&!j.paid&&!j.credit),true);
 assert.equal(normalizeAccount(raw).testCredits,1);
});
test('active batch children require the same owner parent lock, persisted membership, and no completion/reset marker',async()=>{
 const mem=()=>{const m=new Map();return {get:async k=>m.get(k),set:async(k,v)=>m.set(k,v),delete:async k=>m.delete(k)};};
 const cache=mem(),kv=mem(),id=42,parent='batch_abc123',children=batchChildIds(parent,3),deps={cache,kv};
 await cache.set('busy:'+id,parent);
 await kv.set(batchRunKey(id,parent),{children,ready:false});
 assert.equal(await activeJob(deps,id,children[0]),false);
 await kv.set(batchRunKey(id,parent),{children,ready:true});
 assert.equal(batchParent(children[0]),parent);
 for(const child of children)assert.equal(await activeJob(deps,id,child),true);
 assert.equal(await activeJob(deps,43,children[0]),false);
 assert.equal(await activeJob(deps,id,parent+'-p5'),false);
 await kv.set(batchDoneKey(id,children[0]),{stage:'Готово'});
 assert.equal(await activeJob(deps,id,children[0]),false);assert.equal(await activeJob(deps,id,children[1]),true);
 assert.equal(await resetLocal(deps,id,parent,1000),'reset');
 assert.equal(await activeJob(deps,id,children[1]),false);
 await cache.set('busy:'+id,parent);
 assert.equal(await activeJob(deps,id,children[2]),false);
});
test('batch start explicitly reserves all credits before scheduling separate provider tasks; no automatic paid retries',()=>{
 const gen=readSource(new URL('./tgcloud/lib/generation.js',import.meta.url),'utf8');
 const start=gen.slice(gen.indexOf('export async function startBatch'),gen.indexOf('export async function fail'));
 assert.ok(start.indexOf('await reserveBatchGeneration')<start.indexOf("await tasks.enqueue('generate'"));
 assert.match(start,/messageId:mid,\.\.\.\(item\.textOnly\?\{textOnly:true\}:\{fileId:item\.fileId,mime:item\.mime\}\)/);
 assert.match(start,/delay:i\*5/);
 assert.match(start,/BATCH_ENQUEUE_UNKNOWN/);
 assert.match(gen,/batchDoneKey\(id,mid\)/);
 const watch=readSource(new URL('./tgcloud/tasks/watchGeneration.js',import.meta.url),'utf8');
 assert.match(watch,/releaseGeneration\(id,row.mid\)/);
 assert.doesNotMatch(watch,/tasks.enqueue\('generate'/);
});

import {styleDefinitions,patchStyleRegistry,presetList} from './tgcloud/lib/styles.js';
test('published managed collection appears in chat and catalog with the same stable ID and normal confirmation',()=>{
 const id='st_abcdef12',reg=patchStyleRegistry(null,{action:'lab_style_save',id,expectedCatalogVersion:0,name:'Новая коллекция',prompt:'Silver night.',description:'Описание'});
 const live=styleDefinitions(patchStyleRegistry(reg,{action:'lab_style_publish',id,expectedCatalogVersion:1,confirmed:true}));
 assert.equal(presetList(id,live)[0][0],'auto');
 assert.equal(catalogChoice(id,'auto',styleDefinitions(reg)),null);
 assert.deepEqual(catalogChoice(id,'auto',live),{style:id,preset:'auto'});
 const wait=catalogWaitingDraft(id,'auto','cb1',live),draft=newPhotoDraft(file,wait,live);
 assert.equal(draft.style,id);assert.equal(draft.step,'intensity');
 assert.ok(photoScreen(draft,live).text.includes('Новая коллекция'));
 const batch=selectPhotoMode(batchDraft('batch_abc123',[{mid:'1',fileId:'a',mime:'image/jpeg'},{mid:'2',fileId:'b',mime:'image/jpeg'}]),'ready');
 assert.ok(photoScreen(batch,live).keyboard.inline_keyboard.flat().some(b=>b.callback_data==='s:batch_abc123:'+id));
 assert.equal(acceptsFreeformDetails({...draft,step:'confirm'},live),true);
 assert.ok(styleKeyboard('edit'+'x'.repeat(40),live).inline_keyboard.flat().every(b=>b.callback_data.length<=64));
});

test('hidden collections and variants cannot start from stale catalog buttons',()=>{
 const base=styleDefinitions(null),v=presetList('magic',base).map(p=>({id:p[0],name:p[1],prompt:p[2],hidden:p[0]==='wolf'}));
 let reg=patchStyleRegistry(null,{action:'lab_style_save',id:'magic',expectedCatalogVersion:0,...base.magic,description:'test',variants:v});
 reg=patchStyleRegistry(reg,{action:'lab_style_publish',id:'magic',expectedCatalogVersion:1,confirmed:true});
 const live=styleDefinitions(reg);assert.equal(catalogChoice('magic','wolf',live),null);assert.ok(catalogChoice('magic','dragon',live));
 reg=patchStyleRegistry(reg,{action:'lab_style_save',id:'magic',expectedCatalogVersion:2,...live.magic,hidden:true});
 reg=patchStyleRegistry(reg,{action:'lab_style_publish',id:'magic',expectedCatalogVersion:3,confirmed:true});
 assert.equal(catalogChoice('magic','dragon',styleDefinitions(reg)),null);
});

import {reserveAccount,generationCost} from './tgcloud/lib/accountModel.js';
import {stylePrice} from './tgcloud/lib/styles.js';
test('price reservations respect exclusive wallet-only styles and atomic batch totals',()=>{
 const raw={testCredits:4,welcomeGranted:true};const r=reserveAccount(raw,'priced',1000,true,false,5,5,false);assert.equal(r.ok,true);assert.deepEqual(generationCost(r.account.jobs[0]),{free:4,paid:1,total:5});assert.equal(releaseAccount(r.account,'priced').account.testCredits,4);
 assert.equal(reserveAccount(raw,'exclusive',1000,true,false,2,3,true).ok,false);const e=reserveAccount(raw,'exclusive',1000,false,false,3,3,true);assert.equal(e.ok,true);assert.equal(e.account.testCredits,4);assert.deepEqual(generationCost(e.account.jobs[0]),{free:0,paid:3,total:3});
 const fail=reserveBatchAccount(raw,['b1','b2'],1000,true,false,1,3,false);assert.equal(fail.ok,false);assert.equal(fail.account.testCredits,4);assert.equal(fail.account.jobs.length,0);
 const b=reserveBatchAccount(raw,['b1','b2'],1000,true,false,2,3,false);assert.equal(b.ok,true);assert.equal(b.account.jobs.reduce((n,j)=>n+generationCost(j).paid,0),2);
 const a=reserveAccount(raw,'admin',1000,true,true,0,5,true);assert.equal(a.ok,true);assert.equal(generationCost(a.account.jobs[0]).total,0);assert.deepEqual(stylePrice('custom',styles),{price:1,exclusive:false});
});

import {EDITOR_TOOLS,editorTool,editorKeyboard,selectEditorTool,scopedEditorPrompt} from './tgcloud/lib/photoFlow.js';
test('editor opens the same photo from either entry and requires a description for each tool',()=>{
 const raw=newPhotoDraft(file),first=selectPhotoMode(raw,'editor');assert.equal(first.step,'editor_tool');assert.equal(first.style,undefined);
 assert.deepEqual(newPhotoDraft(file,waitingDraft('editor','123')),first);
 assert.deepEqual(Object.keys(EDITOR_TOOLS),['free','bg','cutout','restore','clothes','hair','makeup','remove','add','light']);
 assert.equal(editorTool('__proto__'),null);assert.ok(photoMenuRows().flat().some(b=>b.callback_data==='photo_editor'));
 assert.equal(editorKeyboard('123').inline_keyboard.flat().filter(b=>b.callback_data.startsWith('et:123:')&&!b.callback_data.endsWith(':back')).length,10);
 for(const tool of Object.keys(EDITOR_TOOLS)){
  const draft=selectEditorTool(first,tool);assert.equal(draft.style,'custom');assert.equal(draft.step,'details');assert.equal(draft.fileId,file.fileId);assert.deepEqual(draft.details,[]);assert.throws(()=>scopedEditorPrompt(draft,'base'));
  const details=['Сохрани лицо.','Мои точные уточнения.'];const base=buildPrompt('custom',details);const prompt=scopedEditorPrompt({...draft,details},base);
  assert.ok(prompt.startsWith('EXPLICITLY SELECTED PHOTO EDITING TOOL: '+EDITOR_TOOLS[tool].brief));assert.ok(prompt.endsWith(details.join('\n')));assert.match(prompt,/IDENTITY LOCK/);assert.doesNotMatch(prompt,/TRANSFORMATION INTENSITY/);
  assert.equal(clearPhotoMode(draft).editorTool,undefined);assert.equal(selectPhotoMode(draft,'ready').editorTool,undefined);
 }
 assert.throws(()=>selectEditorTool(first,'__proto__'));
});
test('editor keeps batch input and does not inject templates into ordinary free-form or refinement prompts',()=>{
 const batch=batchDraft('batch_abc123',[{mid:'1',fileId:'a',mime:'image/jpeg'},{mid:'2',fileId:'b',mime:'image/jpeg'}]);const editor=selectEditorTool(selectPhotoMode(batch,'editor'),'remove');assert.deepEqual(editor.batchItems,batch.batchItems);
 const text='Удали фонарь из правой руки';assert.equal(buildRefinementPrompt([text]),text);assert.doesNotMatch(buildPrompt('custom',[text]),/EXPLICITLY SELECTED PHOTO EDITING TOOL/);
 const worker=readSource(new URL('./tgcloud/tasks/generate.js',import.meta.url),'utf8');assert.match(worker,/if\(s.mode==='editor'\)prompt=scopedEditorPrompt\(s,prompt\)/);assert.match(worker,/await submitBackground\(/);
});

test('delivered sticker refinement keeps sticker mode instead of portrait custom mode',()=>{
 const d=refinementDraft({kind:'sticker',mid:'sticker1',fileId:'original-sticker-png',phrase:'Идите во флудилку'},'123');
 assert.equal(d.mode,'sticker');assert.equal(d.refinement,true);assert.equal(d.style,'custom');assert.equal(d.fileId,'original-sticker-png');assert.equal(d.mime,'image/png');assert.equal(d.step,'details');
 assert.equal(d.sticker.phrase,'Идите во флудилку');assert.ok(acceptsFreeformDetails(d));
 d.details=addDetail(d.details,'Текст в руке');
 const p=stickerRefinementPrompt(d.sticker,d.details);
 assert.match(p,/EDIT THE PROVIDED FINISHED STICKER/);
 assert.match(p,/Текст в руке/);assert.match(p,/Идите во флудилку/);
 assert.match(p,/True PNG alpha transparency/);assert.match(p,/Never add a photographic background/);
 const payload=makePayload({imageModel:'gpt-image-test',size:'1024x1024',prompt:p,mime:d.mime,base64:'AQID',background:'transparent'});
 assert.equal(payload.tools[0].action,'edit');assert.equal(payload.tools[0].size,'1024x1024');assert.equal(payload.tools[0].background,'transparent');
 assert.equal(refinementDraft({fileId:'photo'},'123').mode,'custom');
 const worker=readSource(new URL('./tgcloud/tasks/generate.js',import.meta.url),'utf8');
 assert.match(worker,/refinement&&!textOnly\?stickerRefinementPrompt/);
});
