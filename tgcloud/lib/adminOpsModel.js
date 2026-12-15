// Read-only sales are matched to the actual credited wallet event. Monetary
// units remain separate. Use Moscow calendar dates and wallet credit timestamp.
export const PERIODS=Object.freeze([1,7,30,0]);
export const ERROR_TTL_MS=30*86400000;
export function salesWindow(days,now=Date.now()){
 if(!PERIODS.includes(days))throw Error('INVALID_PERIOD');
 const day=Math.floor((now+10800000)/86400000)*86400000-10800000;
 return {since:days===0?0:day-(days-1)*86400000,until:now};
}
const stars="SELECT 'stars' AS channel,o.package_id,o.user_id,o.stars AS amount,o.credits,w.created_at AS credited_at FROM payment_orders o JOIN payment_receipts r ON r.order_id=o.id JOIN wallet_events w ON w.id='purchase:stars:'||o.id AND w.reference=r.charge_id AND w.user_id=o.user_id AND w.delta=o.credits AND w.kind='purchase' AND w.source='stars' WHERE o.status='paid' AND r.status='verified' AND r.user_id=o.user_id AND r.currency='XTR' AND r.stars=o.stars AND r.credits=o.credits";
const rub="SELECT 'rub' AS channel,o.package_id,o.user_id,o.amount_minor AS amount,o.credits,w.created_at AS credited_at FROM external_orders o JOIN external_receipts r ON r.order_id=o.id JOIN wallet_events w ON w.id='purchase:rub:'||o.id AND w.reference=r.provider_payment_id AND w.user_id=o.user_id AND w.delta=o.credits AND w.kind='purchase' AND w.source='rub' WHERE o.status='paid' AND r.status='verified' AND r.amount_minor=o.amount_minor AND o.currency='RUB' AND r.currency=o.currency AND r.provider=o.provider";
export const VERIFIED_PURCHASES=stars+' UNION ALL '+rub;
const paid='('+VERIFIED_PURCHASES+') AS paid';
export const SALES_GROUP_SQL="SELECT channel,package_id,count(*) AS purchases,coalesce(sum(amount),0) AS amount,coalesce(sum(credits),0) AS credits FROM "+paid+" WHERE credited_at BETWEEN :since AND :until GROUP BY channel,package_id ORDER BY channel,package_id";
export const SALES_RECENT_SQL="SELECT channel,package_id,user_id,amount,credits,credited_at FROM "+paid+" WHERE credited_at BETWEEN :since AND :until ORDER BY credited_at DESC,user_id DESC LIMIT 20";
export const ERROR_INSERT_SQL="INSERT INTO generation_errors(id,user_id,mid,code,created_at) VALUES(:id,:uid,:mid,:code,:now) ON CONFLICT(id) DO NOTHING";
export const ERROR_PRUNE_SQL="DELETE FROM generation_errors WHERE created_at<:since";
export const ERROR_RECENT_SQL="SELECT user_id,mid,code,created_at FROM generation_errors WHERE created_at>=:since ORDER BY created_at DESC LIMIT 30";
export const ERROR_COUNT_SQL="SELECT count(*) AS n FROM generation_errors WHERE created_at>=:since";
export function errorEntry(uid,mid,code,now=Date.now()){
 if(!Number.isSafeInteger(uid)||uid<=0||!Number.isSafeInteger(now)||now<0||typeof mid!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(mid))return null;
 return {':id':uid+':'+mid,':uid':uid,':mid':mid,':code':typeof code==='string'&&/^[A-Z0-9_]{1,120}$/.test(code)?code:'UNKNOWN',':now':now};
}
export function normalizePauseAudit(raw){
 const a=raw?.pauseAudit;
 if(!a||!Number.isSafeInteger(a.version)||a.version<1||!Number.isSafeInteger(a.at)||a.at<0||!Number.isSafeInteger(a.admin)||a.admin<0||!['bot','miniapp','maintenance'].includes(a.source))return {version:0};
 return {version:a.version,at:a.at,admin:a.admin,source:a.source};
}
export function pauseView(p){return {paused:p.paused===true,cap:p.cap, budgetCents:p.budgetCents,audit:normalizePauseAudit(p)};}
export function changePause(p,desired,{admin=0,source='maintenance',now=Date.now(),expectedVersion,expectedPaused}={}){
 if(typeof desired!=='boolean'||!Number.isSafeInteger(admin)||admin<0||!['bot','miniapp','maintenance'].includes(source)||!Number.isSafeInteger(now))throw Error('PAUSE_INVALID');
 const audit=normalizePauseAudit(p);
 if(source==='miniapp'&&(!Number.isSafeInteger(expectedVersion)||typeof expectedPaused!=='boolean'||admin<=0))throw Error('PAUSE_INVALID');
 // An exact already-applied action is harmless, but stale opposing actions
 // must not overwrite a newer operator decision.
 if(expectedVersion!==undefined&&(expectedVersion!==audit.version||expectedPaused!==p.paused))throw Error('PAUSE_STALE');
 if(p.paused===desired)return p;
 return {...p,paused:desired,pauseAudit:{version:audit.version+1,at:now,admin,source}};
}
export function summarizeSales(rows){
 const out={stars:{purchases:0,amount:0,credits:0},rub:{purchases:0,amount:0,credits:0},testStars:{purchases:0,amount:0,credits:0},testRub:{purchases:0,amount:0,credits:0}};
 const packages=[];
 for(const r of rows){
  if(!['stars','rub'].includes(r.channel)||typeof r.package_id!=='string'||![r.purchases,r.amount,r.credits].every(x=>Number.isSafeInteger(x)&&x>=0))throw Error('SALES_DATA_INVALID');
  const test=/test|trial/i.test(r.package_id),key=test?(r.channel==='stars'?'testStars':'testRub'):r.channel;
  for(const k of ['purchases','amount','credits'])out[key][k]+=r[k];
  packages.push({channel:r.channel,package:r.package_id,purchases:r.purchases,amount:r.amount,credits:r.credits,test});
 }
 return {...out,packages};
}
