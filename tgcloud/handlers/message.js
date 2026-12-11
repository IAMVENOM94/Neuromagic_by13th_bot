import { cache } from 'sdk';
import { styles, styleKeyboard } from '../lib/styles.js';
import { allowed, state, save, clear, say, confirm, busy } from '../lib/state.js';
export default async function (m) {
 if (m.chat.type !== 'private' || !m.from) return;
 const id=m.chat.id;
 if (m.text === '/id') return say(id,'Ваш Telegram ID: '+m.from.id);
 if (m.text === '/start' || m.text === '/menu' || m.text === '/help') {
  const permitted=await allowed(m.from.id);
  return say(id,'✨ Нейромагия | by 13th · v0.3\n\nСоздай свою альтернативную реальность!\n'+(permitted?'Отправь портрет фото или файлом JPG/PNG/WEBP, выбери стиль и укажи детали. Для генерации изображение будет передано OpenAI. Отправляй только фото, которые имеешь право обрабатывать.':'🔒 Закрытое тестирование. Генерация доступна только участникам теста.')+'\n/id — твой ID\n/status — состояние обработки\n/reset — снять старую блокировку\n/cancel — отмена выбора',{reply_markup:{inline_keyboard:[[{text:'📸 Создать портрет',callback_data:'create'}],[{text:'🎨 Каталог стилей',callback_data:'styles'}]]}});
 }
 if (!await allowed(m.from.id)) return say(id,'🔒 Бот находится в закрытом тестировании.');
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
 if (m.text === '/cancel') { await clear(id); return say(id,'Выбор сброшен. Уже начатую генерацию остановить нельзя.'); }
 if (await busy(id)) return say(id,'⏳ Предыдущая обработка ещё выполняется. /status — проверить этап.');
 const photo=m.photo?.[m.photo.length-1];
 const doc=m.document;
 const validDoc=doc && ['image/jpeg','image/png','image/webp'].includes(doc.mime_type);
 if (photo || validDoc) {
  const file=photo || doc;
  if ((file.file_size || 0)>10*1024*1024) return say(id,'Пришли изображение до 10 МБ.');
  await save(id,{messageId:m.message_id,fileId:file.file_id,mime:photo?'image/jpeg':doc.mime_type,step:'style'});
  return say(id,'🎨 Выбери стиль обработки:',{reply_markup:styleKeyboard(m.message_id)});
 }
 const s=await state(id);
 if (s?.step==='details' && m.text && !m.text.startsWith('/')) {
  s.details=m.text.trim().slice(0,1000);
  if (!s.details) return say(id,'Напиши детали или нажми пропуск.');
  s.step='confirm'; await save(id,s); return confirm(id,s,styles[s.style].name);
 }
 return say(id,'📸 Пришли фотографию или выбери действие на кнопках.');
}
