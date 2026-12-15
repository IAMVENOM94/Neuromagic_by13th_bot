import { api, fetch, kv, cache, FormData, InputFile } from 'sdk';
import {runLabWorker} from '../lib/nativeAdminOps.js';
import {useVisionFile,uploadVisionFile,deleteVisionFile,terminalResponse} from '../lib/visionFile.js';
import {activeJob} from '../lib/resetModel.js';
import {makePayload,prepareBackground,submitBackground,makeDirectEditPayload,submitDirectEdit,normalizeDirectEditResult} from '../lib/backgroundTransport.js';
import { buildPrompt, buildRefinementPrompt, isRefinement, usesDirectEdit, size, normalizeDetails, normalizeIntensity } from '../lib/styles.js';
import { encodeBase64 } from '../lib/base64.js';
import {downloadSource} from '../lib/downloadSource.js';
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
  if((await economyPolicy()).paused)return preflightFail('GLOBAL_PAUSED');
  const direct=usesDirectEdit(s);
  const cfg=await kv.get('private:config');
  if(!cfg?.openaiKey||!await studioAccess(id)) return preflightFail('CONFIG');
  stage='DOWNLOAD';await mark(id,mid,'Загрузка исходной фотографии');
  const bytes=await downloadSource(api,s.fileId,async code=>{await mark(id,mid,'Резервная загрузка файла Telegram',code);});
  stage='INPUT';if(!bytes||!Number.isSafeInteger(bytes.length)||bytes.length<1||bytes.length>10*1024*1024||!['image/jpeg','image/png','image/webp'].includes(s.mime))return preflightFail('INVALID_INPUT');
  stage='PROMPT';const settings=await studioSettings(),imageModel=effectiveImageModel(settings,cfg.model),refinement=isRefinement(s),prompt=refinement?buildRefinementPrompt(s.details):buildPrompt(s.style,s.details,s.preset,s.intensity,settings.styleExtras[s.style]);
  providerKey=cfg.openaiKey;
  if(useVisionFile(bytes.length)){
   if(!await activeJob({cache,kv},id,mid))return;
   stage='FILE_UPLOAD';await mark(id,mid,'Подготовка изображения в OpenAI');
   providerFileId=await uploadVisionFile({fetch,FormData,InputFile},providerKey,bytes,s.mime);
  }
  stage='PROMPT';
  const prepared=prepareBackground((direct?makeDirectEditPayload:makePayload)({imageModel,size,prompt,mime:s.mime,...(providerFileId?{fileId:providerFileId}:{base64:encodeBase64(bytes)})}));
  const transportMeta={inputBytes:bytes.length,bodyBytes:prepared.bodyBytes,transport:providerFileId?'vision_file':prepared.transport,...(direct?{directEdit:true,imageModel}:{})};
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
  stage='PAID_DEBIT';if(job.paid){const debit=await debitPaid(id,mid);if(debit==='empty')return preflightFail('PAID_BALANCE_EMPTY');if(debit!=='debited')return preflightFail('PAID_DEBIT_UNKNOWN');}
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
  const recipe={fileId:s.fileId,mime:s.mime,style:s.style,preset:s.preset||'',details:normalizeDetails(s.details),intensity:normalizeIntensity(s.intensity),customConcept:!!s.customConcept,refinement,...(direct?{directEdit:true}:{})};
  stage='SUBMIT_PREPARE';
  await kv.set(traceKey,{clientRequestId,started,phase:'awaiting_headers',...transportMeta},{ttl:86400});
  await mark(id,mid,direct?'Прямое редактирование OpenAI':'Отправка запроса OpenAI');
  if(!await activeJob({cache,kv},id,mid))return;
  submitted=true;
  stage='SUBMIT';
  let r;
  try{postAttempted=true;r=direct?await submitDirectEdit(fetch,cfg.openaiKey,{prepared,clientRequestId}):await submitBackground(fetch,cfg.openaiKey,null,{prepared,clientRequestId});}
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
  if(direct){
   terminal=true;
   const result=normalizeDirectEditResult(data);
   try{await kv.set(traceKey,{clientRequestId,requestId,started,phase:'response_saved',httpStatus:r.status,...transportMeta,imageModel:typeof data?.model==='string'?data.model:imageModel,directStatus:result.output.length?'completed':'no_image'},{ttl:86400});}catch{}
   stage='CHECK_RESPONSE';await checkResponse(id,mid,result,s.style,Date.now(),recipe,budget.day);return;
  }
  terminal=terminalResponse(data);
  if(!/^resp_[A-Za-z0-9_-]{1,200}$/.test(data?.id||''))return fail(id,mid,'MISSING_RESPONSE_ID');
  // Persist the provider ID before optional diagnostics or Telegram updates.
  stage='SAVE_RESPONSE';
  const acceptedAt=Date.now();
  await kv.set(responseKey(id,mid),{responseId:data.id,style:s.style,started:acceptedAt,recipe,budgetDay:budget.day,...(providerFileId?{providerFileId}:{})},{ttl:86400});
  try{await kv.set(traceKey,{clientRequestId,requestId,started,phase:'response_saved',httpStatus:r.status,...transportMeta,...(refinement?{responseId:data.id}:{})},{ttl:86400});}catch{}
  // Exactly the previous JSON response/polling sequence.
  stage='CHECK_RESPONSE';await checkResponse(id,mid,data,s.style,acceptedAt,recipe,budget.day);
 }catch(e){if(!submitted){await preflightFail(httpCode(e,stage));}else{await fail(id,mid,httpCode(e,stage));}}
 finally{if(providerFileId&&(!postAttempted||terminal))await deleteVisionFile(fetch,providerKey,providerFileId);}
}
