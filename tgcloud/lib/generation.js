import { cache, kv, api, fetch, tasks, InputFile } from 'sdk';
import { styles } from './styles.js';
import { decodeBase64 } from './base64.js';
export const jobKey=(id,mid)=>'job:'+id+':'+mid;
export const responseKey=(id,mid)=>'response:'+id+':'+mid;
export async function mark(id,mid,stage,code){
 await cache.set(jobKey(id,mid),{stage,updated:Date.now(),...(code?{code}:{})},{ttl:86400});
}
export async function unlock(id,mid){
 if(String(await cache.get('busy:'+id))===String(mid)) await cache.delete('busy:'+id);
}
export async function fail(id,mid,code){
 await mark(id,mid,'Ошибка',code);
 await unlock(id,mid);
 await api.sendMessage({chat_id:id,text:'⚠️ Обработка не завершена. Код: '+code+'. Новый платный запрос автоматически не отправлен. /status — состояние.'});
}
export async function checkResponse(id,mid,data,style,started){
 const status=data?.status;
 const image=data?.output?.find(x=>x.type==='image_generation_call'&&typeof x.result==='string'&&x.result.length);
 if(status==='completed'&&image){
  await mark(id,mid,'Отправка PNG в Telegram');
  const bytes=decodeBase64(image.result);
  if(bytes.length<8 || bytes[0]!==137 || bytes[1]!==80 || bytes[2]!==78 || bytes[3]!==71) throw Error('INVALID_PNG');
  await api.sendDocument({chat_id:id,document:new InputFile(bytes,'neuromagic.png',{type:'image/png'}),caption:'✨ Готово! '+styles[style].name+'\n9:16 • PNG\nДля нового портрета отправь фотографию.'});
  await mark(id,mid,'Готово');
  await unlock(id,mid);
  await kv.delete(responseKey(id,mid));
  return;
 }
 if(status==='queued'||status==='in_progress'){
  if(Date.now()-started>540000){await mark(id,mid,'Проверка приостановлена','POLL_LIMIT');await unlock(id,mid);return api.sendMessage({chat_id:id,text:'OpenAI ещё не подтвердил результат. Новый платный запрос не отправлен. /status — состояние.'});}
  await mark(id,mid,status==='queued'?'OpenAI: в очереди':'OpenAI: генерация выполняется');
  await tasks.enqueue('pollGeneration',{id,mid},{delay:15});
  return;
 }
 await fail(id,mid,'OPENAI_'+(typeof status==='string'&&/^[a-z_]+$/.test(status)?status.toUpperCase():'NO_IMAGE'));
 await kv.delete(responseKey(id,mid));
}
export function httpCode(e){return /^HTTP_\d{3}$/.test(e?.message||'')?e.message:'INTERNAL';}
