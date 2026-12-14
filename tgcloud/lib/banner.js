import {api,kv} from 'sdk';
import {isAdmin} from './accounts.js';
const KEY='studio:banner';
const pending=id=>'studio:banner:pending:'+id;
export async function bannerInput(m){
 const id=m.chat.id;
 const cmd=(m.text||m.caption||'').trim().replace(/@Neuromagic_by13th_bot(?=\s|$)/i,'').toLowerCase();
 const direct=m.reply_to_message?.photo?.at(-1)||m.photo?.at(-1);
 if(cmd==='/setbanner'||cmd==='/clearbanner'){
  if(!await isAdmin(id)){await api.sendMessage({chat_id:id,text:'Нет доступа.'});return true;}
  if(cmd==='/clearbanner'){await kv.delete(KEY);await kv.delete(pending(id));await api.sendMessage({chat_id:id,text:'Баннер отключён. /menu'});return true;}
  if(direct?.file_id){await kv.set(KEY,direct.file_id);await kv.delete(pending(id));await api.sendMessage({chat_id:id,text:'✦ Баннер сохранён! Открой /menu.'});return true;}
  await kv.set(pending(id),{active:true},{ttl:600});
  await api.sendMessage({chat_id:id,text:'✦ Отправь баннер обычной фотографией (не файлом). /cancel — отмена. Время: 10 минут.'});return true;
 }
 if(!await kv.get(pending(id)))return false;
 if(!await isAdmin(id)){await kv.delete(pending(id));return false;}
 if(cmd==='/cancel'){await kv.delete(pending(id));await api.sendMessage({chat_id:id,text:'Замена баннера отменена.'});return true;}
 if(cmd.startsWith('/')){await kv.delete(pending(id));return false;}
 const photo=m.photo?.[m.photo.length-1];
 if(!photo?.file_id){await api.sendMessage({chat_id:id,text:'Отправь изображение как фотографию или /cancel.'});return true;}
 await kv.set(KEY,photo.file_id);await kv.delete(pending(id));
 await api.sendMessage({chat_id:id,text:'✦ Баннер сохранён! Открой /menu.'});return true;
}
export async function bannerId(){return await kv.get(KEY);}
