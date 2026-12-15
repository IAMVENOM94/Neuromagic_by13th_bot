// Daily counters are statistics only; credits determine customer access. Moscow time is UTC+03:00 year-round.
export const HISTORY_LIMIT=20;
export const JOB_LIMIT=100;
// Deprecated compatibility constant: there is no per-user daily generation cap.
export const DAILY_LIMIT=null;
export const WELCOME_CREDITS=5;
const DAY=86400000, OFFSET=10800000;
export function dayKey(now=Date.now()){return new Date(now+OFFSET).toISOString().slice(0,10);}
export function nextReset(now=Date.now()){return (Math.floor((now+OFFSET)/DAY)+1)*DAY-OFFSET;}
export const newAccount=()=>({started:0,completed:0,jobs:[],history:[],daily:{day:'',used:0},testCredits:0,gifts:[],welcomeGranted:false});
export function normalizeAccount(raw){
 const a=raw&&typeof raw==='object'?raw:newAccount();
 const d=a.daily;
 return {welcomeGranted:a.welcomeGranted===true,gifts:Array.isArray(a.gifts)?a.gifts.slice(0,200):[],webGiftRequests:Array.isArray(a.webGiftRequests)?a.webGiftRequests.slice(0,200):[],testCredits:Number.isSafeInteger(a.testCredits)&&a.testCredits>=0?a.testCredits:0,started:Number.isSafeInteger(a.started)&&a.started>=0?a.started:0,completed:Number.isSafeInteger(a.completed)&&a.completed>=0?a.completed:0,jobs:Array.isArray(a.jobs)?a.jobs.slice(0,JOB_LIMIT):[],history:Array.isArray(a.history)?a.history.slice(0,HISTORY_LIMIT):[],daily:{day:typeof d?.day==='string'?d.day:'',used:Number.isSafeInteger(d?.used)&&d.used>=0?d.used:0}};
}
export function quota(raw,now=Date.now()){
 const a=normalizeAccount(raw),day=dayKey(now);
 const used=a.daily.day===day?a.daily.used:0;
 return {day,used,remaining:null,limit:null,resetAt:nextReset(now)};
}
export function reserveAccount(raw,mid,now=Date.now(),creditMode=false,admin=false,paidAvailable=0){
 const a=normalizeAccount(raw);mid=String(mid);
 const q=quota(a,now);
 if(a.jobs.some(j=>j.mid===mid))return {ok:false,reason:'duplicate',account:a};
 const needsCredit=!admin&&creditMode;
 const debit=needsCredit&&a.testCredits>0;
 const paid=needsCredit&&!debit&&Number.isSafeInteger(paidAvailable)&&paidAvailable>0;
 if(needsCredit&&!debit&&!paid)return {ok:false,reason:'no_credits',account:a};
 if(debit)a.testCredits--;
 if(!admin)a.daily={day:q.day,used:q.used+1};
 a.started++;
 a.jobs=[{mid,status:'reserved',day:q.day,credit:debit,paid:paid===true,admin:admin===true},...a.jobs].slice(0,JOB_LIMIT);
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
// never change a new day's statistics. A duplicate release is a no-op.
export function releaseAccount(raw,mid){
 const a=normalizeAccount(raw);mid=String(mid);
 const j=a.jobs.find(x=>x.mid===mid);
 if(j?.status!=='reserved')return {ok:false,account:a};
 if(!j.admin&&j.day&&j.day===a.daily.day)a.daily.used=Math.max(0,a.daily.used-1);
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

export function parseGift(text){
 const m=/^\/(?:gift|credits_add)\s+(\d{1,16})\s+(\d{1,4})$/.exec(String(text||'').trim());
 if(!m)return null;
 const id=Number(m[1]),count=Number(m[2]);
 if(!Number.isSafeInteger(id)||id<=0||!Number.isSafeInteger(count)||count<1||count>1000)return null;
 return {id,count};
}
export function grantGift(raw,count,admin,requestId,now=Date.now()){
 const a=normalizeAccount(raw);
 if(!Number.isSafeInteger(admin)||admin<=0||typeof requestId!=='string'||!requestId.length||requestId.length>100)throw Error('INVALID_GIFT');
 if(a.gifts.some(g=>g.requestId===requestId))return {ok:false,account:a};
 if(!Number.isSafeInteger(count)||count<1||count>1000)throw Error('INVALID_GIFT');
 const next=grantTestCredits(a,count);
 next.gifts=[{requestId,admin,count,at:now},...next.gifts].slice(0,200);
 return {ok:true,account:next};
}

// The permanent marker and the gift are saved together under the account lock.
// Spending, restoring, clearing history and gift grants must preserve it.
export function grantWelcome(raw){
 const a=normalizeAccount(raw);
 if(a.welcomeGranted)return {ok:false,account:a};
 return {ok:true,account:{...a,welcomeGranted:true,testCredits:a.testCredits+WELCOME_CREDITS}};
}
