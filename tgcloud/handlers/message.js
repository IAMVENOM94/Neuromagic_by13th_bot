import { styles, styleKeyboard } from '../lib/styles.js';
import { allowed, state, save, clear, say, confirm, busy } from '../lib/state.js';
export default async function (m) {
 if (m.chat.type !== 'private' || !m.from) return;
 const id=m.chat.id;
 if (m.text === '/id') return say(id,'Ваш Telegram ID: '+m.from.id);
 if (m.text === '/start' || m.text === '/menu' || m.text === '/help') {
  const permitted=await allowed(m.from.id);
  return say(id,'✨ Нейромагия | by 13th\n\nСоздай свою альтернативную реальность!\n'+(permitted?'Отправь портрет фото или файлом JPG/PNG/WEBP, выбери стиль и укажи детали. Для генерации изображение будет передано OpenAI. Отправляй только фото, которые имеешь право обрабатывать.':'🔒 Закрытое тестирование. Генерация доступна только участникам теста.')+'\n/id — твой ID\n/cancel — отмена выбора',{reply_markup:{inline_keyboard:[[{text:'📸 Создать портрет',callback_data:'create'}],[{text:'🎨 Каталог стилей',callback_data:'styles'}]]}});
 }
 if (!await allowed(m.from.id)) return say(id,'🔒 Бот находится в закрытом тестировании.');
 if (m.text === '/cancel') { await clear(id); return say(id,'Выбор сброшен. Уже начатую генерацию остановить нельзя.'); }
 if (await busy(id)) return say(id,'⏳ Предыдущая обработка ещё выполняется.');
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
