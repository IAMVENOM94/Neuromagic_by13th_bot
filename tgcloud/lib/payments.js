import {api,db,kv,cache} from 'sdk';
import {sql} from 'sdk/db';
import {adminIds} from './accountModel.js';
import {normalizeReceipt,receiptReview,validOrderId,CHECKOUT_DENIAL} from './paymentModel.js';
const send=(id,text)=>api.sendMessage({chat_id:id,text});
export async function denyCheckout(q){
 if(!q?.id)return;
 return api.answerPreCheckoutQuery({pre_checkout_query_id:q.id,ok:false,error_message:CHECKOUT_DENIAL});
}
// Unexpected successful receipts must not vanish just because the store is off.
// SQL primary key makes this insert idempotent even under concurrent delivery.
export async function recordReceipt(m){
 const id=m.from?.id,p=m.successful_payment,r=normalizeReceipt(id,p);
 if(!r)return;
 try{
  const order=validOrderId(r.orderId)?await db.get(sql`SELECT * FROM payment_orders WHERE id = ${r.orderId}`):null;
  const status=receiptReview(order,r);
  const saved=await db.run(sql`INSERT INTO payment_receipts(charge_id,order_id,user_id,currency,stars,credits,status,received_at) VALUES(${r.chargeId},${r.orderId},${r.userId},${r.currency},${r.stars},0,${status},${r.receivedAt}) ON CONFLICT(charge_id) DO NOTHING`);
  if(saved.rowsAffected>0)await send(id,'⚠️ Платёж получен, хотя магазин закрыт. Запись сохранена для проверки администратором. Генерации автоматически не начислены. /paysupport — помощь.');
 }catch{
  try{await send(id,'⚠️ Получено платёжное событие, но запись не подтверждена. Сохрани чек Telegram и обратись через /paysupport. Не оплачивай повторно.');}catch{}
  throw Error('PAYMENT_RECEIPT_STORAGE_FAILED');
 }
}
export async function paySupport(id){
 const cfg=await kv.get('private:config');
 const admin=adminIds(cfg)[0];
 // Public support route does not disclose internal administrator IDs.
 const username=typeof cfg?.supportUsername==='string'&&/^@?[A-Za-z0-9_]{5,32}$/.test(cfg.supportUsername)?'@'+cfg.supportUsername.replace(/^@/,''):null;
 return send(id,'🛟 Поддержка платежей\n\nПродажи ещё не открыты. Если Telegram показал списание Stars, сохрани чек, дату и сумму. Не отправляй пароли или коды входа. '+(username?'Напиши '+username+'.':admin?'Отправь /payhelp с описанием проблемы — сообщение получит администратор.':'Канал поддержки ещё не настроен.'));
}
export async function forwardSupport(id,text){
 const cfg=await kv.get('private:config'),admin=adminIds(cfg)[0];
 const body=String(text||'').replace(/^\/payhelp\s*/,'').trim().slice(0,1500);
 if(!body)return send(id,'Напиши /payhelp и кратко опиши проблему. Не указывай пароли, банковские данные и коды входа.');
 if(!admin)return send(id,'Канал поддержки не настроен.');
 // One support message per user per minute; no forwarding photos or secrets automatically.
 if(!await cache.add('payhelp:'+id,'1',{ttl:60}))return send(id,'Обращение уже отправлено недавно.');
 try{await send(admin,'🛟 Обращение по платежам\nTelegram ID: '+id+'\n'+body);return send(id,'Обращение отправлено администратору.');}
 catch{return send(id,'Не удалось доставить обращение. Повтори позже.');}
}
export async function showPayments(id){
 if(!adminIds(await kv.get('private:config')).includes(id))return send(id,'Нет доступа.');
 try{
 const counts=await db.get(sql`SELECT count(*) AS n, coalesce(sum(CASE WHEN currency='XTR' THEN stars ELSE 0 END),0) AS stars FROM payment_receipts`);
 const rows=await db.all(sql`SELECT charge_id,user_id,stars,currency,status FROM payment_receipts ORDER BY received_at DESC LIMIT 10`);
 return send(id,'⭐ Журнал платежей\nПродажи: выключены\nЗафиксировано событий: '+(counts?.n||0)+'\nStars по полученным событиям: '+(counts?.stars||0)+' (не сверено с балансом Telegram)\n\n'+(rows.length?rows.map(r=>r.user_id+' · '+r.stars+' '+r.currency+' · '+r.status+'\n'+String(r.charge_id).slice(0,128)).join('\n\n'):'Платежей пока нет.')+'\n\nАвтоматическое начисление и возвраты не включены. Необходимо сверить чек и getStarTransactions перед возвратом.');
 }catch{return send(id,'Платёжная база пока недоступна. Проверь миграцию в GitHub Actions. Продажи выключены.');}
}
