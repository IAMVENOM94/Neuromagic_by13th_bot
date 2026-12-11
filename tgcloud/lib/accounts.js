import {api,kv,cache} from 'sdk';
import {styles,getPreset} from './styles.js';
import {economyPolicy} from './economy.js';
import {normalizeAccount,reserveAccount,completeAccount,claimAccount,releaseAccount,adminIds,HISTORY_LIMIT,quota,grantTestCredits} from './accountModel.js';
const key=id=>'account:v1:'+id;
export async function account(id){return normalizeAccount(await kv.get(key(id)));}
async function mutate(id,fn){
 const lock='account:mutex:'+id;
 // A short mutex serializes account changes (admin edits and generation bookkeeping).
 const token=String(Date.now())+':'+String(Math.random());
 if(!await cache.add(lock,token,{ttl:30}))throw Error('ACCOUNT_BUSY');
 try{
  const current=await account(id);
  const next=fn(current);
  if(next)await kv.set(key(id),next);
  return next;
 }finally{if(String(await cache.get(lock))===token)await cache.delete(lock);}
}
export async function reserveGeneration(id,mid){
 let result;const p=await economyPolicy();
 await mutate(id,a=>{result=reserveAccount(a,mid,Date.now(),p.creditMode);return result.ok?result.account:null;});
 return result;
}
export async function claimGeneration(id,mid){
 let result;await mutate(id,a=>{result=claimAccount(a,mid);return result.ok?result.account:null;});return result.ok;
}
export async function releaseGeneration(id,mid){
 let result;await mutate(id,a=>{result=releaseAccount(a,mid);return result.ok?result.account:null;});return result.ok;
}
export async function recordDelivered(id,mid,doc,style,recipe){
 const fileId=doc?.document?.file_id||doc?.result?.document?.file_id;
 return mutate(id,a=>completeAccount(a,mid,{fileId,style,preset:recipe?.preset||'',at:Date.now()}));
}
export const balanceText=a=>{const q=quota(a);return q.remaining+' из '+q.limit;};
export const limitMessage='На сегодня использованы все 5 генераций. Лимит обновится в 00:00 по Москве. Готовые работы доступны в истории.';
export async function isAdmin(id){return adminIds(await kv.get('private:config')).includes(id);}
const btn=(text,callback_data)=>({text,callback_data});
const send=(id,text,rows)=>api.sendMessage({chat_id:id,text,...(rows?{reply_markup:{inline_keyboard:rows}}:{})});
export async function showProfile(id){
 const a=await account(id);
 const rows=[[btn('🖼 Мои работы','history')],[btn('📊 Лимит на сегодня','balance')]];
 if(await isAdmin(id))rows.push([btn('⚙️ Админ-панель','admin')]);
 rows.push([btn('📸 Создать портрет','create')]);
 return send(id,'👤 Личный кабинет\n\nTelegram ID: '+id+'\nДоступ: закрытое тестирование\nДоступно сегодня: '+balanceText(a)+'\nТестовые кредиты: '+a.testCredits+'\nПодтверждённых запусков: '+a.started+'\nГотовых работ: '+a.completed+'\nВ истории: '+a.history.length,rows);
}
export async function showBalance(id){
 const a=await account(id),q=quota(a),p=await economyPolicy();
 const minutes=Math.max(0,Math.ceil((q.resetAt-Date.now())/60000));
 return send(id,'📊 Суточный лимит\n\n'+('🟢'.repeat(q.remaining)+ '⚪'.repeat(q.used))+'\nДоступно: '+q.remaining+' из '+q.limit+'\nТестовые кредиты: '+a.testCredits+(p.creditMode?' (расходуются при запуске)':' (режим выключен)')+'\nИспользовано: '+q.used+'\nОбновление в 00:00 по Москве (примерно через '+Math.floor(minutes/60)+' ч '+minutes%60+' мин).\n\nЛимит одинаковый для всех. Неиспользованные попытки не накапливаются. Скачивание готовых работ не расходует лимит. При сбое до отправки запроса попытка возвращается, если сбой удалось зафиксировать. При неизвестном результате повтор не запускается.',[[btn('👤 Профиль','profile')]]);
}
export async function showHistory(id){
 const a=await account(id);
 const rows=a.history.map((w,i)=>[btn((i+1)+'. '+(styles[w.style]?.name||'Портрет')+(getPreset(w.style,w.preset)?.[1]?' · '+getPreset(w.style,w.preset)[1]:'')+' · '+new Date(w.at).toISOString().slice(0,10),'work:'+w.mid)]);
 if(rows.length)rows.push([btn('🗑 Очистить историю','history_clear')]);
 rows.push([btn('👤 Профиль','profile')]);
 return send(id,'🖼 Мои работы\n\n'+(a.history.length?'Последние '+a.history.length+' работ. Нажми, чтобы получить оригинальный PNG без новой генерации.':'История пока пуста. Новые работы появятся после успешной обработки.')+'\nХраним до '+HISTORY_LIMIT+' ссылок на файлы Telegram, не сами изображения.',rows);
}
export async function resendWork(id,mid){
 const a=await account(id);
 const w=a.history.find(x=>x.mid===String(mid));
 if(!w)return send(id,'Работа не найдена в твоей истории.');
 try{return await api.sendDocument({chat_id:id,document:w.fileId,caption:'✨ '+(styles[w.style]?.name||'Нейромагия')+'\nОригинал из истории. Новый запрос OpenAI не отправлен.'});}
 catch{return send(id,'Файл недоступен в Telegram. Новый платный запрос не отправлен.');}
}
export async function clearHistory(id){await mutate(id,a=>({...a,history:[]}));return send(id,'История в боте очищена. Сообщения в Telegram и кратковременные настройки повтора не удалены.',[[btn('👤 Профиль','profile')]]);}
export function confirmClearHistory(id){return send(id,'Удалить ссылки на все работы из личного кабинета? Уже отправленные файлы в чате сохранятся.',[[btn('Да, очистить','history_clear_yes')],[btn('Отмена','history')]]);}
export async function showAdmin(id){
 const cfg=await kv.get('private:config');
 if(!adminIds(cfg).includes(id))return send(id,'Нет доступа.');
 const ids=Array.isArray(cfg.allowedIds)?cfg.allowedIds:[];
 const lines=[];for(const uid of ids.slice(0,20)){const a=await account(uid);lines.push(uid+' — осталось '+balanceText(a)+'; готово '+a.completed);}
 return send(id,'⚙️ Админ-панель\n\nЗакрытый тест. Разрешённых аккаунтов: '+ids.length+'\n'+lines.join('\n')+(ids.length>20?'\nПоказаны первые 20.':'')+'\n\nОбщий для всех лимит: 5 генераций на человека в сутки. Сброс в 00:00 по Москве. Продажи отключены. Настройки экономики доступны отдельно.',[[btn('📊 Экономика','economy')],[btn('👤 Профиль','profile')]]);
}

export async function grantCreditsCommand(id,text){
 const cfg=await kv.get('private:config');if(!adminIds(cfg).includes(id))return send(id,'Нет доступа.');
 const m=/^\/credits_add\s+(\d{1,16})\s+(\d{1,6})$/.exec(String(text).trim());
 if(!m||!cfg.allowedIds.includes(Number(m[1])))return send(id,'Формат: /credits_add ID N (только разрешённые участники).');
 try{const a=await mutate(Number(m[1]),x=>grantTestCredits(x,Number(m[2])));return send(id,'✅ Тестовых кредитов у '+m[1]+': '+a.testCredits+'. Это не оплаченный баланс.');}
 catch{return send(id,'Не удалось начислить тестовые кредиты.');}
}
