import { fetch, kv, cache, tasks } from 'sdk';
import { mark, fail, checkResponse, responseKey, httpCode } from '../lib/generation.js';
export default async function({id,mid}){
 const rec=await kv.get(responseKey(id,mid));
 if(!rec||String(await cache.get('busy:'+id))!==String(mid))return;
 const cfg=await kv.get('private:config');
 if(!cfg?.openaiKey||!cfg.allowedIds?.includes(id))return fail(id,mid,'CONFIG');
 try{
  const r=await fetch('https://api.openai.com/v1/responses/'+encodeURIComponent(rec.responseId),{headers:{Authorization:'Bearer '+cfg.openaiKey}});
  if(r.status===429||r.status>=500){
   if(Date.now()-rec.started<540000){await mark(id,mid,'Повторная проверка OpenAI','HTTP_'+r.status);await tasks.enqueue('pollGeneration',{id,mid},{delay:30});return;}
  }
  if(!r.ok)throw Error('HTTP_'+r.status);
  await checkResponse(id,mid,await r.json(),rec.style,rec.started,rec.recipe,rec.budgetDay);
 }catch(e){await fail(id,mid,httpCode(e));}
}
