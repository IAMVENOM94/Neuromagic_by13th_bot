import {publicPackage,historicalRubPackage} from './catalogModel.js';
export const ADMIN_TEST_PACKAGE=Object.freeze({id:'admin_test',credits:1,draftRub:100});
export function purchasableRubPackage(id,admin=false){return id===ADMIN_TEST_PACKAGE.id?null:publicPackage(id);}
export const RUB_PROVIDER='telegram_yookassa';
export const CONFIG_KEY='private:telegram-yookassa';
export const validRubOrder=id=>typeof id==='string'&&/^nr_[0-9]+_[A-Za-z0-9_-]{1,60}$/.test(id)&&id.length<=128;
export function rubConfig(raw){
 if(!raw||typeof raw.providerToken!=='string'||!/^\d+:LIVE:[A-Za-z0-9_-]{1,256}$/.test(raw.providerToken))return null;
 if(raw.receiptMode==='external')return {providerToken:raw.providerToken,receiptMode:'external',enabled:raw.enabled===true};
 if(raw.receiptMode!=='yookassa'||!Number.isInteger(raw.vatCode)||raw.vatCode<1||raw.vatCode>12||!['full_payment','full_prepayment','advance'].includes(raw.paymentMode))return null;
 return {providerToken:raw.providerToken,receiptMode:'yookassa',vatCode:raw.vatCode,paymentMode:raw.paymentMode,enabled:raw.enabled===true};
}
export function rubOrder(uid,packageId,requestId,now=Date.now(),admin=false){
 const p=purchasableRubPackage(packageId,admin),id='nr_'+uid+'_'+requestId;
 if(!Number.isSafeInteger(uid)||uid<1||!p||!validRubOrder(id))throw Error('INVALID_RUB_ORDER');
 return {id,user_id:uid,package_id:p.id,credits:p.credits,amount_minor:p.draftRub*100,currency:'RUB',provider:RUB_PROVIDER,status:'issued',created_at:now};
}
export function validStored(o){
 const p=o?.package_id===ADMIN_TEST_PACKAGE.id?ADMIN_TEST_PACKAGE:historicalRubPackage(o?.package_id);
 return !!p&&validRubOrder(o.id)&&o.provider===RUB_PROVIDER&&o.currency==='RUB'&&o.credits===p.credits&&Number.isSafeInteger(o.amount_minor)&&o.amount_minor>0&&(o.package_id!==ADMIN_TEST_PACKAGE.id||[100,ADMIN_TEST_PACKAGE.draftRub*100].includes(o.amount_minor))&&Number.isSafeInteger(o.user_id)&&o.user_id>0;
}
export function rubInvoice(o,config,admin=false){
 const c=rubConfig(config);
 if(!c?.enabled||!validStored(o)||!purchasableRubPackage(o.package_id,admin)||o.status!=='issued')throw Error('RUB_NOT_READY');
 const title='Нейромагия · '+o.credits+' генераций';
 const spec={chat_id:o.user_id,title,description:'Пакет AI-обработки фотографий. Без суточного лимита. Кредиты не сгорают.',payload:o.id,currency:'RUB',prices:[{label:'Генерации',amount:o.amount_minor}],provider_token:c.providerToken,start_parameter:'shop'};
 if(c.receiptMode==='yookassa')Object.assign(spec,{need_email:true,send_email_to_provider:true,provider_data:JSON.stringify({receipt:{items:[{description:title,quantity:'1.00',amount:{value:(o.amount_minor/100).toFixed(2),currency:'RUB'},vat_code:c.vatCode,payment_mode:c.paymentMode,payment_subject:'service'}]}})});
 return spec;
}
export function rubCheckout(o,q,now=Date.now(),admin=false){
 if(!validStored(o)||(!purchasableRubPackage(o.package_id,admin)&&o.status!=='approved:'+q?.id)||q?.invoice_payload!==o.id||q?.from?.id!==o.user_id||q.currency!=='RUB'||q.total_amount!==o.amount_minor)return false;
 return Number.isSafeInteger(o.created_at)&&o.created_at<=now&&now-o.created_at<=3600000&&(o.status==='issued'||o.status==='approved:'+q.id);
}
export function rubReceipt(uid,p){
 if(!Number.isSafeInteger(uid)||uid<=0||p?.currency!=='RUB'||!validRubOrder(p.invoice_payload)||!Number.isSafeInteger(p.total_amount)||p.total_amount<=0||typeof p.provider_payment_charge_id!=='string'||!p.provider_payment_charge_id.length||p.provider_payment_charge_id.length>512||typeof p.telegram_payment_charge_id!=='string'||!p.telegram_payment_charge_id.length||p.telegram_payment_charge_id.length>512)return null;
 return {uid,order:p.invoice_payload,amount:p.total_amount,charge:p.provider_payment_charge_id,telegramCharge:p.telegram_payment_charge_id};
}
export const ISSUE_RUB_SQL="INSERT INTO external_orders(id,user_id,package_id,credits,amount_minor,currency,provider,status,created_at) VALUES(:order,:uid,:package,:credits,:amount,'RUB','telegram_yookassa','issued',:now) ON CONFLICT(id) DO NOTHING";
export const APPROVE_RUB_SQL="UPDATE external_orders SET status=:approval WHERE id=:order AND provider='telegram_yookassa' AND status='issued' AND user_id=:uid AND amount_minor=:amount AND created_at BETWEEN :oldest AND :now";
export const RECORD_RUB_SQL="INSERT INTO external_receipts(provider_payment_id,order_id,provider,amount_minor,currency,status,received_at) SELECT :charge,o.id,'telegram_yookassa',:amount,'RUB','received',:now FROM external_orders o WHERE o.id=:order AND o.user_id=:uid AND o.provider='telegram_yookassa' AND o.currency='RUB' AND o.amount_minor=:amount AND (o.status LIKE 'approved:%' OR o.status='paid') ON CONFLICT(provider_payment_id) DO NOTHING";
export const SETTLE_RUB_SQL="INSERT INTO wallet_events(id,user_id,kind,delta,source,reference,created_at) SELECT 'purchase:rub:'||o.id,o.user_id,'purchase',o.credits,'rub',r.provider_payment_id,:now FROM external_orders o JOIN external_receipts r ON r.order_id=o.id WHERE o.id=:order AND r.provider_payment_id=:charge AND o.provider='telegram_yookassa' AND r.provider=o.provider AND o.currency='RUB' AND r.currency=o.currency AND o.amount_minor=r.amount_minor AND o.credits BETWEEN 1 AND 1000 AND o.amount_minor>0 AND (o.status LIKE 'approved:%' OR o.status='paid') AND r.status IN ('received','verified') ON CONFLICT(id) DO NOTHING";
export const MARK_RUB_PAID_SQL="UPDATE external_orders SET status='paid' WHERE id=:order AND provider='telegram_yookassa' AND EXISTS(SELECT 1 FROM wallet_events WHERE id='purchase:rub:'||:order AND source='rub' AND reference=:charge)";
export const MARK_RUB_RECEIPT_SQL="UPDATE external_receipts SET status='verified' WHERE provider_payment_id=:charge AND order_id=:order AND provider='telegram_yookassa' AND EXISTS(SELECT 1 FROM wallet_events WHERE id='purchase:rub:'||:order AND source='rub' AND reference=:charge)";

