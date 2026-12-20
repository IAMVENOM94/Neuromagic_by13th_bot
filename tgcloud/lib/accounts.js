import {MEMBER_WEB_URL,ADMIN_WEB_URL,staffRoleForId,unlimitedGenerationForRole,STAFF_LATEST_SQL} from './nativeAdminModel.js';
import {api,db,kv,cache} from 'sdk';
import {styles,getPreset} from './styles.js';
import {registerReferral} from './referrals.js';
import {grantWelcomeStored} from './welcomeStore.js';
import {balanceLines} from './balanceModel.js';
import {applyWebGift} from './adminGiftModel.js';
import {screen} from './ui.js';
import {section,homeRow} from './uiModel.js';
import {economyPolicy,studioAccess,publishedStyles} from './economy.js';
import {paidBalance,restorePaidPreflight} from './wallet.js';
import {qualityRows,normalizeAccount,reserveAccount,reserveBatchAccount,completeAccount,claimAccount,releaseAccount,adminIds,parseGift,grantGift,grantWelcome,WELCOME_CREDITS} from './accountModel.js';
import {galleryKey,galleryInsert,galleryRow,qualityMid,GALLERY_INSERT_SQL,GALLERY_PARENT_SQL,GALLERY_VERSION_SQL,GALLERY_SELECT_SQL} from './accountModel.js';
const key=id=>'account:v1:'+id;
export async function account(id){return normalizeAccount(await kv.get(key(id),{consistent:true}));}
export const favoriteKey=id=>'member:favorites:v1:'+id;

function galleryTitle(work,definitions){
 if(work.shootIndex)return 'Фотосессия · Кадр '+work.shootIndex;
 if(work.kind==='sticker')return 'Стикер'+(work.phrase?' · '+work.phrase:'');
 if(work.kind==='sticker_animation')return 'Анимация · GIF';
 if(work.kind==='logo')return 'Логотип'+(work.brand?' · '+work.brand:'')+(work.mid.startsWith('batch_')?' · Концепция '+work.mid.split('-p').pop():'');
 const name=Object.hasOwn(definitions,work.style)?definitions[work.style].name:'Портрет';
 const preset=getPreset(work.style,work.preset,definitions)?.[1];
 return name+(preset?' · '+preset:'');
}
export async function backfillGallery(id,current,definitions){
 const history=current.history.filter(w=>qualityMid(w?.mid)&&typeof w.fileId==='string'&&w.fileId.length>0&&w.fileId.length<=1024&&Number.isSafeInteger(w.at)&&w.at>=0);
 if(!history.length)return;
 const params={':uid':id};
 const keys=history.map((w,i)=>{
  const key=':work'+i;params[key]=galleryKey(id,w.mid);return key;
 });
 const existing=new Set((await db.all('SELECT mid FROM gallery_works WHERE user_id=:uid AND id IN ('+keys.join(',')+')',params)).map(w=>w.mid));
 const missing=history.filter(w=>!existing.has(w.mid));
 if(!missing.length)return;
 const stored=await kv.get(favoriteKey(id),{consistent:true});
 const favorites=new Set(Array.isArray(stored)?stored:[]);
 for(const w of missing)await db.run(GALLERY_INSERT_SQL,galleryInsert(id,w,galleryTitle(w,definitions),favorites.has(w.mid)));
}
export async function ownedGalleryWork(id,mid){
 if(!qualityMid(mid))return null;
 const row=await db.get('SELECT * FROM gallery_works WHERE id=:id AND user_id=:uid',{':id':galleryKey(id,mid),':uid':id});
 if(row)return row.hidden===0?galleryRow(row):null;
 return (await account(id)).history.find(w=>w.mid===mid&&typeof w.fileId==='string'&&w.fileId.length>0&&w.fileId.length<=1024)||null;
}

