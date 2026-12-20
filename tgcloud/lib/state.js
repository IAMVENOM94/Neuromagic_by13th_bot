import {batchItems,validBatchId,BATCH_INPUT_CLEAR,editorTool} from './photoFlow.js';
import { api, kv, cache, db } from 'sdk';
import {deleteUiMessage,clearNavigation} from './chatCleanup.js';
import {balanceLines} from './balanceModel.js';
import { account, balanceText, hasUnlimitedGeneration, tryWelcome } from './accounts.js';
import { economyPolicy,studioAccess,publishedStyles } from './economy.js';
import {paidBalance} from './wallet.js';
import { getPreset, normalizeDetails, normalizeIntensity, intensities, MAX_DETAILS, isRefinement,stylePrice } from './styles.js';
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
export async function clearBatchIntake(id,s){if(s?.step==='batch_collect'&&validBatchId(s.messageId))await db.run(BATCH_INPUT_CLEAR,{':uid':id,':batch':s.messageId});}
export async function confirm(id,s,styleName,forceNew=false,suffix=''){
 s.step='confirm';
 if(s.mode==='sticker')styleName='Доработка стикера';
 if(s.mode==='editor'&&editorTool(s.editorTool))styleName=editorTool(s.editorTool).title;
 if(s.style==='custom'&&typeof s.personalStyleName==='string'&&s.personalStyleName)styleName='✦ '+s.personalStyleName;
 const definitions=await publishedStyles();
 if(s.style!=='custom'&&Object.hasOwn(definitions,s.style))styleName=definitions[s.style].name;
 const p=getPreset(s.style,s.preset,definitions);
 const details=normalizeDetails(s.details);
 const lines=details.length?details.map((d,i)=>(i+1)+'. '+d).join('\n'):'Нет дополнительных уточнений';
 const mid=s.messageId;
 await tryWelcome(id);
 const a=await account(id),admin=await hasUnlimitedGeneration(id),remaining=balanceText(a,admin),economy=await economyPolicy();
 const paid=!admin?await paidBalance(id).catch(()=>null):0;
 const batch=batchItems(s.batchItems),count=batch?.length||1,{price,exclusive}=stylePrice(s.style,definitions),total=price*count;
 const free=exclusive?0:Math.min(a.testCredits,total),paidNeeded=total-free;
 const charged=!admin&&(economy.creditMode||exclusive);
 s.priceQuote={price,exclusive,charged};
 const costText=!charged?'без списания личных кредитов':total+' кр. (бесплатные/подарочные: '+free+', общий кошелёк: '+paidNeeded+')'+(exclusive?' · только общий кошелёк':'');
 const rows=[
  charged&&((exclusive?0:a.testCredits)+(paid??0)<total)?[{text:'⭐ Пополнить баланс',callback_data:'shop_stars'}]:[{text:batch?'✨ Обработать '+count+' фото':s.mode==='sticker'?'✨ Доработать стикер':'✨ Создать портрет',callback_data:'g:'+mid}],
  [{text:'➕ Добавить уточнение',callback_data:'e:'+mid},{text:'🧹 Очистить',callback_data:'c:'+mid}],
  s.mode==='sticker'?[]:s.mode==='editor'?[{text:'⬅️ Инструменты',callback_data:'et:'+mid+':back'}]:s.style==='custom'?[{text:'⬅️ Способ обработки',callback_data:'m:'+mid+':back'}]:[{text:'🔥 Интенсивность',callback_data:'h:'+mid},{text:'🎨 Другой стиль',callback_data:'v:'+mid}],
  [{text:'❌ Отмена',callback_data:'x:'+mid}]
 ];
 if(s.mode==='sticker')return panel(id,s,'✦ ДОРАБОТКА СТИКЕРА\n━━━━━━━━━━━━━━━━\n\nПожелания ('+details.length+'/'+MAX_DETAILS+'):\n'+lines+'\n\n1:1 • PNG • прозрачный фон\nИсходный стикер сохраняется, правки применяются к его копии.\n\nСтоимость: '+costText+'\n'+(admin?'Доступ администратора':balanceLines(a,paid,false))+suffix,{inline_keyboard:rows.filter(row=>row.length)},forceNew);
 if(batch){
  return panel(id,s,'✦ ПАКЕТ · '+count+' ФОТО\n━━━━━━━━━━━━━━━━\n\nСтиль: '+styleName+'\nОбраз: '+(p?.[1]||'Индивидуальный')+(s.style==='custom'?'':'\nИнтенсивность: '+intensities[normalizeIntensity(s.intensity)].label)+'\n\nОбщие уточнения ('+details.length+'/'+MAX_DETAILS+'):\n'+lines+'\n\nСтоимость: '+costText+'\n'+(admin?'Доступ администратора':balanceLines(a,paid,false))+'\n\nКаждое фото обрабатывается отдельно. 9:16 · PNG. Запуск только после подтверждения.'+suffix,{inline_keyboard:rows},forceNew);
 }
 await panel(id,s,'✦  ТВОЙ БУДУЩИЙ ОБРАЗ\n━━━━━━━━━━━━━━━━\n\n🎨 Стиль: '+styleName+'\n✨ Образ: '+(p?.[1]||'Индивидуальный')+(s.style==='custom'?'':'\nИнтенсивность: '+intensities[normalizeIntensity(s.intensity)].label)+'\n\n'+(s.style==='custom'?'Ваш запрос (':'Уточнения (')+details.length+'/'+MAX_DETAILS+'):\n'+lines+(isRefinement(s)?'\n\n✏️ Свободное редактирование: исходный текст без шаблонов.':details.length?'\n\n✏️ Свободные уточнения сохранены в исходной формулировке.':'')+(isRefinement(s)?'\n\n':'\n\n🔒 Лицо, возраст и пропорции сохраняем. Макияж и укладка в авторских образах подстраиваются под стиль, если не попросишь сохранить их.\n')+'9:16 • высокое качество • PNG\n\n'+(admin?'Доступ: '+remaining:balanceLines(a,paid,false))+'\n\n'+(admin?'👑 Бесплатно для администратора. Аварийная пауза и бюджет API сохраняются.':'Суточного лимита нет. Генерации расходуются по балансу.'+(charged?'\nСтоимость: '+costText:''))+suffix,{inline_keyboard:rows},forceNew);
}
export async function askDetails(id,s,forceNew=false,suffix=''){
 s.step='details';
 const rows=[];
 if((s.style!=='custom'&&!s.customConcept)||normalizeDetails(s.details).length)rows.push([{text:'✅ К подтверждению',callback_data:'d:'+s.messageId}]);
 if(s.mode==='editor')rows.push([{text:'⬅️ Инструменты',callback_data:'et:'+s.messageId+':back'}]);
 else if(s.style==='custom'&&s.mode!=='sticker')rows.push([{text:'⬅️ Способ обработки',callback_data:'m:'+s.messageId+':back'}]);
 rows.push([{text:'❌ Отмена',callback_data:'x:'+s.messageId}]);
 return panel(id,s,(s.mode==='sticker'?'✦ ДОРАБОТКА СТИКЕРА\n━━━━━━━━━━━━━━━━\n\nОпиши, что изменить (до 500 символов). Например: текст в руке, добавь эмоцию, поменяй цвет букв. Сохраняем квадратный PNG и прозрачность за пределами стикера. Запуск только после подтверждения.':s.mode==='editor'&&editorTool(s.editorTool)?'✦ '+editorTool(s.editorTool).title+'\n━━━━━━━━━━━━━━━━\n\n'+editorTool(s.editorTool).ask+'\n\nДо 500 символов за сообщение, до 7 уточнений. Неуказанные детали сохраняем по возможности. Запуск только после подтверждения.':s.style==='custom'&&!normalizeDetails(s.details).length?'✦  ТВОЯ ИДЕЯ\n━━━━━━━━━━━━━━━━\n\n✍️ Расскажи, как обработать фото (до 500 символов).\n\nНапример: журнальная ретушь, мягкое освещение, тёплая цветокоррекция.\nНеуказанные детали сохраняем. Генерация начнётся только после подтверждения.':'✏️ Напиши уточнение своими словами (до 500 символов).\nМожно отправить ещё сообщения до подтверждения. Все пожелания сохраняются.\nПлатный запрос пока не запускается.')+suffix,{inline_keyboard:rows},forceNew);
}
