import {api,db,kv,cache} from 'sdk';
import {adminIds} from './accountModel.js';
import {economyPolicy,studioAccess,studioSettings} from './economy.js';
import {selectNewPackage,effectivePackages} from './economyModel.js';
import {validNativeInvoiceLink} from './paymentModel.js';
import {nativeRubOrderId,nativeRubInvoiceSpec,nativeRubStatus} from './rubTelegramModel.js';
import {awardReferralBonus} from './referrals.js';
import {ADMIN_TEST_PACKAGE,purchasableRubPackage,CONFIG_KEY,rubConfig,rubOrder,rubInvoice,rubCheckout,rubReceipt,validStored,invoiceErrorCode,ISSUE_RUB_SQL,APPROVE_RUB_SQL,RECORD_RUB_SQL,SETTLE_RUB_SQL,MARK_RUB_PAID_SQL,MARK_RUB_RECEIPT_SQL} from './rubTelegramModel.js';
const send=(id,text)=>api.sendMessage({chat_id:id,text});
const orderById=id=>db.get('SELECT * FROM external_orders WHERE id=:id',{':id':id});
const receiptById=id=>db.get('SELECT * FROM external_receipts WHERE provider_payment_id=:id',{':id':id});
export async function rubSettings(){return rubConfig(await kv.get(CONFIG_KEY,{consistent:true}));}
async function canBuy(uid,c){const p=await economyPolicy();return !!c?.enabled&&p.creditMode&&!p.paused&&await studioAccess(uid);}
export async function issueRubInvoice(id,packageId,requestId){
 let stage='config';
 try{
  const admin=adminIds(await kv.get('private:config',{consistent:true})).includes(id);
  const p=selectNewPackage(await studioSettings(),packageId,'rub');
  if(!p||!purchasableRubPackage(p.id,admin))return send(id,'Тариф изменился или отключён. Выбери актуальный пакет в /shop.');
  const c=await rubSettings();
  if(!await canBuy(id,c))return send(id,'Оплата ЮKassa пока недоступна.');
  const o={...rubOrder(id,p.id,requestId,Date.now(),admin),amount_minor:p.draftRub*100};
  stage='order';
  await db.run(ISSUE_RUB_SQL,{':order':o.id,':uid':id,':package':o.package_id,':credits':o.credits,':amount':o.amount_minor,':now':o.created_at});
  const fresh=await orderById(o.id);
  if(!validStored(fresh)||fresh.user_id!==id||fresh.package_id!==p.id||fresh.status!=='issued')return send(id,'Заказ уже обработан.');
  stage='invoice';
  return await api.sendInvoice(rubInvoice(fresh,c,admin));
 }catch(e){const code=invoiceErrorCode(e);console.warn('YooKassa invoice failed',stage,code);return send(id,code==='RUB_AMOUNT_LIMIT'?'Telegram отклонил сумму счёта: она не соответствует текущим лимитам RUB. Выбери другой пакет.':code==='RUB_TEST_PRICE_CHANGED'?'Сумма тестового тарифа изменилась. Открой /shop и выбери новую кнопку.':'Не удалось подтвердить отправку счёта ЮKassa. Если деньги уже списаны, не оплачивай повторно. Код: '+stage+'/'+code+'. /paysupport');}
}
export async function checkoutRub(q){
 const deny=()=>api.answerPreCheckoutQuery({pre_checkout_query_id:q.id,ok:false,error_message:'Не удалось подтвердить заказ ЮKassa. Создай новый счёт или обратись в поддержку.'});
 try{
  if(!await canBuy(q.from?.id,await rubSettings()))return deny();
  const o=await orderById(q.invoice_payload),now=Date.now(),approval='approved:'+q.id;
  const admin=adminIds(await kv.get('private:config',{consistent:true})).includes(q.from?.id);
  if(!rubCheckout(o,q,now,admin))return deny();
  if(o.status!==approval)await db.run(APPROVE_RUB_SQL,{':approval':approval,':order':o.id,':uid':o.user_id,':amount':o.amount_minor,':oldest':now-3600000,':now':now});
  if((await orderById(o.id))?.status!==approval)return deny();
 }catch{return deny();}
 return api.answerPreCheckoutQuery({pre_checkout_query_id:q.id,ok:true});
}
async function settleRub(r){
 const o=await orderById(r.order_id);
 if(!validStored(o)||r.provider!==o.provider||r.currency!=='RUB'||r.amount_minor!==o.amount_minor||!['received','verified'].includes(r.status)||!(o.status==='paid'||o.status.startsWith('approved:')))return {status:'review'};
 const params={':order':o.id,':charge':r.provider_payment_id};
 const result=await db.run(SETTLE_RUB_SQL,{...params,':now':Date.now()});
 const w=await db.get('SELECT * FROM wallet_events WHERE id=:id',{':id':'purchase:rub:'+o.id});
 if(!w||w.reference!==r.provider_payment_id||w.user_id!==o.user_id||w.delta!==o.credits||w.kind!=='purchase'||w.source!=='rub')return {status:'review'};
 await db.run(MARK_RUB_PAID_SQL,params);
 await db.run(MARK_RUB_RECEIPT_SQL,params);
 if(o.package_id!==ADMIN_TEST_PACKAGE.id)try{await awardReferralBonus(o.user_id);}catch{}
 return {status:result.rowsAffected===1||r.status==='received'?'credited':'already',credits:o.credits};
}
export async function recordRub(m){
 const id=m.from?.id,r=rubReceipt(id,m.successful_payment);
 if(!r)return send(id,'Платёж RUB требует проверки. Сохрани чек и обратись /paysupport.');
 try{
  await db.run(RECORD_RUB_SQL,{':order':r.order,':charge':r.charge,':uid':r.uid,':amount':r.amount,':now':Date.now()});
  const stored=await receiptById(r.charge);
  if(!stored||stored.order_id!==r.order||stored.amount_minor!==r.amount)throw Error('RUB_RECEIPT_MISMATCH');
  const o=await orderById(r.order);
  if(o?.user_id!==id)throw Error('RUB_USER_MISMATCH');
  if(stored.status==='refunded')return;
  const result=await settleRub(stored);
  if(result.status==='credited')return send(id,'✅ Оплата ЮKassa подтверждена! Начислено '+result.credits+' генераций. /wallet — баланс.');
  if(result.status==='already')return;
  throw Error('RUB_REVIEW');
 }catch{try{await send(id,'⚠️ Платёж требует сверки. Сохрани чек ЮKassa и обратись через /paysupport. Не оплачивай повторно.');}catch{}throw Error('RUB_RECEIPT_REVIEW');}
}
export async function rubAdmin(id,text){
 if(!adminIds(await kv.get('private:config')).includes(id))return send(id,'Нет доступа.');
 const args=String(text).trim().split(/\s+/),cmd=args[0],c=await rubSettings();
 try{
  if(cmd==='/rub_reconcile'&&args.length===2){
   const r=await receiptById(args[1]);if(!r||r.provider!=='telegram_yookassa')return send(id,'Чек не найден.');
   const result=await settleRub(r);return send(id,'Сверка ЮKassa: '+result.status+(result.credits?' · '+result.credits+' генераций':''));
  }
  if(cmd==='/pause_rub'&&args.length===1){if(c)await kv.set(CONFIG_KEY,{...c,enabled:false});return send(id,'Новые счета ЮKassa отключены. Подтверждённые платежи обрабатываются.');}
  if(cmd==='/launch_rub'&&args.length===1){if(!c)return send(id,'Не настроен Live provider_token и режим чеков. Используй GitHub Secrets и workflow configure_yookassa_telegram.');await kv.set(CONFIG_KEY,{...c,enabled:true});return send(id,'✅ Рублёвые счета включены.');}
  const rows=await db.all("SELECT provider_payment_id,order_id,amount_minor,status FROM external_receipts WHERE provider='telegram_yookassa' ORDER BY received_at DESC LIMIT 10");
  return send(id,'ЮKassa: '+(c?.enabled?'включена':c?'выключена':'не настроена')+'\n'+rows.map(r=>r.provider_payment_id+' · '+(r.amount_minor/100).toFixed(2)+' ₽ · '+r.status).join('\n')+'\n/launch_rub · /pause_rub · /rub_reconcile ID');
 }catch{return send(id,'Операция ЮKassa не подтверждена.');}
}

