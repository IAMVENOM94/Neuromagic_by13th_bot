import { cache, kv, api, fetch, tasks, InputFile } from 'sdk';
import {qualityRows,qualityMid} from './accountModel.js';
import {qualityReviewGate} from './generationMetrics.js';
import {recordMetric,markMetricDelivered} from './generationMetrics.js';
import {recordGenerationError} from './generationErrorLog.js';
import {activeJob,resetRows} from './resetModel.js';
import {deleteUiMessage} from './chatCleanup.js';
import { styles } from './styles.js';
import { decodeBase64 } from './base64.js';
import { recordDelivered } from './accounts.js';
import {compensateTechnicalFailure} from './wallet.js';
import {queueArchive} from './archive.js';
import { settleBudget } from './economy.js';
import {diagnosticCode,responseCode,errorHint,providerCode,imageResult,confirmedTechnicalFailure,confirmedInvalidPng} from './generationDiagnostics.js';
export const jobKey=(id,mid)=>'job:'+id+':'+mid;
export const responseKey=(id,mid)=>'response:'+id+':'+mid;
export const progressKey=(id,mid)=>'progress:'+id+':'+mid;
export async function mark(id,mid,stage,code){
 if(!await activeJob({cache,kv},id,mid))return;
 const prev=await cache.get(jobKey(id,mid));
 await cache.set(jobKey(id,mid),{stage,updated:Date.now(),...(code?{code}:{})},{ttl:86400});
 if(prev?.stage===stage&&prev?.code===code)return;
 try{
  const messageId=await cache.get(progressKey(id,mid));
  if(!messageId)return;
  const terminal=['Готово','Ошибка','Ошибка постановки в очередь','Ошибка запуска','Проверка приостановлена'].includes(stage);
  await api.editMessageText({chat_id:id,message_id:messageId,text:(stage==='Готово'?'✅':terminal?'⚠️':'🪄')+' Нейромагия\n\nЭтап: '+stage+(code?'\nКод: '+code:'')+(terminal?'':'\nСтатус обновляется автоматически.'),reply_markup:{inline_keyboard:terminal?[]:resetRows()}});
 }catch{}

}
export async function unlock(id,mid){
 if(String(await cache.get('busy:'+id))===String(mid)) await cache.delete('busy:'+id);
}
export async function fail(id,mid,code,evidence){
 if(!await activeJob({cache,kv},id,mid))return;
 let compensation='';
 if(evidence?.reason){
  try{
   const rec=await kv.get(responseKey(id,mid),{consistent:true});
   if(rec?.responseId===evidence.responseId&&/^resp_[A-Za-z0-9_-]{1,200}$/.test(rec.responseId)&&await activeJob({cache,kv},id,mid)){
    await kv.set(responseKey(id,mid),{responseId:rec.responseId,terminal:true},{ttl:86400});
    compensation=await compensateTechnicalFailure(id,String(mid),evidence.reason);
   }
  }catch{compensation='unconfirmed';}
 }
 await mark(id,mid,'Ошибка',code);
 await unlock(id,mid);
 try{await recordGenerationError(id,mid,code);}catch{}
 await api.sendMessage({chat_id:id,text:code.startsWith('GLOBAL_')?'⏸ Студия временно приостановила новые генерации или достигла общего лимита. Попытка возвращается при успешной записи сбоя. /limit — остаток.':'⚠️ Обработка не завершена.\nКод: '+code+'\n'+errorHint(code)+(compensation==='credited'||compensation==='already'?'\n🎁 Компенсация подтверждена: 1 генерация возвращена на общий баланс. /wallet — история.':compensation==='unconfirmed'?'\nНе удалось подтвердить автоматический возврат. Обратись в поддержку.':'')+'\nНовый платный запрос автоматически не отправлен. /status — состояние.',...(qualityMid(String(mid))?{reply_markup:{inline_keyboard:[[{text:'⚠️ Сообщить о сбое',callback_data:'qc:'+mid}]]}}:{})});
}
export async function checkResponse(id,mid,data,style,started,recipe,budgetDay){
 if(!await activeJob({cache,kv},id,mid))return;
 const status=data?.status;
 try{await recordMetric(id,mid,style,data);}catch{}
 if(budgetDay&&['completed','failed','cancelled','incomplete'].includes(status)){
  try{await settleBudget(id,mid,budgetDay,data);}catch{try{await cache.set('economy:unrecorded:'+id+':'+mid,'1',{ttl:86400});}catch{}}
 }
 const image=imageResult(data);
 if(status==='completed'&&image){
  let bytes;
  try{bytes=decodeBase64(image.result);if(bytes.length<8||[137,80,78,71,13,10,26,10].some((v,i)=>bytes[i]!==v))throw Error('INVALID_PNG');}catch(e){return fail(id,mid,diagnosticCode(e,'PNG_DECODE'),{reason:confirmedInvalidPng(data,bytes),responseId:data.id});}
  const review=await qualityReviewGate(id,mid,recipe);
  if(review.wait){await mark(id,mid,'AI: проверка качества');return;}
  if(!await activeJob({cache,kv},id,mid))return;
  await mark(id,mid,'Отправка PNG в Telegram');
  let repeat={};
  if(recipe?.fileId&&Object.hasOwn(styles,recipe.style)){
   try{
    await kv.set('recipe:'+id+':'+mid,recipe,{ttl:86400});
    repeat={reply_markup:{inline_keyboard:[[{text:'🔁 Повторить обработку',callback_data:'r:'+mid}]]}};
   }catch{}
  }
  if(!await activeJob({cache,kv},id,mid))return;
  // Preview is optional; the full-resolution PNG remains the authoritative delivery.
  let previewFileId;
  try{const sent=await api.sendPhoto({chat_id:id,photo:new InputFile(bytes,'preview.png',{type:'image/png'}),caption:'✨ '+styles[style].name});
   const photos=sent?.photo||sent?.result?.photo;
   if(Array.isArray(photos)){const sizes=photos.filter(p=>typeof p?.file_id==='string'&&(!Number.isFinite(p.file_size)||p.file_size<=384*1024));const preferred=sizes.filter(p=>Math.max(p.width||0,p.height||0)<=900);previewFileId=(preferred[preferred.length-1]||sizes[0])?.file_id;}
  }catch{}
  if(!await activeJob({cache,kv},id,mid))return;
  let delivered;try{delivered=await api.sendDocument({chat_id:id,document:new InputFile(bytes,'neuromagic.png',{type:'image/png'}),caption:'✨ Готово! '+styles[style].name+'\n9:16 • PNG'+(review.caption?'\n\n'+review.caption:'')+'\n\nДля нового портрета отправь фотографию.',...repeat});}catch(e){return fail(id,mid,diagnosticCode(e,'PNG_DELIVERY'));}
  try{await markMetricDelivered(id,String(mid));}catch{}
  try{await recordDelivered(id,mid,delivered,style,recipe,previewFileId);
   const msg=delivered?.message_id??delivered?.result?.message_id;
   if(Number.isSafeInteger(msg))try{await api.editMessageReplyMarkup({chat_id:id,message_id:msg,reply_markup:{inline_keyboard:[[{text:'✏️ Доработать результат',callback_data:'edit:'+mid}],...(repeat.reply_markup?.inline_keyboard||[]),...qualityRows(String(mid))]}});}catch{}
  }catch{try{await api.sendMessage({chat_id:id,text:'PNG отправлен, но запись в историю не подтверждена. Сохрани файл из чата.'});}catch{}}
  if(await activeJob({cache,kv},id,mid)){
   await mark(id,mid,'Готово');
   // Only the tracked status panel is disposable, and only after PNG delivery.
   try{await deleteUiMessage(id,await cache.get(progressKey(id,mid)));}catch{}
  }
  await unlock(id,mid);
  await kv.delete(responseKey(id,mid));
  try{await queueArchive(id,mid,'result','image/png',delivered?.document?.file_id||delivered?.result?.document?.file_id);}catch{}
  return;
 }
 if(status==='queued'||status==='in_progress'){
  if(Date.now()-started>540000){await mark(id,mid,'Проверка приостановлена','POLL_LIMIT');await unlock(id,mid);try{await recordGenerationError(id,mid,'POLL_LIMIT');}catch{}return api.sendMessage({chat_id:id,text:'OpenAI ещё не подтвердил результат. Новый платный запрос не отправлен. /status — состояние.'});}
  if(!await activeJob({cache,kv},id,mid))return;
  await mark(id,mid,status==='queued'?'OpenAI: в очереди':'OpenAI: генерация выполняется');
  try{await tasks.enqueue('pollGeneration',{id,mid},{delay:15});}catch(e){return fail(id,mid,diagnosticCode(e,'POLL_ENQUEUE'));}
  return;
 }
 // Retain only the provider ID for terminal failures, not text, image or
 // prompt data. The existing diagnostic TTL bounds retention. Never resubmit.
 try{
  const k=responseKey(id,mid),rec=await kv.get(k);
  if(/^resp_[A-Za-z0-9_-]{1,200}$/.test(rec?.responseId||'')){
   await kv.set(k,{responseId:rec.responseId,terminal:true},{ttl:86400});
  }
 }catch{}
 await fail(id,mid,responseCode(data),{reason:confirmedTechnicalFailure(data),responseId:data?.id});
}
export function httpCode(e,stage){return diagnosticCode(e,stage);}
export async function apiError(r){let data;try{data=await r.json();}catch{}const c=providerCode(data);const s=Number.isInteger(r?.status)&&r.status>=100&&r.status<=599?r.status:500;return Error('HTTP_'+s+(c?'_'+c:''));}
