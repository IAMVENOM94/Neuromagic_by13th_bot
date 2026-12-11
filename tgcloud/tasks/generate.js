import { api, fetch, kv, cache } from 'sdk';
import { buildPrompt, size, normalizeDetails, normalizeIntensity } from '../lib/styles.js';
import { encodeBase64 } from '../lib/base64.js';
import {downloadSource} from '../lib/downloadSource.js';
import { account, claimGeneration, releaseGeneration } from '../lib/accounts.js';
import { reserveBudget } from '../lib/economy.js';
import {debitPaid} from '../lib/wallet.js';
import { mark, fail, checkResponse, responseKey, httpCode, apiError } from '../lib/generation.js';
export default async function(s){
 const id=s.id,mid=String(s.messageId);
 if(String(await cache.get('busy:'+id))!==mid) return;
 if(!await cache.add('worker:'+id+':'+mid,'1',{ttl:900}))return;
 let submitted=false,stage='CONFIG';
 const preflightFail=async code=>{try{await releaseGeneration(id,mid);}catch{}return fail(id,mid,code);};
 try{
  const cfg=await kv.get('private:config');
  if(!cfg?.openaiKey||!cfg.allowedIds?.includes(id)) return preflightFail('CONFIG');
  stage='DOWNLOAD';await mark(id,mid,'Загрузка исходной фотографии');
  const bytes=await downloadSource(api,s.fileId,async code=>{await mark(id,mid,'Резервная загрузка файла Telegram',code);});
  stage='INPUT';if(!bytes||!Number.isSafeInteger(bytes.length)||bytes.length<1||bytes.length>10*1024*1024||!['image/jpeg','image/png','image/webp'].includes(s.mime))return preflightFail('INVALID_INPUT');
  stage='PROMPT';const imageModel=cfg.model||'gpt-image-2.6-sunburst';
  const payload={model:'gpt-5.4-mini',background:true,store:true,input:[{role:'user',content:[{type:'input_text',text:buildPrompt(s.style,s.details,s.preset,s.intensity)},{type:'input_image',image_url:'data:'+s.mime+';base64,'+encodeBase64(bytes),detail:'high'}]}],tools:[{type:'image_generation',model:imageModel,action:'edit',size,quality:'high',output_format:'png'}],tool_choice:{type:'image_generation'}};
  stage='BUDGET';await mark(id,mid,'Проверка лимита студии');
  // Persist the submission claim before POST, so task redelivery cannot issue another paid request.
  const budget=await reserveBudget(id,mid);
  if(!budget.ok){if(budget.reason==='duplicate')return;return preflightFail('GLOBAL_'+budget.reason.toUpperCase());}
  stage='ACCOUNT';const job=(await account(id)).jobs.find(j=>j.mid===mid);
  if(job?.status!=='reserved')return fail(id,mid,'ACCOUNT_CLAIM_REJECTED');
  stage='PAID_DEBIT';if(job.paid){const debit=await debitPaid(id,mid);if(debit==='empty')return preflightFail('PAID_BALANCE_EMPTY');if(debit!=='debited')return preflightFail('PAID_DEBIT_UNKNOWN');}
  // After attempting a persisted submission claim, a thrown error is ambiguous.
  // Never restore paid credits on an ambiguous claim; reconciliation is manual.
  stage='CLAIM';if(job.paid)submitted=true;
  if(!await claimGeneration(id,mid))return fail(id,mid,'CLAIM_CLAIM_REJECTED');
  stage='SUBMIT';await mark(id,mid,'Отправка запроса OpenAI');
  submitted=true;
  const r=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+cfg.openaiKey,'Content-Type':'application/json'},body:JSON.stringify(payload)});
  if(!r.ok)throw await apiError(r);
  stage='PARSE';const data=await r.json();
  if(!/^resp_[A-Za-z0-9_-]+$/.test(data?.id||''))return fail(id,mid,'MISSING_RESPONSE_ID');
  const started=Date.now();
  const recipe={fileId:s.fileId,mime:s.mime,style:s.style,preset:s.preset||'',details:normalizeDetails(s.details),intensity:normalizeIntensity(s.intensity),customConcept:!!s.customConcept};
  stage='SAVE_RESPONSE';await kv.set(responseKey(id,mid),{responseId:data.id,style:s.style,started,recipe,budgetDay:budget.day},{ttl:86400});
  stage='CHECK_RESPONSE';await checkResponse(id,mid,data,s.style,started,recipe,budget.day);
 }catch(e){if(!submitted){await preflightFail(httpCode(e,stage));}else{await fail(id,mid,httpCode(e,stage));}}
}