const nativeRubEvent=id=>db.get('SELECT * FROM wallet_events WHERE id=:id',{':id':'purchase:rub:'+id});
export async function nativeRubShop(id){
 const [c,s,cfg]=await Promise.all([rubSettings(),studioSettings(),kv.get('private:config',{consistent:true})]);
 const admin=adminIds(cfg).includes(id),enabled=await canBuy(id,c);
 const orders=await db.all("SELECT * FROM external_orders WHERE user_id=:uid AND provider='telegram_yookassa' AND id LIKE :prefix ORDER BY created_at DESC LIMIT 5",{':uid':id,':prefix':'nr_'+id+'_web_%'});
 const recent=[];for(const o of orders){const v=nativeRubStatus(o,await nativeRubEvent(o.id),id);if(v)recent.push(v);}
 return {enabled,tariffVersion:s.tariffVersion,packages:enabled?effectivePackages(s,'rub').filter(p=>purchasableRubPackage(p.id,admin)).map(p=>({id:p.id,credits:p.credits,rub:p.draftRub})):[],recent};
}
export async function nativeRubOrderStatus(id,orderId){
 if(typeof orderId!=='string'||!/^nr_[0-9]+_web_[a-f0-9]{32}$/.test(orderId)||!orderId.startsWith('nr_'+id+'_web_'))return null;
 return nativeRubStatus(await orderById(orderId),await nativeRubEvent(orderId),id);
}
export async function nativeRubInvoice(id,input){
 if(input?.confirmed!==true)throw Error('PAY_CONFIRM');
 const orderId=nativeRubOrderId(id,input.request);
 if(!Number.isSafeInteger(input.tariffVersion)||!Number.isSafeInteger(input.rub)||!Number.isSafeInteger(input.credits))throw Error('PAY_PRICE');
 const [c,s,cfg]=await Promise.all([rubSettings(),studioSettings(),kv.get('private:config',{consistent:true})]);
 const admin=adminIds(cfg).includes(id),p=selectNewPackage(s,input.packageId+':'+input.tariffVersion,'rub');
 if(!await canBuy(id,c))throw Error('PAY_DISABLED');
 if(!p||!purchasableRubPackage(p.id,admin)||p.draftRub!==input.rub||p.credits!==input.credits)throw Error('PAY_PRICE');
 const lock='web:rub:'+id;
 if(!await cache.add(lock,orderId,{ttl:30}))throw Error('PAY_BUSY');
 try{
  const o={...rubOrder(id,p.id,'web_'+input.request,Date.now(),admin),amount_minor:p.draftRub*100};
  await db.run(ISSUE_RUB_SQL,{':order':o.id,':uid':id,':package':p.id,':credits':p.credits,':amount':o.amount_minor,':now':o.created_at});
  const fresh=await orderById(orderId);
  if(!validStored(fresh)||fresh.user_id!==id||fresh.package_id!==p.id||fresh.amount_minor!==o.amount_minor||fresh.credits!==p.credits)throw Error('PAY_ORDER');
  const status=nativeRubStatus(fresh,await nativeRubEvent(orderId),id);
  if(status.status!=='issued')return {order:status};
  const link=await api.createInvoiceLink(nativeRubInvoiceSpec(fresh,c,admin));
  if(!validNativeInvoiceLink(link))throw Error('PAY_LINK');
  return {order:status,link};
 }finally{try{if(await cache.get(lock)===orderId)await cache.delete(lock);}catch{}}
}
