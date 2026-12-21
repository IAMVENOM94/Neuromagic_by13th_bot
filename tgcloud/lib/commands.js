import {api,cache,kv} from 'sdk';
import {adminIds} from './accountModel.js';
import {commandsFor} from './commandModel.js';
import {studioAccess} from './economy.js';
export async function commandRole(id){
 const cfg=await kv.get('private:config');
 if(adminIds(cfg).includes(id))return 'admin';
 return await studioAccess(id)?'member':'visitor';
}
async function register(scope,role){
 const commands=commandsFor(role);
 for(const language of ['', 'ru']){
  const result=await api.setMyCommands({commands,scope,...(language?{language_code:language}:{})});
  if(result===false||result?.ok===false)throw Error('COMMAND_REGISTRATION_FAILED');
 }
}
export async function syncCommands(id,role,force=false){
 const publicKey='commands:public:v16',chatKey='commands:chat:v16:'+id;
 try{
  if(!await cache.get(publicKey)){
   await register({type:'all_private_chats'},'visitor');
   await cache.set(publicKey,'1',{ttl:86400});
  }
 }catch{}
 try{
  if(force||await cache.get(chatKey)!==role){
   await register({type:'chat',chat_id:id},role);
   await cache.set(chatKey,role,{ttl:86400});
  }
 }catch{}
}