export function invoiceErrorCode(error){
 // Only return allowlisted error identifiers, never raw API responses or tokens.
 const raw=[error?.message,error?.description,error?.type,error?.code,error?.error?.description].map(v=>typeof v==='string'?v:'').join(' ');
 if(/CURRENCY_TOTAL_AMOUNT_INVALID|PAYMENT_AMOUNT_INVALID|PRICE_TOTAL_AMOUNT_INVALID|amount.{0,30}(?:too small|minimum|invalid)|total amount.{0,20}invalid/i.test(raw))return 'RUB_AMOUNT_LIMIT';
 if(/PAYMENT_PROVIDER_INVALID|PROVIDER_TOKEN_INVALID|invalid provider token/i.test(raw))return 'RUB_PROVIDER_INVALID';
 if(/RUB_TEST_PRICE_CHANGED/.test(raw))return 'RUB_TEST_PRICE_CHANGED';
 if(/PAYMENT_PROVIDER_DATA_INVALID|PROVIDER_DATA_INVALID/i.test(raw))return 'RUB_PROVIDER_DATA_INVALID';
 if(/INVOICE_PAYLOAD_INVALID|PAYLOAD_INVALID/i.test(raw))return 'RUB_PAYLOAD_INVALID';
 if(/TITLE_INVALID|DESCRIPTION_INVALID/i.test(raw))return 'RUB_INVOICE_TEXT_INVALID';
 return 'RUB_INVOICE_UNCONFIRMED';
}

// Native Mini App invoice links use the same validated RUB order and receipt spec.
export function nativeRubOrderId(uid,request){
 if(!Number.isSafeInteger(uid)||uid<1||typeof request!=='string'||!/^[a-f0-9]{32}$/.test(request))throw Error('PAY_ORDER');
 return 'nr_'+uid+'_web_'+request;
}
export function nativeRubInvoiceSpec(order,config,admin=false){const {chat_id,start_parameter,...spec}=rubInvoice(order,config,admin);return spec;}
export function nativeRubStatus(order,event,uid,now=Date.now()){
 if(!validStored(order)||order.user_id!==uid||!order.id.startsWith('nr_'+uid+'_web_'))return null;
 const credited=event?.id==='purchase:rub:'+order.id&&event.user_id===uid&&event.delta===order.credits&&event.kind==='purchase'&&event.source==='rub';
 const status=credited?'credited':order.status==='paid'||String(order.status).startsWith('approved:')?'pending':order.status==='issued'&&Number.isSafeInteger(order.created_at)&&order.created_at<=now&&now-order.created_at<=3600000?'issued':'expired';
 return {id:order.id,packageId:order.package_id,credits:order.credits,rub:order.amount_minor/100,status};
}
