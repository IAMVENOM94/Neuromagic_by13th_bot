import {grantWelcome,normalizeAccount} from './accountModel.js';
// Same mutex as other account changes; marker and credits are one durable write.
export async function grantWelcomeStored({kv,cache},key,lock){
 const token=String(Date.now())+':'+String(Math.random());
 if(!await cache.add(lock,token,{ttl:30}))throw Error('WELCOME_ACCOUNT_BUSY');
 try{
  const result=grantWelcome(await kv.get(key,{consistent:true}));
  if(result.ok)await kv.set(key,result.account);
  return {granted:result.ok,account:normalizeAccount(result.account)};
 }finally{
  try{if(String(await cache.get(lock))===token)await cache.delete(lock);}catch{}
 }
}
