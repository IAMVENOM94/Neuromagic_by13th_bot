// Full refunds only. One ledger event per refunded charge, written even when
// nothing is left to claw back: it also blocks any later credit for that charge.
// Spent generations never drive the balance below zero.
const clawback=(channel,orders,receipts,key)=>`
INSERT INTO wallet_events(id,user_id,kind,delta,source,reference,created_at)
SELECT 'refund:${channel}:'||r.${key},o.user_id,'payment_refund',
 -max(0,min(
  coalesce((SELECT p.delta FROM wallet_events p WHERE p.id='purchase:${channel}:'||o.id AND p.user_id=o.user_id AND p.reference=r.${key}),0),
  (SELECT coalesce(sum(b.delta),0) FROM wallet_events b WHERE b.user_id=o.user_id))),
 '${channel}',r.${key},:now
FROM ${receipts} r JOIN ${orders} o ON o.id=r.order_id
WHERE r.${key}=:charge
ON CONFLICT(id) DO NOTHING`;
const markReceipt=(channel,receipts,key)=>`
UPDATE ${receipts} SET status='refunded' WHERE ${key}=:charge
AND EXISTS(SELECT 1 FROM wallet_events WHERE id='refund:${channel}:'||:charge)`;
// A duplicate charge on an order credited by another charge leaves that order paid.
const markOrder=(channel,orders,receipts,key)=>`
UPDATE ${orders} SET status='refunded'
WHERE id=(SELECT order_id FROM ${receipts} WHERE ${key}=:charge)
AND EXISTS(SELECT 1 FROM wallet_events WHERE id='refund:${channel}:'||:charge)
AND NOT EXISTS(SELECT 1 FROM wallet_events p WHERE p.id='purchase:${channel}:'||${orders}.id AND p.reference<>:charge)`;
const statements=(channel,orders,receipts,key)=>({
 clawback:clawback(channel,orders,receipts,key),
 markReceipt:markReceipt(channel,receipts,key),
 markOrder:markOrder(channel,orders,receipts,key)
});
export const REFUND_SQL={
 stars:statements('stars','payment_orders','payment_receipts','charge_id'),
 rub:statements('rub','external_orders','external_receipts','provider_payment_id')
};
export const REFUND_STATE_SQL=`SELECT e.user_id,-e.delta AS removed,
 coalesce((SELECT p.delta FROM wallet_events p WHERE p.id='purchase:'||e.source||':'||:order AND p.reference=e.reference),0) AS credited
 FROM wallet_events e WHERE e.id=:id`;
