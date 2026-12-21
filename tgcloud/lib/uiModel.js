import {MEMBER_WEB_URL} from './nativeAdminModel.js';
import {ARCHIVE_NOTICE} from './archiveModel.js';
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
  [{text:'💎 Баланс',web_app:{url:MEMBER_WEB_URL+'&tab=wallet'}},uiButton('📖 Гайд','guide')],
  [{text:'🛟 Помощь',web_app:{url:MEMBER_WEB_URL+'&tab=more'}}]
 ];
 if(admin)rows.push([uiButton('⚙️ Админ-панель','admin_web'),uiButton('Управление в чате','admin')]);
 return rows;
}


export function memberHomeText(a,paid,admin=false){
 const free=Number.isSafeInteger(a.testCredits)?a.testCredits:0;
 const known=Number.isSafeInteger(paid)&&paid>=0;
 const status=admin?'👑 Администратор · бесплатные генерации':
  '💎 Доступно: '+(known?free+paid:'баланс уточняется')+'\n🎁 Бесплатные и подарочные: '+free;
 return '✦ НЕЙРОМАГИЯ | by 13th\nТворческая AI-студия\n\nТвоя фантазия. Твои правила. Твоя магия.\n\n'+
  status+'\n🖼 Готовых портретов: '+a.completed+'\n\nСоздавай портреты, ретушируй фото, придумывай логотипы и стикеры.\n\nНажми «Открыть Нейромагию», чтобы начать.\n\n'+ARCHIVE_NOTICE;
}
const GUIDE=Object.freeze({
 start:{name:'Первый результат',body:'1. Открой Нейромагию.\n2. Выбери инструмент: фото или графика.\n3. Загрузи фото или опиши идею — в зависимости от инструмента.\n4. Выбери стиль, формат и уточнения.\n5. Рассчитай стоимость и подтверди запуск.\n6. Дождись результата и скачай его в галерее или получи в чате.\n\nСовет: выбирай чёткое фото с хорошим светом. Укажи, что нужно изменить и что сохранить.'},
 tools:{name:'Инструменты',body:'• Готовые стили — авторские коллекции образов.\n• Свой запрос — напиши, какой результат хочешь.\n• Ретушь — деликатная обработка портрета.\n• Редактор — фон, свет, цвет, одежда и другие доступные инструменты.\n• Пакет/фотосессия — серия из 2–5 кадров.\n• Графика — статичные логотипы и стикеры из идеи или изображения.\n\nПример: «Замени фон на ночной лес, сохрани лицо, позу и одежду». AI старается сохранять внешность, но не гарантирует точного совпадения.'},
 balance:{name:'Баланс и оплата',body:'5 приветственных генераций выдаются один раз на аккаунт. Суточного лимита нет: доступ зависит от баланса и выбранного инструмента.\n\nПеред запуском проверь стоимость. Пополнение — в разделе «Баланс», доступные способы отображаются при оплате.\n\n/shop — пакеты\n/purchases — покупки\n/paysupport — помощь с оплатой'},
 gallery:{name:'Галерея и доработка',body:'Готовые работы ищи в галерее: открой нужный результат, скачай оригинал или отправь его в чат. Используй проекты, избранное и версии, когда они доступны.\n\nЕсли нужна доработка — выбери результат и опиши изменения. Новый запуск может расходовать генерации; просмотр и скачивание уже готовой работы — нет.'},
 privacy:{name:'Фото и конфиденциальность',body:'Загружай только изображения, которые имеешь право обрабатывать. При генерации исходник передаётся OpenAI.\n\n'+ARCHIVE_NOTICE+'\n\nСохранение в архив можно отключить отдельно от генерации.'},
 troubleshooting:{name:'Если что-то не работает',body:'Если Mini App не открывается, используй /photo для обработки в чате. Команда /status показывает прогресс. Не запускай ту же задачу повторно, пока не выяснен её результат.\n\n/reset — сброс текущей генерации с подтверждением. Он не очищает баланс и историю; уже начатый запрос может быть выполнен поставщиком, автоматический возврат не гарантирован.\n\n/commands — все команды.\n/paysupport — помощь с оплатой.'}
});
export function guideAction(data){
 return data==='guide'||(typeof data==='string'&&data.startsWith('guide:')&&Object.hasOwn(GUIDE,data.slice(6)));
}
export function guidePage(topic='',member=false){
 if(!Object.hasOwn(GUIDE,topic)){
  const rows=Object.entries(GUIDE).map(([id,g])=>[uiButton(g.name,'guide:'+id)]);
  return {text:section('📖 ГАЙД ПО НЕЙРОМАГИИ','Выбери раздел. Здесь всё, что нужно для первого результата и работы со студией.'),rows:[...rows,homeRow()]};
 }
 const g=GUIDE[topic], rows=[];
 if(topic==='troubleshooting'&&member)rows.push([uiButton('🔄 Сброс генерации','generation_reset')]);
 if(topic==='troubleshooting'||topic==='balance')rows.push([uiButton('🛟 Помощь с оплатой','support')]);
 if(topic==='privacy'&&member)rows.push([uiButton('Настройки архива','archive')]);
 rows.push([uiButton('‹ Все разделы','guide')],homeRow());
 return {text:section('📖 '+g.name,g.body),rows};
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

