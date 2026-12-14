import { fetch, kv, cache, tasks } from 'sdk';
import {activeJob} from '../lib/resetModel.js';
import {studioAccess} from '../lib/economy.js';
import { mark, fail, checkResponse, responseKey, httpCode, apiError } from '../lib/generation.js';
export default async function({id,mid}){
 const rec=await kv.get(responseKey(id,mid));
 if(!rec||!await activeJob({cache,kv},id,mid))return;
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
  await checkResponse(id,mid,data,rec.style,rec.started,rec.recipe,rec.budgetDay);
 }catch(e){await fail(id,mid,httpCode(e,stage));}
}
