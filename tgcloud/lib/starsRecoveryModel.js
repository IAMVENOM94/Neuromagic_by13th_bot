import {validOrderId,canSettle} from './paymentModel.js';
// Only authenticated, incoming invoice transactions, never top-ups, transfers,
// gifts, outgoing payments or amounts inferred from the user's report.
export function incomingStars(tx){
 const s=tx?.source;
 if(!s||s.type!=='user'||s.transaction_type!=='invoice_payment'||tx.receiver||!Number.isSafeInteger(tx.amount)||tx.amount<1||(tx.nanostar_amount??0)!==0||!Number.isSafeInteger(tx.date)||tx.date<=0||typeof tx.id!=='string'||!tx.id.length||tx.id.length>512||!Number.isSafeInteger(s.user?.id)||s.user.id<=0||!validOrderId(s.invoice_payload))return null;
 return {chargeId:tx.id,orderId:s.invoice_payload,userId:s.user.id,currency:'XTR',stars:tx.amount,receivedAt:tx.date*1000};
}
export function recoverableStars(order,r){
 return !!r&&canSettle(order,r)&&Number.isSafeInteger(order.created_at)&&r.receivedAt+60000>=order.created_at;
}
export function refundedCharges(transactions){
 return new Set(transactions.filter(t=>t?.receiver&&typeof t.id==='string').map(t=>t.id));
}
export function recoveryCandidates(transactions){
 const refunded=refundedCharges(transactions);
 const seen=new Set(),out=[];
 for(const t of transactions){
  const r=incomingStars(t);
  if(!r||refunded.has(r.chargeId)||seen.has(r.chargeId))continue;
  seen.add(r.chargeId);out.push(r);
 }
 return out;
}
