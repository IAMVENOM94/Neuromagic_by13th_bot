import {api,kv,cache} from 'sdk';
const key=id=>'ui:latest:v1:'+id;
const lock=id=>'ui:cleanup:lock:'+id;
const valid=n=>Number.isSafeInteger(n)&&n>0;
export function messageId(sent){
 const n=sent?.message_id??sent?.result?.message_id;
 return valid(n)?n:null;
}
export async function deleteUiMessage(id,mid){
 if(!valid(mid))return false;
 try{await api.deleteMessage({chat_id:id,message_id:mid});return true;}catch{return false;}
}
async function serial(id,fn){
 try{
  if(!await cache.add(lock(id),'1',{ttl:10}))return;
  try{return await fn();}finally{try{await cache.delete(lock(id));}catch{}}
 }catch{}
}
// Track only bot navigation messages, never arbitrary chat IDs or media.
export async function rememberNavigation(id,sent){
 const mid=messageId(sent);if(!mid)return sent;
 await serial(id,async()=>{
  const old=await kv.get(key(id),{consistent:true});
  if(valid(old)&&old>=mid)return;
  await kv.set(key(id),mid,{ttl:47*3600});
  if(valid(old)&&old!==mid)await deleteUiMessage(id,old);
 });
 return sent;
}
export async function clearNavigation(id,newPanelId){
 if(!valid(newPanelId))return;
 await serial(id,async()=>{
  const old=await kv.get(key(id),{consistent:true});
  if(!valid(old)||old>=newPanelId)return;
  await kv.delete(key(id));
  await deleteUiMessage(id,old);
 });
}
