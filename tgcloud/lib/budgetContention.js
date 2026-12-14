// A failed acquisition is known to precede every ledger mutation and every
// OpenAI POST. Only this specific condition may reschedule a generation.
export function budgetRetryDelay(reason,attempt){
 if(reason!=='busy'||!Number.isSafeInteger(attempt)||attempt<0||attempt>=20)return null;
 return Math.min(8,2+Math.floor(attempt/3));
}
export async function withEconomyLock(cache,fn,lock='economy:mutex:v1'){
 const token=String(Date.now())+':'+String(Math.random());
 if(!await cache.add(lock,token,{ttl:30}))return {acquired:false};
 try{return {acquired:true,value:await fn()};}
 finally{if(String(await cache.get(lock))===token)await cache.delete(lock);}
}
