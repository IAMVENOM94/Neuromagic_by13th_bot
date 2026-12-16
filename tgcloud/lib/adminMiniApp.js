import {api,kv} from 'sdk';
import {resolveStaff} from './nativeAdminData.js';
import {ADMIN_WEB_URL} from './nativeAdminModel.js';
export async function openAdminMiniApp(id){
 if(!await resolveStaff({initData:{user:{id}}}))return api.sendMessage({chat_id:id,text:'Нет доступа.'});
 return api.sendMessage({chat_id:id,text:'✦ Нейромагия · Управление студией\n\nДанные загружаются напрямую из базы. Доступ по назначенной роли.',reply_markup:{inline_keyboard:[[{text:'📊 Открыть админ-панель',web_app:{url:ADMIN_WEB_URL+'?v=registry1'}}]]}});
}
