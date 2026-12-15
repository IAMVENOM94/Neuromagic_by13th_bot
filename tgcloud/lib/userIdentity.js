import {api,kv,db} from 'sdk';
import {indexParams,INDEX_UPSERT_SQL} from './adminDirectoryModel.js';
async function indexIdentity(uid,p,now){try{const params=indexParams(uid,p,now);if(params)await db.run(INDEX_UPSERT_SQL,params);}catch{}}
import {telegramUsername} from './adminUsersModel.js';
const key=id=>'user:identity:v1:'+id;
export async function rememberUser(user,uid){
 const observed=Date.now(),p=telegramUsername(user,uid);
 if(!p)return;
 await indexIdentity(uid,p,observed);
 try{
  const old=await kv.get(key(uid),{consistent:true});
  if(old?.username!==p.username)await kv.set(key(uid),p);
 }catch{}
}
export async function loadUserIdentity(uid){
 // Only lookup users already known to this bot, by numeric private chat ID.
 const observed=Date.now();
 try{
  const response=await api.getChat({chat_id:uid});
  const chat=response?.result??response;
  if(chat?.type==='private'){
   const p=telegramUsername(chat,uid);
   if(p){await indexIdentity(uid,p,observed);try{await kv.set(key(uid),p);}catch{}return p;}
  }
 }catch{}
 try{
  const old=await kv.get(key(uid),{consistent:true});
  if(typeof old?.username==='string')return {...old,cached:true};
 }catch{}
 return null;
}
