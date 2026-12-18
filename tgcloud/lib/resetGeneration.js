import {api,cache,kv} from 'sdk';
import {allowed,state,clear,removePanel,say,clearBatchIntake} from './state.js';
import {resetLocal,isBatchParent,batchRunKey,batchParent} from './resetModel.js';
import {releaseGeneration} from './accounts.js';
import {noteStudioJob} from './generation.js';
export async function resetPrompt(id){
 if(!await allowed(id))return say(id,'Нет доступа.');
 const lock=await cache.get('busy:'+id);
 if(lock==null)return resetGeneration(id,'idle');
 return say(id,'🔄 Полный сброс генерации\n\nТекущий выбор и ожидание результата будут сброшены. Уже отправленные запросы OpenAI могут завершиться и быть оплачены. Если запрос ещё не был запущен, зарезервированная генерация возвращается. История, баланс и файлы на Диске не удаляются.',{reply_markup:{inline_keyboard:[[{text:'Подтвердить сброс',callback_data:'generation_reset:'+String(lock)}],[{text:'Отмена',callback_data:'public_menu'}]]}});
}
export async function resetGeneration(id,expected){
 if(!await allowed(id))return say(id,'Нет доступа.');
 const mutex='reset:mutex:'+id;
 if(!await cache.add(mutex,'1',{ttl:30}))return say(id,'Сброс уже выполняется.');
 try{
 const draft=await state(id);
 const lock=await cache.get('busy:'+id);
 if((lock==null&&expected!=='idle')||(lock!=null&&String(lock)!==String(expected)))return say(id,'Задача изменилась. Нажми кнопку сброса ещё раз.');
 const group=isBatchParent(expected)?await kv.get(batchRunKey(id,expected),{consistent:true}):null;
 const result=await resetLocal({cache,kv},id,expected);
 if(result==='changed')return say(id,'Задача изменилась. Проверь /status.');
 let restored=false;
 if(result==='reset'){
  const mids=group?.children?.filter(mid=>batchParent(mid)===String(expected))||[String(expected)];
  for(const mid of mids)try{restored=(await releaseGeneration(id,mid))||restored;}catch{}
  await noteStudioJob(id,expected,'Генерация сброшена');
 }
 // Do not clear a newly arrived draft.
 const latest=await state(id);
 if(draft&&latest&&String(draft.messageId)===String(latest.messageId)){try{await clearBatchIntake(id,draft);}catch{}await clear(id);try{await removePanel(id,draft);}catch{}}
 if(result==='reset'){
  try{const mid=await cache.get('progress:'+id+':'+expected);if(mid)await api.editMessageText({chat_id:id,message_id:mid,text:'🔄 Генерация сброшена. Отправь новое фото.',reply_markup:{inline_keyboard:[]}});}catch{}
 }
 return say(id,'✅ Сброс выполнен. Отправь новую фотографию.'+(result==='reset'?(restored?'\nНезапущенные зарезервированные попытки освобождены, если возврат подтверждён. Проверь /wallet.':'\nСтарый запрос OpenAI не повторяется. При неизвестном результате возможные расходы сохраняются.'):''),{reply_markup:{inline_keyboard:[[{text:'⌂ Главное меню',callback_data:'public_menu'}]]}});
 }catch{return say(id,'Не удалось подтвердить сброс. Проверь /status перед новым запуском.');}
 finally{try{await cache.delete(mutex);}catch{}}
}
