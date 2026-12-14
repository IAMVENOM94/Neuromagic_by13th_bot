// All balance changes are single atomic SQLite statements. A received event
// is persisted first; replay safely reconciles interrupted delivery.
export const APPROVE_SQL=`
UPDATE payment_orders SET status=:approval
WHERE id=:order AND user_id=:uid AND stars=:stars AND status='issued'
AND created_at BETWEEN :oldest AND :now`;
export const RECORD_SQL=`
INSERT INTO payment_receipts(charge_id,order_id,user_id,currency,stars,credits,status,received_at)
VALUES(:charge,:order,:uid,:currency,:stars,:credits,:status,:now)
ON CONFLICT(charge_id) DO NOTHING`;
export const SETTLE_SQL=`
INSERT INTO wallet_events(id,user_id,kind,delta,source,reference,created_at)
SELECT 'purchase:stars:'||o.id,o.user_id,'purchase',o.credits,'stars',r.charge_id,:now
FROM payment_orders o JOIN payment_receipts r ON r.order_id=o.id
WHERE o.id=:order AND r.charge_id=:charge
AND (o.status LIKE 'approved:%' OR o.status='paid')
AND r.status IN ('received','verified')
AND r.currency='XTR' AND r.user_id=o.user_id AND r.stars=o.stars
AND r.credits=o.credits AND o.credits BETWEEN 1 AND 1000 AND o.stars>0
ON CONFLICT(id) DO NOTHING`;
export const MARK_PAID_SQL=`
UPDATE payment_orders SET status='paid' WHERE id=:order
AND EXISTS(SELECT 1 FROM wallet_events WHERE id='purchase:stars:'||:order AND source='stars' AND reference=:charge)`;
export const MARK_RECEIPT_SQL=`
UPDATE payment_receipts SET status='verified' WHERE charge_id=:charge AND order_id=:order
AND EXISTS(SELECT 1 FROM wallet_events WHERE id='purchase:stars:'||:order AND source='stars' AND reference=:charge)`;

 // One deterministic order per Telegram account. Unpaid issued orders can be
 // reopened, but approved/paid orders can never be reset or recreated.
export const ISSUE_STARS_TEST_SQL="INSERT INTO payment_orders(id,user_id,package_id,credits,stars,created_at,status) VALUES(:order,:uid,'stars_test',1,1,:now,'issued') ON CONFLICT(id) DO UPDATE SET created_at=excluded.created_at WHERE payment_orders.status='issued' AND payment_orders.user_id=excluded.user_id AND payment_orders.package_id='stars_test' AND payment_orders.credits=1 AND payment_orders.stars=1";

 // Reclassify only an exactly matching receipt after authentic Telegram
 // transaction history verifies the payment and the stored order is approved.
export const RECOVER_RECEIPT_SQL="UPDATE payment_receipts SET credits=:credits,status='received' WHERE charge_id=:charge AND order_id=:order AND user_id=:uid AND currency='XTR' AND stars=:stars AND status IN ('review_unknown_order','review_mismatch','review_package','review_sales_disabled','received') AND EXISTS(SELECT 1 FROM payment_orders o WHERE o.id=:order AND o.user_id=:uid AND o.stars=:stars AND o.credits=:credits AND (o.status LIKE 'approved:%' OR o.status='paid'))";
