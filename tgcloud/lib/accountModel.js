// Pure account bookkeeping. Credits are internal test allowances, not money.
export const HISTORY_LIMIT=20;
export const JOB_LIMIT=100;
export const newAccount=()=>({credits:null,started:0,completed:0,jobs:[],history:[]});
export function normalizeAccount(raw){
 const a=raw&&typeof raw==='object'?raw:newAccount();
 return {credits:Number.isSafeInteger(a.credits)&&a.credits>=0?a.credits:null,started:Number.isSafeInteger(a.started)&&a.started>=0?a.started:0,completed:Number.isSafeInteger(a.completed)&&a.completed>=0?a.completed:0,jobs:Array.isArray(a.jobs)?a.jobs.slice(0,JOB_LIMIT):[],history:Array.isArray(a.history)?a.history.slice(0,HISTORY_LIMIT):[]};
}
export function reserveAccount(raw,mid){
 const a=normalizeAccount(raw);mid=String(mid);
 if(a.jobs.some(j=>j.mid===mid))return {ok:false,reason:'duplicate',account:a};
 if(a.credits===0)return {ok:false,reason:'empty',account:a};
 if(a.credits!==null)a.credits--;
 a.started++;
 a.jobs=[{mid,status:'reserved',charged:a.credits!==null},...a.jobs].slice(0,JOB_LIMIT);
 return {ok:true,account:a};
}
export function completeAccount(raw,mid,work){
 const a=normalizeAccount(raw);mid=String(mid);
 const j=a.jobs.find(j=>j.mid===mid);
 if(j?.status==='done'||a.history.some(w=>w.mid===mid))return a;
 // Older in-flight jobs may not have reservations; count delivery but never debit retroactively.
 if(j)a.jobs=a.jobs.map(x=>x.mid===mid?{...x,status:'done'}:x);
 else a.jobs=[{mid,status:'done',charged:false},...a.jobs].slice(0,JOB_LIMIT);
 a.completed++;
 if(work?.fileId)a.history=[{mid,fileId:work.fileId,style:work.style,preset:work.preset||'',at:work.at},...a.history].slice(0,HISTORY_LIMIT);
 return a;
}
export function setCredits(raw,value){
 const a=normalizeAccount(raw);
 if(value!==null&&(!Number.isSafeInteger(value)||value<0||value>100000))throw Error('INVALID_CREDITS');
 a.credits=value;return a;
}
export function addCredits(raw,value){
 const a=normalizeAccount(raw);
 if(a.credits===null)throw Error('UNLIMITED_ACCOUNT');
 if(!Number.isSafeInteger(value)||value<=0||a.credits+value>100000)throw Error('INVALID_CREDITS');
 a.credits+=value;return a;
}
export function adminIds(cfg){
 const allowed=Array.isArray(cfg?.allowedIds)?cfg.allowedIds:[];
 const ids=Array.isArray(cfg?.adminIds)?cfg.adminIds:allowed.slice(0,1);
 return ids.filter(id=>allowed.includes(id));
}
export function parseCreditCommand(text){
 const m=/^\/(credits_set|credits_add)\s+(\d{1,16})\s+(\d{1,6}|unlimited)$/.exec(String(text||'').trim());
 if(!m)return null;
 const id=Number(m[2]),value=m[3]==='unlimited'?null:Number(m[3]);
 if(!Number.isSafeInteger(id)||id<=0||value!==null&&(!Number.isSafeInteger(value)||value>100000)||m[1]==='credits_add'&&(value===null||value<=0))return null;
 return {op:m[1],id,value};
}
