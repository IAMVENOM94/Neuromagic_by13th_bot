export const staleSubmit=(j,now=Date.now())=>!!j&&['Запрос отправляется в OpenAI','Отправка запроса OpenAI','OpenAI: получен ответ, ожидаем ID'].includes(j.stage)&&Number.isFinite(j.updated)&&now-j.updated>=600000;
export async function releaseStaleSubmission({cache,kv},uid,expected,now=Date.now()){
 const mid=String(expected),lockKey='busy:'+uid,jobKey='job:'+uid+':'+mid;
 const current=await cache.get(lockKey);
 if(current!=null&&String(current)!==mid)return 'different_job';
 if(String(await cache.get('lastjob:'+uid))!==mid)return 'different_job';
 const j=await cache.get(jobKey);
 if(!staleSubmit(j,now))return current==null?'unlocked':'not_stale';
 const rec=await kv.get('response:'+uid+':'+mid,{consistent:true});
 if(rec?.responseId)return 'response_available';
 const trace=await kv.get('trace:'+uid+':'+mid,{consistent:true});
 if(trace?.phase==='response_saved')return 'response_available';
 const latest=await cache.get(jobKey);
 if(!latest||latest.updated!==j.updated||!staleSubmit(latest,now))return 'state_changed';
 const fresh=await cache.get(lockKey);
 if(fresh!=null&&String(fresh)!==mid)return 'different_job';
 // Never release a reservation or refund money on an ambiguous POST.
 await cache.set(jobKey,{stage:'Старая обработка оставлена без результата',updated:now,code:'SUBMISSION_UNKNOWN'},{ttl:86400});
 if(String(await cache.get(lockKey))===mid)await cache.delete(lockKey);
 return 'released';
}
