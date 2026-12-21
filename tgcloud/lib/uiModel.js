import {MEMBER_WEB_URL,ADMIN_WEB_URL} from './nativeAdminModel.js';
import {normalizeAccount} from './accountModel.js';
import {balanceSummary} from './balanceModel.js';
import {ARCHIVE_NOTICE} from './archiveModel.js';

export const BRAND_BANNER_URL=ADMIN_WEB_URL+'neuromagic-welcome.jpg?v=1';
// Separate from the legacy disk banner so a cached old file_id cannot hide a new release.
export const BRAND_BANNER_KEY='studio:brand-banner:v1';

export function welcomeText({member=false,account=null,paid=null,admin=false}={}){
 const heading='✦ Нейромагия | by 13th\nТвоя AI-фотостудия в Telegram';
 const intro='Авторские образы, журнальная ретушь, фоторедактор, стикеры и логотипы.';
 if(!member)return heading+'\n\n'+intro+'\n\nОткрыта витрина. Генерации пока доступны участникам тестирования; оплата недоступна.';
 const a=normalizeAccount(account),b=balanceSummary(a,paid,admin);
 const status=admin?'👑 Администратор · генерации бесплатно':
  '💎 Баланс: '+(b.total===null?'не удалось загрузить':b.total+' кр.')+'\nБесплатные и подарочные: '+b.free+' · Кошелёк: '+(b.paid===null?'недоступен':b.paid);
 return heading+'\n\n'+intro+'\n\n'+status+'\n📸 Готовых работ: '+a.completed+
  '\n\n🔒 '+ARCHIVE_NOTICE+'\n\n'+
  'Не открывается студия? /photo — фото · /shop — оплата\n/status — прогресс · /paysupport — помощь\n/commands — все команды.';
}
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
 const rows=[
  [{text:'✦ Открыть Нейромагию',web_app:{url:MEMBER_WEB_URL}}],
  [{text:'💎 Баланс',web_app:{url:MEMBER_WEB_URL+'&tab=wallet'}},{text:'🛟 Помощь',web_app:{url:MEMBER_WEB_URL+'&tab=more'}}],
  [uiButton('🔄 Сброс генерации','generation_reset')]
 ];
 if(admin)rows.push([uiButton('⚙️ Админ-панель','admin_web')],[uiButton('Управление в чате','admin')]);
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
