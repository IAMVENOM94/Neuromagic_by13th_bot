import {api,kv,cache} from 'sdk';
import {styles,getPreset} from './styles.js';
import {normalizeAccount,reserveAccount,completeAccount,setCredits,addCredits,adminIds,parseCreditCommand,HISTORY_LIMIT} from './accountModel.js';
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
export async function reserveCredit(id,mid){
 let result;
 await mutate(id,a=>{result=reserveAccount(a,mid);return result.ok?result.account:null;});
 return result;
}
export async function recordDelivered(id,mid,doc,style,recipe){
 const fileId=doc?.document?.file_id||doc?.result?.document?.file_id;
 return mutate(id,a=>completeAccount(a,mid,{fileId,style,preset:recipe?.preset||'',at:Date.now()}));
}
export const balanceText=a=>a.credits===null?'Без внутреннего лимита':String(a.credits)+' генераций';
export async function isAdmin(id){return adminIds(await kv.get('private:config')).includes(id);}
const btn=(text,callback_data)=>({text,callback_data});
const send=(id,text,rows)=>api.sendMessage({chat_id:id,text,...(rows?{reply_markup:{inline_keyboard:rows}}:{})});
export async function showProfile(id){
 const a=await account(id);
 const rows=[[btn('🖼 Мои работы','history')],[btn('💎 Баланс','balance')]];
 if(await isAdmin(id))rows.push([btn('⚙️ Админ-панель','admin')]);
 rows.push([btn('📸 Создать портрет','create')]);
 return send(id,'👤 Личный кабинет\n\nTelegram ID: '+id+'\nДоступ: закрытое тестирование\nБаланс: '+balanceText(a)+'\nЗапущено с v0.5: '+a.started+'\nГотовых работ: '+a.completed+'\nВ истории: '+a.history.length,rows);
}
export async function showBalance(id){
 const a=await account(id);
 return send(id,'💎 Баланс генераций\n\n'+balanceText(a)+'\n\n1 подтверждённый запуск = 1 внутренний кредит для ограниченного аккаунта. Это не деньги и не баланс OpenAI. При неясном результате кредит автоматически не возвращается. Администратор может восстановить лимит.',[[btn('👤 Профиль','profile')]]);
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
 const sample=ids.slice(0,20);
 const lines=[];for(const uid of sample){const a=await account(uid);lines.push(uid+' — '+balanceText(a)+'; готово '+a.completed);}
 return send(id,'⚙️ Админ-панель\n\nЗакрытый тест. Разрешённых аккаунтов: '+ids.length+'\n'+lines.join('\n')+(ids.length>20?'\nПоказаны первые 20.':'')+'\n\nУстановить лимит: /credits_set ID 10\nДобавить кредиты: /credits_add ID 5\nБез внутреннего лимита: /credits_set ID unlimited\n\nКоманды меняют только внутренние кредиты. Доступ новых пользователей и реальные платежи не включены.',[[btn('👤 Профиль','profile')]]);
}
export async function creditCommand(id,text){
 const cfg=await kv.get('private:config');
 if(!adminIds(cfg).includes(id))return send(id,'Нет доступа.');
 const cmd=parseCreditCommand(text);
 if(!cmd)return send(id,'Формат: /credits_set ID 10, /credits_add ID 5 или /credits_set ID unlimited.');
 if(!cfg.allowedIds.includes(cmd.id))return send(id,'Пользователь не входит в закрытый список доступа.');
 try{
  const a=await mutate(cmd.id,x=>cmd.op==='credits_set'?setCredits(x,cmd.value):addCredits(x,cmd.value));
  return send(id,'✅ Аккаунт '+cmd.id+'\nБаланс: '+balanceText(a));
 }catch(e){return send(id,e?.message==='UNLIMITED_ACCOUNT'?'Сначала установи конечный лимит командой /credits_set.':'Не удалось изменить баланс. Проверь сумму или повтори позже.');}
}
