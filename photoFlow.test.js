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
