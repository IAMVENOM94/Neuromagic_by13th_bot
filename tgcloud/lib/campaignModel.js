export const promoCode=s=>typeof s==='string'&&/^[A-Z0-9_-]{4,32}$/.test(s.trim().toUpperCase())?s.trim().toUpperCase():null;
export function promoSpec(input,now=Date.now()){
 const code=promoCode(input?.code),{credits,limit,days}=input||{};
 if(!code||![credits,limit,days].every(Number.isSafeInteger)||credits<1||credits>100||limit<1||limit>10000||days<1||days>365)throw Error('PROMO_INVALID');
 return {code,credits,limit,expires:now+days*86400000};
}
// A single atomic SQL statement enforces capacity, expiry and unique user.
export const REDEEM_SQL="INSERT INTO wallet_events(id,user_id,kind,delta,source,reference,created_at) SELECT 'promo:'||p.code||':'||:uid,:uid,'promo_bonus',p.credits,'promo',p.code,:now FROM promo_codes p WHERE p.code=:code AND p.enabled=1 AND p.expires_at>:now AND (SELECT count(*) FROM wallet_events WHERE kind='promo_bonus' AND reference=p.code)<p.max_uses ON CONFLICT(id) DO NOTHING";
export const PROMOS_SQL="SELECT p.code,p.credits,p.max_uses,p.expires_at,p.enabled,(SELECT count(*) FROM wallet_events w WHERE w.kind='promo_bonus' AND w.reference=p.code) AS used FROM promo_codes p ORDER BY p.created_at DESC LIMIT 50";
export function offerSpec(input,now=Date.now()){
 const spec=promoSpec(input,now),{kind,amount,currency}=input;
 if(!['certificate','campaign','tariff'].includes(kind)||kind==='tariff'&&(!Number.isSafeInteger(amount)||amount<1||amount>10000000||!['XTR','RUB'].includes(currency)))throw Error('OFFER_INVALID');
 return {':code':spec.code,':kind':kind,':credits':spec.credits,':limit':kind==='certificate'?1:spec.limit,
  ':expires':spec.expires,':amount':kind==='tariff'?amount:null,':currency':kind==='tariff'?currency:null,':now':now};
}
export const OFFER_REDEEM_SQL=`INSERT INTO wallet_events(id,user_id,kind,delta,source,reference,created_at)
 SELECT :event,:uid,'promo_bonus',o.credits,o.kind,o.code,:now FROM studio_offers o
 WHERE o.code=:code AND o.enabled=1 AND o.expires_at>:now AND o.kind IN ('certificate','campaign')
 AND (SELECT count(*) FROM wallet_events w WHERE w.source=o.kind AND w.reference=o.code AND w.kind='promo_bonus')<o.max_uses
 ON CONFLICT(id) DO NOTHING`;
export const campaignId=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s)?s:null;
export function campaignText(s){return typeof s==='string'&&s.trim().length>=1&&s.trim().length<=2000?s.trim():null;}
export const CAMPAIGN_LIST_SQL="SELECT c.id,c.body,c.created_at,(SELECT count(*) FROM broadcast_subscribers s WHERE s.enabled=1 AND s.changed_at<=c.created_at AND NOT EXISTS(SELECT 1 FROM broadcast_deliveries d WHERE d.campaign_id=c.id AND d.user_id=s.user_id)) AS remaining,(SELECT count(*) FROM broadcast_deliveries d WHERE d.campaign_id=c.id AND d.status='sent') AS sent,(SELECT count(*) FROM broadcast_deliveries d WHERE d.campaign_id=c.id AND d.status<>'sent') AS uncertain FROM broadcast_campaigns c ORDER BY c.created_at DESC LIMIT 20";
export const AUDIENCE_SQL="SELECT s.user_id FROM broadcast_subscribers s JOIN broadcast_campaigns c ON c.id=:campaign WHERE s.enabled=1 AND s.changed_at<=c.created_at AND NOT EXISTS(SELECT 1 FROM broadcast_deliveries d WHERE d.campaign_id=c.id AND d.user_id=s.user_id) ORDER BY s.user_id LIMIT 10";
const CAMPAIGN_FREQUENCY="NOT EXISTS(SELECT 1 FROM broadcast_deliveries f WHERE f.user_id=s.user_id AND f.created_at>:now-86400000)";
export const CAMPAIGN_PREVIEW_SQL="SELECT count(*) AS eligible FROM broadcast_subscribers s JOIN broadcast_campaigns c ON c.id=:campaign WHERE s.enabled=1 AND s.changed_at<=c.created_at AND "+CAMPAIGN_FREQUENCY+" AND NOT EXISTS(SELECT 1 FROM broadcast_deliveries d WHERE d.campaign_id=c.id AND d.user_id=s.user_id)";
export const CAMPAIGN_ELIGIBLE_SQL="SELECT s.user_id FROM broadcast_subscribers s JOIN broadcast_campaigns c ON c.id=:campaign WHERE s.enabled=1 AND s.changed_at<=c.created_at AND "+CAMPAIGN_FREQUENCY+" AND NOT EXISTS(SELECT 1 FROM broadcast_deliveries d WHERE d.campaign_id=c.id AND d.user_id=s.user_id) ORDER BY s.user_id LIMIT 10";
export const CLAIM_SEND_SQL="INSERT INTO broadcast_deliveries(id,campaign_id,user_id,status,created_at) SELECT :id,:campaign,:uid,'claimed',:now FROM broadcast_subscribers s JOIN broadcast_campaigns c ON c.id=:campaign WHERE s.user_id=:uid AND s.enabled=1 AND s.changed_at<=c.created_at AND "+CAMPAIGN_FREQUENCY+" ON CONFLICT(id) DO NOTHING";