async function mutate(id,fn){
 const lock='account:mutex:'+id;
 // A short mutex serializes account changes (admin edits and generation bookkeeping).
 const token=String(Date.now())+':'+String(Math.random());
 let acquired=false;
 // Concurrent batch children may finish or claim together. Bounded retries
 // wait only on the short accounting mutex, never on a paid provider request.
 for(let attempt=0;attempt<12&&!acquired;attempt++)acquired=await cache.add(lock,token,{ttl:30});
 if(!acquired)throw Error('ACCOUNT_BUSY');
 try{
  const current=await account(id);
  const next=await fn(current);
  if(next)await kv.set(key(id),next);
  return next;
 }finally{if(String(await cache.get(lock))===token)await cache.delete(lock);}
}
export async function ensureWelcome(id,{force=false,notify=true}={}){
 if(!Number.isSafeInteger(id)||id<=0)return false;
 const seen='welcome:confirmed:v2:'+id;
 if(!force&&await cache.get(seen))return false;
 const cfg=await kv.get('private:config');
 if((await generationAccessFor(id,cfg)).unlimited||!await studioAccess(id))return false;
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
  if(await hasUnlimitedGeneration(id))return api.sendMessage({chat_id:id,text:'👑 У администратора генерации бесплатны без личного лимита; отдельные 5 приветственных кредитов не требуются.'});
  await ensureWelcome(id,{force:true,notify:false});
  const a=await account(id);
  if(!a.welcomeGranted)return api.sendMessage({chat_id:id,text:'Приветственный бонус пока не подтверждён. Попробуй /bonus ещё раз.'});
  return api.sendMessage({chat_id:id,text:'🎁 Приветственные 5 генераций начислены один раз.\nБесплатные и подарочные на текущий момент: '+a.testCredits+'\nОграничения по дням нет.'+'\nНеиспользованные кредиты не сгорают.',reply_markup:{inline_keyboard:[[{text:'🖼 Создать портрет',callback_data:'create'}],[{text:'👤 Кабинет',callback_data:'profile'}]]}});
 }catch(e){const code=String(e?.type||e?.message||'UNKNOWN');console.warn('Welcome status failed',code.slice(0,100));return api.sendMessage({chat_id:id,text:'Не удалось подтвердить бонус. Попробуй /bonus ещё раз. Код: '+(/^[A-Z_]{1,60}$/.test(code)?code:'WELCOME_STORAGE')});}
}
export async function reserveGeneration(id,mid,price=1,exclusive=false,expectedCharge){
 let result;const p=await economyPolicy(),admin=await hasUnlimitedGeneration(id);
 if(typeof expectedCharge==='boolean'&&expectedCharge!==(!admin&&(p.creditMode||exclusive)))return {ok:false,reason:'price_changed'};
 const available=(p.creditMode||exclusive)&&!admin?await paidBalance(id):0;
 await mutate(id,a=>{const welcome=!admin&&p.creditMode?grantWelcome(a):{ok:false,account:a};result=reserveAccount(welcome.account,mid,Date.now(),p.creditMode,admin,available,price,exclusive);return result.ok?result.account:welcome.ok?welcome.account:null;});
 return result;
}
export async function reserveBatchGeneration(id,mids,price=1,exclusive=false,expectedCharge){
 let result;const p=await economyPolicy(),admin=await hasUnlimitedGeneration(id);
 if(typeof expectedCharge==='boolean'&&expectedCharge!==(!admin&&(p.creditMode||exclusive)))return {ok:false,reason:'price_changed'};
 const available=(p.creditMode||exclusive)&&!admin?await paidBalance(id):0;
 await mutate(id,a=>{
  const welcome=!admin&&p.creditMode?grantWelcome(a):{ok:false,account:a};
  result=reserveBatchAccount(welcome.account,mids,Date.now(),p.creditMode,admin,available,price,exclusive);
  return result.ok?result.account:welcome.ok?welcome.account:null;
 });
 return result;
}
export async function claimGeneration(id,mid){
 let result;await mutate(id,a=>{result=claimAccount(a,mid);return result.ok?result.account:null;});return result.ok;
}
export async function releaseGeneration(id,mid){
 let result;let paid=false,alreadyReleased=false;
 await mutate(id,a=>{
  const job=a.jobs.find(j=>j.mid===String(mid));
  paid=job?.paid===true;alreadyReleased=job?.status==='preflight_failed';
  result=releaseAccount(a,mid);return result.ok?result.account:null;
 });
 if(paid&&(result.ok||alreadyReleased))await restorePaidPreflight(id,mid);
 return result.ok;
}
export async function recordDelivered(id,mid,doc,style,recipe,previewFileId){
 const document=doc?.document||doc?.result?.document;
 const fileId=document?.file_id;
 mid=String(mid);
 if(!qualityMid(mid)||typeof fileId!=='string'||!fileId||fileId.length>1024)throw Error('GALLERY_WORK_INVALID');
 const definitions=await publishedStyles();
 return mutate(id,async a=>{
  await backfillGallery(id,a,definitions);
  const next=completeAccount(a,mid,{fileId,style,preset:recipe?.preset||'',at:Date.now(),sourceFileId:recipe?.fileId,kind:['sticker','logo','sticker_animation'].includes(recipe?.mode)?recipe.mode:undefined,brand:recipe?.mode==='logo'?recipe.logo?.name:undefined,phrase:recipe?.mode==='sticker'?recipe.sticker?.phrase:undefined,previewFileId:previewFileId||document?.thumbnail?.file_id||document?.thumb?.file_id});
  const existing=await db.get('SELECT * FROM gallery_works WHERE id=:id AND user_id=:uid',{':id':galleryKey(id,mid),':uid':id});
  if(existing){
   // A previous attempt may have completed SQLite before KV. Reuse its exact metadata.
   next.history=next.history.map(w=>w.mid===mid?JSON.parse(existing.payload):w);
   return next;
  }
  const entry=next.history.find(w=>w.mid===mid);
  if(!entry)throw Error('GALLERY_WORK_UNCONFIRMED');
  const source=qualityMid(recipe?.sourceMid)?await db.get(
   'SELECT * FROM gallery_works WHERE id=:id AND user_id=:uid AND hidden=0',{':id':galleryKey(id,recipe.sourceMid),':uid':id}):null;
  const parent=!recipe?.shootIndex&&entry.kind!=='sticker_animation'&&entry.sourceFileId
   ?source?.file_id===entry.sourceFileId?source:await db.get(GALLERY_PARENT_SQL,{':uid':id,':file':entry.sourceFileId}):null;
  const root=parent?.root_mid??mid;
  const prior=parent?await db.get(GALLERY_VERSION_SQL,{':uid':id,':root':root}):null;
  const entryFields={...entry};
  delete entryFields.parentMid;
  const work={...entryFields,rootMid:root,...(parent?{parentMid:parent.mid}:{}),version:parent?Math.max(1,prior?.version??1)+1:1,
   ...(recipe?.editorTool?{editTool:recipe.editorTool}:{}),...(recipe?.ratio?{ratio:recipe.ratio}:{}),...(recipe?.dimensions?{dimensions:recipe.dimensions}:{}),
   ...(recipe?.shootIndex?{shootIndex:recipe.shootIndex}:{})};
  const project=recipe?.projectId&&qualityMid(recipe.projectId)?galleryKey(id,recipe.projectId):parent?.project_id??null;
  const saved=await db.run(GALLERY_INSERT_SQL,galleryInsert(id,work,galleryTitle(work,definitions),false,project));
  if(saved.rowsAffected===1)await db.run(GALLERY_SELECT_SQL,{':id':galleryKey(id,root),':uid':id,':mid':mid,':root':root});
  next.history=next.history.map(w=>w.mid===mid?work:w);
  return next;
 });
}
export const balanceText=(a,admin=false)=>admin?'Без личного лимита (админ)':'Генерации доступны по балансу';
// Protected owner authorization is intentionally unchanged.
export async function isAdmin(id){return adminIds(await kv.get('private:config',{consistent:true})).includes(id);}
export async function generationAccessFor(id,cfg){
 if(!Number.isSafeInteger(id)||id<=0)return {role:null,unlimited:false};
 const config=cfg??await kv.get('private:config',{consistent:true});
 const record=adminIds(config).includes(id)?null:await db.get(STAFF_LATEST_SQL,{':uid':id});
 const role=staffRoleForId(config,id,record);
 return {role,unlimited:unlimitedGenerationForRole(role)};
}
export async function hasUnlimitedGeneration(id){return (await generationAccessFor(id)).unlimited;}
const btn=(text,callback_data)=>({text,callback_data});
const send=(id,text,rows)=>api.sendMessage({chat_id:id,text,...(rows?{reply_markup:{inline_keyboard:rows}}:{})});
export async function showProfile(id,mid){
 const a=await account(id),access=await generationAccessFor(id),admin=access.unlimited,paid=await paidBalance(id).catch(()=>null);
 const rows=[[{text:'📱 Открыть личный кабинет',web_app:{url:MEMBER_WEB_URL}}],[btn('✨ Создать портрет','create')],[btn('🖼 Мои работы','history'),btn('📊 Остаток','balance')],[btn('💎 Баланс','wallet'),btn('📋 Заявки','my_orders')],[btn('💎 Тарифы','shop')]];
 rows.push([btn('🎁 Проверить бонус','welcome_bonus'),btn('🎁 Пригласить друзей','referral')]);
 if(access.role!=='owner')rows.push([btn('🔒 Конфиденциальность','archive')]);
 if(access.role==='owner')rows.push([btn('⚙️ Админ-панель','admin')]);
 else if(access.role)rows.push([{text:'⚙️ Панель команды',web_app:{url:ADMIN_WEB_URL}}]);
 rows.push(homeRow());
 return screen(id,section('✦  ЛИЧНЫЙ КАБИНЕТ',({owner:'👑 Владелец',administrator:'🛡 Администратор',moderator:'Модератор',support:'Поддержка'}[access.role]||'Пользователь')+'\nTelegram ID: '+id+'\n\n'+balanceLines(a,paid,admin)+'\n\nПодтверждённых запусков: '+a.started+'\nГотовых портретов: '+a.completed+'\nВ истории: '+a.history.length),rows,mid);
}
export async function showBalance(id,mid){
 const a=await account(id),admin=await hasUnlimitedGeneration(id);
 const paid=await paidBalance(id).catch(()=>null);
 return screen(id,'📊 Остаток генераций\n\n'+balanceLines(a,paid,admin)+'\n\n'+(admin?'Генерации администратора бесплатны.':'Используй весь доступный баланс без ожидания следующего дня.')+' Бесплатные, подарочные и купленные кредиты не сгорают. Скачивание готовых работ не расходует генерации. При подтверждённом техническом сбое попытка возвращается на общий баланс. При неизвестном результате нужна ручная проверка; повтор не запускается.',[[btn('💎 Пополнить баланс','shop')],[btn('👤 Профиль','profile')],homeRow()],mid);
}
export async function showHistory(id,mid){
 const a=await account(id);
 const definitions=await publishedStyles();
 const rows=a.history.map((w,i)=>[btn((i+1)+'. '+(definitions[w.style]?.name||'Портрет')+(getPreset(w.style,w.preset,definitions)?.[1]?' · '+getPreset(w.style,w.preset,definitions)[1]:'')+' · '+new Date(w.at).toISOString().slice(0,10),'work:'+w.mid)]);
 if(rows.length)rows.push([btn('🗑 Очистить историю','history_clear')]);
 rows.push([{text:'Открыть всю галерею',web_app:{url:MEMBER_WEB_URL+'&tab=works'}}],[btn('👤 Профиль','profile')],homeRow());
 return screen(id,'🖼 Мои работы\n\n'+(a.history.length?'В чате показано '+a.history.length+' последних работ. Остальные доступны в галерее.':'Здесь пока нет работ. Сохранённые ссылки доступны в галерее.'),rows,mid);
}
export async function resendWork(id,mid){
 const w=await ownedGalleryWork(id,String(mid));
 if(!w)return send(id,'Работа не найдена в твоей истории.');
 const definitions=await publishedStyles();
 try{return await api.sendDocument({chat_id:id,document:w.fileId,caption:'✨ '+(definitions[w.style]?.name||'Нейромагия')+'\nОригинал из истории. Новый запрос OpenAI не отправлен.',reply_markup:{inline_keyboard:[[{text:'✏️ Доработать результат',callback_data:'edit:'+w.mid}],...qualityRows(String(w.mid))]}});}
 catch{return send(id,'Файл недоступен в Telegram. Новый платный запрос не отправлен.');}
}
export async function clearHistory(id){
 const definitions=await publishedStyles();
 await mutate(id,async a=>{
  await backfillGallery(id,a,definitions);
  await db.run('UPDATE gallery_works SET hidden=1 WHERE user_id=:uid',{':uid':id});
  return {...a,history:[]};
 });
 return send(id,'История в боте очищена. Сообщения в Telegram сохранены.',[[btn('👤 Профиль','profile')]]);
}
export function confirmClearHistory(id){return send(id,'Переместить работы в корзину? Восстановить их можно через галерею.',[[btn('В корзину','history_clear_yes')],[btn('Отмена','history')]]);}
export async function showAdmin(id,mid){
 const cfg=await kv.get('private:config');
 if(!adminIds(cfg).includes(id))return send(id,'Нет доступа.');
 return screen(id,'⚙️ Управление студией\n\nПользователи: генерации по доступному балансу, без суточного лимита. Админы: бесплатно без личного лимита. Аварийная пауза и настроенный бюджет API сохраняются.\n\n/users — пользователи и остатки генераций.\n/gift ID 5 — выдать 5 подарочных генераций. Управление Stars: /economy',[[btn('📊 Админ Mini App','admin_web')],[btn('👥 Пользователи и балансы','admin_users:0')],[btn('🎁 Выдать генерации','gift_help')],[btn('📈 Реферальная статистика','referral_admin')],[btn('📋 Заявки','admin_orders')],[btn('📁 Яндекс Диск','archive')],[btn('💳 Платежи','payments')],[btn('🔄 Полный сброс генерации','generation_reset')],[btn('👤 Профиль','profile')],homeRow()],mid);
}


