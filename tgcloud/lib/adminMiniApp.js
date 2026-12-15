import {api,kv} from 'sdk';
import {adminIds} from './accountModel.js';
import {ADMIN_WEB_URL} from './nativeAdminModel.js';
export async function openAdminMiniApp(id){
 if(!adminIds(await kv.get('private:config',{consistent:true})).includes(id))return api.sendMessage({chat_id:id,text:'Нет доступа.'});
 return api.sendMessage({chat_id:id,text:'✦ Нейромагия · Управление студией\n\nДанные загружаются напрямую из базы. Доступ только администраторам.',reply_markup:{inline_keyboard:[[{text:'📊 Открыть админ-панель',web_app:{url:ADMIN_WEB_URL}}]]}});
}
