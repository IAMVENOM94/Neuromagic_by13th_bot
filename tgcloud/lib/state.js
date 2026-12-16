import {ARCHIVE_NOTICE} from './archiveModel.js';
import {markArchiveNotice} from './archive.js';
import {batchItems,validBatchId,BATCH_INPUT_PRUNE,BATCH_INPUT_CLEAR} from './photoFlow.js';
import { api, kv, cache, db } from 'sdk';
import {deleteUiMessage,clearNavigation} from './chatCleanup.js';
import {balanceLines} from './balanceModel.js';
import { account, balanceText, isAdmin, tryWelcome } from './accounts.js';
import { economyPolicy,studioAccess } from './economy.js';
import {paidBalance} from './wallet.js';
import { getPreset, normalizeDetails, normalizeIntensity, intensities, MAX_DETAILS, isRefinement } from './styles.js';
export const stateKey = id => 'state:'+id;
export const state = id => kv.get(stateKey(id));
export const save = (id, value) => kv.set(stateKey(id), value, {ttl: 3600});
export const clear = id => kv.delete(stateKey(id));
export const busy = id => cache.get('busy:'+id);
export async function allowed(id) {
 return studioAccess(id);
}
export const say = (id,text,extra={}) => api.sendMessage({chat_id:id,text,...extra});

