export const resetKey=(id,mid)=>'reset:'+id+':'+mid;
export const resetRows=()=>[[{text:'🔄 Полный сброс генерации',callback_data:'generation_reset'}]];
export const batchRunKey=(id,parent)=>'batch:run:'+id+':'+parent;
export const batchDoneKey=(id,mid)=>'batch:done:'+id+':'+mid;
export const batchParent=mid=>/^(batch_[A-Za-z0-9]{1,32})-p[1-5]$/.exec(String(mid))?.[1]||null;
export const isBatchParent=mid=>/^batch_[A-Za-z0-9]{1,32}$/.test(String(mid));
export function batchChildIds(parent,count){
 if(!isBatchParent(parent)||!Number.isInteger(count)||count<2||count>5)throw Error('BATCH_INVALID');
 return Array.from({length:count},(_,i)=>parent+'-p'+(i+1));
}
export async function activeJob({cache,kv},id,mid){
 mid=String(mid);const parent=batchParent(mid);
 if(String(await cache.get('busy:'+id))!==(parent||mid))return false;
 if(await kv.get(resetKey(id,parent||mid),{consistent:true}))return false;
 if(!parent)return true;
 const group=await kv.get(batchRunKey(id,parent),{consistent:true});
 return group?.ready===true&&Array.isArray(group.children)&&group.children.includes(mid)&&!await kv.get(batchDoneKey(id,mid),{consistent:true});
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
