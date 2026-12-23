import {ARCHIVE_NOTICE} from '../lib/archiveModel.js';
import {publishedStyles} from '../lib/economy.js';
import {batchOverview} from '../lib/generation.js';
import {isBatchParent} from '../lib/resetModel.js';
import { cache, kv, fetch, db } from 'sdk';
import {receiveLabPhoto,receiveVideoMedia,qualityCommand} from '../lib/nativeAdminOps.js';
import {redeemPromo,newsPreference} from '../lib/campaigns.js';
import {groupPromo,publishPromo} from '../lib/promo.js';
import {registerReferral,showReferrals,showReferralAdmin} from '../lib/referrals.js';
import {commandRole,syncCommands} from '../lib/commands.js';
import {commandText,disposableCommand} from '../lib/commandModel.js';
import {deleteUiMessage} from '../lib/chatCleanup.js';
import {screen} from '../lib/ui.js';
import {homeRow} from '../lib/uiModel.js';
import {bannerInput} from '../lib/banner.js';
import {archiveMenu,queueArchive,retryArchive,archiveNoticeSeen,deletionPrompt,markArchiveNotice} from '../lib/archive.js';
import {resetPrompt} from '../lib/resetGeneration.js';
import {collectDiagnostic,collectEditDiagnostic} from '../lib/jobDiagnostic.js';
import {myRequests,adminRequests} from '../lib/orderRequests.js';
import {publicMenu,publicStyles,publicAbout,photoMenu} from '../lib/catalog.js';
import {showWallet} from '../lib/wallet.js';
import {showAdminUsers} from '../lib/adminUsers.js';
import {openAdminMiniApp} from '../lib/adminMiniApp.js';
import {rememberUser} from '../lib/userIdentity.js';
import {rubAdmin} from '../lib/rubTelegram.js';
import {recordReceipt,paySupport,forwardSupport,showPayments,reconcileStars,showPurchases,showInvoicePreview,starsRecoveryCommand} from '../lib/payments.js';
import {miniappCommand} from '../lib/miniappConfig.js';
import {reconcileSbp} from '../lib/externalPayments.js';
import { economyCommand,showShop,starsLaunchCommand } from '../lib/economy.js';
import { showProfile, showHistory, showBalance, showAdmin, isAdmin, account, balanceText, grantCreditsCommand, tryWelcome, showWelcome } from '../lib/accounts.js';
import {newPhotoDraft,waitingDraft,refinementDraft,batchPhoto,validBatchId,BATCH_INPUT_ADD,BATCH_INPUT_LIST} from '../lib/photoFlow.js';
import {showPhotoDraft,beginBatchIntake} from '../lib/photoFlowUi.js';
import { styles, normalizeDraft, normalizeDetails, addDetail, MAX_DETAILS, acceptsFreeformDetails } from '../lib/styles.js';
import { allowed, state, clear, say, confirm, busy, removePanel, askDetails, clearBatchIntake ,panel} from '../lib/state.js';
import {recordStarsRefund,rubRefundCommand} from '../lib/refunds.js';
export default async function (m) {
 if(['group','supergroup'].includes(m.chat?.type))return groupPromo(m);
 if(m.chat?.type!=='private')return;
 if(m.successful_payment&&(!m.from||m.from.id===m.chat.id))return recordReceipt(m);
 if(m.refunded_payment)return recordStarsRefund(m);
 if(!m.from||m.from.id!==m.chat.id)return;
 await rememberUser(m.from,m.chat.id);
 const normalized=typeof m.text==='string'?m.text.replace(/^\/(\w+)@Neuromagic_by13th_bot(?=\s|$)/i,'/$1'):m.text;
 if(!m.successful_payment){await registerReferral(m.chat.id,normalized);if(normalized!=='/bonus')await tryWelcome(m.chat.id);}
 const result=await handleMessage(normalized===m.text?m:{...m,text:normalized});
 if(disposableCommand(m))await deleteUiMessage(m.chat.id,m.message_id);
 return result;
}
async function handleMessage(m) {
 if (m.chat.type !== 'private' || !m.from) return;
 const id=m.chat.id;
 if(m.successful_payment)return recordReceipt(m);
 if(/^\/complaint(?:\s|$)/.test(m.text||''))return qualityCommand(id,m.text);
 if(m.caption?.trim()==='/lab_photo')return receiveLabPhoto(m);
 if(['/video_first','/video_last','/video_reference','/video_audio'].includes(m.caption?.trim()))return receiveVideoMedia(m);
 if(await bannerInput(m))return;
 if(/^\/publish_bot(?:\s|$)/.test(m.text||''))return publishPromo(id,m.text,m.message_id);
 if(m.text==='/news_on'||m.text==='/news_off')return newsPreference(id,m.text==='/news_on');
 if(/^\/promo(?:\s|$)/.test(m.text||''))return redeemPromo(id,m.text);
 if(m.text==='/bonus')return showWelcome(id);
 if(/^\/rub_refund(?:\s|$)/.test(m.text||''))return rubRefundCommand(id,m.text);
 if(/^\/(?:rub_payments|launch_rub|pause_rub|rub_reconcile)(?:\s|$)/.test(m.text||''))return rubAdmin(id,m.text);
 if(m.text==='/stars_recover')return starsRecoveryCommand(id);
 if(m.text==='/stars_recover_all')return starsRecoveryCommand(id,true);
 if(m.text==='/paysupport')return paySupport(id);
 if(/^\/payhelp(?:\s|$)/.test(m.text||''))return forwardSupport(id,m.text);
 if (m.text === '/id') return screen(id,'Ваш Telegram ID: '+m.from.id,[homeRow()]);
 if (/^\/start(?:\s+[A-Za-z0-9_-]{1,64})?$/.test(m.text||'') || m.text === '/menu' || m.text === '/help' || m.text === '/commands'){
  const role=await commandRole(id);
  await syncCommands(id,role,m.text==='/commands');
  if(m.text==='/commands')return screen(id,commandText(role),[homeRow()]);
  return publicMenu(id);
 }
 if(m.text==='/terms')return screen(id,'✦ УСЛОВИЯ ПОКУПКИ\n\nНейромагия | by 13th — цифровая AI-обработка фото. Пакеты оплачиваются Telegram Stars или через ЮKassa, если способ доступен. Каждому обычному пользователю — 5 бесплатных генераций один раз на аккаунт. Одна генерация — один портрет PNG. Купленные генерации не сгорают. Суточного лимита нет; число запусков зависит от остатка генераций. Результат AI может отличаться от исходника. При сбое до отправки запроса попытка возвращается, если сбой удалось зафиксировать. При неизвестном результате повторное списание автоматически не запускается.\n\nПо вопросам оплаты, ошибок и возврата: /paysupport. Сохрани чек Telegram. Обработка фото выполняется OpenAI; управление облачным архивом — /archive.',[homeRow()]);
 if(/^\/(?:launch_stars|pause_stars|stars_tester)(?:\s|$)/.test(m.text||''))return starsLaunchCommand(id,m.text);
 if(m.text==='/shop')return showShop(id);
 if(m.text==='/purchases')return showPurchases(id);
 if(m.text==='/orders')return myRequests(id);
 if(m.text==='/styles')return publicStyles(id);
 if(m.text==='/about')return publicAbout(id);
 if(m.text==='/admin_web')return openAdminMiniApp(id);
 if (!await allowed(m.from.id)) return publicMenu(id);
 if(m.text==='/photo')return photoMenu(id);
 if(m.text==='/batch')return beginBatchIntake(id);
 if(m.text==='/editor'){
  const previous=await state(id);
  if(await busy(id)||previous)return say(id,'Сначала заверши или отмени текущий выбор (/cancel).');
  const draft=waitingDraft('editor',String(m.message_id));
  await panel(id,draft,'🛠 Умный фоторедактор\n\nПришли фотографию JPG/PNG/WEBP до 10 МБ. Затем выбери инструмент. Для обработки изображение будет передано OpenAI.\n\n'+ARCHIVE_NOTICE,{inline_keyboard:[[{text:'❌ Отмена',callback_data:'x:'+draft.messageId}]]},true);
  await markArchiveNotice(id);return;
 }
 if(m.text==='/archive')return archiveMenu(id);
 if(m.text==='/delete_files')return deletionPrompt(id);
 if(m.text==='/archive_retry')return retryArchive(id);
 if(m.text==='/profile')return showProfile(id);
 if(m.text==='/referral')return showReferrals(id);
 if(m.text==='/referral_admin')return showReferralAdmin(id);
 if(m.text==='/history')return showHistory(id);
 if(m.text==='/balance'||m.text==='/limit')return showBalance(id);
 if(m.text==='/admin')return showAdmin(id);
 if(m.text==='/users')return showAdminUsers(id);
 if(m.text==='/admin_orders')return adminRequests(id);
 if(m.text==='/wallet'){try{return await showWallet(id);}catch{return say(id,'Оплаченный баланс временно недоступен.');}}
 if(/^\/stars_preview\s+/.test(m.text||''))return showInvoicePreview(id,m.text.trim().split(/\s+/)[1]);
 if(/^\/sbp_reconcile\s+/.test(m.text||''))return reconcileSbp(id,m.text.trim().split(/\s+/)[1]);
 if(/^\/miniapp_url(?:\s|$)/.test(m.text||''))return miniappCommand(id,m.text.replace(/^\/miniapp_url\s*/,''));
 if(m.text==='/payments')return showPayments(id);
 if(/^\/payment_reconcile(?:\s|$)/.test(m.text||''))return reconcileStars(id,m.text.replace(/^\/payment_reconcile\s*/,''));
 if(/^\/economy(?:_[a-z]+)?(?:\s|$)/.test(m.text||''))return economyCommand(id,m.text);
 if(/^\/(?:gift|credits_add)(?:\s|$)/.test(m.text||''))return grantCreditsCommand(id,m.text,m.message_id);
 if(/^\/credits_set(?:\s|$)/.test(m.text||''))return say(id,'Команда отключена. /economy — настройки для администратора.');
 if (m.text === '/reset') return resetPrompt(id);
 if (m.text === '/direct_edit') {
  if(!await isAdmin(id))return say(id,'Нет доступа.');
  if(await busy(id)||await state(id))return say(id,'Сначала заверши или отмени текущую обработку или выбор.');
  const work=(await account(id)).history.find(w=>w.fileId);
  if(!work)return say(id,'В истории нет готового результата.');
  const draft=refinementDraft(work,'direct'+m.message_id);
  return askDetails(id,draft,true,'\n\n✏️ Редактируется последняя готовая работа через фоновый Responses API. Подтверждение запускает один запрос за счёт бюджета API, без автоматического повтора.');
 }
 if (m.text === '/diagnose_edit') {
  if(!await isAdmin(id))return say(id,'Нет доступа.');
  try{for(const part of await collectEditDiagnostic({cache,kv,fetch},id))await say(id,part);return;}
  catch{return say(id,'Не удалось получить диагностику доработки. Новый запрос не запущен.');}
 }
 if (m.text === '/diagnose') {
  if(!await isAdmin(id))return say(id,'Нет доступа.');
  try{
   return await say(id,await collectDiagnostic({cache,kv,account,busy},id));
  }catch{return say(id,'Не удалось получить диагностику. /status — последний известный этап. Новый запрос не запущен.');}
 }
 if (m.text === '/status') {
  const lock=await busy(id);
  const mid=lock || await cache.get('lastjob:'+id);
  if(isBatchParent(mid)){
   const overview=await batchOverview(id,String(mid));
   if(overview)return say(id,overview.text+'\n\n'+(lock?'Пакет активен.':'Ожидание завершено или сброшено. Неподтверждённые задачи не повторяются автоматически.'));
  }
  const j=mid ? await cache.get('job:'+id+':'+mid) : null;
  if (!j) return say(id,lock?'⏳ Есть блокировка старой задачи. Её этап не был записан. Не запускай повторную платную генерацию вслепую.':'Нет данных о последней обработке.');
  const sec=Math.max(0,Math.floor((Date.now()-j.updated)/1000));
  return say(id,'Этап: '+j.stage+'\nПоследнее обновление: '+sec+' сек. назад.'+(j.code?'\nКод: '+j.code:'')+'\n'+(lock?'Блокировка активна.':'Блокировка не активна.')+(lock && ['Запрос отправляется в OpenAI','Отправка запроса OpenAI','OpenAI: получен ответ, ожидаем ID'].includes(j.stage)&&sec>=90?'\nПодтверждение OpenAI задерживается. /diagnose — данные для администратора. Не отправляй новое фото.':'')+(!lock && !['Готово','Ошибка','Ошибка постановки в очередь','Генерация сброшена'].includes(j.stage)?'\nРезультат не подтверждён.':''));
 }
 if (m.text === '/cancel') { const current=await state(id);try{await clearBatchIntake(id,current);}catch{}await removePanel(id,current); await clear(id); return say(id,'Выбор сброшен. Уже начатую генерацию остановить нельзя.'); }
 if (await busy(id)) return say(id,'⏳ Предыдущая обработка ещё выполняется.',{reply_markup:{inline_keyboard:[[{text:'🔄 Полный сброс генерации',callback_data:'generation_reset'}]]}});
 const photo=m.photo?.[m.photo.length-1];
 const doc=m.document;
 const validDoc=doc && ['image/jpeg','image/png','image/webp'].includes(doc.mime_type);
 if (photo || validDoc) {
  const file=photo || doc;
  if ((file.file_size || 0)>10*1024*1024) return say(id,'Пришли изображение до 10 МБ.');
  const previous=await state(id);
  if(previous?.step==='batch_collect'&&validBatchId(previous.messageId)){
   const item=batchPhoto({mid:m.message_id,fileId:file.file_id,mime:photo?'image/jpeg':doc.mime_type});
   if(!item)return say(id,'Не удалось принять фото.');
   const p={':uid':id,':batch':previous.messageId};
   const saved=await db.run(BATCH_INPUT_ADD,{...p,':mid':item.mid,':file':item.fileId,':mime':item.mime,':now':Date.now()});
   const rows=await db.all(BATCH_INPUT_LIST,p);
   return say(id,(saved.rowsAffected===1?'Фото принято. ':'Фото уже есть или достигнут лимит. ')+rows.length+'/5',{reply_markup:{inline_keyboard:[[{text:'Далее · выбрать стиль',callback_data:'bn:'+previous.messageId}]]}});
  }
  if(previous?.batchItems)return say(id,'Пакет уже собран. Подтверди его или отмени через /cancel.');
  await removePanel(id,previous);
  const draft=newPhotoDraft({messageId:m.message_id,fileId:file.file_id,mime:photo?'image/jpeg':doc.mime_type},previous,await publishedStyles());
  const notified=await archiveNoticeSeen(id).catch(()=>false);
  await showPhotoDraft(id,draft,{forceNew:true,notice:!notified});
  // If a member sent a photo before seeing the notice, archive that original
  // only when the member later starts processing. No extra opt-in prompt.
  if(notified||await isAdmin(id))try{await queueArchive(id,m.message_id,'original',draft.mime,file.file_id);}catch{}
  return;
 }
 const raw=await state(id);
 const s=raw?normalizeDraft(raw):null;
 const definitions=s?await publishedStyles():styles;
 if (acceptsFreeformDetails(s,definitions) && m.text && !m.text.startsWith('/')) {
  if(!m.text.trim())return say(id,'Напиши уточнение.');
  if(m.text.trim().length>500)return say(id,'Уточнение слишком длинное. Максимум 500 символов.');
  if(normalizeDetails(s.details).length>=MAX_DETAILS)return say(id,'Уже сохранено 7 уточнений. Очисти список или подтверди обработку. Новое уточнение не добавлено.');
  s.details=addDetail(s.details,m.text);
  return confirm(id,s,definitions[s.style].name,true);
 }
 return say(id,'📸 Пришли фотографию или выбери действие на кнопках.');
}