export async function removePanel(id,s){
 if(!s?.panelId)return;
 // A running generation owns its progress message. Do not remove it here.
 try{if(await busy(id))return;}catch{return;}
 if(await deleteUiMessage(id,s.panelId))return;
 try{await api.editMessageReplyMarkup({chat_id:id,message_id:s.panelId,reply_markup:{inline_keyboard:[]}});}catch{}
}
export async function panel(id,s,text,keyboard,forceNew=false){
 const extra={reply_markup:keyboard||{inline_keyboard:[]}};
 await save(id,s);
 if(s.panelId&&!forceNew){
  try{await api.editMessageText({chat_id:id,message_id:s.panelId,text,...extra});return;}catch{}
 }
 const previousId=s.panelId;
 const sent=await say(id,text,extra);
 const newId=sent?.message_id||sent?.result?.message_id;
 if(newId){
  s.panelId=newId;await save(id,s);
  if(previousId&&previousId!==newId)await removePanel(id,{panelId:previousId});
  await clearNavigation(id,newId);
 }
}
export async function beginBatchIntake(id){
 if(await busy(id)||await state(id))return say(id,'Сначала заверши или отмени текущий выбор (/cancel).');
 const mid='batch_'+Date.now().toString(36)+Math.floor(Math.random()*1e10).toString(36);
 await db.run(BATCH_INPUT_PRUNE,{':before':Date.now()-7200000});
 const result=await panel(id,{messageId:mid,step:'batch_collect',details:[],intensity:'medium'},'📚 ПАКЕТНАЯ ОБРАБОТКА\n\nОтправь от 2 до 5 фотографий по одной или альбомом. Каждая до 10 МБ. Затем нажми «Далее».\nОдин стиль и уточнения для всех. Каждое фото — отдельная генерация.\n\nДо подтверждения списаний нет. Для обработки фото будут переданы OpenAI.\n\n'+ARCHIVE_NOTICE,{inline_keyboard:[[{text:'Далее · выбрать стиль',callback_data:'bn:'+mid}],[{text:'❌ Отмена',callback_data:'x:'+mid}]]},true);
 await markArchiveNotice(id);return result;
}
export async function clearBatchIntake(id,s){if(s?.step==='batch_collect'&&validBatchId(s.messageId))await db.run(BATCH_INPUT_CLEAR,{':uid':id,':batch':s.messageId});}
export async function confirm(id,s,styleName,forceNew=false,suffix=''){
 s.step='confirm';
 if(s.style==='custom'&&typeof s.personalStyleName==='string'&&s.personalStyleName)styleName='✦ '+s.personalStyleName;
 const p=getPreset(s.style,s.preset);
 const details=normalizeDetails(s.details);
 const lines=details.length?details.map((d,i)=>(i+1)+'. '+d).join('\n'):'Нет дополнительных уточнений';
 const mid=s.messageId;
 await tryWelcome(id);
 const a=await account(id),admin=await isAdmin(id),remaining=balanceText(a,admin),economy=await economyPolicy();
 const paid=!admin?await paidBalance(id).catch(()=>null):0;
 const batch=batchItems(s.batchItems),count=batch?.length||1;
 const rows=[
  !admin&&economy.creditMode&&(a.testCredits+(paid??0)<count)?[{text:'⭐ Пополнить баланс',callback_data:'shop_stars'}]:[{text:batch?'✨ Обработать '+count+' фото':'✨ Создать портрет',callback_data:'g:'+mid}],
  [{text:'➕ Добавить уточнение',callback_data:'e:'+mid},{text:'🧹 Очистить',callback_data:'c:'+mid}],
  s.style==='custom'?[{text:'⬅️ Способ обработки',callback_data:'m:'+mid+':back'}]:[{text:'🔥 Интенсивность',callback_data:'h:'+mid},{text:'🎨 Другой стиль',callback_data:'v:'+mid}],
  [{text:'❌ Отмена',callback_data:'x:'+mid}]
 ];
 if(batch){
  const free=Math.min(a.testCredits,count),paidNeeded=count-free;
  return panel(id,s,'✦ ПАКЕТ · '+count+' ФОТО\n━━━━━━━━━━━━━━━━\n\nСтиль: '+styleName+'\nОбраз: '+(p?.[1]||'Индивидуальный')+(s.style==='custom'?'':'\nИнтенсивность: '+intensities[normalizeIntensity(s.intensity)].label)+'\n\nОбщие уточнения ('+details.length+'/'+MAX_DETAILS+'):\n'+lines+'\n\nСтоимость: '+(admin||!economy.creditMode?'без списания личных кредитов':count+' генераций (бесплатные/подарочные: '+free+', общий кошелёк: '+paidNeeded+')')+'\n'+(admin?'Доступ администратора':balanceLines(a,paid,false))+'\n\nКаждое фото обрабатывается отдельно. 9:16 · PNG. Запуск только после подтверждения.'+suffix,{inline_keyboard:rows},forceNew);
 }
 await panel(id,s,'✦  ТВОЙ БУДУЩИЙ ОБРАЗ\n━━━━━━━━━━━━━━━━\n\n🎨 Стиль: '+styleName+'\n✨ Образ: '+(p?.[1]||'Индивидуальный')+(s.style==='custom'?'':'\nИнтенсивность: '+intensities[normalizeIntensity(s.intensity)].label)+'\n\n'+(s.style==='custom'?'Ваш запрос (':'Уточнения (')+details.length+'/'+MAX_DETAILS+'):\n'+lines+(isRefinement(s)?'\n\n✏️ Свободное редактирование: исходный текст без шаблонов.':details.length?'\n\n✏️ Свободные уточнения сохранены в исходной формулировке.':'')+(isRefinement(s)?'\n\n':'\n\n🔒 Лицо, возраст и пропорции сохраняем. Макияж и укладка в авторских образах подстраиваются под стиль, если не попросишь сохранить их.\n')+'9:16 • высокое качество • PNG\n\n'+(admin?'Доступ: '+remaining:balanceLines(a,paid,false))+'\n\n'+(admin?'👑 Бесплатно для администратора. Аварийная пауза и бюджет API сохраняются.':'Суточного лимита нет. Генерации расходуются по балансу.'+(economy.creditMode?'\n'+(a.testCredits>0?'Списывается 1 бесплатная или подарочная генерация. Баланс: '+a.testCredits:paid===null?'Баланс генераций недоступен.':paid>0?'Списывается 1 генерация с общего баланса: '+paid:'Нет доступных кредитов.'):''))+suffix,{inline_keyboard:rows},forceNew);
}
export async function askDetails(id,s,forceNew=false,suffix=''){
 s.step='details';
 const rows=[];
 if((s.style!=='custom'&&!s.customConcept)||normalizeDetails(s.details).length)rows.push([{text:'✅ К подтверждению',callback_data:'d:'+s.messageId}]);
 if(s.style==='custom')rows.push([{text:'⬅️ Способ обработки',callback_data:'m:'+s.messageId+':back'}]);
 rows.push([{text:'❌ Отмена',callback_data:'x:'+s.messageId}]);
 return panel(id,s,(s.style==='custom'&&!normalizeDetails(s.details).length?'✦  ТВОЯ ИДЕЯ\n━━━━━━━━━━━━━━━━\n\n✍️ Расскажи, как обработать фото (до 500 символов).\n\nНапример: журнальная ретушь, мягкое освещение, тёплая цветокоррекция.\nНеуказанные детали сохраняем. Генерация начнётся только после подтверждения.':'✏️ Напиши уточнение своими словами (до 500 символов).\nМожно отправить ещё сообщения до подтверждения. Все пожелания сохраняются.\nПлатный запрос пока не запускается.')+suffix,{inline_keyboard:rows},forceNew);
}
