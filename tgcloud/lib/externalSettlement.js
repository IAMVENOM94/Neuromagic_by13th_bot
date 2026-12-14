import {externalOrderFromPayment,EXTERNAL_SALES,paymentIdValid} from './externalModel.js';
import {CREDIT_EXTERNAL_SQL} from './walletSql.js';
export const SAVE_EXTERNAL_ORDER_SQL=`INSERT INTO external_orders(id,user_id,package_id,credits,amount_minor,currency,provider,status,created_at)
VALUES(:order,:uid,:package,:credits,:amount,'RUB','yookassa','pending',:now) ON CONFLICT(id) DO NOTHING`;
// One verified receipt per order, and a provider payment ID cannot bind to two orders.
export const SAVE_EXTERNAL_RECEIPT_SQL=`INSERT INTO external_receipts(provider_payment_id,order_id,provider,amount_minor,currency,status,received_at)
SELECT :charge,:order,'yookassa',:amount,'RUB','verified',:now
WHERE NOT EXISTS(SELECT 1 FROM external_receipts WHERE order_id=:order)
ON CONFLICT(provider_payment_id) DO NOTHING`;
export const MARK_EXTERNAL_PAID_SQL=`UPDATE external_orders SET status='paid' WHERE id=:order AND status='pending'
AND EXISTS(SELECT 1 FROM external_receipts WHERE order_id=:order AND provider_payment_id=:charge AND status='verified')`;
// Server-only account ledger adapter. Every step is replayable after a crash.
// Production wrapper never supplies enabled=true while the release gate is closed.
export async function reconcileExternal({db,readPayment,shopId,paymentId,enabled=EXTERNAL_SALES,now=Date.now()}){
 if(!enabled)return {status:'disabled'};
 if(!paymentIdValid(paymentId))return {status:'review'};
 const payment=await readPayment(paymentId);
 if(payment?.id!==paymentId)return {status:'review'};
 const o=externalOrderFromPayment(payment,shopId,now);
 if(!o)return {status:'review'};
 const key={':order':o.id},charge={':charge':paymentId},amount={':amount':o.amount_minor},time={':now':now};
 await db.run(SAVE_EXTERNAL_ORDER_SQL,{...key,':uid':o.user_id,':package':o.package_id,':credits':o.credits,...amount,...time});
 const stored=await db.get('SELECT * FROM external_orders WHERE id=:order',key);
 if(!stored||!['pending','paid'].includes(stored.status)||['user_id','package_id','credits','amount_minor','currency','provider'].some(k=>stored[k]!==o[k]))return {status:'review'};
 await db.run(SAVE_EXTERNAL_RECEIPT_SQL,{...key,...charge,...amount,...time});
 const receipt=await db.get('SELECT * FROM external_receipts WHERE provider_payment_id=:charge',charge);
 if(!receipt||receipt.order_id!==o.id||receipt.amount_minor!==o.amount_minor||receipt.status!=='verified'||receipt.provider!=='yookassa'||receipt.currency!=='RUB')return {status:'review'};
 await db.run(MARK_EXTERNAL_PAID_SQL,{...key,...charge});
 const result=await db.run(CREDIT_EXTERNAL_SQL,{...key,...charge,...time});
 const event=await db.get('SELECT * FROM wallet_events WHERE id=:id',{':id':'purchase:rub:'+o.id});
 if(!event||event.reference!==paymentId||event.user_id!==o.user_id||event.delta!==o.credits||event.source!=='rub'||event.kind!=='purchase')throw Error('EXTERNAL_WALLET_CONFLICT');
 return {status:result.rowsAffected===1?'credited':'already_credited',credits:o.credits,userId:o.user_id};
}
