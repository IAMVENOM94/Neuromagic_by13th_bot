export const BALANCE_SQL="SELECT coalesce(sum(delta),0) AS balance FROM wallet_events WHERE user_id = :uid";
export const CREDIT_STARS_SQL=`
INSERT INTO wallet_events(id,user_id,kind,delta,source,reference,created_at)
SELECT 'purchase:stars:'||o.id,o.user_id,'purchase',o.credits,'stars',r.charge_id,:now
FROM payment_orders o JOIN payment_receipts r ON r.order_id=o.id
WHERE o.id=:order AND r.charge_id=:charge AND o.status='paid'
AND r.status='verified' AND r.currency='XTR' AND r.user_id=o.user_id
AND r.stars=o.stars AND r.credits=o.credits AND o.credits BETWEEN 1 AND 1000 AND o.stars>0
ON CONFLICT(id) DO NOTHING`;
export const CREDIT_EXTERNAL_SQL=`
INSERT INTO wallet_events(id,user_id,kind,delta,source,reference,created_at)
SELECT 'purchase:rub:'||o.id,o.user_id,'purchase',o.credits,'rub',r.provider_payment_id,:now
FROM external_orders o JOIN external_receipts r ON r.order_id=o.id
WHERE o.id=:order AND r.provider_payment_id=:charge AND o.status='paid'
AND r.status='verified' AND o.provider='yookassa' AND r.provider=o.provider
AND o.currency='RUB' AND r.currency=o.currency AND r.amount_minor=o.amount_minor
AND o.credits BETWEEN 1 AND 1000 AND o.amount_minor>0
ON CONFLICT(id) DO NOTHING`;
export const DEBIT_SQL=`
INSERT INTO wallet_events(id,user_id,kind,delta,source,reference,created_at)
SELECT :id,:uid,'generation',-1,'paid',:job,:now
WHERE (SELECT coalesce(sum(delta),0) FROM wallet_events WHERE user_id=:uid)>=1
ON CONFLICT(id) DO NOTHING`;
export const RESTORE_SQL=`
INSERT INTO wallet_events(id,user_id,kind,delta,source,reference,created_at)
SELECT :id,user_id,'preflight_restore',1,'paid',reference,:now FROM wallet_events
WHERE id=:debit AND user_id=:uid AND kind='generation' AND delta=-1
ON CONFLICT(id) DO NOTHING`;
export const EVENT_SQL="SELECT id,user_id,kind,delta,reference FROM wallet_events WHERE id=:id";
export function jobKeys(uid,mid){
 if(!Number.isSafeInteger(uid)||uid<=0||typeof mid!=='string'||!/^\w[\w-]{0,99}$/.test(mid))throw Error('INVALID_WALLET_JOB');
 const job=uid+':'+mid;return {job,debit:'debit:'+job,restore:'restore:'+job};
}

// Only orders actually credited to this account enter purchase history.
export const PURCHASE_HISTORY_SQL=`SELECT w.source,w.delta,w.created_at,w.reference,
CASE WHEN w.source='stars' THEN s.stars ELSE e.amount_minor END AS amount,
CASE WHEN w.source='stars' THEN 'XTR' ELSE 'RUB' END AS currency
FROM wallet_events w LEFT JOIN payment_orders s ON w.id='purchase:stars:'||s.id AND s.user_id=w.user_id
LEFT JOIN external_orders e ON w.id='purchase:rub:'||e.id AND e.user_id=w.user_id
WHERE w.user_id=:uid AND w.kind='purchase' AND w.source IN ('stars','rub') ORDER BY w.created_at DESC,w.id DESC LIMIT 20`;
