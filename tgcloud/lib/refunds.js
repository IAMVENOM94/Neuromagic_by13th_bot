import {api,db,kv} from 'sdk';
import {adminIds} from './accountModel.js';
import {REFUND_SQL,REFUND_STATE_SQL} from './refundModel.js';
const send=(id,text)=>api.sendMessage({chat_id:id,text});
const owner=async()=>adminIds(await kv.get('private:config',{consistent:true}))[0];
async function notify(id,text){if(id)try{await send(id,text);}catch{}}
// Safe to replay after a crash at any step.
async function applyRefund(channel,charge,orderId){
 const q=REFUND_SQL[channel],p={':charge':charge};
 const inserted=await db.run(q.clawback,{...p,':now':Date.now()});
 await db.run(q.markOrder,p);
 await db.run(q.markReceipt,p);
 const state=await db.get(REFUND_STATE_SQL,{':id':'refund:'+channel+':'+charge,':order':orderId});
 if(!state)throw Error('REFUND_STORAGE_FAILED');
 return {status:inserted.rowsAffected===1?'applied':'already',userId:state.user_id,removed:state.removed,shortfall:Math.max(0,state.credited-state.removed)};
}
async function report(channel,charge,r){
 if(r.status!=='applied')return;
 await notify(r.userId,'↩️ Возврат оплаты учтён. Списано генераций: '+r.removed+'. /wallet — баланс.');
 await notify(await owner(),'↩️ Возврат '+(channel==='stars'?'Stars':'ЮKassa')+'\nTelegram ID: '+r.userId+'\nСписано генераций: '+r.removed+(r.shortfall?'\n⚠️ Уже потрачено и не списано: '+r.shortfall:'')+'\n'+charge);
}
export async function refundStars(charge){
 const receipt=await db.get('SELECT * FROM payment_receipts WHERE charge_id=:id',{':id':charge});
 if(!receipt)return {status:'unknown'};
 const r=await applyRefund('stars',charge,receipt.order_id);
 await report('stars',charge,r);
 return r;
}
// Telegram service message. The buyer is taken from the stored receipt.
export async function recordStarsRefund(m){
 const p=m.refunded_payment,charge=p?.telegram_payment_charge_id;
 if(p?.currency!=='XTR'||typeof charge!=='string'||!charge.length||charge.length>512){console.warn('Refund event missing required fields');return;}
 const r=await refundStars(charge);
 if(r.status==='unknown')await notify(await owner(),'⚠️ Telegram сообщил о возврате, но чек в базе не найден. Проверь вручную:\n'+charge);
}
// Telegram does not report YooKassa refunds, so the owner records them.
export async function rubRefundCommand(id,text){
 if(!adminIds(await kv.get('private:config',{consistent:true})).includes(id))return send(id,'Нет доступа.');
 const [,charge,confirm,...rest]=String(text).trim().split(/\s+/);
 if(!charge||charge.length>512||rest.length||confirm&&confirm!=='confirm')return send(id,'Формат: /rub_refund CHARGE_ID');
 try{
  const receipt=await db.get("SELECT * FROM external_receipts WHERE provider_payment_id=:id AND provider='telegram_yookassa'",{':id':charge});
  if(!receipt)return send(id,'Чек не найден.');
  if(!confirm)return send(id,'Платёж: '+(receipt.amount_minor/100).toFixed(2)+' ₽ · '+receipt.status+'\n\nЭта команда НЕ возвращает деньги. Сначала оформи полный возврат в кабинете ЮKassa, затем отправь:\n/rub_refund '+charge+' confirm');
  const r=await applyRefund('rub',charge,receipt.order_id);
  await report('rub',charge,r);
  if(r.status==='already')return send(id,'Этот возврат уже учтён. Повторного списания нет.');
 }catch{return send(id,'Не удалось учесть возврат. Повтор команды безопасен.');}
}
