import {api,db,kv,cache} from 'sdk';
import {sql} from 'sdk/db';
import {screen} from './ui.js';
import {previewRows} from './shopModel.js';
import {homeRow} from './uiModel.js';
import {PURCHASE_HISTORY_SQL} from './walletSql.js';
import {adminIds} from './accountModel.js';
import {economyPolicy,studioSettings} from './economy.js';
import {effectivePackages,selectNewPackage} from './economyModel.js';
import {canBuyStars} from './launchModel.js';
import {awardReferralBonus} from './referrals.js';
import {refundStars} from './refunds.js';
import {checkoutRub,recordRub} from './rubTelegram.js';
import {LIVE_SALES,normalizeReceipt,receiptReview,validOrderId,CHECKOUT_DENIAL,packageDefinition,validateCheckout,invoiceSpec,canSettle,STARS_TEST_PACKAGE,starsTestOrderId,nativeStarsOrderId,nativeStarsInvoiceSpec,validNativeInvoiceLink,nativeStarsStatus} from './paymentModel.js';
import {recoveryCandidates,recoverableStars,refundedCharges} from './starsRecoveryModel.js';
import {APPROVE_SQL,RECORD_SQL,SETTLE_SQL,MARK_PAID_SQL,MARK_RECEIPT_SQL,ISSUE_STARS_TEST_SQL,RECOVER_RECEIPT_SQL} from './starsSql.js';
const send=(id,text)=>api.sendMessage({chat_id:id,text});
const getOrder=id=>db.get(sql`SELECT * FROM payment_orders WHERE id=${id}`);
const getReceipt=id=>db.get(sql`SELECT * FROM payment_receipts WHERE charge_id=${id}`);
const getCredit=id=>db.get(sql`SELECT * FROM wallet_events WHERE id=${'purchase:stars:'+id}`);
export async function showInvoicePreview(id,packageId){
 if(!adminIds(await kv.get('private:config')).includes(id))return send(id,CHECKOUT_DENIAL);
 const s=await studioSettings(),p=effectivePackages(s,'stars',false).find(p=>p.id===packageId);
 if(!p)return send(id,'Пакет не найден.');
 const spec=invoiceSpec({id:'nm_preview',user_id:id,package_id:p.id,credits:p.credits,stars:p.draftStars});
 return send(id,'🧪 Предпросмотр счёта (НЕ ОПЛАТА)\n\n'+spec.title+'\n'+spec.description+'\nЦена: '+spec.prices[0].amount+' ⭐\nВалюта: '+spec.currency+'\n\nСчёт не отправлен, Stars не списываются, баланс не меняется.');
}
export async function issueInvoice(id,packageId,requestId){
 const [cfg,policy,s]=await Promise.all([kv.get('private:config'),economyPolicy(),studioSettings()]);
 const p=packageId===STARS_TEST_PACKAGE.id?STARS_TEST_PACKAGE:selectNewPackage(s,packageId,'stars');
 if(!p)return send(id,'Тариф изменился или отключён. Открой /shop и выбери актуальный пакет.');
 if(!canBuyStars(cfg,policy,id)||!p||!Number.isSafeInteger(p.stars)||p.stars<=0)return send(id,'Покупка сейчас недоступна.');
 const trial=p.id===STARS_TEST_PACKAGE.id;
 if(trial&&!policy.starsTestEnabled)return send(id,'Тестовый тариф завершён. Обычные пакеты доступны в /shop.');
 const orderId=trial?starsTestOrderId(id):'nm_'+String(id)+'_'+String(requestId);
 if(!validOrderId(orderId))return send(id,'Не удалось создать заказ.');
 const created=Date.now();
 if(trial)await db.run(ISSUE_STARS_TEST_SQL,{':order':orderId,':uid':id,':now':created});
 else await db.run(sql`INSERT INTO payment_orders(id,user_id,package_id,credits,stars,created_at,status) VALUES(${orderId},${id},${p.id},${p.credits},${p.stars},${created},'issued') ON CONFLICT(id) DO NOTHING`);
 const order=await getOrder(orderId);
 if(!order||order.status!=='issued'||order.user_id!==id||order.package_id!==p.id)return send(id,trial?'Тестовый заказ уже использован или ожидает подтверждения. Проверь /wallet и /purchases. При проблеме — /paysupport.':'Заказ уже обработан.');
 try{return await api.sendInvoice(invoiceSpec(order));}
 catch{return send(id,'Не удалось подтвердить отправку счёта. Не оплачивай повторно, если Telegram уже показал списание. /paysupport');}
}
export async function checkoutQuery(q){
 if(!q?.id)return;
 if(q.currency==='RUB')return checkoutRub(q);
 const deny=error_message=>api.answerPreCheckoutQuery({pre_checkout_query_id:q.id,ok:false,error_message});
 try{
 const cfg=await kv.get('private:config'),p=await economyPolicy();
 if(!canBuyStars(cfg,p,q.from?.id))return deny('Покупка сейчас недоступна.');
 if(!validOrderId(q.invoice_payload))return deny('Заказ не найден.');
 const order=await getOrder(q.invoice_payload),now=Date.now();
 const approval='approved:'+q.id;
 if(order?.package_id===STARS_TEST_PACKAGE.id&&!p.starsTestEnabled&&order.status!==approval)return deny('Тестовый тариф завершён.');
 const error=validateCheckout(order,q,true,now);
 // Same pre-checkout retry may be acknowledged; a different query cannot
 // approve the same single-use order. Validate exact identity again.
 if(error&&!(order?.status===approval&&validateCheckout({...order,status:'issued'},q,true,now)===null))return deny('Заказ устарел или данные оплаты не совпадают.');
 if(order.status!==approval){
  await db.run(APPROVE_SQL,{':approval':approval,':order':order.id,':uid':q.from.id,':stars':q.total_amount,':oldest':now-3600000,':now':now});
  const fresh=await getOrder(order.id);
  if(fresh?.status!==approval)return deny('Этот заказ уже используется. Создай новый счёт.');
 }
 }catch{return deny('Не удалось проверить заказ. Оплата не принята.');}
 return api.answerPreCheckoutQuery({pre_checkout_query_id:q.id,ok:true});
}
async function settleStored(r){
 const order=await getOrder(r.order_id);
 const normalized={orderId:r.order_id,userId:r.user_id,currency:r.currency,stars:r.stars};
 if(!canSettle(order,normalized)||!['received','verified'].includes(r.status))return 'review';
 const params={':order':r.order_id,':charge':r.charge_id};
 const existing=await getCredit(r.order_id);
 await db.run(SETTLE_SQL,{...params,':now':Date.now()});
 const credited=await getCredit(r.order_id);
 if(!credited||credited.reference!==r.charge_id||credited.user_id!==r.user_id||credited.delta!==order.credits||credited.kind!=='purchase'||credited.source!=='stars'){
  await db.run(sql`UPDATE payment_receipts SET status='review_duplicate_order' WHERE charge_id=${r.charge_id} AND status='received'`);
  return 'review';
 }
 await db.run(MARK_PAID_SQL,params);
 await db.run(MARK_RECEIPT_SQL,params);
 // Referral credit is separate from the buyer's payment. A transient failure
 // is recovered by the referral screen, admin reconciliation or deployment check.
 try{await awardReferralBonus(r.user_id);}catch{}
 return existing&&r.status==='verified'?'already':'credited';
}
export async function recordReceipt(m){
 if(m.successful_payment?.currency==='RUB')return recordRub(m);
 const id=m.from?.id??m.chat?.id,r=normalizeReceipt(id,m.successful_payment);
 if(!r){console.warn('Stars receipt missing required fields');return;}
 try{
 const order=validOrderId(r.orderId)?await getOrder(r.orderId):null;
 // Already approved orders must be fulfilled even if sales were paused later.
 const accepted=canSettle(order,r);
 const status=accepted?'received':receiptReview(order,r);
 await db.run(RECORD_SQL,{':charge':r.chargeId,':order':r.orderId,':uid':r.userId,':currency':r.currency,':stars':r.stars,':credits':accepted?order.credits:0,':status':status,':now':r.receivedAt});
 const stored=await getReceipt(r.chargeId);
 if(!stored||stored.user_id!==id||stored.order_id!==r.orderId||stored.stars!==r.stars||stored.currency!==r.currency)throw Error('RECEIPT_MISMATCH');
 if(stored.status==='refunded')return;
 const result=await settleStored(stored);
 if(result==='credited')return send(id,'✅ Оплата подтверждена! Начислено '+stored.credits+(stored.credits===1?' генерация.':' генераций.')+' /wallet — баланс. /paysupport — помощь.');
 if(result==='already')return;
 return send(id,'⚠️ Платёж сохранён для ручной проверки. Не оплачивай повторно. /paysupport — помощь.');
 }catch{
 try{await send(id,'⚠️ Получено платёжное событие, но обработка не подтверждена. Сохрани чек Telegram и обратись через /paysupport. Не оплачивай повторно.');}catch{}
 throw Error('PAYMENT_RECEIPT_STORAGE_FAILED');
 }
}
export async function reconcileStars(id,charge){
 if(!adminIds(await kv.get('private:config')).includes(id))return send(id,'Нет доступа.');
 if(typeof charge!=='string'||!charge.length||charge.length>512)return send(id,'Формат: /payment_reconcile CHARGE_ID');
 try{
 const r=await getReceipt(charge);
 if(!r)return send(id,'Чек не найден.');
 const result=await settleStored(r);
 return send(id,result==='review'?'Чек требует ручной проверки. Начисление не выполнено.':'✅ Сверка начисления завершена. Повторного начисления нет.');
 }catch{return send(id,'Сверка не завершена. Проверь журнал перед повтором.');}
}
export async function paySupport(id){
 const cfg=await kv.get('private:config');
 const admin=adminIds(cfg)[0];
 // Public support route does not disclose internal administrator IDs.
 const username=typeof cfg?.supportUsername==='string'&&/^@?[A-Za-z0-9_]{5,32}$/.test(cfg.supportUsername)?'@'+cfg.supportUsername.replace(/^@/,''):null;
 return send(id,'🛟 Поддержка платежей\n\nПри вопросе об оплате или возврате сохрани чек, дату и сумму. Не отправляй пароли или коды входа. '+(username?'Напиши '+username+'.':admin?'Отправь /payhelp с описанием проблемы — сообщение получит администратор.':'Канал поддержки ещё не настроен.'));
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
 const rows=await db.all(sql`SELECT charge_id,user_id,stars,credits,status FROM payment_receipts ORDER BY received_at DESC LIMIT 10`);
 const policy=await economyPolicy();
 return screen(id,'⭐ Журнал Stars\nПродажи: '+(policy.starsEnabled?'включены':'выключены')+'\n\n'+(rows.length?rows.map(r=>r.user_id+' · '+r.stars+' ⭐ · '+r.credits+' генераций · '+r.status+'\n'+r.charge_id).join('\n\n'):'Платежей пока нет.')+'\n\n/stars_recover_all — сверить реальные платежи Telegram.\n/payment_reconcile CHARGE_ID — сверка начисления. Рублёвые платежи: /rub_payments.',[[{text:'🔄 Сверить платежи Stars',callback_data:'stars_recover_all'}],[{text:'🧪 Предпросмотр Stars',callback_data:'stars_previews'}],homeRow()]);
 }catch{return send(id,'Платёжная база пока недоступна. Продажи выключены.');}
}

