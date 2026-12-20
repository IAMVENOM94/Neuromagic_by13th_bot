import { fetch, kv, cache, tasks } from 'sdk';
import {pollLabWorker,runHeliVideo} from '../lib/nativeAdminOps.js';
import {deleteVisionFile,terminalResponse} from '../lib/visionFile.js';
import {pollRecoveryAllowed,shouldRetryRead} from '../lib/pollRecovery.js';
import {activeJob} from '../lib/resetModel.js';
import {studioAccess} from '../lib/economy.js';
import { mark, fail, checkResponse, responseKey, httpCode, apiError,batchDeliveryCandidate,deliverBatchPng } from '../lib/generation.js';
import {imageResult} from '../lib/generationDiagnostics.js';
import {decodeBase64} from '../lib/base64.js';
import {runQualityReview} from '../lib/generationMetrics.js';
export default async function({id,mid,lab,quality,qualityPoll,batchDeliveryRecovery,heliVideo}){
 if(heliVideo)return runHeliVideo(heliVideo);
 if(batchDeliveryRecovery===true){
  try{
   if(!await studioAccess(id))return;
   const candidate=await batchDeliveryCandidate(id,mid);if(!candidate)return;
   const {rec,receipt}=candidate;
   if(receipt){await deliverBatchPng(id,mid,null,rec?.style||'custom',rec?.recipe,'',true);return;}
   const cfg=await kv.get('private:config');
   if(!cfg?.openaiKey)return;
   // Read the already accepted response. Never POST or debit a new credit.
   const r=await fetch('https://api.openai.com/v1/responses/'+encodeURIComponent(rec.responseId),{headers:{Authorization:'Bearer '+cfg.openaiKey}});
   if(!r.ok)return;const data=await r.json(),image=imageResult(data);
   if(data?.id!==rec.responseId||data.status!=='completed'||!image)return;
   const bytes=decodeBase64(image.result);
   if(bytes.length<8||[137,80,78,71,13,10,26,10].some((v,i)=>bytes[i]!==v))return;
   await deliverBatchPng(id,mid,bytes,rec.style,rec.recipe,'',true);
  }catch{}
  return;
 }
 if(quality===true)return runQualityReview({id,mid,poll:qualityPoll===true});
 if(lab)return pollLabWorker(lab);
 const rec=await kv.get(responseKey(id,mid));
 if(!pollRecoveryAllowed(rec)||!await activeJob({cache,kv},id,mid))return;
 const lock='poll:worker:'+id+':'+mid,token=String(Date.now())+':'+Math.random();
 if(!await cache.add(lock,token,{ttl:120}))return;
 try{
 const cfg=await kv.get('private:config');
 if(!cfg?.openaiKey||!await studioAccess(id))return fail(id,mid,'CONFIG');
 let stage='POLL_FETCH';
 try{
  const r=await fetch('https://api.openai.com/v1/responses/'+encodeURIComponent(rec.responseId),{headers:{Authorization:'Bearer '+cfg.openaiKey}});
  if(r.status===429||r.status>=500){
   if(Date.now()-rec.started<540000){await mark(id,mid,'Повторная проверка OpenAI','HTTP_'+r.status);await tasks.enqueue('pollGeneration',{id,mid},{delay:30});return;}
  }
  if(!r.ok)throw await apiError(r);
  stage='POLL_PARSE';const data=await r.json();stage='POLL_CHECK';
  try{await checkResponse(id,mid,data,rec.style,rec.started,rec.recipe,rec.budgetDay);}finally{if(terminalResponse(data))await deleteVisionFile(fetch,cfg.openaiKey,rec.providerFileId);}
 }catch(e){
  if(shouldRetryRead(stage,rec.started,Date.now(),httpCode(e,stage))&&await activeJob({cache,kv},id,mid)){
   try{await mark(id,mid,'Повторная проверка OpenAI',httpCode(e,stage));await tasks.enqueue('pollGeneration',{id,mid},{delay:30});return;}catch{}
  }
  await fail(id,mid,httpCode(e,stage));
 }
 }finally{try{if(String(await cache.get(lock))===token)await cache.delete(lock);}catch{}}
}

