import {api,kv,cache} from 'sdk';
import {styles,getPreset} from './styles.js';
import {grantWelcomeStored} from './welcomeStore.js';
import {screen} from './ui.js';
import {section,homeRow} from './uiModel.js';
import {economyPolicy,studioAccess} from './economy.js';
import {paidBalance,restorePaidPreflight} from './wallet.js';
import {normalizeAccount,reserveAccount,completeAccount,claimAccount,releaseAccount,adminIds,HISTORY_LIMIT,quota,parseGift,grantGift,grantWelcome,WELCOME_CREDITS} from './accountModel.js';
const key=id=>'account:v1:'+id;
export async function account(id){return normalizeAccount(await kv.get(key(id),{consistent:true}));}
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
export async function ensureWelcome(id,{force=false,notify=true}={}){
 if(!Number.isSafeInteger(id)||id<=0)return false;
 const seen='welcome:confirmed:v2:'+id;
 if(!force&&await cache.get(seen))return false;
 const cfg=await kv.get('private:config');
 if(adminIds(cfg).includes(id)||!await studioAccess(id))return false;
 const result=await grantWelcomeStored({kv,cache},key(id),'account:mutex:'+id);
 try{await cache.set(seen,'1',{ttl:86400});}catch{}
 if(result.granted&&notify)try{await api.sendMessage({chat_id:id,text:'🎁 Добро пожаловать! Тебе начислено '+WELCOME_CREDITS+' бесплатных генераций. Бонус выдаётся один раз и не сгорает. /bonus — проверить.'});}catch{}
 return result.granted;
}
export async function tryWelcome(id){
 try{return await ensureWelcome(id);}
 catch(e){console.warn('Welcome grant failed',String(e?.type||e?.message||'UNKNOWN').slice(0,100));return false;}
}
export async function showWelcome(id){
 try{
  if(await isAdmin(id))return api.sendMessage({chat_id:id,text:'👑 У администратора генерации бесплатны без личного лимита; отдельные 5 приветственных кредитов не требуются.'});
  await ensureWelcome(id,{force:true,notify:false});
  const a=await account(id);
  if(!a.welcomeGranted)return api.sendMessage({chat_id:id,text:'Приветственный бонус пока не подтверждён. Попробуй /bonus ещё раз.'});
  const q=quota(a);
  return api.sendMessage({chat_id:id,text:'🎁 Приветственные 5 генераций начислены один раз.\nБесплатные и подарочные на текущий момент: '+a.testCredits+'\nСуточный лимит (остаток): '+q.remaining+' из '+q.limit+'\nНеиспользованные кредиты не сгорают.',reply_markup:{inline_keyboard:[[{text:'🖼 Создать портрет',callback_data:'create'}],[{text:'👤 Кабинет',callback_data:'profile'}]]}});
 }catch(e){const code=String(e?.type||e?.message||'UNKNOWN');console.warn('Welcome status failed',code.slice(0,100));return api.sendMessage({chat_id:id,text:'Не удалось подтвердить бонус. Попробуй /bonus ещё раз. Код: '+(/^[A-Z_]{1,60}$/.test(code)?code:'WELCOME_STORAGE')});}
}
export async function reserveGeneration(id,mid){
 let result;const p=await economyPolicy(),admin=await isAdmin(id);
 const available=p.creditMode&&!admin?await paidBalance(id):0;
 await mutate(id,a=>{const welcome=!admin&&p.creditMode?grantWelcome(a):{ok:false,account:a};result=reserveAccount(welcome.account,mid,Date.now(),p.creditMode,admin,available);return result.ok?result.account:welcome.ok?welcome.account:null;});
 return result;
}
export async function claimGeneration(id,mid){
 let result;await mutate(id,a=>{result=claimAccount(a,mid);return result.ok?result.account:null;});return result.ok;
}
export async function releaseGeneration(id,mid){
 let result;let paid=false;await mutate(id,a=>{paid=a.jobs.find(j=>j.mid===String(mid))?.paid===true;result=releaseAccount(a,mid);return result.ok?result.account:null;});
 if(result.ok&&paid)await restorePaidPreflight(id,mid);
 return result.ok;
}
export async function recordDelivered(id,mid,doc,style,recipe){
 const fileId=doc?.document?.file_id||doc?.result?.document?.file_id;
 return mutate(id,a=>completeAccount(a,mid,{fileId,style,preset:recipe?.preset||'',at:Date.now()}));
}
export const balanceText=(a,admin=false)=>{const q=quota(a);return admin?'Без личного лимита (админ)':q.remaining+' из '+q.limit;};
export const limitMessage='На сегодня использованы все 5 генераций. Лимит обновится в 00:00 по Москве. Готовые работы доступны в истории.';
export async function isAdmin(id){return adminIds(await kv.get('private:config')).includes(id);}
const btn=(text,callback_data)=>({text,callback_data});
const send=(id,text,rows)=>api.sendMessage({chat_id:id,text,...(rows?{reply_markup:{inline_keyboard:rows}}:{})});
export async function showProfile(id,mid){
 const a=await account(id),admin=await isAdmin(id),paid=await paidBalance(id).catch(()=>null);
 const rows=[[btn('✨ Создать портрет','create')],[btn('🖼 Мои работы','history'),btn('📊 Лимит','balance')],[btn('💎 Баланс','wallet'),btn('📋 Заявки','my_orders')],[btn('💎 Тарифы','shop')]];
 rows.push([btn('🎁 Проверить бонус','welcome_bonus'),btn('🎁 Пригласить друзей','referral')]);
 if(!admin)rows.push([btn('🔒 Конфиденциальность','archive')]);
 if(admin)rows.push([btn('⚙️ Админ-панель','admin')]);
 rows.push(homeRow());
 return screen(id,section('✦  ЛИЧНЫЙ КАБИНЕТ',(admin?'👑 Администратор':'Пользователь')+'\nTelegram ID: '+id+'\n\nСуточный лимит (остаток): '+balanceText(a,admin)+'\n🎁 Бесплатные и подарочные: '+a.testCredits+'\n💎 Купленные + бонусные: '+(paid===null?'не удалось загрузить':paid)+'\n\nПодтверждённых запусков: '+a.started+'\nГотовых портретов: '+a.completed+'\nВ истории: '+a.history.length),rows,mid);
}
export async function showBalance(id,mid){
 const a=await account(id),q=quota(a),p=await economyPolicy();
 if(await isAdmin(id))return screen(id,'👑 Администратор\n\nЛичный лимит: отсутствует.\nГенерации без списания кредитов.\nОбщий лимит студии и аварийная пауза действуют.\nAPI OpenAI оплачивается владельцем.',[[btn('👤 Профиль','profile')],homeRow()],mid);
 const paid=await paidBalance(id).catch(()=>null);
 const minutes=Math.max(0,Math.ceil((q.resetAt-Date.now())/60000));
 return screen(id,'📊 Суточный лимит\n\n'+('🟢'.repeat(q.remaining)+ '⚪'.repeat(q.used))+'\nОстаток суточного лимита: '+q.remaining+' из '+q.limit+'\nБесплатные и подарочные генерации: '+a.testCredits+(p.creditMode?' (расходуются при запуске)':' (сохраняются в бесплатном тесте)')+'\nКупленные и бонусные генерации: '+(paid===null?'не удалось загрузить':paid)+'\nИспользовано: '+q.used+'\nОбновление в 00:00 по Москве (примерно через '+Math.floor(minutes/60)+' ч '+minutes%60+' мин).\n\nДля обычных пользователей действует лимит 5. Суточный лимит не накапливается. Бесплатные, подарочные и купленные кредиты не сгорают. Скачивание готовых работ не расходует лимит. При сбое до отправки запроса попытка возвращается, если сбой удалось зафиксировать. При неизвестном результате повтор не запускается.',[[btn('👤 Профиль','profile')],homeRow()],mid);
}
export async function showHistory(id,mid){
 const a=await account(id);
 const rows=a.history.map((w,i)=>[btn((i+1)+'. '+(styles[w.style]?.name||'Портрет')+(getPreset(w.style,w.preset)?.[1]?' · '+getPreset(w.style,w.preset)[1]:'')+' · '+new Date(w.at).toISOString().slice(0,10),'work:'+w.mid)]);
 if(rows.length)rows.push([btn('🗑 Очистить историю','history_clear')]);
 rows.push([btn('👤 Профиль','profile')],homeRow());
 return screen(id,'🖼 Мои работы\n\n'+(a.history.length?'Последние '+a.history.length+' работ. Нажми, чтобы получить оригинальный PNG без новой генерации.':'История пока пуста. Новые работы появятся после успешной обработки.')+'\nХраним до '+HISTORY_LIMIT+' ссылок на файлы Telegram, не сами изображения.',rows,mid);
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
export async function showAdmin(id,mid){
 const cfg=await kv.get('private:config');
 if(!adminIds(cfg).includes(id))return send(id,'Нет доступа.');
 const ids=Array.isArray(cfg.allowedIds)?cfg.allowedIds:[];
 const lines=[];for(const uid of ids.slice(0,20)){const a=await account(uid);lines.push(uid+' — '+balanceText(a,adminIds(cfg).includes(uid))+'; подарков '+a.testCredits+'; готово '+a.completed);}
 return screen(id,'⚙️ Управление студией\n\nЗакрытый тест. Разрешённых аккаунтов: '+ids.length+'\n'+lines.join('\n')+(ids.length>20?'\nПоказаны первые 20.':'')+'\n\nПользователи: 5 генераций в сутки. Админы: без личного лимита и списания кредитов. Общий предохранитель API действует для всех.\n\n/gift ID 5 — выдать 5 подарочных генераций. Управление Stars: /economy',[[btn('🎁 Выдать генерации','gift_help')],[btn('📈 Реферальная статистика','referral_admin')],[btn('📋 Заявки','admin_orders')],[btn('📁 Яндекс Диск','archive')],[btn('💳 Платежи','payments')],[btn('🔄 Полный сброс генерации','generation_reset')],[btn('👤 Профиль','profile')],homeRow()],mid);
}


export async function giftHelp(id){
 if(!await isAdmin(id))return send(id,'Нет доступа.');
 return send(id,'🎁 Выдача генераций\n\nКоманда: /gift ID 5\nID — Telegram ID участника из закрытого списка. Количество: 1–1000.\n\nПодарочные генерации не сгорают и не являются оплатой. При включённом режиме кредитов расходуются по одной за запуск. Суточный лимит обычного пользователя остаётся 5. В бесплатном тесте подарки сохраняются. /admin — список участников.');
}
export async function grantCreditsCommand(id,text,messageId){
 const cfg=await kv.get('private:config');
 if(!adminIds(cfg).includes(id))return send(id,'Нет доступа.');
 const cmd=parseGift(text);
 if(!cmd||!await studioAccess(cmd.id))return giftHelp(id);
 if(!Number.isSafeInteger(messageId))return send(id,'Не удалось идентифицировать команду.');
 let result;
 try{
  await mutate(cmd.id,a=>{result=grantGift(a,cmd.count,id,String(id)+':'+messageId);return result.ok?result.account:null;});
 }catch{return send(id,'Не удалось подтвердить начисление. Проверь баланс участника через /admin перед повтором.');}
 if(!result.ok)return send(id,'Эта команда уже учтена. Остаток: '+result.account.testCredits);
 try{await send(cmd.id,'🎁 Тебе подарили '+cmd.count+' генераций! Подарочный баланс: '+result.account.testCredits+'. /balance — подробнее.');}catch{}
 return send(id,'✅ Выдано '+cmd.count+' подарочных генераций участнику '+cmd.id+'\nОстаток: '+result.account.testCredits);
}
