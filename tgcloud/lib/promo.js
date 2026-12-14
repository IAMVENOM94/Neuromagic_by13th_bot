import {api,cache,kv} from 'sdk';
import {adminIds} from './accountModel.js';
import {groupPromoRequest,channelTarget,promoKeyboard,PROMO_TEXT,GROUP_TEXT} from './promoModel.js';
export async function groupPromo(m){
 if(!groupPromoRequest(m))return;
 const key='promo:group:'+m.chat.id;
 try{
  if(!await cache.add(key,'1',{ttl:60}))return;
  return await api.sendMessage({chat_id:m.chat.id,text:GROUP_TEXT,reply_markup:promoKeyboard(),link_preview_options:{is_disabled:true},...(m.is_topic_message&&Number.isSafeInteger(m.message_thread_id)?{message_thread_id:m.message_thread_id}:{})});
 }catch{}
}
export async function publishPromo(id,text,messageId){
 const cfg=await kv.get('private:config');
 if(!adminIds(cfg).includes(id))return api.sendMessage({chat_id:id,text:'Нет доступа.'});
 const target=channelTarget(text);
 if(target===null)return api.sendMessage({chat_id:id,text:'Добавь бота администратором канала с правом публиковать сообщения. Затем отправь /publish_bot @username_канала или /publish_bot -100ID.'});
 let chat;
 try{const response=await api.getChat({chat_id:target});chat=response?.result||response;if(chat?.type!=='channel'||!Number.isSafeInteger(chat.id))throw Error('NOT_CHANNEL');}
 catch{return api.sendMessage({chat_id:id,text:'Канал недоступен. Проверь адрес и права бота. Пост не отправлен.'});}
 if(!Number.isSafeInteger(messageId))return;
 const key='promo:publish:'+id+':'+messageId;
 try{
  if(!await cache.add(key,'1',{ttl:86400}))return api.sendMessage({chat_id:id,text:'Эта команда уже обработана. Проверь канал.'});
  const sent=await api.sendMessage({chat_id:chat.id,text:PROMO_TEXT,parse_mode:'HTML',reply_markup:promoKeyboard(),link_preview_options:{is_disabled:true}});
  const msg=sent?.result||sent;
  if(!Number.isSafeInteger(msg?.message_id))throw Error('PUBLISH_UNCONFIRMED');
  return api.sendMessage({chat_id:id,text:'✅ Пост опубликован в канале '+(chat.title||String(chat.id))+'.'});
 }catch{return api.sendMessage({chat_id:id,text:'Не удалось подтвердить публикацию. Проверь канал и права бота перед повтором.'});}
}