export async function giftHelp(id){
 if(!await isAdmin(id))return send(id,'Нет доступа.');
 return send(id,'🎁 Выдача генераций\n\nКоманда: /gift ID 5\nID — Telegram ID пользователя. Список: /users. Количество: 1–1000.\n\nПодарочные генерации не сгорают и не являются оплатой. При включённом режиме кредитов расходуются по одной за запуск. Суточного лимита нет. В бесплатном тесте подарки сохраняются. /users — список пользователей и балансы.');
}
export async function grantCreditsCommand(id,text,messageId){
 const cfg=await kv.get('private:config');
 if(!adminIds(cfg).includes(id))return send(id,'Нет доступа.');
 const cmd=parseGift(text);
 if(!cmd||!await studioAccess(cmd.id))return giftHelp(id);
 if(!Number.isSafeInteger(messageId))return send(id,'Не удалось идентифицировать команду.');
 if(!await registerReferral(cmd.id))return send(id,'Не удалось записать пользователя в реестр. Начисление не выполнено. Повтори команду.');
 let result;
 try{
  await mutate(cmd.id,a=>{result=grantGift(a,cmd.count,id,String(id)+':'+messageId);return result.ok?result.account:null;});
 }catch{return send(id,'Не удалось подтвердить начисление. Проверь баланс участника через /users перед повтором.');}
 if(!result.ok)return send(id,'Эта команда уже учтена. Остаток: '+result.account.testCredits);
 try{await send(cmd.id,'🎁 Тебе подарили '+cmd.count+' генераций! Подарочный баланс: '+result.account.testCredits+'. /balance — подробнее.');}catch{}
 return send(id,'✅ Выдано '+cmd.count+' подарочных генераций участнику '+cmd.id+'\nОстаток: '+result.account.testCredits);
}

export async function grantWebGiftStored(admin,input){
 let result;
 await mutate(input.target,a=>{
  result=applyWebGift(a,input,admin);
  return result.ok?result.account:null;
 });
 if(result.ok)try{await send(input.target,'🎁 Тебе подарили '+input.count+' генераций! Бесплатный и подарочный баланс: '+result.account.testCredits+'. /balance — подробнее.');}catch{}
 return {applied:result.ok,duplicate:result.duplicate,free:result.account.testCredits};
}
