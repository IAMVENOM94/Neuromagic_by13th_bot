import {batchItems,validBatchId,stickerPhraseBatch,stickerPhotoBatch,logoConceptBatch,imageDimensions,photoShoot} from './photoFlow.js';
import { cache, kv, api, db, fetch, tasks, InputFile } from 'sdk';
import {qualityRows,qualityMid} from './accountModel.js';
import {qualityReviewGate} from './generationMetrics.js';
import {recordMetric,markMetricDelivered} from './generationMetrics.js';
import {errorEntry,ERROR_INSERT_SQL,ERROR_PRUNE_SQL,ERROR_TTL_MS} from './adminOpsModel.js';
import {activeJob,resetRows,batchParent,isBatchParent,batchChildIds,batchRunKey,batchDoneKey,resetKey} from './resetModel.js';
import {deleteUiMessage} from './chatCleanup.js';
import { styles,withStyleSnapshot,stylePrice } from './styles.js';
import { decodeBase64 } from './base64.js';
import { account,recordDelivered,reserveBatchGeneration,releaseGeneration } from './accounts.js';
import {compensateTechnicalFailure} from './wallet.js';
import {queueArchive} from './archive.js';
import {batchDeliveryReceipt,deliveryRecoveryAllowed} from './pollRecovery.js';
import { settleBudget } from './economy.js';
import {diagnosticCode,responseCode,errorHint,providerCode,imageResult,confirmedTechnicalFailure,confirmedInvalidPng,isGeneratedGif} from './generationDiagnostics.js';
// Best-effort logging must never prevent unlock, delivery, or refund.
// No raw exceptions, photos, prompts, file IDs or provider IDs are stored.
async function recordGenerationError(uid,mid,code){
 const entry=errorEntry(uid,String(mid),code);
 if(!entry)return;
 try{await db.run(ERROR_INSERT_SQL,entry);}catch{}
 try{await db.run(ERROR_PRUNE_SQL,{':since':Date.now()-ERROR_TTL_MS});}catch{}
}

