import {normalizeDraft,styleKeyboard} from './styles.js';
export const PHOTO_MODES=Object.freeze({
 ready:{title:'🎨 Готовые стили',prompt:'Выбери авторский стиль обработки.'},
 custom:{title:'✍️ Ваш запрос',prompt:'Опиши своими словами, что нужно изменить.'}
});
export function validPhotoMode(mode){return Object.hasOwn(PHOTO_MODES,mode);}
export function photoModeKeyboard(mid){
 return {inline_keyboard:[...Object.entries(PHOTO_MODES).map(([m,p])=>[{text:p.title,callback_data:'m:'+mid+':'+m}]),[{text:'❌ Отмена',callback_data:'x:'+mid}]]};
}
export function waitingDraft(mode,callbackId){
 if(!validPhotoMode(mode))throw Error('INVALID_PHOTO_MODE');
 return {messageId:'w'+callbackId,mode,step:'await_photo',details:[],intensity:'medium'};
}
export function selectPhotoMode(source,mode){
 if(!validPhotoMode(mode)||!source?.fileId)throw Error('INVALID_PHOTO_MODE');
 const s=normalizeDraft({...source,mode,details:[],intensity:'medium'});
 delete s.style;delete s.preset;delete s.customConcept;
 if(mode==='custom'){s.style='custom';s.step='details';}else s.step='style';
 return s;
}
export function newPhotoDraft({messageId,fileId,mime},previous){
 const base={messageId,fileId,mime,step:'mode',details:[],intensity:'medium'};
 if(previous?.step==='await_photo'&&validPhotoMode(previous.mode))return selectPhotoMode(base,previous.mode);
 return base;
}
export function clearPhotoMode(source){
 const s={...source,step:'mode',details:[],intensity:'medium'};
 delete s.mode;delete s.style;delete s.preset;delete s.customConcept;return s;
}
export function photoScreen(s){
 if(s.step==='style')return {text:'✦  КОЛЛЕКЦИЯ BY 13TH\n━━━━━━━━━━━━━━━━\n\n'+PHOTO_MODES.ready.prompt,keyboard:styleKeyboard(s.messageId)};
 if(s.step==='details'&&s.style==='custom')return null;
 return {text:'✦  ФОТОГРАФИЯ ПОЛУЧЕНА\n━━━━━━━━━━━━━━━━\n\nКаким будет твой новый образ?\n\n🎨 Готовые стили\nАвторская коллекция by 13th.\n\n✍️ Ваш запрос\nОбработка по твоему описанию.\n\nДля обработки изображение будет передано OpenAI.',keyboard:photoModeKeyboard(s.messageId)};
}
