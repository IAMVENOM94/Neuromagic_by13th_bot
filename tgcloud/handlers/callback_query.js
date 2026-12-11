import { api, cache, tasks } from 'sdk';
import { styles } from '../lib/styles.js';
import { allowed, state, save, clear, say, confirm } from '../lib/state.js';
export default async function(q) {
 const ack = text => api.answerCallbackQuery({callback_query_id:q.id,...(text?{text}:{})});
 if (!q.message || q.message.chat.type!=='private') return ack('Нет доступа');
 const id=q.message.chat.id;
 if(q.data==='styles') {await ack();return say(id,'🎨 Каталог:\n'+Object.values(styles).map(x=>x.name).join('\n'));}
 if (!await allowed(q.from.id)) return ack('Закрытое тестирование');
 if(q.data==='create') {await ack();return say(id,'📸 Пришли фотографию или файл JPG/PNG/WEBP до 10 МБ. Для обработки изображение будет передано OpenAI.');}
 const [op,mid,style]=String(q.data||'').split(':');
 const s=await state(id);
 if (!s || String(s.messageId)!==mid) return ack('Этот выбор устарел. Пришли новое фото.');
 if (op==='s' && s.step==='style' && Object.hasOwn(styles,style)) {
  await ack(); s.style=style; s.step='details'; await save(id,s);
  return say(id,'Укажи детали: тотем, цвет магии, образ, атмосферу.',style==='custom'?{}:{reply_markup:{inline_keyboard:[[{text:'На усмотрение ИИ',callback_data:'d:'+mid}]]}});
 }
 if (op==='d' && s.step==='details' && s.style!=='custom') { await ack(); s.step='confirm'; s.details=''; await save(id,s); return confirm(id,s,styles[s.style].name); }
 if (op==='x') { await ack(); await clear(id); return say(id,'Выбор отменён.'); }
 if (op==='g' && s.step==='confirm') {
  const lock='busy:'+id;
  if (!await cache.add(lock,mid,{ttl:900})) return ack('Обработка уже запущена');
  try {
   await ack();
   await cache.set('lastjob:'+id,mid,{ttl:86400});
   await cache.set('job:'+id+':'+mid,{stage:'В очереди',updated:Date.now()},{ttl:86400});
   await tasks.enqueue('generate',{id,...s});
  } catch {
   await cache.delete(lock);
   await cache.set('job:'+id+':'+mid,{stage:'Ошибка постановки в очередь',updated:Date.now()},{ttl:86400}).catch(()=>{});
   return say(id,'Не удалось запустить обработку. Попробуй ещё раз.');
  }
  try { await tasks.enqueue('watchGeneration',{id,mid},{delay:300}); } catch {}
  await clear(id); return say(id,'🪄 Портрет поставлен в очередь. /status — проверить этап.');
 }
 return ack('Кнопка больше не актуальна');
}
