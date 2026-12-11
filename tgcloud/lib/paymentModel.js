import {PACKAGES} from './economyModel.js';
// Deliberate hard gate: no production checkout until prices, redemption and
// refund reconciliation are implemented and tested. Not a runtime toggle.
export const LIVE_SALES=false;
export function validOrderId(x){return typeof x==='string'&&/^nm_[A-Za-z0-9_-]{1,70}$/.test(x);}
export function packageDefinition(id){return PACKAGES.find(p=>p.id===id);}
export function validateCheckout(order,q,enabled=LIVE_SALES,now=Date.now()){
 if(!enabled)return 'SALES_DISABLED';
 if(!order||!validOrderId(q?.invoice_payload)||order.id!==q.invoice_payload)return 'ORDER_NOT_FOUND';
 if(order.status!=='issued'||!Number.isSafeInteger(order.created_at)||now-order.created_at>3600000||order.created_at>now)return 'ORDER_EXPIRED';
 if(order.user_id!==q?.from?.id)return 'WRONG_USER';
 if(q.currency!=='XTR'||!Number.isSafeInteger(q.total_amount)||q.total_amount!==order.stars||order.stars<=0)return 'WRONG_AMOUNT';
 const p=packageDefinition(order.package_id);
 if(!p||p.credits!==order.credits)return 'WRONG_PACKAGE';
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
 if(!p||p.credits!==order.credits)return 'review_package';
 return 'review_sales_disabled';
}
export const CHECKOUT_DENIAL='Продажи пока отключены. Оплата не будет принята.';
