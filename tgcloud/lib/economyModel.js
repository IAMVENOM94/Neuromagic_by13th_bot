import {dayKey} from './accountModel.js';
import {normalizePauseAudit} from './adminOpsModel.js';
// Telegram Serverless KV supports a maximum TTL of 30 days.
export const LEDGER_TTL=30*86400;
// Storage rejects null/undefined even in nested objects. Missing usage is
// represented by absent fields, not fabricated zero token counts.
export function storageSafe(value){
 if(Array.isArray(value))return value.map(storageSafe);
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([,v])=>v!==null&&v!==undefined).map(([k,v])=>[k,storageSafe(v)]));
 return value;
}
export const PACKAGES=Object.freeze([{id:'start',credits:5,stars:null,draftStars:120,draftRub:149},{id:'magic',credits:15,stars:null,draftStars:320,draftRub:399},{id:'premium',credits:30,stars:null,draftStars:560,draftRub:699},{id:'vip',credits:60,stars:null,draftStars:960,draftRub:1199}]);
const int=(x,min,max,fallback)=>Number.isSafeInteger(x)&&x>=min&&x<=max?x:fallback;
export function policy(raw={}){
 raw=raw||{};
 return {pauseAudit:normalizePauseAudit(raw),cap:int(raw.cap,0,100,25),paused:raw.paused===true,budgetCents:int(raw.budgetCents,0,1000000,0),reserveCents:int(raw.reserveCents,0,100000,0),creditMode:raw.creditMode===true||raw.paidLaunch===true||raw.starsEnabled===true||raw.publicAccess===true,paidLaunch:raw.paidLaunch===true||raw.starsEnabled===true||raw.publicAccess===true,starsEnabled:raw.starsEnabled===true,starsTestEnabled:raw.starsTestEnabled!==false,publicAccess:raw.publicAccess===true,publicLaunchVersion:raw.publicLaunchVersion===1?1:0,pilotIds:Array.isArray(raw.pilotIds)?[...new Set(raw.pilotIds.filter(id=>Number.isSafeInteger(id)&&id>0))].slice(0,100):[]};
}
// Paid production without an operator-configured budget or emergency stop
// needs no shared per-day ledger. The per-user job claim still prevents replay.
export function unmeteredAdmission(settings){
 const p=policy(settings);
 return p.creditMode&&!p.paused&&p.cap>0&&p.budgetCents===0;
}
export function normalizeLedger(raw,day){return {day,entries:raw?.day===day&&Array.isArray(raw.entries)?raw.entries.slice():[]};}
export function reserveGlobal(raw,settings,job,now=Date.now()){
 const day=dayKey(now),l=normalizeLedger(raw,day),p=policy(settings);
 if(l.entries.some(e=>e.job===job))return {ok:false,reason:'duplicate',ledger:l};
 if(p.paused)return {ok:false,reason:'paused',ledger:l};
 // The old count cap applies only in legacy free-test mode. A deliberate zero remains an emergency stop.
 if(p.cap===0||(!p.creditMode&&l.entries.length>=p.cap))return {ok:false,reason:'global_cap',ledger:l};
 const estimated=l.entries.reduce((n,e)=>n+(e.reserveCents||0),0);
 if(p.budgetCents>0&&(!p.reserveCents||estimated+p.reserveCents>p.budgetCents))return {ok:false,reason:'estimated_budget',ledger:l};
 l.entries.push({job,reserveCents:p.reserveCents,status:'reserved'});
 return {ok:true,ledger:l,day};
}
const token=x=>Number.isSafeInteger(x)&&x>=0?x:null;
export function extractUsage(data){
 const u=data?.usage,i=data?.tool_usage?.image_gen;
 return {
 base:u?{input:token(u.input_tokens),output:token(u.output_tokens),total:token(u.total_tokens),cached:token(u.input_tokens_details?.cached_tokens)}:null,
 image:i?{input:token(i.input_tokens),output:token(i.output_tokens),total:token(i.total_tokens),textInput:token(i.input_tokens_details?.text_tokens),imageInput:token(i.input_tokens_details?.image_tokens),cached:token(i.cached_tokens),cachedText:token(i.cached_tokens_details?.cached_text_tokens),cachedImage:token(i.cached_tokens_details?.cached_image_tokens),imageOutput:token(i.output_tokens_details?.image_tokens)}:null
 };
}
export function settleGlobal(raw,day,job,data){
 const l=normalizeLedger(raw,day),e=l.entries.find(e=>e.job===job);
 if(!e||e.status!=='reserved')return {ok:false,ledger:l};
 const status=['completed','failed','cancelled','incomplete'].includes(data?.status)?data.status:'unknown';
 l.entries=l.entries.map(x=>x.job===job?{...x,status,usage:extractUsage(data)}:x);
 return {ok:true,ledger:l};
}
export function summarize(raw,day){
 const l=normalizeLedger(raw,day),s={requests:l.entries.length,completed:0,unresolved:0,baseReported:0,imageReported:0,baseTokens:0,imageTokens:0,estimatedCents:0};
 for(const e of l.entries){
 s.estimatedCents+=e.reserveCents||0;
 if(e.status==='completed')s.completed++;
 if(e.status==='reserved'||e.status==='unknown')s.unresolved++;
 if(Number.isSafeInteger(e.usage?.base?.total)){s.baseReported++;s.baseTokens+=e.usage.base.total;}
 if(Number.isSafeInteger(e.usage?.image?.total)){s.imageReported++;s.imageTokens+=e.usage.image.total;}
 }
 return s;
}
