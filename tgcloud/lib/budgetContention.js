// Short accounting lock only; a competing admission fails immediately.
// No waiting, task requeue or provider retry is performed here.
export async function withEconomyLock(cache,fn,lock='economy:mutex:v1'){
 const token=String(Date.now())+':'+String(Math.random());
 if(!await cache.add(lock,token,{ttl:30}))return {acquired:false};
 try{return {acquired:true,value:await fn()};}
 finally{if(String(await cache.get(lock))===token)await cache.delete(lock);}
}
