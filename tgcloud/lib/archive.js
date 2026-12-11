import {api,db,kv,cache,tasks} from 'sdk';
import {sql} from 'sdk/db';
import {archiveSpec,consentValid,ARCHIVE_VERSION} from './archiveModel.js';
import {allowed} from './state.js';
const key=id=>'archive:consent:'+id;
export const archiveConfig=()=>kv.get('private:archive',{consistent:true});
export const archiveConsent=id=>kv.get(key(id),{consistent:true});
export const mayArchive=async(id,epoch)=>{
 const c=await archiveConsent(id);
 return consentValid(c)&&c.epoch===epoch&&await allowed(id);
};
const send=(id,text,rows)=>api.sendMessage({chat_id:id,text,...(rows?{reply_markup:{inline_keyboard:rows}}:{})});
export async function archiveMenu(id){
 const c=await archiveConsent(id),cfg=await archiveConfig();
 const rows=await db.all(sql`SELECT status,count(*) AS n FROM archive_items WHERE user_id=${id} GROUP BY status`);
 const counts=Object.fromEntries(rows.map(r=>[r.status,r.n]));
 return send(id,'📁 Архив на Яндекс Диске\n\n'+(cfg?.token?'Подключение настроено (проверяется при загрузке).':'Подключение ещё не настроено.')+'\nАвтосохранение: '+(consentValid(c)?'включено':'выключено')+'\nСохранено: '+(counts.saved||0)+'\nОжидают: '+((counts.pending||0)+(counts.uploading||0))+'\nОшибки: '+(counts.failed||0)+'\n\nПри согласии новые принятые исходники и доставленные PNG сохраняются в закрытой папке владельца студии по твоему Telegram ID. Архив необязателен; без него генерация работает. Хранение до запроса удаления; срок и правила будут уточнены до публичного запуска. Отключение останавливает будущие загрузки, уже сохранённые файлы остаются, начатая передача может завершиться. /payhelp Удалить архив — запрос на удаление владельцу. История Telegram и архив — разные хранилища.',[[{text:'✅ Согласен, включить архив',callback_data:'archive_on'}],[{text:'⏸ Отключить архив',callback_data:'archive_off'}],[{text:'🔄 Повторить неудачные загрузки',callback_data:'archive_retry'}],[{text:'⌂ Главное меню',callback_data:'public_menu'}]]);
}
export async function changeArchive(id,enable){
 if(!await allowed(id))return send(id,'Нет доступа.');
 const old=await archiveConsent(id);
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
 if(!consentValid(c))return send(id,'Сначала включи архив.');
 const rows=await db.all(sql`SELECT id FROM archive_items WHERE user_id=${id} AND epoch=${c.epoch} AND file_id<>'' AND (status IN ('pending','failed') OR (status='uploading' AND updated_at<${Date.now()-900000})) ORDER BY created_at LIMIT 10`);
 let n=0;
 for(const r of rows){
  try{await db.run(sql`UPDATE archive_items SET status='pending',attempts=0,updated_at=${Date.now()} WHERE id=${r.id} AND user_id=${id} AND (status IN ('pending','failed') OR (status='uploading' AND updated_at<${Date.now()-900000}))`);await tasks.enqueue('archivePhoto',{id:r.id});n++;}catch{}
 }
 return send(id,'Поставлено на повторную проверку архива: '+n+'. Генерация OpenAI не запускается.');
}