export async function showPurchases(id,mid){
 try{
 const rows=await db.all(PURCHASE_HISTORY_SQL,{':uid':id});
 return screen(id,'📜 История покупок (последние 20)\n\n'+(rows.length?rows.map(r=>new Date(r.created_at).toISOString().slice(0,10)+' · '+(r.source==='stars'?'Stars':'СБП / ЮKassa')+' · '+(r.amount==null?'сумма не найдена':r.currency==='XTR'?r.amount+' ⭐':(r.amount/100).toFixed(2)+' ₽')+' · +'+r.delta+' генераций').join('\n'):'Подтверждённых покупок пока нет.')+'\n\nОба канала пополняют один оплаченный баланс.',[[{text:'💎 Баланс',callback_data:'wallet'}],[{text:'💎 Способы оплаты',callback_data:'shop'}],homeRow()],mid);
 }catch{return send(id,'История покупок временно недоступна.');}
}

export async function showStarsPreviews(id,mid){
 if(!adminIds(await kv.get('private:config')).includes(id))return send(id,'Нет доступа.');
 return screen(id,'🧪 Технический предпросмотр Stars\nСчета не выставляются, деньги не списываются.',previewRows(),mid);
}


// Read authoritative bot transaction history. Never create a credit from a
// pre-checkout alone, from an unverified claim or from a refund transaction.
export async function recoverStarsHistory({uid=0,maxPages=10}={}){
 const report={checked:0,restored:0,already:0,review:0,refunded:0,historyComplete:false,apiReady:false};
 const all=[];
 for(let page=0;page<maxPages;page++){
  const result=await api.getStarTransactions({offset:page*100,limit:100});
  const rows=result?.transactions??result?.result?.transactions;
  if(!Array.isArray(rows))throw Error('STARS_HISTORY_UNAVAILABLE');
  report.apiReady=true;
  all.push(...rows);
  if(rows.length<100){report.historyComplete=true;break;}
 }
 // Require a complete bounded scan so an unseen refund cannot be mistaken
 // for an unpaid purchase. Admin may inspect larger histories separately.
 // A refund seen in any page is real, so apply it even if the scan is partial.
 for(const charge of refundedCharges(all)){
  try{const r=await refundStars(charge);if(r.status==='applied')report.refunded++;}catch{report.review++;}
 }
 if(!report.historyComplete)return report;
 for(const r of recoveryCandidates(all)){
  if(uid&&r.userId!==uid)continue;
  report.checked++;
  try{
   const o=await getOrder(r.orderId);
   if(!recoverableStars(o,r)){report.review++;continue;}
   const prior=await getCredit(r.orderId);
   const p={':charge':r.chargeId,':order':r.orderId,':uid':r.userId,':currency':'XTR',':stars':r.stars,':credits':o.credits,':status':'received',':now':r.receivedAt};
   await db.run(RECORD_SQL,p);
   await db.run(RECOVER_RECEIPT_SQL,{':charge':r.chargeId,':order':r.orderId,':uid':r.userId,':stars':r.stars,':credits':o.credits});
   const stored=await getReceipt(r.chargeId);
   if(!stored||stored.user_id!==r.userId||stored.order_id!==r.orderId||stored.currency!=='XTR'||stored.stars!==r.stars||stored.credits!==o.credits){report.review++;continue;}
   const outcome=await settleStored(stored);
   if(outcome==='review'){report.review++;continue;}
   if(prior)report.already++;
   else{
    report.restored++;
    try{await send(r.userId,'✅ Сверка Stars завершена. Восстановлено '+o.credits+(o.credits===1?' генерация.':' генераций.')+' Повторной оплаты не было. /wallet — баланс.');}catch{}
   }
  }catch{report.review++;}
 }
 return report;
}
export async function starsRecoveryCommand(id,admin=false){
 if(admin&&!adminIds(await kv.get('private:config',{consistent:true})).includes(id))return send(id,'Нет доступа.');
 if(!await cache.add('stars:recovery:'+id,'1',{ttl:30}))return send(id,'Сверка уже запущена. Проверь /wallet.');
 try{
  const r=await recoverStarsHistory({uid:admin?0:id});
  return send(id,!r.historyComplete?'Журнал слишком большой для автоматической сверки. Обратись /paysupport.':'⭐ Сверка платежей Stars\nПроверено: '+r.checked+'\nВосстановлено покупок: '+r.restored+'\nУже начислено: '+r.already+'\nТребуют проверки: '+r.review+(admin?'\nУчтено возвратов: '+r.refunded:'')+'\n\nПовторной оплаты нет. /wallet — баланс.');
 }catch{return send(id,'Не удалось получить журнал Telegram. Сохрани чек и обратись /paysupport. Не оплачивай повторно.');}
}

