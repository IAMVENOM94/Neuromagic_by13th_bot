import {VERIFIED_PURCHASES,salesWindow} from './adminOpsModel.js';
const commercial="instr(lower(package_id),'test')=0 AND instr(lower(package_id),'trial')=0";
const purchases="WITH purchases AS ("+VERIFIED_PURCHASES+"), commercial AS (SELECT * FROM purchases WHERE "+commercial+" AND credited_at<=:until) ";
const day="CAST((credited_at+10800000)/86400000 AS INTEGER)";
export const TREND_SQL=purchases+"SELECT "+day+" AS day,channel,count(*) AS purchases,sum(amount) AS amount,sum(credits) AS credits FROM commercial WHERE credited_at>=:since GROUP BY day,channel ORDER BY day";
export const MONTH_TREND_SQL=purchases+"SELECT strftime('%Y-%m',(credited_at+10800000)/1000,'unixepoch') AS month,channel,count(*) AS purchases,sum(amount) AS amount,sum(credits) AS credits FROM commercial WHERE credited_at>=:since GROUP BY month,channel ORDER BY month";
export const REPEAT_PURCHASE_SQL=purchases+"SELECT count(*) AS buyers,coalesce(sum(CASE WHEN lifetime>=2 THEN 1 ELSE 0 END),0) AS repeat_buyers FROM (SELECT user_id,count(*) AS lifetime,sum(CASE WHEN credited_at>=:since THEN 1 ELSE 0 END) AS in_period FROM commercial GROUP BY user_id HAVING in_period>0)";
const generationDays="WITH activity AS (SELECT DISTINCT substr(id,1,instr(id,':')-1) AS uid,CAST((created_at+10800000)/86400000 AS INTEGER) AS day FROM generation_metrics WHERE delivered=1 AND created_at<=:until AND instr(id,':')>1), firsts AS (SELECT uid,min(day) AS first_day FROM activity GROUP BY uid) ";
export const REPEAT_GENERATION_SQL=generationDays+"SELECT count(*) AS active,coalesce(sum(CASE WHEN active_days>=2 THEN 1 ELSE 0 END),0) AS returning_users FROM (SELECT uid,count(*) AS active_days FROM activity WHERE day>=:firstday GROUP BY uid)";
export const D7_SQL=generationDays+"SELECT count(*) AS eligible,coalesce(sum(CASE WHEN EXISTS(SELECT 1 FROM activity a WHERE a.uid=f.uid AND a.day=f.first_day+7) THEN 1 ELSE 0 END),0) AS returned FROM firsts f WHERE f.first_day>=:firstday AND f.first_day+7<:today";
export const METRIC_START_SQL="SELECT min(created_at) AS first_at FROM generation_metrics WHERE delivered=1";
const ref=purchases+" , cohort AS (SELECT r.user_id,r.referrer_id,r.created_at,CASE WHEN EXISTS(SELECT 1 FROM commercial c WHERE c.user_id=r.user_id AND c.credited_at>=r.created_at) THEN 1 ELSE 0 END AS buyer FROM referral_users r WHERE r.created_at BETWEEN :since AND :until), bonuses AS (SELECT user_id,sum(delta) AS earned FROM wallet_events WHERE kind='referral_bonus' AND source='referral' AND created_at BETWEEN :since AND :until GROUP BY user_id) ";
export const REF_SUMMARY_SQL=ref+"SELECT count(*) AS registered,coalesce(sum(CASE WHEN referrer_id>0 THEN 1 ELSE 0 END),0) AS invited,coalesce(sum(CASE WHEN referrer_id>0 THEN buyer ELSE 0 END),0) AS buyers,(SELECT coalesce(sum(earned),0) FROM bonuses) AS bonuses FROM cohort";
export const REF_LEADERS_SQL=ref+"SELECT c.referrer_id,count(*) AS invited,sum(c.buyer) AS buyers,coalesce((SELECT b.earned FROM bonuses b WHERE b.user_id=c.referrer_id),0) AS bonuses FROM cohort c WHERE c.referrer_id>0 GROUP BY c.referrer_id ORDER BY buyers DESC,invited DESC,c.referrer_id LIMIT 20";
export const dayIndex=t=>Math.floor((t+10800000)/86400000);
export function reportWindow(days,now=Date.now()){
 const {since,until}=salesWindow(days,now);
 return {since,until,firstday:dayIndex(since),today:dayIndex(now)};
}
export function normalizeTrend(rows,days,now=Date.now()){
 const window=reportWindow(days,now),by=new Map();
 function item(key){if(!by.has(key))by.set(key,{date:key,stars:0,rubMinor:0,purchases:0,credits:0});return by.get(key);}
 if(days!==0)for(let d=window.firstday;d<=window.today;d++)item(new Date(d*86400000).toISOString().slice(0,10));
 for(const r of rows){
  const key=days===0?r.month:new Date(r.day*86400000).toISOString().slice(0,10);
  if(!/^\d{4}-\d{2}(?:-\d{2})?$/.test(key)||!['stars','rub'].includes(r.channel)||![r.amount,r.purchases,r.credits].every(x=>Number.isSafeInteger(x)&&x>=0))throw Error('TREND_INVALID');
  const x=item(key);x[r.channel==='stars'?'stars':'rubMinor']+=r.amount;x.purchases+=r.purchases;x.credits+=r.credits;
 }
 // Fill missing months only between first recorded month and today. No invented earlier history.
 if(days===0&&by.size){
  const first=[...by.keys()].sort()[0],end=new Date(now+10800000).toISOString().slice(0,7);
  let y=Number(first.slice(0,4)),m=Number(first.slice(5,7));
  for(let n=0;n<1200;n++){const key=String(y).padStart(4,'0')+'-'+String(m).padStart(2,'0');if(key>end)break;item(key);if(++m===13){m=1;y++;}}
 }
 return [...by.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
export function ratio(n,d){return d>0?Math.round(n/d*1000)/10:null;}
