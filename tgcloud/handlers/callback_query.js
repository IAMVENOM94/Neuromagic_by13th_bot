import { api, cache, tasks, kv } from 'sdk';
import { styles, styleKeyboard, presetKeyboard, presetList, getPreset } from '../lib/styles.js';
import { allowed, state, save, clear, say, confirm, busy } from '../lib/state.js';
import { progressKey, mark } from '../lib/generation.js';
export default async function(q){
 const ack=text=>api.answerCallbackQuery({callback_query_id:q.id,...(text?{text}:{})});
 if(!q.message||q.message.chat.type!=='private')return ack('Нет доступа');
 const id=q.message.chat.id;
 if(q.data==='styles'){await ack();return say(id,'🎨 Каталог:\n'+Object.values(styles).map(x=>x.name).join('\n')+'\nПришли фото, чтобы выбрать образ.');}
 if(!await allowed(q.from.id))return ack('Закрытое тестирование');
 if(q.data==='create'){await ack();return say(id,'📸 Пришли фотографию или файл JPG/PNG/WEBP до 10 МБ. Для обработки изображение будет передано OpenAI.');}
 const [op,mid,value]=String(q.data||'').split(':');
 if(op==='r'){
  if(await busy(id))return ack('Сначала дождись завершения текущей задачи');
  const recipe=await kv.get('recipe:'+id+':'+mid);
  if(!recipe||!Object.hasOwn(styles,recipe.style))return ack('Исходник больше недоступен. Пришли фото заново.');
  if(await state(id))return ack('Сначала заверши или отмени текущий выбор');
  const draft={...recipe,messageId:'r'+q.id,step:'confirm'};
  await save(id,draft);await ack();return confirm(id,draft,styles[draft.style].name);
 }
 const s=await state(id);
 if(!s||String(s.messageId)!==mid)return ack('Этот выбор устарел. Пришли новое фото.');
 if(op==='v'&&['preset','details','confirm'].includes(s.step)){
  delete s.style;delete s.preset;delete s.details;s.step='style';await save(id,s);await ack();
  return say(id,'🎨 Выбери стиль:',{reply_markup:styleKeyboard(mid)});
 }
 if(op==='s'&&s.step==='style'&&Object.hasOwn(styles,value)){
  s.style=value;delete s.preset;delete s.details;
  if(presetList(value).length){
   s.step='preset';await save(id,s);await ack();
   return say(id,['magic','art1'].includes(value)?'🐾 Выбери тотем:':'✨ Выбери образ:',{reply_markup:presetKeyboard(value,mid)});
  }
  s.step='details';await save(id,s);await ack();
  return say(id,'✏️ Опиши желаемый образ, одежду, фон и атмосферу.');
 }
 if(op==='p'&&s.step==='preset'&&getPreset(s.style,value)){
  s.preset=value;s.details='';s.step='confirm';await save(id,s);await ack();return confirm(id,s,styles[s.style].name);
 }
 if(op==='e'&&['preset','confirm'].includes(s.step)&&Object.hasOwn(styles,s.style)){
  s.step='details';await save(id,s);await ack();
  return say(id,'✏️ Напиши свой образ или уточни детали: одежда, фон, цвет магии, тотем. Новый запрос пока не запускается.');
 }
 if(op==='d'&&s.step==='details'&&s.style!=='custom'){
  s.step='confirm';s.details='';s.preset='auto';await save(id,s);await ack();return confirm(id,s,styles[s.style].name);
 }
 if(op==='x'){await ack();await clear(id);return say(id,'Выбор отменён.');}
 if(op==='g'&&s.step==='confirm'&&Object.hasOwn(styles,s.style)){
  const lock='busy:'+id;
  if(!await cache.add(lock,mid,{ttl:900}))return ack('Обработка уже запущена');
  try{
   await ack();
   await cache.set('lastjob:'+id,mid,{ttl:86400});
   await cache.set('job:'+id+':'+mid,{stage:'В очереди',updated:Date.now()},{ttl:86400});
   try{
    await cache.set(progressKey(id,mid),q.message.message_id,{ttl:86400});
    await api.editMessageText({chat_id:id,message_id:q.message.message_id,text:'🪄 '+styles[s.style].name+'\n\nЭтап: В очереди\nСтатус обновляется автоматически. /status — подробности.',reply_markup:{inline_keyboard:[]}});
   }catch{}
   await tasks.enqueue('generate',{id,...s});
  }catch{
   if(String(await cache.get(lock))===mid)await cache.delete(lock);
   try{await mark(id,mid,'Ошибка постановки в очередь');}catch{}
   return say(id,'Не удалось запустить обработку. Новый платный запрос не подтверждён.');
  }
  try{await tasks.enqueue('watchGeneration',{id,mid},{delay:300});}catch{}
  await clear(id);
 }
}
