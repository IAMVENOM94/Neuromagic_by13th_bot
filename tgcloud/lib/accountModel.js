// Daily free generation allowance. Moscow time is UTC+03:00 year-round.
export const HISTORY_LIMIT=20;
export const JOB_LIMIT=100;
export const DAILY_LIMIT=5;
const DAY=86400000, OFFSET=10800000;
export function dayKey(now=Date.now()){return new Date(now+OFFSET).toISOString().slice(0,10);}
export function nextReset(now=Date.now()){return (Math.floor((now+OFFSET)/DAY)+1)*DAY-OFFSET;}
export const newAccount=()=>({started:0,completed:0,jobs:[],history:[],daily:{day:'',used:0},testCredits:0});
export function normalizeAccount(raw){
 const a=raw&&typeof raw==='object'?raw:newAccount();
 const d=a.daily;
 return {testCredits:Number.isSafeInteger(a.testCredits)&&a.testCredits>=0?a.testCredits:0,started:Number.isSafeInteger(a.started)&&a.started>=0?a.started:0,completed:Number.isSafeInteger(a.completed)&&a.completed>=0?a.completed:0,jobs:Array.isArray(a.jobs)?a.jobs.slice(0,JOB_LIMIT):[],history:Array.isArray(a.history)?a.history.slice(0,HISTORY_LIMIT):[],daily:{day:typeof d?.day==='string'?d.day:'',used:Number.isSafeInteger(d?.used)&&d.used>=0?Math.min(d.used,DAILY_LIMIT):0}};
}
export function quota(raw,now=Date.now()){
 const a=normalizeAccount(raw),day=dayKey(now);
 const used=a.daily.day===day?a.daily.used:0;
 return {day,used,remaining:DAILY_LIMIT-used,limit:DAILY_LIMIT,resetAt:nextReset(now)};
}
export function reserveAccount(raw,mid,now=Date.now(),creditMode=false){
 const a=normalizeAccount(raw);mid=String(mid);
 const q=quota(a,now);
 if(a.jobs.some(j=>j.mid===mid))return {ok:false,reason:'duplicate',account:a};
 if(q.remaining===0)return {ok:false,reason:'daily_limit',account:a};
 if(creditMode&&a.testCredits<1)return {ok:false,reason:'no_credits',account:a};
 if(creditMode)a.testCredits--;
 a.daily={day:q.day,used:q.used+1};
 a.started++;
 a.jobs=[{mid,status:'reserved',day:q.day,credit:creditMode},...a.jobs].slice(0,JOB_LIMIT);
 return {ok:true,account:a};
}
export function claimAccount(raw,mid){
 const a=normalizeAccount(raw);mid=String(mid);
 const j=a.jobs.find(x=>x.mid===mid);
 if(j?.status!=='reserved')return {ok:false,account:a};
 a.jobs=a.jobs.map(x=>x.mid===mid?{...x,status:'submitted'}:x);
 return {ok:true,account:a};
}
// Only the still-reserved (not submitted) job can be released. Old-day releases
// never change a new day's allowance. A duplicate release is a no-op.
export function releaseAccount(raw,mid){
 const a=normalizeAccount(raw);mid=String(mid);
 const j=a.jobs.find(x=>x.mid===mid);
 if(j?.status!=='reserved')return {ok:false,account:a};
 if(j.day&&j.day===a.daily.day)a.daily.used=Math.max(0,a.daily.used-1);
 if(j.credit)a.testCredits++;
 a.jobs=a.jobs.map(x=>x.mid===mid?{...x,status:'preflight_failed'}:x);
 return {ok:true,account:a};
}
export function completeAccount(raw,mid,work){
 const a=normalizeAccount(raw);mid=String(mid);
 const j=a.jobs.find(j=>j.mid===mid);
 if(j?.status==='done'||a.history.some(w=>w.mid===mid))return a;
 // Previously started jobs can still be delivered without retroactive quota debit.
 if(j)a.jobs=a.jobs.map(x=>x.mid===mid?{...x,status:'done'}:x);
 else a.jobs=[{mid,status:'done'},...a.jobs].slice(0,JOB_LIMIT);
 a.completed++;
 if(work?.fileId)a.history=[{mid,fileId:work.fileId,style:work.style,preset:work.preset||'',at:work.at},...a.history].slice(0,HISTORY_LIMIT);
 return a;
}
export function adminIds(cfg){
 const allowed=Array.isArray(cfg?.allowedIds)?cfg.allowedIds:[];
 const ids=Array.isArray(cfg?.adminIds)?cfg.adminIds:allowed.slice(0,1);
 return ids.filter(id=>allowed.includes(id));
}

export function grantTestCredits(raw,n){const a=normalizeAccount(raw);if(!Number.isSafeInteger(n)||n<1||a.testCredits+n>100000)throw Error('INVALID_CREDITS');a.testCredits+=n;return a;}
