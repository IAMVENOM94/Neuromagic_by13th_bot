import {api,db,kv,cache,tasks} from 'sdk';
import {sql} from 'sdk/db';
import {archiveSpec,consentValid,effectiveArchiveConsent,ARCHIVE_VERSION} from './archiveModel.js';
import {allowed} from './state.js';
import {adminIds} from './accountModel.js';
const key=id=>'archive:consent:'+id;
export const archiveConfig=()=>kv.get('private:archive',{consistent:true});
const storedConsent=id=>kv.get(key(id),{consistent:true});
const archiveAdmin=async id=>adminIds(await kv.get('private:config')).includes(id);
export const archiveConsent=async id=>effectiveArchiveConsent(await storedConsent(id),await archiveAdmin(id));
export const mayArchive=async(id,epoch)=>{
 const c=await archiveConsent(id);
 return consentValid(c)&&c.epoch===epoch&&await allowed(id);
};
const send=(id,text,rows)=>api.sendMessage({chat_id:id,text,...(rows?{reply_markup:{inline_keyboard:rows}}:{})});
export async function archiveMenu(id){
 const admin=await archiveAdmin(id),c=await archiveConsent(id),cfg=await archiveConfig();
 if(!admin)return send(id,'🔒 Конфиденциальность\n\nПри обработке фото передаётся OpenAI. Отправляй только изображения, на обработку которых имеешь право.\n\nСохранение файлов: '+(consentValid(c)?'включено':'выключено')+'.\n\nПри включении исходные фотографии и готовые PNG сохраняются на сервере закрытого облачного хранилища студии в индивидуальной папке по Telegram ID. Сохранение необязательно.\n\nТы можешь отключить дальнейшее сохранение в любой момент. Уже сохранённые файлы остаются в архиве, а начатая передача может завершиться. Для удаления файлов обратись через /payhelp Удалить архив. Сведения о поставщике хранения — /about. Срок хранения и окончательные условия будут утверждены до публичного запуска.',[[{text:'Включить сохранение',callback_data:'archive_on'}],[{text:'Отключить сохранение',callback_data:'archive_off'}],[{text:'⌂ Главное меню',callback_data:'public_menu'}]]);
 const rows=await db.all('SELECT status,count(*) AS n FROM archive_items GROUP BY status');
 const counts=Object.fromEntries(rows.map(r=>[r.status,r.n]));
 const errors=await db.all("SELECT code,count(*) AS n FROM archive_items WHERE status='failed' GROUP BY code ORDER BY n DESC LIMIT 8");
 return send(id,'📁 Яндекс Диск · управление\n\n'+(cfg?.token?'Подключение настроено':'Токен ещё не настроен')+'\nТвой архив: '+(consentValid(c)?'автоматически':'выключен')+'\n\nВсе разрешённые архивы:\nСохранено: '+(counts.saved||0)+'\nОжидают: '+((counts.pending||0)+(counts.uploading||0))+'\nОшибки: '+(counts.failed||0)+(errors.length?'\n'+errors.map(e=>e.code+': '+e.n).join('\n'):'')+'\n\nНовые фото твоего аккаунта сохраняются автоматически, без отдельного подтверждения. Другие участники могут включить архив в разделе конфиденциальности. Отключение останавливает новые передачи, но не удаляет файлы на Диске.',[[{text:consentValid(c)?'⏸ Отключить мой архив':'▶️ Включить мой архив',callback_data:consentValid(c)?'archive_off':'archive_on'}],[{text:'🔄 Повторить мои неудачные загрузки',callback_data:'archive_retry'}],[{text:'⚙️ Админ-панель',callback_data:'admin'}]]);
}
export async function changeArchive(id,enable){
 if(!await allowed(id))return send(id,'Нет доступа.');
 const old=await storedConsent(id);
 if(enable&&!consentValid(old))await kv.set(key(id),{enabled:true,version:ARCHIVE_VERSION,epoch:String(Date.now())+'-'+Math.floor(Math.random()*1e9),at:Date.now()});
 if(!enable){await kv.set(key(id),{enabled:false,version:ARCHIVE_VERSION,at:Date.now()});await db.run(sql`UPDATE archive_items SET status='cancelled',file_id='' WHERE user_id=${id} AND status IN ('pending','failed')`);}
 return archiveMenu(id);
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
