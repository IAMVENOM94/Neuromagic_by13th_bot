export const resetKey=(id,mid)=>'reset:'+id+':'+mid;
export const resetRows=()=>[[{text:'🔄 Полный сброс генерации',callback_data:'generation_reset'}]];
export async function activeJob({cache,kv},id,mid){
 if(String(await cache.get('busy:'+id))!==String(mid))return false;
 return !await kv.get(resetKey(id,mid),{consistent:true});
}
// The reset marker is durable, job-specific, and written before releasing
// the lock. Never delete the provider response or refund an ambiguous POST.
export async function resetLocal({cache,kv},id,expected,now=Date.now()){
 const lock='busy:'+id;
 const current=await cache.get(lock);
 if(current==null)return 'idle';
 if(String(current)!==String(expected))return 'changed';
 const mid=String(current);
 await kv.set(resetKey(id,mid),{at:now},{ttl:86400});
 if(String(await cache.get(lock))!==mid)return 'changed';
 await cache.set('job:'+id+':'+mid,{stage:'Генерация сброшена',code:'LOCAL_RESET',updated:now},{ttl:86400});
 if(String(await cache.get(lock))!==mid)return 'changed';
 await cache.delete(lock);
 return 'reset';
}