export async function nativeStarsShop(id){
 const [cfg,p,s]=await Promise.all([kv.get('private:config',{consistent:true}),economyPolicy(),studioSettings()]);
 const enabled=canBuyStars(cfg,p,id);
 const orders=await db.all(sql`SELECT * FROM payment_orders WHERE user_id=${id} AND id LIKE ${'nm_'+id+'_web_%'} ORDER BY created_at DESC LIMIT 5`);
 const recent=[];for(const order of orders)if(order.id.startsWith('nm_'+id+'_web_'))recent.push(nativeStarsStatus(order,await getCredit(order.id),id));
 return {enabled,tariffVersion:s.tariffVersion,packages:enabled?effectivePackages(s,'stars').map(v=>({id:v.id,credits:v.credits,stars:v.stars})):[],recent};
}
export async function nativeStarsOrderStatus(id,orderId){
 if(!validOrderId(orderId)||!orderId.startsWith('nm_'+id+'_web_'))return null;
 const order=await getOrder(orderId);
 if(order?.user_id!==id)return null;
 return nativeStarsStatus(order,await getCredit(orderId),id);
}
export async function nativeStarsInvoice(id,input){
 if(input?.confirmed!==true)throw Error('PAY_CONFIRM');
 const orderId=nativeStarsOrderId(id,input.request);
 if(!Number.isSafeInteger(input.tariffVersion)||!Number.isSafeInteger(input.stars)||!Number.isSafeInteger(input.credits))throw Error('PAY_PRICE');
 const [cfg,policy,s]=await Promise.all([kv.get('private:config',{consistent:true}),economyPolicy(),studioSettings()]);
 if(!canBuyStars(cfg,policy,id))throw Error('PAY_DISABLED');
 const pkg=selectNewPackage(s,input.packageId+':'+input.tariffVersion,'stars');
 if(!pkg||pkg.stars!==input.stars||pkg.credits!==input.credits)throw Error('PAY_PRICE');
 const lock='web:stars:'+id;
 if(!await cache.add(lock,orderId,{ttl:30}))throw Error('PAY_BUSY');
 try{
  await db.run(sql`INSERT INTO payment_orders(id,user_id,package_id,credits,stars,created_at,status) VALUES(${orderId},${id},${pkg.id},${pkg.credits},${pkg.stars},${Date.now()},'issued') ON CONFLICT(id) DO NOTHING`);
  const order=await getOrder(orderId);
  if(!order||order.user_id!==id||order.package_id!==pkg.id||order.stars!==pkg.stars||order.credits!==pkg.credits)throw Error('PAY_ORDER');
  const status=nativeStarsStatus(order,await getCredit(orderId),id);
  if(status.status!=='issued')return {order:status};
  // The existing checkout and successful_payment handlers remain the only settlement authority.
  const link=await api.createInvoiceLink(nativeStarsInvoiceSpec(order));
  if(!validNativeInvoiceLink(link))throw Error('PAY_LINK');
  return {order:status,link};
 }finally{try{if(await cache.get(lock)===orderId)await cache.delete(lock);}catch{}}
}
