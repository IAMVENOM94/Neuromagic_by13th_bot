import {activeJob,resetRows} from '../lib/resetModel.js';
import { cache, api, kv } from 'sdk';
export default async function({id,mid}) {
 if(!await activeJob({cache,kv},id,mid))return;
 const j=await cache.get('job:'+id+':'+mid);
 if(!j || ['Готово','Ошибка','Ошибка постановки в очередь','Ошибка запуска','Проверка приостановлена'].includes(j.stage)) return;
 if(String(await cache.get('lastjob:'+id))!==String(mid)) return;
 const sec=Math.max(0,Math.floor((Date.now()-j.updated)/1000));
 const preflight=['Запуск обработки','Проверка допуска','Проверка лимита студии','Проверка настроек и бюджета','Ожидание учёта генерации','Загрузка исходной фотографии'].includes(j.stage);
 await api.sendMessage({chat_id:id,text:'⏳ Результат пока не подтверждён. Последний этап: '+j.stage+'. Обновление '+sec+' сек. назад. /status — проверить. '+(preflight?'Если этап не меняется, можно нажать сброс: незапущенная попытка возвращается при подтверждённом учёте. ':'')+'Повторный платный запрос не запускался.',reply_markup:{inline_keyboard:resetRows()}});
}
