import {scopedEditorPrompt,stickerPrompt,stickerRefinementPrompt,logoPrompt,PHOTO_SIZES,photoFormats,REFERENCE_ROLES,imageDimensions} from '../lib/photoFlow.js';
import {memberPreviewMime,STUDIO_UPLOAD_MAX} from '../lib/nativeAdminModel.js';
import {generationCost} from '../lib/accountModel.js';
import { api, fetch, kv, cache, db, FormData, InputFile } from 'sdk';
import {runLabWorker} from '../lib/nativeAdminOps.js';
import {useVisionFile,uploadVisionFile,deleteVisionFile,terminalResponse} from '../lib/visionFile.js';
import {activeJob} from '../lib/resetModel.js';
import {makePayload,prepareBackground,submitBackground} from '../lib/backgroundTransport.js';
import { buildPrompt, buildRefinementPrompt, isRefinement, size, normalizeDetails, normalizeIntensity,withStyleSnapshot,styles } from '../lib/styles.js';
import { encodeBase64 } from '../lib/base64.js';
import {downloadSource} from '../lib/downloadSource.js';
import {readStudioBatchSource} from '../lib/studioUploadSource.js';
import { account, claimGeneration, releaseGeneration } from '../lib/accounts.js';
import { reserveBudget,economyPolicy,studioAccess,studioSettings } from '../lib/economy.js';
import {effectiveImageModel} from '../lib/economyModel.js';
import {debitPaid} from '../lib/wallet.js';
import { mark, fail, checkResponse, responseKey, httpCode, apiError } from '../lib/generation.js';
export default async function(s){
 if(s?.lab)return runLabWorker(s.lab);
 const id=s.id,mid=String(s.messageId);
 if(!await activeJob({cache,kv},id,mid))return;
 const workerKey='worker:'+id+':'+mid,workerToken=String(Date.now())+':'+String(Math.random());
 if(!await cache.add(workerKey,workerToken,{ttl:900}))return;
 let submitted=false,stage='CONFIG',providerFileId=null,providerKey=null,postAttempted=false,terminal=false;
 const preflightFail=async code=>{try{await releaseGeneration(id,mid);}catch{}return fail(id,mid,code);};
 try{
  // Old queued animation requests must never turn into a paid portrait request.
  if(s.mode==='sticker_animation')return preflightFail('ANIMATION_DISABLED');
  if((await economyPolicy()).paused)return preflightFail('GLOBAL_PAUSED');
  const cfg=await kv.get('private:config');
  if(!cfg?.openaiKey||!await studioAccess(id)) return preflightFail('CONFIG');
  const textOnly=['logo','sticker'].includes(s.mode)&&s.textOnly===true&&!s.fileId;
  stage='DOWNLOAD';await mark(id,mid,textOnly?'Подготовка текстового запроса':s.studioUpload?'Чтение загруженного исходника Mini App':'Загрузка исходной фотографии');
  let bytes;
  if(textOnly)bytes=new Uint8Array(0);
  else if(s.studioUpload){
   try{bytes=await readStudioBatchSource(db,id,mid,s.mime,s.studioUpload);}
   catch(e){return preflightFail(e?.message==='STUDIO_SOURCE_INCOMPLETE'?'STUDIO_SOURCE_INCOMPLETE':'STUDIO_SOURCE_READ');}
  }else bytes=await downloadSource(api,s.fileId,async code=>{await mark(id,mid,'Резервная загрузка файла Telegram',code);});
  if(!await activeJob({cache,kv},id,mid))return;
  stage='INPUT';if(!textOnly&&(!bytes||!Number.isSafeInteger(bytes.length)||bytes.length<1||bytes.length>10*1024*1024||!['image/jpeg','image/png','image/webp'].includes(s.mime)))return preflightFail('INVALID_INPUT');
  stage='PROMPT';const settings=await studioSettings(),definitions=withStyleSnapshot(styles,s.style,s.styleSpec),imageModel=effectiveImageModel(settings,cfg.model),refinement=isRefinement(s);let prompt=refinement?buildRefinementPrompt(s.details):buildPrompt(s.style,s.details,s.preset,s.intensity,settings.styleExtras[s.style],definitions);
  if(s.mode==='editor')prompt=scopedEditorPrompt(s,prompt);
  if(s.mode==='sticker')prompt=refinement&&!textOnly?stickerRefinementPrompt(s.sticker,s.details):stickerPrompt(s.sticker,s.details,!textOnly);
  if(s.mode==='logo')prompt=logoPrompt(s.logo,s.details,!textOnly);
  const references=[];
  if(s.mode==='editor'&&s.references?.length){
   let total=0;
   for(const ref of s.references){
    if(!Object.hasOwn(REFERENCE_ROLES,ref.role))return preflightFail('STUDIO_REFERENCES');
    let data;try{data=await downloadSource(api,ref.fileId);}catch{return preflightFail('REFERENCE_READ');}
    total+=data.length;
    const mime=memberPreviewMime(data,STUDIO_UPLOAD_MAX);
    if(total>6*1024*1024||!mime||!imageDimensions(data,mime))return preflightFail('REFERENCE_FORMAT_OR_SIZE');
    references.push({label:'Use the following image only as a '+REFERENCE_ROLES[ref.role]+'. The first image remains the photo to edit.',mime,base64:encodeBase64(data)});
   }
  }
  providerKey=cfg.openaiKey;
  if(!textOnly&&useVisionFile(bytes.length)){
   if(!await activeJob({cache,kv},id,mid))return;
   stage='FILE_UPLOAD';await mark(id,mid,'Подготовка изображения в OpenAI');
   providerFileId=await uploadVisionFile({fetch,FormData,InputFile},providerKey,bytes,s.mime);
  }
  stage='PROMPT';
  const square=['sticker','logo'].includes(s.mode);
  if(!square&&s.ratio&&!photoFormats(imageModel).includes(s.ratio))return preflightFail('STUDIO_RATIO');
  const prepared=prepareBackground(makePayload({imageModel,size:square?'1024x1024':PHOTO_SIZES[s.ratio]||size,...(s.mode==='sticker'||s.mode==='logo'&&s.logo.background==='transparent'||s.editorTool==='cutout'?{background:'transparent'}:{}),prompt,mime:s.mime,references,...(textOnly?{textOnly:true}:providerFileId?{fileId:providerFileId}:{base64:encodeBase64(bytes)})}));
  const transportMeta={inputBytes:bytes.length,bodyBytes:prepared.bodyBytes,transport:providerFileId?'vision_file':prepared.transport,imageModel};
  if(!await activeJob({cache,kv},id,mid))return;
  stage='BUDGET';await mark(id,mid,'Проверка допуска');
  // Persist the submission claim before POST, so task redelivery cannot issue another paid request.
  const budget=await reserveBudget(id,mid);
  if(!budget.ok){
   if(budget.reason==='duplicate'){
    // A previous reservation is not proof of a provider submission.
    // Never submit again from this branch; close the visible status.
    return preflightFail('BUDGET_DUPLICATE');
   }
   // No internal waiting queue or automatic retry. A denied admission
   // releases the reserved credit and closes the current attempt.
   return preflightFail(budget.reason==='busy'?'BUDGET_ECONOMY_BUSY':'GLOBAL_'+budget.reason.toUpperCase());
  }
  stage='ACCOUNT';const job=(await account(id)).jobs.find(j=>j.mid===mid);
  if(job?.status!=='reserved')return fail(id,mid,'ACCOUNT_CLAIM_REJECTED');
  if(!await activeJob({cache,kv},id,mid))return;
  stage='PAID_DEBIT';if(job.paid){const debit=await debitPaid(id,mid,generationCost(job).paid);if(debit==='empty')return preflightFail('PAID_BALANCE_EMPTY');if(debit!=='debited')return preflightFail('PAID_DEBIT_UNKNOWN');}
  // After attempting a persisted submission claim, a thrown error is ambiguous.
  // Never restore paid credits on an ambiguous claim; reconciliation is manual.
  stage='CLAIM';if(job.paid)submitted=true;
  if(!await claimGeneration(id,mid)){
   // If a concurrent reset won, restore a debit only for the already
   // released preflight reservation. Submitted jobs cannot be refunded here.
   if(job.paid)try{await releaseGeneration(id,mid);}catch{}
   return fail(id,mid,'CLAIM_CLAIM_REJECTED');
  }
  // Trace only safe identifiers, not prompts or user data.
  const traceKey='trace:'+id+':'+mid;
  const clientRequestId='nm-'+Date.now()+'-'+Math.floor(Math.random()*1e12).toString(36);
  const started=Date.now();
  const recipe={...(textOnly?{}:{fileId:s.fileId,mime:s.mime}),style:s.style,preset:s.preset||'',details:normalizeDetails(s.details),intensity:normalizeIntensity(s.intensity),customConcept:!!s.customConcept,refinement,...(s.sourceMid?{sourceMid:s.sourceMid}:{}),
   ...(s.projectId?{projectId:s.projectId}:{}),...(s.shootIndex?{shootIndex:s.shootIndex}:{}),ratio:square?'1:1':s.ratio??'9:16',...(s.mode==='editor'?{mode:'editor',editorTool:s.editorTool}:{}),...(s.mode==='sticker'?{mode:'sticker',sticker:s.sticker}:{}),...(s.mode==='logo'?{mode:'logo',logo:s.logo}:{}),...(s.style!=='custom'&&Object.hasOwn(definitions,s.style)?{styleSpec:{...definitions[s.style],description:definitions[s.style].description||''}}:{})};
  stage='SUBMIT_PREPARE';
  await kv.set(traceKey,{clientRequestId,started,phase:'awaiting_headers',...transportMeta},{ttl:86400});
  await mark(id,mid,'Отправка запроса OpenAI');
  if(!await activeJob({cache,kv},id,mid))return;
  submitted=true;
  stage='SUBMIT';
  let r;
  try{postAttempted=true;r=await submitBackground(fetch,cfg.openaiKey,null,{prepared,clientRequestId});}
  catch(e){
   const code=httpCode(e,'SUBMIT');
   try{await kv.set(traceKey,{clientRequestId,started,phase:'transport_failed',...transportMeta,code},{ttl:86400});}catch{}
   throw e;
  }
  const header=r.headers?.get('x-request-id');
  const requestId=typeof header==='string'&&/^req_[A-Za-z0-9_-]{1,200}$/.test(header)?header:'';
  if(!r.ok){
   try{await kv.set(traceKey,{clientRequestId,requestId,started,phase:'headers_received',httpStatus:r.status,...transportMeta},{ttl:86400});}catch{}
   throw await apiError(r);
  }
  stage='PARSE';
  try{await kv.set(traceKey,{clientRequestId,requestId,started,phase:'headers_received',httpStatus:r.status,...transportMeta},{ttl:86400});}catch{}
  const data=await r.json();
  terminal=terminalResponse(data);
  if(!/^resp_[A-Za-z0-9_-]{1,200}$/.test(data?.id||''))return fail(id,mid,'MISSING_RESPONSE_ID');
  // Persist the provider ID before optional diagnostics or Telegram updates.
  stage='SAVE_RESPONSE';
  const acceptedAt=Date.now();
  await kv.set(responseKey(id,mid),{responseId:data.id,style:s.style,started:acceptedAt,recipe,budgetDay:budget.day,...(providerFileId?{providerFileId}:{})},{ttl:86400});
  try{await kv.set(traceKey,{clientRequestId,requestId,started,phase:'response_saved',httpStatus:r.status,...transportMeta,responseId:data.id},{ttl:86400});}catch{}
  // Exactly the previous JSON response/polling sequence.
  stage='CHECK_RESPONSE';await checkResponse(id,mid,data,s.style,acceptedAt,recipe,budget.day);
 }catch(e){if(!submitted||(stage==='CLAIM'&&e?.message==='ACCOUNT_BUSY')){await preflightFail(httpCode(e,stage));}else{await fail(id,mid,httpCode(e,stage));}}
 finally{if(providerFileId&&(!postAttempted||terminal))await deleteVisionFile(fetch,providerKey,providerFileId);}
}
