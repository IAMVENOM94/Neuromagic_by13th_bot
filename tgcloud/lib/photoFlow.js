import {normalizeDraft,styleKeyboard} from './styles.js';
export const PHOTO_MODES=Object.freeze({
 ready:{title:'🎨 Готовые стили',prompt:'Выбери авторский стиль обработки.'},
 custom:{title:'✍️ Ваш запрос',prompt:'Опиши своими словами, что нужно изменить.'},
 retouch:{title:'✨ Профессиональная ретушь',prompt:'Естественная ретушь без изменения лица.'}
});
export function validPhotoMode(mode){return Object.hasOwn(PHOTO_MODES,mode);}
export function photoModeKeyboard(mid){
 return {inline_keyboard:[...Object.entries(PHOTO_MODES).map(([m,p])=>[{text:p.title,callback_data:'m:'+mid+':'+m}]),[{text:'❌ Отмена',callback_data:'x:'+mid}]]};
}
export function waitingDraft(mode,callbackId){
 if(!validPhotoMode(mode))throw Error('INVALID_PHOTO_MODE');
 return {messageId:'w'+callbackId,mode,step:'await_photo',details:[],intensity:'medium'};
}
export const RETOUCH_BRIEF='Деликатная профессиональная ретушь: смягчи временные синяки под глазами, небольшие покраснения и неровности освещения. Сохрани поры, естественную текстуру кожи, возраст, форму лица, индивидуальные черты, мимику, волосы, фигуру, одежду, фон и композицию. Без пластикового эффекта, изменения геометрии лица или навязанного макияжа.';
export function refinementDraft(work,callbackId){
 if(!work?.fileId||typeof callbackId!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(callbackId))throw Error('INVALID_REFINEMENT');
 return selectPhotoMode({messageId:'edit'+callbackId,fileId:work.fileId,mime:'image/png'},'custom');
}
export function selectPhotoMode(source,mode){
 if(!validPhotoMode(mode)||!source?.fileId)throw Error('INVALID_PHOTO_MODE');
 const s=normalizeDraft({...source,mode,details:[],intensity:'medium'});
 delete s.style;delete s.preset;delete s.customConcept;
 if(mode==='custom'){s.style='custom';s.step='details';}else if(mode==='retouch'){s.style='custom';s.details=[RETOUCH_BRIEF];s.step='confirm';}else s.step='style';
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
 if(['details','confirm'].includes(s.step)&&s.style==='custom')return null;
 return {text:'✦  ФОТОГРАФИЯ ПОЛУЧЕНА\n━━━━━━━━━━━━━━━━\n\nКаким будет твой новый образ?\n\n🎨 Готовые стили\nАвторская коллекция by 13th.\n\n✍️ Ваш запрос\nОбработка по твоему описанию.\n\n✨ Профессиональная ретушь\nЕстественная кожа и мягкая коррекция.\n\nДля обработки изображение будет передано OpenAI.',keyboard:photoModeKeyboard(s.messageId)};
}
