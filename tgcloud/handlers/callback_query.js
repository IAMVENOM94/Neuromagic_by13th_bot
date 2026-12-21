import {publishedStyles} from '../lib/economy.js';
import {PERSONAL_GET_SQL} from '../lib/nativeAdminModel.js';
import { api, cache, tasks, kv, db } from 'sdk';
import {qualityCallback} from '../lib/nativeAdminOps.js';
import {registerReferral,showReferrals,showReferralAdmin} from '../lib/referrals.js';
import { styles, styleKeyboard, presetKeyboard, presetList, getPreset, intensities, intensityKeyboard, normalizeDraft, normalizeDetails, MAX_DETAILS,visibleStyle,selectablePreset,stylePrice } from '../lib/styles.js';
import { allowed, state, clear, say, confirm, busy, panel, askDetails, removePanel,clearBatchIntake } from '../lib/state.js';
import {resetPrompt,resetGeneration} from '../lib/resetGeneration.js';
import {activeJob,resetRows} from '../lib/resetModel.js';
import { progressKey, mark,startBatch } from '../lib/generation.js';
import { showEconomy, showShop, showStarsShop, showRubShop, economyPolicy } from '../lib/economy.js';
import {showPayments,paySupport,issueInvoice,showInvoicePreview,showPurchases,showStarsPreviews,starsRecoveryCommand} from '../lib/payments.js';
import {publicMenu,publicStyles,publicAbout,publicGuide,showPackage,publicStyleInfo,photoMenu} from '../lib/catalog.js';
import {publicAction} from '../lib/catalogModel.js';
import {myRequests,cancelRequest,adminRequests} from '../lib/orderRequests.js';
import {validPhotoMode,waitingDraft,selectPhotoMode,clearPhotoMode,PHOTO_MODES,refinementDraft,catalogChoice,catalogWaitingDraft,validPersonalStyleId,personalWaitingDraft,batchDraft,validBatchId,BATCH_INPUT_LIST,BATCH_INPUT_CLEAR,editorTool,selectEditorTool} from '../lib/photoFlow.js';
import {showPhotoDraft,beginBatchIntake} from '../lib/photoFlowUi.js';
import {ARCHIVE_NOTICE} from '../lib/archiveModel.js';
import {archiveMenu,changeArchive,retryArchive,markArchiveNotice,queueArchive,deletionPrompt,requestArchiveDeletion} from '../lib/archive.js';
import {showWallet} from '../lib/wallet.js';
import {showAdminUsers} from '../lib/adminUsers.js';
import {openAdminMiniApp} from '../lib/adminMiniApp.js';
import {rememberUser} from '../lib/userIdentity.js';
import {issueRubInvoice} from '../lib/rubTelegram.js';
import { account, ownedGalleryWork, isAdmin, reserveGeneration, showProfile, showHistory, showBalance, showAdmin, resendWork, confirmClearHistory, clearHistory, giftHelp, tryWelcome, showWelcome } from '../lib/accounts.js';
export default async function(q){
 const ack=text=>api.answerCallbackQuery({callback_query_id:q.id,...(text?{text}:{})});
 if(!q.message||q.message.chat.type!=='private')return ack('Нет доступа');
 const id=q.message.chat.id;
 if(q.from?.id!==id)return ack('Нет доступа');
 const screenId=q.message.message_id;
 if(/^(qr|qc|qf):/.test(String(q.data||''))){await ack();return qualityCallback(id,q.data);}
 await rememberUser(q.from,id);
 await registerReferral(id);
 if(q.data!=='welcome_bonus')await tryWelcome(id);
 if(q.data==='welcome_bonus'){await ack();return showWelcome(id);}
 if(String(q.data||'').startsWith('rub_buy:')){await ack();return issueRubInvoice(id,q.data.slice(8),q.id);}
 if(String(q.data||'').startsWith('stars_buy:')){await ack();return issueInvoice(id,q.data.slice(10),q.id);}
 if(publicAction(q.data)){
  await ack();
  if(q.data==='guide'||q.data.startsWith('guide:'))return publicGuide(id,q.data==='guide'?'':q.data.slice(6),screenId);
  if(q.data==='shop')return showShop(id,screenId);
  if(q.data==='shop_stars')return showStarsShop(id,screenId);
  if(q.data==='shop_rub')return showRubShop(id,screenId);
  if(q.data==='styles')return publicStyles(id,screenId);
  if(q.data==='about')return publicAbout(id,screenId);
  if(q.data==='support')return paySupport(id);
  if(q.data==='public_menu')return publicMenu(id,screenId);
  if(q.data==='purchases')return showPurchases(id,screenId);
  if(q.data==='my_orders')return myRequests(id,screenId);
  if(q.data.startsWith('request:'))return showShop(id,screenId);
  if(q.data.startsWith('cancel_request:'))return cancelRequest(id,q.data.slice(15));
  if(q.data.startsWith('style_info:'))return publicStyleInfo(id,q.data.slice(11),screenId);
  return showPackage(id,q.data.slice(8),screenId);
 }
 if(!await allowed(q.from.id))return ack('Закрытое тестирование');
 if(String(q.data||'').startsWith('invoice_preview:')){await ack();return showInvoicePreview(id,q.data.slice(16));}
 if(String(q.data||'').startsWith('buy:')){await ack('Старое меню отключено.');return showShop(id);}
 if(q.data==='generation_reset'){await ack();return resetPrompt(id);}
 if(String(q.data||'').startsWith('generation_reset:')){await ack();return resetGeneration(id,q.data.slice(17));}
 if(q.data==='archive'){await ack();return archiveMenu(id);}
 if(q.data==='archive_delete'){await ack();return deletionPrompt(id);}
 if(q.data==='archive_delete_yes'){await ack();return requestArchiveDeletion(id);}
 if(q.data==='archive_on'||q.data==='archive_off'){await ack();return changeArchive(id,q.data==='archive_on');}
 if(q.data==='archive_retry'){await ack();return retryArchive(id);}
 if(q.data==='wallet'){await ack();try{return await showWallet(id,screenId);}catch{return say(id,'Оплаченный баланс временно недоступен.');}}
 if(q.data==='gift_help'){await ack();return giftHelp(id);}
 if(q.data==='admin_orders'){await ack();return adminRequests(id,screenId);}
 if(q.data==='stars_previews'){await ack();return showStarsPreviews(id,screenId);}
 if(q.data==='stars_recover_all'){await ack();return starsRecoveryCommand(id,true);}
 if(q.data==='payments'){await ack();return showPayments(id);}
 if(q.data==='economy'){await ack();return showEconomy(id);}
 if(q.data==='profile'){await ack();return showProfile(id,screenId);}
 if(q.data==='referral'){await ack();return showReferrals(id,screenId);}
 if(q.data==='referral_admin'){await ack();return showReferralAdmin(id,screenId);}
 if(q.data==='balance'){await ack();return showBalance(id,screenId);}
 if(q.data==='history'){await ack();return showHistory(id,screenId);}
 if(/^admin_users:\d{1,9}$/.test(String(q.data||''))){await ack();return showAdminUsers(id,screenId,Number(q.data.slice(12)));}
 if(q.data==='admin_web'){await ack();return openAdminMiniApp(id);}
 if(q.data==='admin'){await ack();return showAdmin(id,screenId);}
 if(q.data==='history_clear'){await ack();return confirmClearHistory(id);}
 if(q.data==='history_clear_yes'){
  if(await busy(id))return ack('История обновляется после текущей обработки');
  await ack();try{return await clearHistory(id);}catch{return say(id,'Не удалось очистить историю. Попробуй позже.');}
 }
 if(String(q.data||'').startsWith('work:')){await ack();return resendWork(id,String(q.data).slice(5));}
 if(q.data==='create'){await ack();return photoMenu(id,screenId);}
 if(q.data==='photo_batch'){await ack();return beginBatchIntake(id);}
 if(String(q.data||'').startsWith('bn:')){
  const parent=q.data.slice(3);
  if(!validBatchId(parent)||await busy(id))return ack('Выбор устарел или обработка уже выполняется.');
  const mutex='batch:intake:close:'+id+':'+parent;
  if(!await cache.add(mutex,'1',{ttl:30}))return ack('Выбор уже открывается.');
  try{
   const current=await state(id);
   if(current?.step!=='batch_collect'||current.messageId!==parent)return ack('Этот пакет уже закрыт или отменён.');
   const rows=await db.all(BATCH_INPUT_LIST,{':uid':id,':batch':parent});
   if(rows.length<2)return ack('Нужно минимум две фотографии.');
   const draft=batchDraft(parent,rows);await ack();
   await removePanel(id,current);
   await showPhotoDraft(id,draft,{forceNew:true});
   try{await db.run(BATCH_INPUT_CLEAR,{':uid':id,':batch':parent});}catch{}
   return;
  }finally{try{await cache.delete(mutex);}catch{}}
 }
 if(String(q.data||'').startsWith('personal:')){
  const key=q.data.slice(9);
  if(!validPersonalStyleId(key))return ack('Стиль недоступен.');
  if(await busy(id))return ack('Предыдущая обработка выполняется.');
  if(await state(id))return ack('Сначала заверши или отмени текущий выбор.');
  const row=await db.get(PERSONAL_GET_SQL,{':uid':id,':id':key});
  if(!row)return ack('Этот стиль удалён или недоступен.');
  let draft;try{draft=personalWaitingDraft(row,q.id);}catch{return ack('Не удалось выбрать стиль.');}
  await ack();
  await panel(id,draft,'✦ '+draft.personalStyleName+'\n\n📸 Пришли фотографию JPG/PNG/WEBP до 10 МБ.\n\nПромпт будет загружен из твоего стиля. Генерация только после подтверждения.\n\n'+ARCHIVE_NOTICE,{inline_keyboard:[[{text:'❌ Отмена',callback_data:'x:'+draft.messageId}]]},true);
  await markArchiveNotice(id);return;
 }
 const definitions=await publishedStyles();
 if(String(q.data||'').startsWith('catalog:')){
  const parts=q.data.split(':'),choice=parts.length===3?catalogChoice(parts[1],parts[2],definitions):null;
  if(!choice)return ack('Этот образ больше недоступен.');
  if(await busy(id))return ack('Предыдущая обработка выполняется.');
  if(await state(id))return ack('Сначала заверши или отмени текущий выбор.');
  let draft;try{draft=catalogWaitingDraft(choice.style,choice.preset,q.id,definitions);}catch{return ack('Не удалось выбрать образ.');}
  await ack();
  await panel(id,draft,'✦ '+definitions[choice.style].name+' · '+getPreset(choice.style,choice.preset,definitions)[1]+'\n\n📸 Пришли фотографию JPG/PNG/WEBP до 10 МБ.\n\n'+ARCHIVE_NOTICE,{inline_keyboard:[[{text:'❌ Отмена',callback_data:'x:'+draft.messageId}]]},true);
  await markArchiveNotice(id);return;
 }
 if(['photo_ready','photo_custom','photo_retouch','photo_editor'].includes(q.data)){
  if(await busy(id))return ack('Предыдущая обработка выполняется. /status — состояние.');
  const mode=q.data.slice(6),previous=await state(id);
  if(previous?.step==='batch_collect')return ack('Сначала нажми «Далее» или отмени сбор фотографий.');
  await ack();
  if(previous?.fileId){await removePanel(id,previous);const draft=selectPhotoMode(previous,mode);delete draft.panelId;return showPhotoDraft(id,draft,{forceNew:true});}
  await removePanel(id,previous);
  const draft=waitingDraft(mode,q.id);
  await panel(id,draft,PHOTO_MODES[mode].title+'\n\n📸 Пришли фотографию или файл JPG/PNG/WEBP до 10 МБ. Для обработки изображение будет передано OpenAI.\n\n'+ARCHIVE_NOTICE,{inline_keyboard:[[{text:'❌ Отмена',callback_data:'x:'+draft.messageId}]]},true);
  await markArchiveNotice(id);return;
 }
 if(await busy(id))return ack('Предыдущая обработка выполняется. /status — состояние.');
 const [op,mid,value]=String(q.data||'').split(':');
 if(op==='edit'){
  if(await state(id))return ack('Сначала заверши или отмени текущий выбор');
  const work=await ownedGalleryWork(id,mid);
  if(!work?.fileId)return ack('Работа не найдена в твоей истории. Отправь готовый PNG заново.');
  let draft;try{draft=refinementDraft(work,q.id);}catch{return ack('Не удалось открыть работу');}
  await ack();return askDetails(id,draft,true);
 }
 if(op==='r'){
  const recipe=await kv.get('recipe:'+id+':'+mid);
  if(!recipe||!Object.hasOwn(definitions,recipe.style))return ack('Исходник больше недоступен. Пришли фото заново.');
  if(await state(id))return ack('Сначала заверши или отмени текущий выбор');
  const draft=normalizeDraft({...recipe,messageId:'r'+q.id,step:'confirm'});
  await ack();return confirm(id,draft,definitions[draft.style].name,true);
 }
 const raw=await state(id);
 const s=raw?normalizeDraft(raw):null;
 if(!s||String(s.messageId)!==mid||(s.panelId&&String(s.panelId)!==String(q.message.message_id)))return ack('Этот выбор устарел. Используй последнее меню.');
 if(!s.panelId)s.panelId=q.message.message_id;
 if(op==='m'&&s.fileId){
  if(value==='back'&&['style','preset','intensity','details','confirm','editor_tool'].includes(s.step)){await ack();return showPhotoDraft(id,clearPhotoMode(s));}
  if(s.step==='mode'&&validPhotoMode(value)){await ack();return showPhotoDraft(id,selectPhotoMode(s,value));}
  return ack('Этот выбор устарел');
 }
 if(op==='et'&&s.mode==='editor'&&s.fileId){
  if(value==='back'&&['details','confirm'].includes(s.step)){await ack();return showPhotoDraft(id,selectPhotoMode(s,'editor'));}
  if(s.step==='editor_tool'&&editorTool(value)){await ack();return showPhotoDraft(id,selectEditorTool(s,value));}
  return ack('Этот инструмент недоступен.');
 }
 if(op==='v'&&['preset','details','confirm','intensity'].includes(s.step)){
  if(s.style==='custom'){await ack();return showPhotoDraft(id,clearPhotoMode(s));}
  delete s.style;delete s.preset;delete s.customConcept;s.details=[];s.step='style';await ack();
  return panel(id,s,'🎨 Выбери стиль:',styleKeyboard(mid,definitions));
 }
 if(op==='s'&&s.step==='style'&&visibleStyle(value,definitions)){
  if(value==='custom'){await ack();return showPhotoDraft(id,selectPhotoMode(s,'custom'));}
  s.mode='ready';s.style=value;delete s.preset;delete s.customConcept;s.details=[];await ack();
  if(presetList(value,definitions).length){
   s.step='preset';
   return panel(id,s,['magic','art1'].includes(value)?'🐾 Выбери тотем:':'✨ Выбери образ:',presetKeyboard(value,mid,definitions));
  }
  s.step='intensity';return panel(id,s,'🔥 Выбери интенсивность обработки:',intensityKeyboard(mid));
 }
 if(op==='p'&&s.step==='preset'&&visibleStyle(s.style,definitions)&&selectablePreset(s.style,value,definitions)){
  s.preset=value;delete s.customConcept;s.details=[];s.step='intensity';await ack();
  return panel(id,s,'🔥 Выбери интенсивность обработки:',intensityKeyboard(mid));
 }
 if(op==='e'&&s.step==='preset'){
  delete s.preset;s.step='intensity';s.customConcept=true;await ack();
  return panel(id,s,'🔥 Выбери интенсивность обработки:',intensityKeyboard(mid));
 }
 if(op==='h'&&s.step==='confirm'&&s.style!=='custom'){
  s.step='intensity';await ack();return panel(id,s,'🔥 Выбери интенсивность обработки:',intensityKeyboard(mid));
 }
 if(op==='i'&&s.step==='intensity'&&Object.hasOwn(intensities,value)){
  s.intensity=value;await ack();
  if((s.style==='custom'||s.customConcept)&&!s.details.length)return askDetails(id,s);
  return confirm(id,s,definitions[s.style].name);
 }
 if(op==='e'&&s.step==='confirm'){
  if(s.details.length>=MAX_DETAILS)return ack('Достигнут лимит уточнений. Можно очистить список.');
  await ack();return askDetails(id,s);
 }
 if(op==='c'&&s.step==='confirm'){
  s.details=[];await ack();
  if(s.style==='custom'||s.customConcept)return askDetails(id,s);
  return confirm(id,s,definitions[s.style].name);
 }
 if(op==='d'&&s.step==='details'){
  if((s.style==='custom'||s.customConcept)&&!s.details.length)return ack('Сначала опиши свой образ');
  await ack();return confirm(id,s,definitions[s.style].name);
 }
 if(op==='x'){await ack();try{await clearBatchIntake(id,s);}catch{}await removePanel(id,s);await clear(id);return say(id,'Выбор отменён.');}
 if(op==='g'&&s.step==='confirm'&&Object.hasOwn(definitions,s.style)){
  if(s.mode==='editor'&&(!editorTool(s.editorTool)||s.style!=='custom'||s.refinement===true))return ack('Выбери инструмент заново.');
  if(!visibleStyle(s.style,definitions)||(s.preset&&!selectablePreset(s.style,s.preset,definitions)))return ack('Стиль или образ скрыт. Выбери другой стиль.');
  if((s.style==='custom'||s.customConcept)&&!normalizeDetails(s.details).length)return ack('Сначала опиши свой образ');
  const livePolicy=await economyPolicy();
  if(livePolicy.paused)return ack('Генерация временно приостановлена администратором.');
  const pricing=stylePrice(s.style,definitions),charged=!await isAdmin(id)&&(livePolicy.creditMode||pricing.exclusive);
  if(!s.priceQuote||s.priceQuote.price!==pricing.price||s.priceQuote.exclusive!==pricing.exclusive||s.priceQuote.charged!==charged){await ack('Проверь актуальную стоимость.');return confirm(id,s,definitions[s.style].name);}
  if(s.style!=='custom')s.styleSpec={...definitions[s.style],description:definitions[s.style].description||''};
  else delete s.styleSpec;
  if(s.batchItems){
   await ack();const result=await startBatch(id,s,q.message.message_id);
   if(!result.ok&&result.reason==='price_changed')return confirm(id,s,definitions[s.style].name);
   if(!result.ok)return say(id,result.reason==='no_credits'?'Для всего пакета недостаточно генераций. Пополни баланс и подтверди снова.':result.reason==='busy'?'Обработка уже запущена.':result.reason==='duplicate'?'Этот пакет уже учтён. Нового списания нет.':'Запуск пакета не подтверждён. Проверь /status и /wallet перед повтором.');
   const latest=await state(id);if(latest&&String(latest.messageId)===mid)await clear(id);
   if(result.unknown)await say(id,'Не все фоновые запуски подтверждены. Не повторяй пакет: статус обновляется, автоматических платных повторов нет.');
   return;
  }
  const lock='busy:'+id;
  if(!await cache.add(lock,mid,{ttl:900}))return ack('Обработка уже запущена');
  let reservation;
  try{reservation=await reserveGeneration(id,mid,pricing.price,pricing.exclusive,charged);}
  catch{if(String(await cache.get(lock))===mid)await cache.delete(lock);return ack('Не удалось проверить баланс генераций. Попробуй ещё раз.');}
  if(!reservation.ok){
   if(String(await cache.get(lock))===mid)await cache.delete(lock);
   if(reservation.reason==='price_changed'){await ack('Проверь актуальную стоимость.');return confirm(id,s,definitions[s.style].name);}
   return ack(reservation.reason==='no_credits'?'Бесплатные и купленные генерации закончились. Пополни баланс в тарифах.':'Этот запуск уже учтён. Для нового запроса выбери фото заново.');
  }
  try{
   await ack();
   await cache.set('lastjob:'+id,mid,{ttl:86400});
   await cache.set('job:'+id+':'+mid,{stage:'Запуск обработки',updated:Date.now()},{ttl:86400});
   try{
    await cache.set(progressKey(id,mid),q.message.message_id,{ttl:86400});
    await api.editMessageText({chat_id:id,message_id:q.message.message_id,text:'🪄 '+(s.mode==='sticker'?'Доработка стикера':definitions[s.style].name)+'\n\nЭтап: Запуск обработки\nСтатус обновляется автоматически. /status — подробности.',reply_markup:{inline_keyboard:resetRows()}});
   }catch{}
   if(!await activeJob({cache,kv},id,mid))return;
   await tasks.enqueue('generate',{id,...s});
  }catch{
   try{await mark(id,mid,'Ошибка запуска');}catch{}
   if(String(await cache.get(lock))===mid)await cache.delete(lock);
   return say(id,'Не удалось подтвердить запуск фоновой задачи. Результат запуска неизвестен; автоматического повтора нет. /status — состояние.');
  }
  // Same deterministic ID; duplicate intake records are ignored. Only
  // the original upload message is archived, not a repeat recipe ID.
  if(/^\d+$/.test(mid))try{await queueArchive(id,mid,'original',s.mime,s.fileId);}catch{}
  try{await tasks.enqueue('watchGeneration',{id,mid},{delay:300});}catch{}
  const latest=await state(id);if(latest&&String(latest.messageId)===mid)await clear(id);return;
 }
 return ack('Кнопка больше не актуальна');
}