export const jobKey=(id,mid)=>'job:'+id+':'+mid;
export const responseKey=(id,mid)=>'response:'+id+':'+mid;
export const progressKey=(id,mid)=>'progress:'+id+':'+mid;
export async function noteStudioJob(id,mid,stage,code=''){
 mid=String(mid);
 if(!qualityMid(mid))return;
 try{await db.run(`INSERT INTO studio_activity(id,user_id,mid,parent,stage,code,updated_at)
 VALUES(:id,:uid,:mid,:parent,:stage,:code,:now)
 ON CONFLICT(id) DO UPDATE SET stage=excluded.stage,code=excluded.code,updated_at=excluded.updated_at WHERE studio_activity.user_id=:uid`,
 {':id':id+':'+mid,':uid':id,':mid':mid,':parent':batchParent(mid),':stage':stage,':code':/^[A-Z0-9_]{1,80}$/.test(code)?code:'',':now':Date.now()});}catch{}
}
export async function mark(id,mid,stage,code){
 if(!await activeJob({cache,kv},id,mid))return;
 const prev=await cache.get(jobKey(id,mid));
 await cache.set(jobKey(id,mid),{stage,updated:Date.now(),...(code?{code}:{})},{ttl:86400});
 if(prev?.stage===stage&&prev?.code===code)return;
 await noteStudioJob(id,mid,stage,code);
 try{
  const messageId=await cache.get(progressKey(id,mid));
  if(!messageId)return;
  const terminal=['Готово','Ошибка','Ошибка постановки в очередь','Ошибка запуска','Проверка приостановлена'].includes(stage);
  await api.editMessageText({chat_id:id,message_id:messageId,text:(stage==='Готово'?'✅':terminal?'⚠️':'🪄')+' Нейромагия\n\nЭтап: '+stage+(code?'\nКод: '+code:'')+(terminal?'':'\nСтатус обновляется автоматически.'),reply_markup:{inline_keyboard:terminal?[]:resetRows()}});
 }catch{}

}
export async function batchOverview(id,parent){
 if(!isBatchParent(parent))return null;
 const group=await kv.get(batchRunKey(id,parent),{consistent:true});
 if(!group?.ready||!Array.isArray(group.children)||group.children.length<2||group.children.length>5||!group.children.every(mid=>batchParent(mid)===parent))return null;
 const rows=await Promise.all(group.children.map(async mid=>{
  const [done,job]=await Promise.all([kv.get(batchDoneKey(id,mid),{consistent:true}),cache.get(jobKey(id,mid))]);
  return {mid,done:!!done,stage:done?.stage||job?.stage||'Ожидает запуска',code:done?.code||job?.code||''};
 }));
 const finished=rows.filter(x=>x.done).length,success=rows.filter(x=>x.done&&x.stage==='Готово').length;
 const text='📚 Пакетная обработка · '+finished+'/'+rows.length+' завершено\nГотово PNG: '+success+'\n\n'+rows.map((row,i)=>(i+1)+'. '+row.stage+(row.code?' · '+row.code:'')).join('\n');
 return {rows,finished,success,total:rows.length,text,...(['sticker','logo'].includes(group.kind)?{kind:group.kind}:{})};
}
async function finishBatchChild(id,mid,parent){
 if(!await activeJob({cache,kv},id,mid))return;
 const claim='batch:finish:'+id+':'+mid;
 if(!await cache.add(claim,'1',{ttl:900}))return;
 try{
  const job=await cache.get(jobKey(id,mid));
  await kv.set(batchDoneKey(id,mid),{stage:job?.stage||'Ошибка',code:job?.code||'',at:Date.now()},{ttl:86400});
 }catch(e){try{await cache.delete(claim);}catch{}throw e;}
 return refreshBatchProgress(id,parent);
}
export async function refreshBatchProgress(id,parent){
 const overview=await batchOverview(id,parent);
 if(!overview||String(await cache.get('busy:'+id))!==parent||await kv.get(resetKey(id,parent),{consistent:true}))return;
 const all=overview.finished===overview.total;
 const finalKey='batch:final:'+id+':'+parent;
 if(all&&!await cache.add(finalKey,'1',{ttl:30}))return;
 if(!all&&await cache.get(finalKey))return;
 const stage=all?'Пакет завершён':'Пакет: '+overview.finished+'/'+overview.total;
 try{
  await cache.set(jobKey(id,parent),{stage,updated:Date.now()},{ttl:86400});
  await noteStudioJob(id,parent,stage);
  if(all&&String(await cache.get('busy:'+id))===parent)await cache.delete('busy:'+id);
 }catch(e){if(all)try{await cache.delete(finalKey);}catch{}throw e;}
 const panelId=await cache.get(progressKey(id,parent));
 try{
  if(panelId)await api.editMessageText({chat_id:id,message_id:panelId,text:overview.text+(all?(overview.success===overview.total?'\n\nВсе PNG готовы.':'\n\nПолучено '+overview.success+' из '+overview.total+' PNG. Не повторяй весь пакет: проверь отдельные задачи.'):'\n\nСтатус обновляется автоматически.'),reply_markup:{inline_keyboard:all?[]:resetRows()}});
  else if(all)await api.sendMessage({chat_id:id,text:overview.text});
 }catch{}
}
export async function unlock(id,mid){
 const parent=batchParent(mid);
 if(parent)return finishBatchChild(id,String(mid),parent);
 if(String(await cache.get('busy:'+id))===String(mid)) await cache.delete('busy:'+id);
}
export async function startBatch(id,s,panelId){
 const parent=String(s.messageId);let items;
 if(s.shoot){
  try{
   const shoot=photoShoot(s.shoot.brief,s.shoot.plan);
   if(s.mode!=='shoot'||!s.fileId||s.textOnly||!s.projectId)return {ok:false,reason:'invalid_batch'};
   items=shoot.plan.map((shot,i)=>({fileId:s.fileId,mime:s.mime,details:[
    'Единая одежда, свет и художественный стиль для всей серии. Сохрани человека с исходного фото.',
    shoot.brief,'Кадр '+(i+1)+' из '+shoot.plan.length+'. '+shot
   ]}));
  }catch{return {ok:false,reason:'invalid_batch'};}
 }else if(s.logoCount!==undefined){
  if(s.mode!=='logo'||s.textOnly!==true||s.fileId||s.batchItems||s.studioUploads||s.stickerPhrases!==undefined||s.stickerPhotoPhrases!==undefined)return {ok:false,reason:'invalid_batch'};
  try{items=logoConceptBatch(s.logo,s.logoCount).map(logo=>({textOnly:true,logo}));}catch{return {ok:false,reason:'invalid_batch'};}
 }else if(s.stickerPhrases!==undefined){
  if(s.mode!=='sticker'||s.textOnly!==true||s.fileId||s.batchItems||s.studioUploads||s.stickerPhotoPhrases!==undefined)return {ok:false,reason:'invalid_batch'};
  try{items=stickerPhraseBatch(s.sticker,s.stickerPhrases).map(sticker=>({textOnly:true,sticker}));}catch{return {ok:false,reason:'invalid_batch'};}
 }else if(s.stickerPhotoPhrases!==undefined){
  if(s.mode!=='sticker'||s.textOnly===true)return {ok:false,reason:'invalid_batch'};
  try{items=stickerPhotoBatch(s.sticker,s.batchItems,s.stickerPhotoPhrases);}catch{return {ok:false,reason:'invalid_batch'};}
 }else items=batchItems(s.batchItems);
 if(!items||!validBatchId(parent)||!Object.hasOwn(withStyleSnapshot(styles,s.style,s.styleSpec),s.style))return {ok:false,reason:'invalid_batch'};
 const children=batchChildIds(parent,items.length),lock='busy:'+id;
 if(!await cache.add(lock,parent,{ttl:900}))return {ok:false,reason:'busy'};
 let ready=false,created=false;
 try{
  if(await kv.get(batchRunKey(id,parent),{consistent:true}))return {ok:false,reason:'duplicate'};
  await kv.set(batchRunKey(id,parent),{children,ready:false,createdAt:Date.now(),...(['sticker','logo'].includes(s.mode)?{kind:s.mode}:{})},{ttl:86400});created=true;
  const pricing=stylePrice(s.style,withStyleSnapshot(styles,s.style,s.styleSpec));
  const reservation=await reserveBatchGeneration(id,children,pricing.price,pricing.exclusive,s.priceQuote?.charged);
  if(!reservation.ok){await kv.delete(batchRunKey(id,parent));created=false;return reservation;}
  await cache.set('lastjob:'+id,parent,{ttl:86400});
  await cache.set(jobKey(id,parent),{stage:'Пакет: 0/'+children.length,updated:Date.now()},{ttl:86400});
  await noteStudioJob(id,parent,'Запуск пакета');
  for(const mid of children)await cache.set(jobKey(id,mid),{stage:'Запуск обработки',updated:Date.now()},{ttl:86400});
  if(panelId)await cache.set(progressKey(id,parent),panelId,{ttl:86400});
  if(String(await cache.get(lock))!==parent||await kv.get(resetKey(id,parent),{consistent:true}))throw Error('BATCH_CANCELLED');
  await kv.set(batchRunKey(id,parent),{children,ready:true,createdAt:Date.now(),...(['sticker','logo'].includes(s.mode)?{kind:s.mode}:{})},{ttl:86400});
  ready=true;
 }catch{
  // No enqueue has occurred yet. Only still-reserved jobs can be restored.
  if(created&&!ready){
   for(const mid of children)try{await releaseGeneration(id,mid);}catch{}
   try{await kv.delete(batchRunKey(id,parent));}catch{}
  }
  return {ok:false,reason:'storage'};
 }finally{
  if(!ready&&String(await cache.get(lock))===parent)await cache.delete(lock);
 }
 try{if(panelId)await api.editMessageText({chat_id:id,message_id:panelId,text:'📚 Пакетная обработка · 0/'+children.length+'\n\nКаждый снимок обрабатывается отдельно. /status — состояние.',reply_markup:{inline_keyboard:resetRows()}});}catch{}
 // Watchdogs never resubmit a paid POST. A last watchdog closes ambiguous
 // waiting states before the parent lock expires.
 try{await tasks.enqueue('watchGeneration',{id,mid:parent,batchFinal:true},{delay:720});}catch{}
 // Schedule every child before optional archive work; a slow archive upload
 // must never prevent a later photo from being dispatched.
 const results=await Promise.all(children.map(async(mid,i)=>{
  const item=items[i];
  try{
   if(!await activeJob({cache,kv},id,mid))return false;
   const child={id,messageId:mid,...(item.textOnly?{textOnly:true}:{fileId:item.fileId,mime:item.mime}),...(s.studioUploads?.[i]?{studioUpload:s.studioUploads[i]}:{}),style:s.style,preset:s.preset||'',details:s.details||[],intensity:s.intensity||'medium',customConcept:!!s.customConcept,refinement:false,...(s.styleSpec?{styleSpec:s.styleSpec}:{}),...(s.mode==='editor'?{mode:'editor',editorTool:s.editorTool}:{}),...(s.mode==='sticker'?{mode:'sticker',sticker:item.sticker||s.sticker}:{}),...(s.mode==='logo'?{mode:'logo',logo:item.logo}:{})};
   if(s.ratio)child.ratio=s.ratio;
   if(s.projectId)child.projectId=s.projectId;
   if(item.details){child.details=item.details;child.customConcept=true;child.shootIndex=i+1;}
   const {studioUpload,...retry}=child;
   await kv.set(batchRetryKey(id,mid),retry,{ttl:86400});
   if(i===0)await tasks.enqueue('generate',child);else await tasks.enqueue('generate',child,{delay:i*5});
   return true;
  }catch{try{await mark(id,mid,'Запуск не подтверждён','BATCH_ENQUEUE_UNKNOWN');}catch{}return false;}
 }));
 const unknown=results.filter(v=>!v).length;
 // Every item gets its own watchdog. None of these ancillary calls can block
 // dispatch of another paid generation. Never retry an ambiguous enqueue.
 await Promise.allSettled(children.map((mid,i)=>tasks.enqueue('watchGeneration',{id,mid},{delay:300+i*5})));
 await Promise.allSettled(items.map((item,i)=>item.textOnly?Promise.resolve():queueArchive(id,children[i],'original',item.mime,item.fileId)));
 return {ok:true,count:children.length,unknown};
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
 await api.sendMessage({chat_id:id,text:code.startsWith('GLOBAL_')?'⏸ Студия временно приостановила новые генерации или достигла общего лимита. Попытка возвращается при успешной записи сбоя. /limit — остаток.':'⚠️ Обработка не завершена.\nКод: '+code+'\n'+errorHint(code)+(compensation==='credited'||compensation==='already'?'\n🎁 Компенсация подтверждена: Списанные кредиты возвращены на общий баланс. /wallet — история.':compensation==='unconfirmed'?'\nНе удалось подтвердить автоматический возврат. Обратись в поддержку.':'')+'\nНовый платный запрос автоматически не отправлен. /status — состояние.',...(qualityMid(String(mid))?{reply_markup:{inline_keyboard:[[{text:'⚠️ Сообщить о сбое',callback_data:'qc:'+mid}]]}}:{})});
}
const deliveryKey=(id,mid)=>'batch:delivery:'+id+':'+mid;
const batchRetryKey=(id,mid)=>'batch:retry:'+id+':'+mid;
export async function batchRetryCandidate(id,mid){
 const parent=batchParent(mid);
 if(!parent||!qualityMid(mid))return null;
 const group=await kv.get(batchRunKey(id,parent),{consistent:true});
 if(!group?.ready||!group.children?.includes(mid))return null;
 const [done,rec,recipe,wallet]=await Promise.all([
  kv.get(batchDoneKey(id,mid),{consistent:true}),kv.get(responseKey(id,mid),{consistent:true}),
  kv.get(batchRetryKey(id,mid),{consistent:true}),account(id)
 ]);
 if(done?.stage!=='Ошибка'||!recipe||!done.code||/(UNKNOWN|UNCONFIRMED|DUPLICATE|CLAIM|MISSING_RESPONSE_ID)/.test(done.code))return null;
 const released=wallet.jobs.some(j=>j.mid===mid&&j.status==='preflight_failed');
 return released||rec?.terminal===true?recipe:null;
}
export async function batchDeliveryCandidate(id,mid){
 if(!qualityMid(mid))return null;
 const parent=batchParent(mid);
 if(parent){
  const group=await kv.get(batchRunKey(id,parent),{consistent:true});
  if(!group?.ready||!group.children?.includes(mid))return null;
 }
 const [job,batchDone,rec,receipt,locked]=await Promise.all([cache.get(jobKey(id,mid)),parent?kv.get(batchDoneKey(id,mid),{consistent:true}):null,kv.get(responseKey(id,mid),{consistent:true}),kv.get(deliveryKey(id,mid),{consistent:true}),cache.get('batch:delivery:lock:'+id+':'+mid)]);
 const done=parent?batchDone:job?.stage==='Готово'||job?.stage==='Ошибка'?job:null;
 return deliveryRecoveryAllowed(job,done,rec,receipt,locked,Date.now())?{rec,receipt}:null;
}
// Send the authoritative PNG first. Do not wait for a separate preview,
// optional markup, or archive upload before recording delivery.
export async function deliverBatchPng(id,mid,bytes,style,recipe,reviewCaption='',recovery=false){
 const parent=batchParent(mid);if(!parent&&!recovery)throw Error('BATCH_INVALID');
 if(!recovery&&!await activeJob({cache,kv},id,mid))return false;
 const lock='batch:delivery:lock:'+id+':'+mid,token=String(Date.now())+':'+Math.random();
 if(!await cache.add(lock,token,{ttl:240}))return false;
 try{
  // Recheck after acquiring the lock: a prior worker may have completed while recovery fetched the response.
  const done=parent?await kv.get(batchDoneKey(id,mid),{consistent:true}):await cache.get(jobKey(id,mid));
  if(done?.stage==='Готово'&&done.code!=='PNG_HISTORY_UNCONFIRMED')return true;
  let receipt=batchDeliveryReceipt(await kv.get(deliveryKey(id,mid),{consistent:true}));
  const styleName=recipe?.mode==='sticker'?'Стикер':recipe?.mode==='logo'?'Логотип':withStyleSnapshot(styles,style,recipe?.styleSpec)[style]?.name||'Портрет';
  let repeatReady=false;
  if(recipe?.fileId)try{await kv.set('recipe:'+id+':'+mid,recipe,{ttl:86400});repeatReady=true;}catch{}
  const rows=[[{text:'✏️ Доработать результат',callback_data:'edit:'+mid}],...(repeatReady?[[{text:'🔁 Повторить обработку',callback_data:'r:'+mid}]]:[]),...qualityRows(String(mid))];
  if(!receipt){
   if(!(bytes instanceof Uint8Array)||!bytes.length)return false;
   if(!recovery&&!await activeJob({cache,kv},id,mid))return false;
   await cache.set(jobKey(id,mid),{stage:'Отправка оригинального PNG в Telegram',updated:Date.now()},{ttl:86400});
   const actual=imageDimensions(bytes,'image/png');
   const caption='✨ Готово! '+styleName+(parent?(recipe?.mode==='sticker'?' · Стикер ':recipe?.mode==='logo'?' · Концепция ':' · Фото ')+String(mid).split('-p').pop()+' из пакета':'')+'\n'+(actual?actual.width+' × '+actual.height+' • PNG':'PNG')+(reviewCaption?'\n\n'+reviewCaption:'');
   const sent=await api.sendDocument({chat_id:id,document:new InputFile(bytes,'neuromagic.png',{type:'image/png'}),caption,reply_markup:{inline_keyboard:rows}});
   const msg=sent?.result||sent;
   receipt=batchDeliveryReceipt({fileId:msg?.document?.file_id,messageId:msg?.message_id,previewFileId:msg?.document?.thumbnail?.file_id||msg?.document?.thumb?.file_id||''});
   if(!receipt)throw Error('PNG_DELIVERY_UNCONFIRMED');
   await kv.set(deliveryKey(id,mid),receipt,{ttl:86400});
  }
  let historySaved=false;
  try{await recordDelivered(id,mid,{document:{file_id:receipt.fileId}},style,recipe,receipt.previewFileId);historySaved=true;}catch{}
  await cache.set(jobKey(id,mid),{stage:'Готово',updated:Date.now(),...(!historySaved?{code:'PNG_HISTORY_UNCONFIRMED'}:{})},{ttl:86400});
  await noteStudioJob(id,mid,'Готово',historySaved?'':'PNG_HISTORY_UNCONFIRMED');
  if(parent)await kv.set(batchDoneKey(id,mid),{stage:'Готово',code:historySaved?'':'PNG_HISTORY_UNCONFIRMED',at:Date.now()},{ttl:86400});
  // Status is committed before optional work. Existing receipt prevents resending.
  if(historySaved)try{await kv.delete(responseKey(id,mid));}catch{}
  try{if(parent)await refreshBatchProgress(id,parent);else await unlock(id,mid);}catch{}
  try{await markMetricDelivered(id,String(mid));}catch{}
  try{await queueArchive(id,mid,'result','image/png',receipt.fileId);}catch{}
  return true;
 }finally{try{if(await cache.get(lock)===token)await cache.delete(lock);}catch{}}
}
export async function checkResponse(id,mid,data,style,started,recipe,budgetDay){
 if(!await activeJob({cache,kv},id,mid))return;
 const status=data?.status;
 try{await recordMetric(id,mid,style,data,recipe?.preset,recipe?.shootIndex?'shoot':recipe?.mode);}catch{}
 if(budgetDay&&['completed','failed','cancelled','incomplete'].includes(status)){
  try{await settleBudget(id,mid,budgetDay,data);}catch{try{await cache.set('economy:unrecorded:'+id+':'+mid,'1',{ttl:86400});}catch{}}
 }
 const image=imageResult(data);
 if(status==='completed'&&image&&recipe?.mode==='sticker_animation'){
  let bytes;try{bytes=decodeBase64(image.result);if(!isGeneratedGif(bytes))throw Error('GIF_INVALID');}catch{return fail(id,mid,'GIF_INVALID');}
  if(!await activeJob({cache,kv},id,mid))return;
  await mark(id,mid,'Отправка GIF в Telegram');
  let delivered;try{delivered=await api.sendDocument({chat_id:id,document:new InputFile(bytes,'neuromagic.gif',{type:'image/gif'}),caption:'✨ Готово! AI-анимация · GIF · запрошенный цикл '+recipe.animation.seconds+' сек.'});}catch(e){return fail(id,mid,diagnosticCode(e,'GIF_DELIVERY'));}
  const doc=delivered?.document||delivered?.result?.document;
  if(typeof doc?.file_id!=='string'||!doc.file_id)return fail(id,mid,'GIF_DELIVERY_UNCONFIRMED');
  try{await markMetricDelivered(id,String(mid));}catch{}
  try{await recordDelivered(id,mid,delivered,style,recipe);}catch{try{await api.sendMessage({chat_id:id,text:'GIF отправлен, но запись в историю не подтверждена. Сохрани файл из чата.'});}catch{}}
  if(await activeJob({cache,kv},id,mid)){await mark(id,mid,'Готово');try{await deleteUiMessage(id,await cache.get(progressKey(id,mid)));}catch{}}
  await unlock(id,mid);await kv.delete(responseKey(id,mid));return;
 }
 if(status==='completed'&&image){
  let bytes;
  try{bytes=decodeBase64(image.result);if(bytes.length<8||[137,80,78,71,13,10,26,10].some((v,i)=>bytes[i]!==v))throw Error('INVALID_PNG');}catch(e){return fail(id,mid,diagnosticCode(e,'PNG_DECODE'),{reason:confirmedInvalidPng(data,bytes),responseId:data.id});}
  const dimensions=imageDimensions(bytes,'image/png');
  if(dimensions)recipe={...recipe,dimensions};
  // Preserve the model's original PNG; alpha heuristics must not reject or alter stickers.
  const review=await qualityReviewGate(id,mid,recipe);
  if(review.wait){await mark(id,mid,'AI: проверка качества');return;}
  if(!await activeJob({cache,kv},id,mid))return;
  if(batchParent(mid)){
   try{await deliverBatchPng(id,mid,bytes,style,recipe,review.caption||'');}
   catch(e){await fail(id,mid,diagnosticCode(e,'PNG_DELIVERY'));}
   return;
  }
  await mark(id,mid,'Отправка PNG в Telegram');
  const definitions=withStyleSnapshot(styles,style,recipe?.styleSpec),styleName=recipe?.mode==='sticker'?'Стикер':recipe?.mode==='logo'?'Логотип':definitions[style]?.name||'Портрет';
  let repeat={};
  if(recipe?.fileId&&recipe.mode!=='logo'&&recipe.mode!=='sticker_animation'&&Object.hasOwn(definitions,recipe.style)){
   try{
    await kv.set('recipe:'+id+':'+mid,recipe,{ttl:86400});
    repeat={reply_markup:{inline_keyboard:[[{text:'🔁 Повторить обработку',callback_data:'r:'+mid}]]}};
   }catch{}
  }
  if(!await activeJob({cache,kv},id,mid))return;
  // Preview is optional; the full-resolution PNG remains the authoritative delivery.
  let previewFileId;
  if(recipe?.mode!=='sticker'&&recipe?.mode!=='logo')try{const sent=await api.sendPhoto({chat_id:id,photo:new InputFile(bytes,'preview.png',{type:'image/png'}),caption:'✨ '+styleName});
   const photos=sent?.photo||sent?.result?.photo;
   if(Array.isArray(photos)){const sizes=photos.filter(p=>typeof p?.file_id==='string'&&(!Number.isFinite(p.file_size)||p.file_size<=384*1024));const preferred=sizes.filter(p=>Math.max(p.width||0,p.height||0)<=900);previewFileId=(preferred[preferred.length-1]||sizes[0])?.file_id;}
  }catch{}
  if(!await activeJob({cache,kv},id,mid))return;
  let delivered;try{delivered=await api.sendDocument({chat_id:id,document:new InputFile(bytes,'neuromagic.png',{type:'image/png'}),caption:'✨ Готово! '+styleName+'\n'+(dimensions?dimensions.width+' × '+dimensions.height+' • PNG':'PNG')+(review.caption?'\n\n'+review.caption:'')+(recipe?.mode==='logo'?'\n\nЛоготип сохранён в студии.':'\n\nДля нового портрета отправь фотографию.'),...repeat});}catch(e){return fail(id,mid,diagnosticCode(e,'PNG_DELIVERY'));}
  const confirmedDocument=delivered?.document||delivered?.result?.document;
  if(typeof confirmedDocument?.file_id!=='string'||!confirmedDocument.file_id)return fail(id,mid,'PNG_DELIVERY_UNCONFIRMED');
  const receipt=batchDeliveryReceipt({fileId:confirmedDocument.file_id,messageId:delivered?.message_id??delivered?.result?.message_id,previewFileId});
  if(receipt)await kv.set(deliveryKey(id,mid),receipt,{ttl:86400});
  try{await markMetricDelivered(id,String(mid));}catch{}
  let historySaved=false;
  try{await recordDelivered(id,mid,delivered,style,recipe,previewFileId);
   historySaved=true;
   const msg=delivered?.message_id??delivered?.result?.message_id;
   if(Number.isSafeInteger(msg))try{await api.editMessageReplyMarkup({chat_id:id,message_id:msg,reply_markup:{inline_keyboard:[[{text:'✏️ Доработать результат',callback_data:'edit:'+mid}],...(repeat.reply_markup?.inline_keyboard||[]),...qualityRows(String(mid))]}});}catch{}
  }catch{try{await api.sendMessage({chat_id:id,text:'PNG отправлен, но запись в историю не подтверждена. Сохрани файл из чата.'});}catch{}}
  if(await activeJob({cache,kv},id,mid)){
   await mark(id,mid,'Готово',historySaved?undefined:'PNG_HISTORY_UNCONFIRMED');
   // Only the tracked status panel is disposable, and only after PNG delivery.
   try{await deleteUiMessage(id,await cache.get(progressKey(id,mid)));}catch{}
  }
  await unlock(id,mid);
  if(historySaved)await kv.delete(responseKey(id,mid));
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
