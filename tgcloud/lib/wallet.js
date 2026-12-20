import {db,api,kv} from 'sdk';
import {adminIds,normalizeAccount,compensationKind,generationCost} from './accountModel.js';
import {balanceLines} from './balanceModel.js';
import {generationAccessFor} from './accounts.js';
import {screen} from './ui.js';
import {homeRow} from './uiModel.js';
import {BALANCE_SQL,CREDIT_STARS_SQL,CREDIT_EXTERNAL_SQL,DEBIT_SQL,RESTORE_SQL,EVENT_SQL,jobKeys,AUTO_COMP_SQL,AUTO_COMP_EVENT_SQL,AUTO_COMP_CASE_SQL,PRICED_DEBIT_SQL,PRICED_AUTO_COMP_SQL} from './walletSql.js';
export async function paidBalance(id){
 const r=await db.get(BALANCE_SQL,{':uid':id});
 if(!Number.isSafeInteger(r?.balance)||r.balance<0)throw Error('WALLET_INVALID');
 return r.balance;
}
// Only future verified payment handlers may call these. No public/admin command
// can mark a purchase verified or mint paid credits in this release.
export async function creditVerifiedOrder(channel,order,charge){
 const stmt=channel==='stars'?CREDIT_STARS_SQL:channel==='rub'?CREDIT_EXTERNAL_SQL:null;
 if(!stmt)throw Error('INVALID_CHANNEL');
 const r=await db.run(stmt,{':order':order,':charge':charge,':now':Date.now()});
 return r.rowsAffected===1;
}
export async function debitPaid(id,mid,cost=1){
 const k=jobKeys(id,String(mid));
 if(!Number.isSafeInteger(cost)||cost<1||cost>5)throw Error('INVALID_JOB_COST');
 const r=await db.run(PRICED_DEBIT_SQL,{':id':k.debit,':uid':id,':job':k.job,':now':Date.now(),':cost':cost});
 if(r.rowsAffected===1)return 'debited';
 const existing=await db.get(EVENT_SQL,{':id':k.debit});
 return existing?'duplicate':'empty';
}
// Call only when no POST was issued AND the KV reservation was released.
// Uncertain cases stay reserved for reconciliation, never auto-credit.
export async function restorePaidPreflight(id,mid){
 const k=jobKeys(id,String(mid));
 const r=await db.run(RESTORE_SQL,{':id':k.restore,':debit':k.debit,':uid':id,':now':Date.now()});
 return r.rowsAffected===1;
}
// No direct user action reaches this function. Only the terminal generation
// worker calls it with verified provider evidence. Free credits are returned
// as one usable common-wallet credit, exactly like manual support grants.
export async function compensateTechnicalFailure(id,mid,reason){
 if(!['OPENAI_CONFIRMED_TECHNICAL_FAILURE','PNG_INVALID_ENCODING','PNG_INVALID_SIGNATURE','STICKER_BACKGROUND_NOT_TRANSPARENT','STICKER_PNG_UNVERIFIED'].includes(reason))return '';
 const k=jobKeys(id,mid);
 const [raw,cfg]=await Promise.all([kv.get('account:v1:'+id,{consistent:true}),kv.get('private:config',{consistent:true})]);
 const a=normalizeAccount(raw),job=a.jobs.find(j=>j.mid===mid);
 if(adminIds(cfg).includes(id)||job?.status!=='submitted'||a.history.some(w=>w.mid===mid))return '';
 const kind=compensationKind(job);
 if(!kind)return '';
 const p={':job':k.job,':uid':id,':kind':kind,':reason':reason,':now':Date.now()};
 const cost=generationCost(job);
 const result=await db.run(PRICED_AUTO_COMP_SQL,{...p,':cost':cost.total,':paid':cost.paid});
 const event=await db.get(AUTO_COMP_EVENT_SQL,{':job':k.job,':uid':id});
 if(!event)return '';
 if(event.source==='automatic_technical')try{
  await db.run(AUTO_COMP_CASE_SQL,{':job':k.job,':uid':id,':mid':mid,':reason':reason,':now':p[':now']});
 }catch{}
 return result.rowsAffected===1?'credited':'already';
}
export async function showWallet(id,mid){
 const [balance,raw,cfg]=await Promise.all([paidBalance(id),kv.get('account:v1:'+id,{consistent:true}),kv.get('private:config')]);
 const a=normalizeAccount(raw),admin=(await generationAccessFor(id,cfg)).unlimited;
 const rows=await db.all('SELECT kind,delta,source,created_at FROM wallet_events WHERE user_id=:uid ORDER BY created_at DESC,id DESC LIMIT 10',{':uid':id});
 const labels={purchase:'Покупка',referral_bonus:'Бонус за приглашение',promo_bonus:'Бонус по промокоду',quality_compensation:'Компенсация за обработку',generation:'Генерация',preflight_restore:'Возврат попытки до запроса'};
 return screen(id,'✦ БАЛАНС ГЕНЕРАЦИЙ\n━━━━━━━━━━━━━━━━\n\n'+balanceLines(a,balance,admin)+'\n\n📜 Последние операции общего баланса:\n'+(rows.length?rows.map(r=>(r.delta>0?'+':'')+r.delta+' · '+(r.source==='automatic_technical'?'Автовозврат за технический сбой':labels[r.kind]||r.kind)+(r.source==='stars'?' / Stars':r.source==='rub'?' / СБП':'')+' · '+new Date(r.created_at).toISOString().slice(0,10)).join('\n'):'Операций пока нет.')+'\n\nБесплатные и подарочные расходуются первыми. Кредиты не сгорают.',[[{text:'👤 Профиль',callback_data:'profile'}],[{text:'📜 История покупок',callback_data:'purchases'},{text:'💎 Пополнить',callback_data:'shop'}],homeRow()],mid);
}
