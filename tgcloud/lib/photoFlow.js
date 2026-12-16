import {normalizeDraft,styleKeyboard,styles,getPreset,intensityKeyboard,visibleStyle,selectablePreset} from './styles.js';
export const PHOTO_MODES=Object.freeze({
 ready:{title:'🎨 Готовые стили',prompt:'Выбери авторский стиль обработки.'},
 custom:{title:'✍️ Ваш запрос',prompt:'Опиши своими словами, что нужно изменить.'},
 retouch:{title:'✨ Профессиональная ретушь',prompt:'Заметная журнальная ретушь с сохранением черт лица.'}
});
export function validPhotoMode(mode){return Object.hasOwn(PHOTO_MODES,mode);}
export function photoModeKeyboard(mid){
 return {inline_keyboard:[...Object.entries(PHOTO_MODES).map(([m,p])=>[{text:p.title,callback_data:'m:'+mid+':'+m}]),[{text:'❌ Отмена',callback_data:'x:'+mid}]]};
}
export function waitingDraft(mode,callbackId){
 if(!validPhotoMode(mode))throw Error('INVALID_PHOTO_MODE');
 return {messageId:'w'+callbackId,mode,step:'await_photo',details:[],intensity:'medium'};
}
export const RETOUCH_BRIEF='Журнальная ретушь лиц: заметно и естественно выровняй тон кожи каждого лица, деликатно уменьши временные покраснения, следы усталости, мелкие дефекты и резкие светотеневые переходы. Сохрани поры, индивидуальные отметины, возраст, геометрию лица, мимику, макияж, волосы, фигуру, одежду, фон и композицию. Без пластиковой кожи и навязанного макияжа. Для детей только минимальная возрастная коррекция.';
export function refinementDraft(work,callbackId){
 if(!work?.fileId||typeof callbackId!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(callbackId))throw Error('INVALID_REFINEMENT');
 return selectPhotoMode({messageId:'edit'+callbackId,fileId:work.fileId,mime:'image/png',refinement:true},'custom');
}
export function selectPhotoMode(source,mode){
 if(!validPhotoMode(mode)||!source?.fileId)throw Error('INVALID_PHOTO_MODE');
 const s=normalizeDraft({...source,mode,details:[],intensity:'medium'});
 delete s.style;delete s.preset;delete s.customConcept;delete s.personalStyleId;delete s.personalStyleName;delete s.personalPrompt;
 if(mode==='custom'){s.style='custom';s.step='details';}else if(mode==='retouch'){s.style='custom';s.details=[RETOUCH_BRIEF];s.step='confirm';}else s.step='style';
 return s;
}
export const CATALOG_STYLES=Object.freeze(Object.keys(styles).filter(k=>k!=='custom'));
export function catalogChoice(style,preset,definitions=styles){
 if(style==='custom'||!visibleStyle(style,definitions)||typeof preset!=='string'||!selectablePreset(style,preset,definitions))return null;
 return {style,preset};
}
export function catalogWaitingDraft(style,preset,callbackId,definitions=styles){
 const choice=catalogChoice(style,preset,definitions);
 if(!choice||typeof callbackId!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(callbackId))throw Error('CATALOG_CHOICE_INVALID');
 return {...waitingDraft('ready',callbackId),catalogStyle:choice.style,catalogPreset:choice.preset};
}
export function newPhotoDraft({messageId,fileId,mime},previous,definitions=styles){
 const base={messageId,fileId,mime,step:'mode',details:[],intensity:'medium'};
 if(previous?.step==='await_photo'&&previous.mode==='custom'&&validPersonalStyleId(previous.personalStyleId)){
  const fields=personalStyleFields({name:previous.personalStyleName,prompt:previous.personalPrompt});
  return {...selectPhotoMode(base,'custom'),personalStyleId:previous.personalStyleId,personalStyleName:fields.name,details:[fields.prompt],step:'confirm'};
 }
 if(previous?.step==='await_photo'&&previous.mode==='ready'){
  const choice=catalogChoice(previous.catalogStyle,previous.catalogPreset,definitions);
  if(choice)return {...selectPhotoMode(base,'ready'),...choice,step:'intensity'};
 }
 if(previous?.step==='await_photo'&&validPhotoMode(previous.mode))return selectPhotoMode(base,previous.mode);
 return base;
}
export function clearPhotoMode(source){
 const s={...source,step:'mode',details:[],intensity:'medium'};
 delete s.mode;delete s.style;delete s.preset;delete s.customConcept;delete s.personalStyleId;delete s.personalStyleName;delete s.personalPrompt;delete s.directEdit;s.refinement=false;return s;
}
export function photoScreen(s,definitions=styles){
 if(s.step==='intensity'&&catalogChoice(s.style,s.preset,definitions))return {text:'✦ '+definitions[s.style].name+' · '+getPreset(s.style,s.preset,definitions)[1]+'\n\n🔥 Выбери интенсивность обработки:',keyboard:intensityKeyboard(s.messageId)};
 if(s.step==='style')return {text:'✦  КОЛЛЕКЦИЯ BY 13TH\n━━━━━━━━━━━━━━━━\n\n'+PHOTO_MODES.ready.prompt,keyboard:styleKeyboard(s.messageId,definitions)};
 if(['details','confirm'].includes(s.step)&&s.style==='custom')return null;
 return {text:(batchItems(s.batchItems)?'📚 Пакет: '+s.batchItems.length+' фото · общий стиль\n\n':'')+'✦  ФОТОГРАФИЯ ПОЛУЧЕНА\n━━━━━━━━━━━━━━━━\n\nКаким будет твой новый образ?\n\n🎨 Готовые стили\nАвторская коллекция by 13th.\n\n✍️ Ваш запрос\nОбработка по твоему описанию.\n\n✨ Профессиональная ретушь\nЖурнальное качество, естественная кожа и узнаваемые лица.\n\nДля обработки изображение будет передано OpenAI.',keyboard:photoModeKeyboard(s.messageId)};
}

