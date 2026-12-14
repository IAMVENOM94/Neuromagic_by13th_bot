// Shared provider validation; usable in Node and Telegram Serverless.
import {historicalRubPackage} from './catalogModel.js';
export const EXTERNAL_SALES=false;
export const EXTERNAL_CHANNEL='neuromagic_external_v1';
export function paymentIdValid(id){return typeof id==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id);}
function kopecks(a){if(a?.currency!=='RUB'||typeof a.value!=='string'||!/^(0|[1-9]\d{0,10})\.\d{2}$/.test(a.value))return null;const [r,k]=a.value.split('.');return Number(r)*100+Number(k);}
export function externalMetadata(order){return {order_id:order.id,channel:EXTERNAL_CHANNEL,telegram_user_id:String(order.user_id),package_id:order.package_id,credits:String(order.credits)};}
export function verifyExternalPayment(order,payment,shopId,expectedTest=false){
 if(!order||order.provider!=='yookassa'||order.currency!=='RUB'||!['pending','paid'].includes(order.status)||!Number.isSafeInteger(order.amount_minor)||order.amount_minor<=0||!Number.isSafeInteger(order.credits)||order.credits<1||order.credits>1000||!Number.isSafeInteger(order.user_id)||order.user_id<=0||!paymentIdValid(order.id)||!paymentIdValid(order.provider_payment_id))return false;
 const meta=externalMetadata(order);
 return typeof shopId==='string'&&/^\d+$/.test(shopId)&&payment?.id===order.provider_payment_id&&payment.status==='succeeded'&&payment.paid===true&&payment.test===expectedTest&&payment.recipient?.account_id===shopId&&payment.payment_method?.type===(expectedTest?'bank_card':'sbp')&&kopecks(payment.amount)===order.amount_minor&&kopecks(payment.refunded_amount)===0&&Object.entries(meta).every(([k,v])=>payment.metadata?.[k]===v);
}
// Only use a response from an authenticated GET to the dedicated merchant shop.
// The independent checkout server sets metadata using an authenticated account,
// never from raw browser fields. Test payments cannot enter the real wallet.
export function externalOrderFromPayment(payment,shopId,now=Date.now()){
 const m=payment?.metadata,p=historicalRubPackage(m?.package_id),uid=Number(m?.telegram_user_id);
 if(!p||!paymentIdValid(m?.order_id)||!Number.isSafeInteger(uid)||uid<=0||String(uid)!==m.telegram_user_id)return null;
 const o={id:m.order_id,user_id:uid,package_id:p.id,credits:p.credits,amount_minor:p.draftRub*100,currency:'RUB',provider:'yookassa',status:'pending',created_at:now,provider_payment_id:payment.id};
 return verifyExternalPayment(o,payment,shopId,false)?o:null;
}
