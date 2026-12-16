import {api,db,kv,cache,tasks} from 'sdk';
import {sql} from 'sdk/db';
import {archiveSpec,consentValid,effectiveArchiveConsent,ARCHIVE_VERSION} from './archiveModel.js';
import {allowed} from './state.js';
import {adminIds} from './accountModel.js';
const key=id=>'archive:consent:'+id;
export const archiveConfig=()=>kv.get('private:archive',{consistent:true});
const storedConsent=id=>kv.get(key(id),{consistent:true});
const archiveAdmin=async id=>adminIds(await kv.get('private:config')).includes(id);
const noticeKey=id=>'archive:notice:v1:'+id;
export const archiveNoticeSeen=async id=>!!await kv.get(noticeKey(id),{consistent:true});
export async function markArchiveNotice(id){try{if(await allowed(id))await kv.set(noticeKey(id),{shownAt:Date.now()});}catch{}}
export const archiveConsent=async id=>effectiveArchiveConsent(await storedConsent(id),await archiveAdmin(id),await archiveNoticeSeen(id));
export const mayArchive=async(id,epoch)=>{
 const c=await archiveConsent(id);
 return consentValid(c)&&c.epoch===epoch&&await allowed(id);
};
const send=(id,text,rows)=>api.sendMessage({chat_id:id,text,...(rows?{reply_markup:{inline_keyboard:rows}}:{})});
export async function archiveMenu(id){
 const admin=await archiveAdmin(id),c=await archiveConsent(id),cfg=await archiveConfig();
 if(!admin){
 const enabled=consentValid(c);
 const rows=[[{text:'🗑 Удалить мои файлы',callback_data:'archive_delete'}],[{text:enabled?'Отключить сохранение':'Возобновить сохранение',callback_data:enabled?'archive_off':'archive_on'}],[{text:'⌂ Главное меню',callback_data:'public_menu'}]];
 const sent=await send(id,'🔒 Конфиденциальность\n\nПри обработке фото передаётся OpenAI. Новые исходники и готовые PNG автоматически сохраняются в закрытом облачном хранилище студии (Яндекс Диск), если ты не отключил сохранение.\n\nСохранение: '+(enabled?'включено':(await storedConsent(id))?.enabled===false?'выключено':'будет включено для новых фото после уведомления')+'.\n\nМожно отключить сохранение без отказа от генерации. Уже сохранённые файлы удаляются по запросу администратору. Начатая передача может завершиться. Срок хранения и окончательные условия будут утверждены до публичного запуска.',rows);
 await markArchiveNotice(id);return sent;
 }

 const rows=await db.all('SELECT status,count(*) AS n FROM archive_items GROUP BY status');
 const counts=Object.fromEntries(rows.map(r=>[r.status,r.n]));
 const errors=await db.all("SELECT code,count(*) AS n FROM archive_items WHERE status='failed' GROUP BY code ORDER BY n DESC LIMIT 8");
 return send(id,'📁 Яндекс Диск · управление\n\n'+(cfg?.token?'Подключение настроено':'Токен ещё не настроен')+'\nТвой архив: '+(consentValid(c)?'автоматически':'выключен')+'\n\nВсе разрешённые архивы:\nСохранено: '+(counts.saved||0)+'\nОжидают: '+((counts.pending||0)+(counts.uploading||0))+'\nОшибки: '+(counts.failed||0)+(errors.length?'\n'+errors.map(e=>e.code+': '+e.n).join('\n'):'')+'\n\nНовые фото твоего аккаунта сохраняются автоматически, без отдельного подтверждения. Для других участников теста архив автоматически включается после уведомления, если они не отключили сохранение. Отключение останавливает новые передачи, но не удаляет файлы на Диске.',[[{text:consentValid(c)?'⏸ Отключить мой архив':'▶️ Включить мой архив',callback_data:consentValid(c)?'archive_off':'archive_on'}],[{text:'🔄 Повторить мои неудачные загрузки',callback_data:'archive_retry'}],[{text:'🗑 Удалить мои файлы',callback_data:'archive_delete'}],[{text:'⚙️ Админ-панель',callback_data:'admin'}]]);
}
export async function setArchivePreference(id,enable){
 if(typeof enable!=='boolean'||!await allowed(id))throw Error('ARCHIVE_DENIED');
 const old=await storedConsent(id);
 if(enable&&!consentValid(old))await kv.set(key(id),{enabled:true,version:ARCHIVE_VERSION,epoch:String(Date.now())+'-'+Math.floor(Math.random()*1e9),at:Date.now()});
 if(!enable)await disableArchive(id);
 return consentValid(await archiveConsent(id));
}
export async function changeArchive(id,enable){
 if(!await allowed(id))return send(id,'Нет доступа.');
 await setArchivePreference(id,enable);
 return archiveMenu(id);
}
export async function disableArchive(id){
 await kv.set(key(id),{enabled:false,version:ARCHIVE_VERSION,at:Date.now()});
 await db.run(sql`UPDATE archive_items SET status='cancelled',file_id='' WHERE user_id=${id} AND status IN ('pending','failed')`);
}
export async function deletionPrompt(id){
 return send(id,'🗑 Удалить мои файлы?\n\nОтправим администратору запрос на удаление исходников и результатов из облачного архива. Новое сохранение будет отключено. Файлы в чате Telegram, баланс и история генераций не удаляются этой командой. Удаление на Диске не мгновенное.',[[{text:'Запросить удаление',callback_data:'archive_delete_yes'}],[{text:'Отмена',callback_data:'archive'}]]);
}
export async function submitArchiveDeletion(id){
 if(!await allowed(id))return {status:'denied'};
 const admin=adminIds(await kv.get('private:config'))[0];
 try{await disableArchive(id);}catch{return {status:'disable_unknown'};}
 if(!admin)return {status:'no_support'};
 const rate='archive:delete-request:'+id;
 if(!await cache.add(rate,'1',{ttl:60}))return {status:'recent'};
 try{await send(admin,'🗑 Запрос удаления облачного архива\nTelegram ID: '+id+'\nАвтосохранение отключено. Проверь завершение активных передач и удали только папку app:/Neuromagic/'+id+'. После удаления подтверди пользователю.');}
 catch{return {status:'delivery_unknown'};}
 return {status:'sent'};
}
export async function requestArchiveDeletion(id){
 const r=await submitArchiveDeletion(id);
 const messages={denied:'Для удаления файлов обратись через /payhelp Удалить архив.',disable_unknown:'Не удалось подтвердить отключение сохранения. Повтори запрос или обратись в поддержку.',no_support:'Сохранение отключено. Канал удаления пока недоступен. Обратись в поддержку.',recent:'Сохранение отключено. Запрос уже отправлялся недавно.',delivery_unknown:'Сохранение отключено, но доставка запроса не подтверждена. Обратись в поддержку.',sent:'✅ Запрос на удаление отправлен администратору. Новые файлы не сохраняются. Уже сохранённые файлы ещё не удалены; начатая передача может завершиться.'};
 return send(id,messages[r.status],r.status==='sent'?[[{text:'⌂ Главное меню',callback_data:'public_menu'}]]:undefined);
}
// Never called before delivery/acceptance of the normal Telegram screen.
// All errors are isolated from the working generation path.
export async function queueArchive(id,mid,kind,mime,fileId){
 try{
 const c=await archiveConsent(id),cfg=await archiveConfig();
 if(!cfg?.token||!consentValid(c)||!await allowed(id))return;
 if(typeof fileId!=='string'||!fileId.length||fileId.length>1024)return;
 const s=archiveSpec(id,mid,kind,mime);
 const r=await db.run(sql`INSERT INTO archive_items(id,user_id,mid,kind,mime,file_id,epoch,status,attempts,created_at,updated_at,code) VALUES(${s.id},${id},${String(mid)},${kind},${mime},${fileId},${c.epoch},'pending',0,${Date.now()},${Date.now()},'') ON CONFLICT(id) DO NOTHING`);
 if(r.rowsAffected===1)await tasks.enqueue('archivePhoto',{id:s.id});
 }catch{try{await cache.set('archive:enqueue_error:'+id,'1',{ttl:86400});}catch{}}
}
export async function retryArchive(id){
 const c=await archiveConsent(id);
 if(!await archiveAdmin(id))return send(id,'Для восстановления загрузки обратись в поддержку.');
 if(!consentValid(c))return send(id,'Сначала включи архив.');
 const rows=await db.all(sql`SELECT id FROM archive_items WHERE user_id=${id} AND epoch=${c.epoch} AND file_id<>'' AND (status IN ('pending','failed') OR (status='uploading' AND updated_at<${Date.now()-900000})) ORDER BY created_at LIMIT 10`);
 let n=0;
 for(const r of rows){
  try{await db.run(sql`UPDATE archive_items SET status='pending',attempts=0,updated_at=${Date.now()} WHERE id=${r.id} AND user_id=${id} AND (status IN ('pending','failed') OR (status='uploading' AND updated_at<${Date.now()-900000}))`);await tasks.enqueue('archivePhoto',{id:r.id});n++;}catch{}
 }
 return send(id,'Поставлено на повторную проверку архива: '+n+'. Генерация OpenAI не запускается.');
}
