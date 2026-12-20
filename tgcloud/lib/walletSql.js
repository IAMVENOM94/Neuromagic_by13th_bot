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
SELECT :id,user_id,'preflight_restore',-delta,'paid',reference,:now FROM wallet_events
WHERE id=:debit AND user_id=:uid AND kind='generation' AND delta BETWEEN -5 AND -1
AND NOT EXISTS(SELECT 1 FROM wallet_events w WHERE w.id='quality:comp:'||wallet_events.reference)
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

// Shared event key with manual compensation. SQL independently checks the
// terminal generation metric, debit (for paid jobs), and all prior restores.
export const AUTO_COMP_SQL=`
INSERT INTO wallet_events(id,user_id,kind,delta,source,reference,created_at)
SELECT 'quality:comp:'||:job,:uid,'quality_compensation',1,'automatic_technical',:job,:now
WHERE :kind IN ('paid','free')
AND EXISTS(SELECT 1 FROM generation_metrics m WHERE m.id=:job AND m.delivered=0
 AND ((:reason='OPENAI_CONFIRMED_TECHNICAL_FAILURE' AND m.status IN ('failed','completed'))
 OR (:reason IN ('PNG_INVALID_ENCODING','PNG_INVALID_SIGNATURE','STICKER_BACKGROUND_NOT_TRANSPARENT','STICKER_PNG_UNVERIFIED') AND m.status='completed')))
AND NOT EXISTS(SELECT 1 FROM wallet_events w WHERE w.id='restore:'||:job)
AND (:kind='free' OR EXISTS(SELECT 1 FROM wallet_events d WHERE d.id='debit:'||:job AND d.user_id=:uid AND d.kind='generation' AND d.delta=-1))
AND NOT EXISTS(SELECT 1 FROM quality_cases q WHERE q.id=:job AND q.status='closed')
ON CONFLICT(id) DO NOTHING`;
export const AUTO_COMP_EVENT_SQL="SELECT id,source FROM wallet_events WHERE id='quality:comp:'||:job AND user_id=:uid AND kind='quality_compensation' AND delta BETWEEN 1 AND 5";
export const AUTO_COMP_CASE_SQL=`
INSERT INTO quality_cases(id,user_id,mid,style,rating,reason,comment,status,created_at,updated_at,admin_id,decision)
SELECT :job,:uid,:mid,m.style,0,'technical',:reason,'closed',:now,:now,0,'automatic_technical'
FROM generation_metrics m WHERE m.id=:job AND EXISTS(SELECT 1 FROM wallet_events w WHERE w.id='quality:comp:'||:job AND w.user_id=:uid AND w.source='automatic_technical')
ON CONFLICT(id) DO UPDATE SET status='closed',updated_at=excluded.updated_at,admin_id=0,decision='automatic_technical',reason=CASE WHEN quality_cases.status='none' THEN 'technical' ELSE quality_cases.reason END,comment=CASE WHEN quality_cases.status='none' THEN excluded.comment ELSE quality_cases.comment END WHERE quality_cases.status IN ('none','open')`;
export const AUTO_COMP_STATS_SQL="SELECT count(*) AS count,coalesce(sum(delta),0) AS credits FROM wallet_events WHERE kind='quality_compensation' AND source='automatic_technical'";
export const AUTO_COMP_RECENT_SQL="SELECT user_id,reference,created_at,delta FROM wallet_events WHERE kind='quality_compensation' AND source='automatic_technical' ORDER BY created_at DESC LIMIT 20";

export const PRICED_DEBIT_SQL=DEBIT_SQL.replace("'generation',-1,","'generation',-:cost,").replace(">=1",">=:cost AND :cost BETWEEN 1 AND 5");
export const PRICED_AUTO_COMP_SQL=AUTO_COMP_SQL.replace("'quality_compensation',1,","'quality_compensation',:cost,").replace("WHERE :kind IN ('paid','free')","WHERE :cost BETWEEN 1 AND 5 AND :paid BETWEEN 0 AND :cost AND ((:kind='free' AND :paid=0) OR (:kind='paid' AND :paid>0))").replace("d.delta=-1","d.delta=-:paid");

// Video holds use the common paid/bonus ledger, never the separate welcome/gift account.
// The reservation's negative event is atomic with the aggregate balance check.
// A single terminal settlement event returns only the unused credits, including
// a zero-credit marker so repeat provider polls cannot settle the same job twice.
export function videoWalletKeys(uid,requestId){
 if(!Number.isSafeInteger(uid)||uid<=0||typeof requestId!=='string'||!/^[a-f0-9]{32}$/.test(requestId))throw Error('INVALID_VIDEO_WALLET_JOB');
 const job='video:'+uid+':'+requestId;
 return {job,hold:'hold:'+job,settle:'settle:'+job};
}
export const VIDEO_HOLD_SQL=`
INSERT INTO wallet_events(id,user_id,kind,delta,source,reference,created_at)
SELECT :hold,:uid,'video_reserve',-:credits,'video',:job,:now
WHERE :credits BETWEEN 1 AND 10000
AND (SELECT coalesce(sum(delta),0) FROM wallet_events WHERE user_id=:uid)>=:credits
ON CONFLICT(id) DO NOTHING`;
export const VIDEO_SETTLE_SQL=`
INSERT INTO wallet_events(id,user_id,kind,delta,source,reference,created_at)
SELECT :settle,h.user_id,'video_settlement',-h.delta-:charged,'video',h.reference,:now
FROM wallet_events h
WHERE h.id=:hold AND h.user_id=:uid AND h.kind='video_reserve'
AND h.source='video' AND h.reference=:job AND h.delta BETWEEN -10000 AND -1
AND :charged BETWEEN 0 AND -h.delta
ON CONFLICT(id) DO NOTHING`;
