export const BOT_URL='https://t.me/Neuromagic_by13th_bot';
export const validUserId=id=>Number.isSafeInteger(id)&&id>0;
export function referralLink(id){
 if(!validUserId(id))throw Error('INVALID_REFERRER');
 return BOT_URL+'?start=ref_'+id;
}
export function parseReferrer(text,id){
 const m=/^\/start\s+ref_([1-9]\d{0,15})$/.exec(String(text||'').trim());
 const ref=m?Number(m[1]):0;
 return validUserId(id)&&validUserId(ref)&&ref!==id?ref:0;
}
export function referralRows(id){
 return [[{text:'📨 Поделиться ссылкой',url:'https://t.me/share/url?url='+encodeURIComponent(referralLink(id))+'&text='+encodeURIComponent('Попробуй Нейромагию ✨ — авторские AI-образы из твоих фотографий!')}],[{text:'👤 Кабинет',callback_data:'profile'}],[{text:'⌂ Главное меню',callback_data:'public_menu'}]];
}
// Immutable first recorded interaction. An inviter must already be registered.
export const REGISTER_REFERRAL_SQL="INSERT INTO referral_users(user_id,referrer_id,created_at) VALUES(:uid,CASE WHEN :ref>0 AND :ref<>:uid AND EXISTS(SELECT 1 FROM referral_users WHERE user_id=:ref) AND NOT EXISTS(SELECT 1 FROM wallet_events WHERE user_id=:uid AND kind='purchase') AND NOT EXISTS(SELECT 1 FROM payment_receipts WHERE user_id=:uid) THEN :ref ELSE 0 END,:now) ON CONFLICT(user_id) DO NOTHING";
export const REFERRAL_STATS_SQL="SELECT count(*) AS invited, coalesce(sum(CASE WHEN EXISTS(SELECT 1 FROM payment_receipts p WHERE p.user_id=r.user_id AND p.status='verified' AND p.currency='XTR') OR EXISTS(SELECT 1 FROM wallet_events w WHERE w.user_id=r.user_id AND w.kind='purchase' AND w.source='rub' AND NOT EXISTS(SELECT 1 FROM wallet_events f WHERE f.user_id=w.user_id AND f.kind='payment_refund' AND f.reference=w.reference)) THEN 1 ELSE 0 END),0) AS buyers FROM referral_users r WHERE r.referrer_id=:uid";
export const REFERRAL_ADMIN_SQL="SELECT count(*) AS users, coalesce(sum(CASE WHEN referrer_id>0 THEN 1 ELSE 0 END),0) AS invited, coalesce(sum(CASE WHEN referrer_id>0 AND (EXISTS(SELECT 1 FROM payment_receipts p WHERE p.user_id=r.user_id AND p.status='verified' AND p.currency='XTR') OR EXISTS(SELECT 1 FROM wallet_events w WHERE w.user_id=r.user_id AND w.kind='purchase' AND w.source='rub' AND NOT EXISTS(SELECT 1 FROM wallet_events f WHERE f.user_id=w.user_id AND f.kind='payment_refund' AND f.reference=w.reference))) THEN 1 ELSE 0 END),0) AS buyers FROM referral_users r";

// One non-cash generation per referred buyer, only after a verified Stars
// receipt and the matching actual purchase ledger entry. A deterministic
// primary key prevents double credit even across concurrent events and retries.
export const REFERRAL_BONUS_SQL="INSERT INTO wallet_events(id,user_id,kind,delta,source,reference,created_at) SELECT 'referral:bonus:'||r.user_id,r.referrer_id,'referral_bonus',1,'referral',CAST(r.user_id AS TEXT),:now FROM referral_users r WHERE r.referrer_id>0 AND r.user_id<>r.referrer_id AND (:buyer=0 OR r.user_id=:buyer) AND (:inviter=0 OR r.referrer_id=:inviter) AND EXISTS(SELECT 1 FROM referral_users i WHERE i.user_id=r.referrer_id) AND (EXISTS(SELECT 1 FROM payment_receipts p JOIN wallet_events w ON w.id='purchase:stars:'||p.order_id AND w.user_id=p.user_id AND w.reference=p.charge_id AND w.source='stars' AND w.kind='purchase' AND w.delta=p.credits WHERE p.user_id=r.user_id AND p.status='verified' AND p.currency='XTR' AND p.stars>0 AND p.credits>0 AND p.received_at>=r.created_at) OR EXISTS(SELECT 1 FROM wallet_events w WHERE w.user_id=r.user_id AND w.kind='purchase' AND w.source='rub' AND NOT EXISTS(SELECT 1 FROM wallet_events f WHERE f.user_id=w.user_id AND f.kind='payment_refund' AND f.reference=w.reference) AND w.delta>0 AND w.created_at>=r.created_at)) ON CONFLICT(id) DO NOTHING";
export const REFERRAL_BONUS_COUNT_SQL="SELECT coalesce(sum(delta),0) AS earned FROM wallet_events WHERE kind='referral_bonus' AND source='referral' AND (:uid=0 OR user_id=:uid)";
