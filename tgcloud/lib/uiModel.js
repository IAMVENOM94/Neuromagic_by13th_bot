import {MEMBER_WEB_URL} from './nativeAdminModel.js';
// Screen navigation is separate from portrait draft panels and payment actions.
export function screenPayload(id,text,rows=[]){
 return {chat_id:id,text,reply_markup:{inline_keyboard:rows}};
}
export async function renderScreenWith(api,id,text,rows=[],mid=null){
 const payload=screenPayload(id,text,rows);
 if(Number.isSafeInteger(mid)&&mid>0){
  try{return await api.editMessageText({...payload,message_id:mid});}
  catch(e){
   if(/message is not modified/i.test(String(e?.message||e)))return;
   // Old/deleted messages may not be editable. Send a fresh screen, no state changes.
  }
 }
 const sent=await api.sendMessage(payload);
 if(Number.isSafeInteger(mid)&&mid>0&&typeof api.editMessageReplyMarkup==='function')try{await api.editMessageReplyMarkup({chat_id:id,message_id:mid,reply_markup:{inline_keyboard:[]}});}catch{}
 return sent;
}
export const uiButton=(text,callback_data)=>({text,callback_data});
export const homeRow=()=>[uiButton('⌂ Главное меню','public_menu')];
export const section=(name,body)=>name+'\n━━━━━━━━━━━━━━━━\n\n'+body;
export const STYLE_INFO=Object.freeze({
 magic:{title:'Магия тотемов',description:'Ночной лес, лунный свет, мистический туман и дух животного. Фотореалистичный авторский стиль.'},
 art1:{title:'Fantasy Art',description:'Детализированная художественная прорисовка, магические существа, живописная светотень и изящные орнаменты.'},
 winter:{title:'Зимняя нежность',description:'Снежная сказка, серебристый свет, мягкое боке и деликатная зимняя палитра.'},
 fairy:{title:'Сказочные персонажи',description:'Волшебный образ, костюм и окружение в духе сказочного кинематографа.'},
 cinema:{title:'Кинематограф',description:'Выразительный свет, глубокие цвета и атмосферный кадр в стилистике кино.'},
 dark:{title:'Тёмное фэнтези',description:'Готическая атмосфера, лунный туман, тёмная магия и драматический свет.'},
 mafia:{title:'Мафия',description:'Характерный образ, кинематографическая атмосфера и уверенная подача.'},
 custom:{title:'Ваш запрос',description:'Опиши собственную идею, настроение, окружение и детали.'}
});
export function styleInfo(key,definitions){
 if(definitions&&Object.hasOwn(definitions,key)&&typeof definitions[key].description==='string')return {title:definitions[key].name,description:definitions[key].description||'Авторская коллекция студии.'};
 return Object.hasOwn(STYLE_INFO,key)?STYLE_INFO[key]:null;
}
// Future service modules remain disabled until their actual engines are ready.
export const STUDIO_SECTIONS=Object.freeze([
 Object.freeze({id:'photo',title:'🖼 Работа с фото',action:'create',enabled:true}),
 Object.freeze({id:'video',title:'🎬 Работа с видео',action:'create_video',enabled:false}),
 Object.freeze({id:'music',title:'🎵 Работа с музыкой',action:'create_music',enabled:false})
]);
export function serviceRows(){return STUDIO_SECTIONS.filter(s=>s.enabled).map(s=>[uiButton(s.title,s.action)]);}
export function photoMenuRows(){return [[uiButton('🎨 Готовые стили','photo_ready')],[uiButton('✍️ Ваш запрос','photo_custom')],[uiButton('✨ Профессиональная ретушь','photo_retouch')],[uiButton('🛠 Умный фоторедактор','photo_editor')],[uiButton('📚 Пакетная обработка','photo_batch')],homeRow()];}
export function memberRows(admin=false){
 const rows=[[{text:'✦ Открыть Нейромагию',web_app:{url:MEMBER_WEB_URL}}],...serviceRows(),[{text:'🎨 Коллекции',web_app:{url:MEMBER_WEB_URL+'&tab=catalog'}},uiButton('💎 Тарифы','shop')],[{text:'👤 Кабинет',web_app:{url:MEMBER_WEB_URL}},uiButton('🖼 Мои работы','history')],[uiButton('📜 История покупок','purchases'),uiButton('🛟 Помощь','support')],[uiButton('🎁 Пригласить друзей','referral'),uiButton('ℹ️ О студии','about')]];
 rows.push([uiButton('🔄 Полный сброс генерации','generation_reset')]);
 if(admin)rows.push([uiButton('⚙️ Управление студией','admin')]);
 return rows;
}

export async function renderHomeWith(api,id,text,rows,mid,photo){
 if(!photo||text.length>1024)return renderScreenWith(api,id,text,rows,mid);
 const payload={chat_id:id,photo,caption:text,reply_markup:{inline_keyboard:rows}};
 if(Number.isSafeInteger(mid)&&mid>0){
  try{return await api.editMessageMedia({chat_id:id,message_id:mid,media:{type:'photo',media:photo,caption:text},reply_markup:payload.reply_markup});}
  catch(e){if(/message is not modified/i.test(String(e?.message||e)))return;}
 }
 let sent;
 try{sent=await api.sendPhoto(payload);}catch{return renderScreenWith(api,id,text,rows,mid);}
 if(Number.isSafeInteger(mid)&&mid>0)try{await api.deleteMessage({chat_id:id,message_id:mid});}catch{try{await api.editMessageReplyMarkup({chat_id:id,message_id:mid,reply_markup:{inline_keyboard:[]}});}catch{}}
 return sent;
}
