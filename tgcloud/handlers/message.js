import { cache } from 'sdk';
import {myRequests,adminRequests} from '../lib/orderRequests.js';
import {publicMenu,publicStyles,publicAbout} from '../lib/catalog.js';
import {showWallet} from '../lib/wallet.js';
import {recordReceipt,paySupport,forwardSupport,showPayments,reconcileStars} from '../lib/payments.js';
import { economyCommand,showShop } from '../lib/economy.js';
import { showProfile, showHistory, showBalance, showAdmin, isAdmin, account, balanceText, grantCreditsCommand } from '../lib/accounts.js';
import { styles, styleKeyboard, normalizeDraft, normalizeDetails, addDetail, MAX_DETAILS } from '../lib/styles.js';
import { allowed, state, save, clear, say, confirm, busy, panel, removePanel } from '../lib/state.js';
export default async function (m) {
 if (m.chat.type !== 'private' || !m.from) return;
 const id=m.chat.id;
 if(m.successful_payment)return recordReceipt(m);
 if(m.text==='/paysupport')return paySupport(id);
 if(/^\/payhelp(?:\s|$)/.test(m.text||''))return forwardSupport(id,m.text);
 if (m.text === '/id') return say(id,'Ваш Telegram ID: '+m.from.id);
 if (m.text === '/start' || m.text === '/menu' || m.text === '/help') {
  const permitted=await allowed(m.from.id);
  if(!permitted)return publicMenu(id);
  const quotaLine=permitted?'\nДоступно сегодня: '+balanceText(await account(id),await isAdmin(id))+'.':'';
  const rows=[[{text:'📸 Создать портрет',callback_data:'create'}],[{text:'🎨 Каталог стилей',callback_data:'styles'}],[{text:'ℹ️ Об услуге',callback_data:'about'},{text:'🛟 Поддержка',callback_data:'support'}]];
  if(permitted){rows.push([{text:'👤 Профиль',callback_data:'profile'},{text:'📊 Лимит',callback_data:'balance'}],[{text:'🖼 Мои работы',callback_data:'history'}],[{text:'💎 Тарифы и заказ',callback_data:'shop'}]);if(await isAdmin(m.from.id))rows.push([{text:'⚙️ Админ-панель',callback_data:'admin'}]);}
  return say(id,'✨ Нейромагия | by 13th · v0.8.4\n\nСоздай свою альтернативную реальность!\n'+(permitted?'Отправь портрет фото или файлом JPG/PNG/WEBP, выбери стиль и укажи детали. Для генерации изображение будет передано OpenAI. Отправляй только фото, которые имеешь право обрабатывать.':'🔒 Закрытое тестирование. Генерация доступна только участникам теста.')+quotaLine+'\n/id — твой ID\n/status — состояние обработки\n/reset — снять старую блокировку\n/cancel — отмена выбора',{reply_markup:{inline_keyboard:rows}});
 }
 if(m.text==='/shop')return showShop(id);
 if(m.text==='/orders')return myRequests(id);
 if(m.text==='/styles')return publicStyles(id);
 if(m.text==='/about')return publicAbout(id);
 if (!await allowed(m.from.id)) return publicMenu(id);
 if(m.text==='/profile')return showProfile(id);
 if(m.text==='/history')return showHistory(id);
 if(m.text==='/balance'||m.text==='/limit')return showBalance(id);
 if(m.text==='/admin')return showAdmin(id);
 if(m.text==='/admin_orders')return adminRequests(id);
 if(m.text==='/wallet'){try{return await showWallet(id);}catch{return say(id,'Оплаченный баланс временно недоступен.');}}
 if(m.text==='/payments')return showPayments(id);
 if(/^\/payment_reconcile(?:\s|$)/.test(m.text||''))return reconcileStars(id,m.text.replace(/^\/payment_reconcile\s*/,''));
 if(/^\/economy(?:_[a-z]+)?(?:\s|$)/.test(m.text||''))return economyCommand(id,m.text);
 if(/^\/(?:gift|credits_add)(?:\s|$)/.test(m.text||''))return grantCreditsCommand(id,m.text,m.message_id);
 if(/^\/credits_set(?:\s|$)/.test(m.text||''))return say(id,'Команда отключена. /economy — настройки для администратора.');
 if (m.text === '/reset') {
  const lock=await busy(id);
  if (!lock) return say(id,'Блокировка уже снята. Новая генерация не запущена.');
  const j=await cache.get('job:'+id+':'+lock);
  const legacyStale=j && j.stage==='Запрос отправляется в OpenAI' && Date.now()-j.updated>=300000;
  if (legacyStale) {
   if(await busy(id)!==lock) return say(id,'Состояние изменилось. Проверь /status.');
   await cache.set('job:'+id+':'+lock,{stage:'Старая обработка оставлена без результата',updated:Date.now(),code:'LEGACY_RESULT_UNKNOWN'},{ttl:86400});
   if(await busy(id)===lock) await cache.delete('busy:'+id);
   return say(id,'🔓 Старая блокировка снята. Это не отменяет запрос в OpenAI и не возвращает возможную оплату. Новая генерация не запущена. Для нового теста отправь фото.');
  }
  if (j && !['Готово','Ошибка','Ошибка постановки в очередь','Проверка приостановлена','Старая обработка оставлена без результата'].includes(j.stage)) return say(id,'Новая задача ещё не завершена. /status — подробности. Сброс не выполнен.');
  if (!j) {
   return say(id,'Это старая задача без диагностики. Блокировка истечёт автоматически. /status — состояние. Новый платный запрос не запущен.');
  }
  if(await busy(id)===lock) await cache.delete('busy:'+id);
  return say(id,'Блокировка завершённой задачи снята. Новый запрос не запущен.');
 }
 if (m.text === '/status') {
  const lock=await busy(id);
  const mid=lock || await cache.get('lastjob:'+id);
  const j=mid ? await cache.get('job:'+id+':'+mid) : null;
  if (!j) return say(id,lock?'⏳ Есть блокировка старой задачи. Её этап не был записан. Не запускай повторную платную генерацию вслепую.':'Нет данных о последней обработке.');
  const sec=Math.max(0,Math.floor((Date.now()-j.updated)/1000));
  return say(id,'Этап: '+j.stage+'\nПоследнее обновление: '+sec+' сек. назад.'+(j.code?'\nКод: '+j.code:'')+'\n'+(lock?'Блокировка активна.':'Блокировка не активна.')+(lock && j.stage==='Запрос отправляется в OpenAI' && sec>=300?'\nСтарая версия: /reset — снять блокировку без повторного запроса.':'')+(!lock && !['Готово','Ошибка','Ошибка постановки в очередь'].includes(j.stage)?'\nРезультат не подтверждён.':''));
 }
 if (m.text === '/cancel') { await removePanel(id,await state(id)); await clear(id); return say(id,'Выбор сброшен. Уже начатую генерацию остановить нельзя.'); }
 if (await busy(id)) return say(id,'⏳ Предыдущая обработка ещё выполняется. /status — проверить этап.');
 const photo=m.photo?.[m.photo.length-1];
 const doc=m.document;
 const validDoc=doc && ['image/jpeg','image/png','image/webp'].includes(doc.mime_type);
 if (photo || validDoc) {
  const file=photo || doc;
  if ((file.file_size || 0)>10*1024*1024) return say(id,'Пришли изображение до 10 МБ.');
  await removePanel(id,await state(id));
  const draft={messageId:m.message_id,fileId:file.file_id,mime:photo?'image/jpeg':doc.mime_type,step:'style',details:[],intensity:'medium'};
  return panel(id,draft,'🎨 Выбери стиль обработки:',styleKeyboard(m.message_id),true);
 }
 const raw=await state(id);
 const s=raw?normalizeDraft(raw):null;
 if (s?.step==='details' && m.text && !m.text.startsWith('/')) {
  if(!m.text.trim())return say(id,'Напиши уточнение.');
  if(m.text.trim().length>500)return say(id,'Уточнение слишком длинное. Максимум 500 символов.');
  if(normalizeDetails(s.details).length>=MAX_DETAILS)return confirm(id,s,styles[s.style].name,true);
  s.details=addDetail(s.details,m.text);
  return confirm(id,s,styles[s.style].name,true);
 }
 return say(id,'📸 Пришли фотографию или выбери действие на кнопках.');
}
