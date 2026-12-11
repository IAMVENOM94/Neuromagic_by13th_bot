import {api,db,kv} from 'sdk';
import {sql} from 'sdk/db';
import {screen} from './ui.js';
import {homeRow} from './uiModel.js';
import {adminIds} from './accountModel.js';
import {requestSpec,validRequestId,CREATE_REQUEST_SQL,CANCEL_REQUEST_SQL,USER_REQUESTS_SQL,ADMIN_REQUESTS_SQL,requestLabel} from './orderRequestModel.js';
const send=(id,text,rows)=>api.sendMessage({chat_id:id,text,...(rows?{reply_markup:{inline_keyboard:rows}}:{})});
const btn=(text,callback_data)=>({text,callback_data});
const menu=[[btn('📋 Мои заявки','my_orders')],[btn('💎 Тарифы','shop')]];
export async function registerRequest(id,packageId,callbackId){
 try{
 const s=requestSpec(id,packageId,callbackId);
 const r=await db.run(CREATE_REQUEST_SQL,{':id':s.id,':uid':id,':package':s.packageId,':credits':s.credits,':amount':s.amountMinor,':now':s.createdAt,':since':s.createdAt-86400000});
 const row=await db.get(sql`SELECT * FROM order_requests WHERE id=${s.id} AND user_id=${id}`);
 if(!row)return send(id,'У тебя уже есть активная заявка или достигнут лимит заявок за сутки. Посмотри «Мои заявки».',menu);
 if(row.status!=='requested')return send(id,'Эта заявка уже закрыта.',menu);
 if(r.rowsAffected===1){
  const admin=adminIds(await kv.get('private:config'))[0];
  if(admin)try{await send(admin,'📥 Новая заявка без оплаты\n'+row.id+'\nTelegram ID: '+id+'\n'+requestLabel(row),[[btn('📋 Активные заявки','admin_orders')]]);}catch{}
 }
 return send(id,'✅ Заявка '+row.id+' зарегистрирована.\n'+requestLabel(row)+'\n\nЭто предварительная заявка без оплаты и обязательств. Счёт не выставлен, генерации не начислены. Цена будет подтверждена отдельно. Можно отменить в любое время.',[[btn('❌ Отменить заявку','cancel_request:'+row.id)],...menu]);
 }catch{return send(id,'Не удалось подтвердить регистрацию. Проверь «Мои заявки» перед повтором.',menu);}
}
export async function myRequests(id,mid){
 try{
 const rows=await db.all(USER_REQUESTS_SQL,{':uid':id});
 const buttons=rows.filter(r=>r.status==='requested').map(r=>[btn('❌ Отменить '+r.id,'cancel_request:'+r.id)]);
 return screen(id,'📋 Мои заявки\n\n'+(rows.length?rows.map(r=>r.id+'\n'+requestLabel(r)+'\n'+(r.status==='requested'?'Ожидает открытия продаж':r.status==='cancelled'?'Отменена':r.status)).join('\n\n'):'Заявок пока нет.')+'\n\nЗаявка не является оплатой.',[...buttons,[btn('💎 Тарифы','shop')],homeRow()],mid);
 }catch{return send(id,'Список заявок временно недоступен.');}
}
export async function cancelRequest(id,requestId){
 if(!validRequestId(requestId))return send(id,'Заявка не найдена.');
 try{
 const r=await db.run(CANCEL_REQUEST_SQL,{':id':requestId,':uid':id});
 return send(id,r.rowsAffected===1?'Заявка отменена. Деньги не списывались.':'Активная заявка не найдена.',menu);
 }catch{return send(id,'Отмена не подтверждена. Проверь список заявок.',menu);}
}
export async function adminRequests(id,mid){
 if(!adminIds(await kv.get('private:config')).includes(id))return send(id,'Нет доступа.');
 try{
 const rows=await db.all(ADMIN_REQUESTS_SQL);
 const totals=await db.get("SELECT count(*) AS n FROM order_requests WHERE status='requested'");
 return screen(id,'📋 Предварительные заявки\nАктивных: '+(totals?.n||0)+'\n\n'+(rows.length?rows.map(r=>r.id+' · '+requestLabel(r)+'\nTelegram ID: '+r.user_id).join('\n\n'):'Активных заявок нет.')+'\n\nНе являются платежами. Не начислять оплаченные кредиты по заявкам.',[[btn('🔄 Обновить','admin_orders')],[btn('⚙️ Админ-панель','admin')],homeRow()],mid);
 }catch{return send(id,'Журнал заявок недоступен.');}
}
