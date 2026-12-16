import {PACKAGES} from './economyModel.js';
// Fail-closed default for pure checkout validation. Actual sales require the persisted operator switch.
export const LIVE_SALES=false;
export function validOrderId(x){return typeof x==='string'&&/^nm_[A-Za-z0-9_-]{1,70}$/.test(x);}
export const starsPackages=Object.freeze(PACKAGES.map(p=>Object.freeze({...p,stars:p.draftStars})));
export const STARS_TEST_PACKAGE=Object.freeze({id:'stars_test',credits:1,stars:1,draftStars:1});
export const starsTestOrderId=uid=>{if(!Number.isSafeInteger(uid)||uid<=0)throw Error('INVALID_TEST_USER');return 'nm_trial_'+uid;};
export function packageDefinition(id){return id===STARS_TEST_PACKAGE.id?STARS_TEST_PACKAGE:starsPackages.find(p=>p.id===id);}
export function validStarsTestOrder(o){return o?.package_id!==STARS_TEST_PACKAGE.id||(Number.isSafeInteger(o.user_id)&&o.user_id>0&&o.id===starsTestOrderId(o.user_id)&&o.stars===1&&o.credits===1);}
export function starsLabel(p){return p.credits+(p.credits===1?' генерация · ':' генераций · ')+(p.stars??p.draftStars)+' ⭐';}
export function validateCheckout(order,q,enabled=LIVE_SALES,now=Date.now()){
 if(!enabled)return 'SALES_DISABLED';
 if(!order||!validOrderId(q?.invoice_payload)||order.id!==q.invoice_payload)return 'ORDER_NOT_FOUND';
 if(order.status!=='issued'||!Number.isSafeInteger(order.created_at)||now-order.created_at>3600000||order.created_at>now)return 'ORDER_EXPIRED';
 if(order.user_id!==q?.from?.id)return 'WRONG_USER';
 if(q.currency!=='XTR'||!Number.isSafeInteger(q.total_amount)||q.total_amount!==order.stars||order.stars<=0)return 'WRONG_AMOUNT';
 const p=packageDefinition(order.package_id);
 if(!p||p.credits!==order.credits||!validStarsTestOrder(order))return 'WRONG_PACKAGE';
 return null;
}
export function normalizeReceipt(userId,p,now=Date.now()){
 if(!Number.isSafeInteger(userId)||userId<=0||typeof p?.telegram_payment_charge_id!=='string'||!p.telegram_payment_charge_id.length||p.telegram_payment_charge_id.length>512||!Number.isSafeInteger(p.total_amount)||p.total_amount<=0)return null;
 return {chargeId:p.telegram_payment_charge_id,orderId:typeof p.invoice_payload==='string'?p.invoice_payload.slice(0,128):'',userId,currency:typeof p.currency==='string'?p.currency.slice(0,8):'',stars:p.total_amount,receivedAt:now};
}
export function receiptReview(order,r){
 if(!order||!validOrderId(r.orderId)||order.id!==r.orderId)return 'review_unknown_order';
 if(order.user_id!==r.userId||r.currency!=='XTR'||order.stars!==r.stars)return 'review_mismatch';
 const p=packageDefinition(order.package_id);
 if(!p||p.credits!==order.credits||!validStarsTestOrder(order))return 'review_package';
 return 'review_sales_disabled';
}
export const CHECKOUT_DENIAL='Продажи пока отключены. Оплата не будет принята.';

export function invoiceSpec(order){
 if(!order||!validOrderId(order.id)||!Number.isSafeInteger(order.user_id)||order.user_id<=0||!Number.isSafeInteger(order.stars)||order.stars<1||!Number.isSafeInteger(order.credits)||order.credits<1||(packageDefinition(order.package_id)?.credits!==order.credits||!validStarsTestOrder(order)))throw Error('INVALID_INVOICE');
 return {chat_id:order.user_id,title:order.package_id===STARS_TEST_PACKAGE.id?'Нейромагия · тест Stars':'Нейромагия · '+order.credits+' генераций',description:order.package_id===STARS_TEST_PACKAGE.id?'Реальная тестовая покупка: 1 звезда за 1 генерацию. Один раз на Telegram-аккаунт.':'Пакет нейропортретов. Без суточного лимита. Купленные генерации не сгорают.',payload:order.id,currency:'XTR',prices:[{label:'Генерации',amount:order.stars}],start_parameter:'shop',provider_token:''};
}
export function canSettle(order,r){
 return !!order&&validOrderId(r?.orderId)&&order.id===r.orderId&&order.user_id===r.userId&&r.currency==='XTR'&&order.stars===r.stars&&order.stars>0&&packageDefinition(order.package_id)?.credits===order.credits&&validStarsTestOrder(order)&&(order.status==='paid'||String(order.status).startsWith('approved:'));
}

export function nativeStarsOrderId(uid,request){
 if(!Number.isSafeInteger(uid)||uid<1||typeof request!=='string'||!/^[a-f0-9]{32}$/.test(request))throw Error('INVALID_ORDER');
 return 'nm_'+uid+'_web_'+request;
}
export function nativeStarsInvoiceSpec(order){
 const {chat_id,start_parameter,...spec}=invoiceSpec(order);
 return spec;
}
export function validNativeInvoiceLink(url){
 return typeof url==='string'&&url.length<=512&&/^https:\/\/t\.me\/(?:\$|invoice\/)[A-Za-z0-9_-]+$/.test(url);
}
// Never derive a credited state from a client invoice callback.
export function nativeStarsStatus(order,event,uid,now=Date.now()){
 if(!order||order.user_id!==uid)return null;
 const credited=event?.id==='purchase:stars:'+order.id&&event.user_id===uid&&event.delta===order.credits&&event.kind==='purchase'&&event.source==='stars';
 const status=credited?'credited':order.status==='paid'||String(order.status).startsWith('approved:')?'pending':order.status==='issued'&&Number.isSafeInteger(order.created_at)&&order.created_at<=now&&now-order.created_at<=3600000?'issued':'expired';
 return {id:order.id,packageId:order.package_id,credits:order.credits,stars:order.stars,status};
}
