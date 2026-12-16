import test from 'node:test';
import assert from 'node:assert/strict';
import {newPhotoDraft,waitingDraft,selectPhotoMode,clearPhotoMode,photoModeKeyboard,photoScreen,validPhotoMode} from './tgcloud/lib/photoFlow.js';
import {STUDIO_SECTIONS,serviceRows,photoMenuRows,memberRows} from './tgcloud/lib/uiModel.js';
import {styles,buildPrompt,styleKeyboard,addDetail} from './tgcloud/lib/styles.js';
const file={messageId:123,fileId:'telegram-file',mime:'image/jpeg'};
test('studio has an extensible service menu, only real services exposed',()=>{
 assert.deepEqual(STUDIO_SECTIONS.map(s=>s.id),['photo','video','music']);
 assert.deepEqual(serviceRows().flat().map(x=>x.callback_data),['create']);
 assert.equal(memberRows().flat()[0].text,'🖼 Работа с фото');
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

import {refinementDraft,RETOUCH_BRIEF} from './tgcloud/lib/photoFlow.js';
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
 assert.match(handler,/if \(acceptsFreeformDetails\(s\) && m.text/);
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
