import {api,kv} from 'sdk';
import {telegramUsername} from './adminUsersModel.js';
const key=id=>'user:identity:v1:'+id;
export async function rememberUser(user,uid){
 const p=telegramUsername(user,uid);
 if(!p)return;
 try{
  const old=await kv.get(key(uid),{consistent:true});
  if(old?.username!==p.username)await kv.set(key(uid),p);
 }catch{}
}
export async function loadUserIdentity(uid){
 // Only lookup users already known to this bot, by numeric private chat ID.
 try{
  const response=await api.getChat({chat_id:uid});
  const chat=response?.result??response;
  if(chat?.type==='private'){
   const p=telegramUsername(chat,uid);
   if(p){try{await kv.set(key(uid),p);}catch{}return p;}
  }
 }catch{}
 try{
  const old=await kv.get(key(uid),{consistent:true});
  if(typeof old?.username==='string')return {...old,cached:true};
 }catch{}
 return null;
}