export const PERSONAL_STYLE_LIMIT=20;
export const PERSONAL_PROMPT_LIMIT=500;
export function validPersonalStyleId(id){return typeof id==='string'&&/^[a-f0-9]{32}$/.test(id);}
export function personalStyleFields(input){
 const name=typeof input?.name==='string'?input.name.trim():'',prompt=typeof input?.prompt==='string'?input.prompt.trim():'';
 if(!name||name.length>60||/[\r\n\x00-\x1f]/.test(name)||!prompt||prompt.length>PERSONAL_PROMPT_LIMIT||normalizeDraft({details:[prompt]}).details[0]!==prompt)throw Error('PERSONAL_STYLE_INVALID');
 return {name,prompt};
}
export function personalWaitingDraft(row,callbackId){
 const fields=personalStyleFields(row);
 if(!validPersonalStyleId(row.id)||typeof callbackId!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(callbackId))throw Error('PERSONAL_STYLE_INVALID');
 return {...waitingDraft('custom',callbackId),personalStyleId:row.id,personalStyleName:fields.name,personalPrompt:fields.prompt};
}

export const BATCH_MAX=5;
export function validBatchId(id){return typeof id==='string'&&/^batch_[A-Za-z0-9]{1,32}$/.test(id);}
export function batchPhoto(row){
 if(!row||!/^\d{1,16}$/.test(String(row.mid))||typeof row.fileId!=='string'||!row.fileId||row.fileId.length>1024||!['image/jpeg','image/png','image/webp'].includes(row.mime))return null;
 return {mid:String(row.mid),fileId:row.fileId,mime:row.mime};
}
export function batchItems(rows){
 if(!Array.isArray(rows)||rows.length<2||rows.length>BATCH_MAX)return null;
 const items=rows.map(batchPhoto);
 if(items.some(x=>!x)||new Set(items.map(x=>x.mid)).size!==items.length)return null;
 return items;
}
export function batchDraft(parent,rows){
 const items=batchItems(rows);
 if(!validBatchId(parent)||!items)throw Error('BATCH_INVALID');
 return {...newPhotoDraft({messageId:parent,fileId:items[0].fileId,mime:items[0].mime}),batchItems:items};
}
export const BATCH_INPUT_LIST="SELECT mid,file_id AS fileId,mime FROM batch_inputs WHERE user_id=:uid AND batch_id=:batch ORDER BY CAST(mid AS INTEGER) LIMIT 5";
export const BATCH_INPUT_ADD=`INSERT INTO batch_inputs(id,user_id,batch_id,mid,file_id,mime,created_at)
SELECT :uid||':'||:batch||':'||:mid,:uid,:batch,:mid,:file,:mime,:now
WHERE (SELECT count(*) FROM batch_inputs WHERE user_id=:uid AND batch_id=:batch)<5
ON CONFLICT(id) DO NOTHING`;
export const BATCH_INPUT_CLEAR="DELETE FROM batch_inputs WHERE user_id=:uid AND batch_id=:batch";
export const BATCH_INPUT_PRUNE="DELETE FROM batch_inputs WHERE created_at<:before";
