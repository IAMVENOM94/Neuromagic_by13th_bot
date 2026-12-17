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
export function reserveAccount(raw,mid,now=Date.now(),creditMode=false,admin=false,paidAvailable=0,price=1,exclusive=false){
 const a=normalizeAccount(raw);mid=String(mid);
 if(!Number.isSafeInteger(price)||price<1||price>5)return {ok:false,reason:'invalid_price',account:a};
 const q=quota(a,now);
 if(a.jobs.some(j=>j.mid===mid))return {ok:false,reason:'duplicate',account:a};
 const needsCredit=!admin&&(creditMode||exclusive);
 const free=needsCredit&&!exclusive?Math.min(price,a.testCredits):0;
 const wallet=needsCredit?price-free:0;
 if(wallet>0&&(!Number.isSafeInteger(paidAvailable)||paidAvailable<wallet))return {ok:false,reason:'no_credits',account:a};
 const debit=free>0,paid=wallet>0;
 a.testCredits-=free;
 if(!admin)a.daily={day:q.day,used:q.used+1};
 a.started++;
 a.jobs=[{mid,status:'reserved',day:q.day,credit:debit,paid:paid===true,admin:admin===true,...(price!==1||exclusive?{freeCost:free,paidCost:wallet}:{} )},...a.jobs].slice(0,JOB_LIMIT);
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
 a.testCredits+=generationCost(j).free;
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
 if(work?.fileId){
  // Link versions only by an exact file reference already owned by this account.
  // Never infer historical relationships from style, timestamps or a user input ID.
  const parent=work.kind!=='sticker_animation'&&typeof work.sourceFileId==='string'?a.history.find(w=>w.fileId===work.sourceFileId&&qualityMid(w.mid)&&w.mid!==mid):null;
  const root=parent?(qualityMid(parent.rootMid)?parent.rootMid:parent.mid):mid;
  const version=parent?1+Math.max(1,...a.history.filter(w=>w.mid===root||w.rootMid===root).map(w=>Number.isSafeInteger(w.version)&&w.version>0&&w.version<100000?w.version:1)):1;
  const entry={mid,fileId:work.fileId,style:work.style,preset:work.preset||'',at:work.at,rootMid:root,version,...(['sticker','logo','sticker_animation'].includes(work.kind)?{kind:work.kind}:{}),...(work.kind==='logo'&&typeof work.brand==='string'?{brand:work.brand.slice(0,80)}:{}),...(parent?{parentMid:parent.mid}:{}),...(work.kind==='sticker_animation'&&typeof work.animationFileId==='string'&&work.animationFileId.length>0&&work.animationFileId.length<=1024?{animationFileId:work.animationFileId}:{}),...(typeof work.sourceFileId==='string'&&work.sourceFileId.length>0&&work.sourceFileId.length<=1024&&work.sourceFileId!==work.fileId?{sourceFileId:work.sourceFileId}:{}),...(typeof work.previewFileId==='string'&&work.previewFileId.length>0&&work.previewFileId.length<=1024?{previewFileId:work.previewFileId}:{})};
  a.history=[entry,...a.history].slice(0,HISTORY_LIMIT);
 }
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


// Quality feedback: one rating and one support case per original job.
export const QUALITY_REASONS=Object.freeze({face:'Не похоже на меня',anatomy:'Анатомия и пропорции',makeup:'Макияж и образ',style:'Не соответствует запросу',technical:'Технический сбой',other:'Другое'});
export const qualityMid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,48}$/.test(x);
export function qualityRows(mid){
 if(!qualityMid(mid))return [];
 return [[1,2,3,4,5].map(n=>({text:String(n)+' ⭐',callback_data:'qr:'+n+':'+mid})),[{text:'⚠️ Пожаловаться на результат',callback_data:'qc:'+mid}]];
}
export function qualityOwnership(raw,mid,error,metric){
 const a=normalizeAccount(raw),job=a.jobs.find(j=>j.mid===mid),work=a.history.find(w=>w.mid===mid);
 const delivered=!!work||job?.status==='done'||metric?.delivered===1;
 return {known:delivered||!!error,delivered,style:typeof work?.style==='string'?work.style:typeof metric?.style==='string'?metric.style:'unknown',job};
}
export function generationCost(job){
 const free=job?.freeCost??(job?.credit===true?1:0),paid=job?.paidCost??(job?.paid===true?1:0);
 if(!Number.isSafeInteger(free)||!Number.isSafeInteger(paid)||free<0||paid<0||free+paid>5)throw Error('INVALID_JOB_COST');
 return {free,paid,total:free+paid};
}
export function compensationKind(job){
 if(!job||job.admin===true||!['submitted','done'].includes(job.status))return '';
 return job.paid===true?'paid':job.credit===true?'free':'';
}
export const QUALITY_RATE_SQL="INSERT INTO quality_cases(id,user_id,mid,style,rating,reason,comment,status,created_at,updated_at,admin_id,decision) VALUES(:id,:uid,:mid,:style,:rating,'','','none',:now,:now,0,'') ON CONFLICT(id) DO UPDATE SET rating=excluded.rating,updated_at=excluded.updated_at";
export const QUALITY_REPORT_SQL="INSERT INTO quality_cases(id,user_id,mid,style,rating,reason,comment,status,created_at,updated_at,admin_id,decision) VALUES(:id,:uid,:mid,:style,0,:reason,:comment,'open',:now,:now,0,'') ON CONFLICT(id) DO UPDATE SET reason=excluded.reason,comment=excluded.comment,status='open',updated_at=excluded.updated_at WHERE quality_cases.status='none'";
export const QUALITY_CASE_SQL="SELECT q.*,w.source AS compensation_source,w.delta AS compensation_amount,CASE WHEN w.id IS NOT NULL THEN 'compensated' ELSE q.status END AS effective_status FROM quality_cases q LEFT JOIN wallet_events w ON w.id='quality:comp:'||q.id WHERE q.id=:id";
export const QUALITY_LIST_SQL="SELECT q.*,w.source AS compensation_source,w.delta AS compensation_amount,CASE WHEN w.id IS NOT NULL THEN 'compensated' ELSE q.status END AS effective_status FROM quality_cases q LEFT JOIN wallet_events w ON w.id='quality:comp:'||q.id WHERE ((:filter='open' AND q.status='open' AND w.id IS NULL) OR (:filter='closed' AND (q.status='closed' OR w.id IS NOT NULL)) OR (:filter='all' AND q.status<>'none')) ORDER BY q.created_at DESC LIMIT 20 OFFSET :offset";
export const QUALITY_COUNT_SQL="SELECT count(*) AS n FROM quality_cases q LEFT JOIN wallet_events w ON w.id='quality:comp:'||q.id WHERE ((:filter='open' AND q.status='open' AND w.id IS NULL) OR (:filter='closed' AND (q.status='closed' OR w.id IS NOT NULL)) OR (:filter='all' AND q.status<>'none'))";
export const QUALITY_STATS_SQL="SELECT count(*) AS ratings,avg(rating) AS average,sum(CASE WHEN rating<=2 THEN 1 ELSE 0 END) AS low FROM quality_cases WHERE rating BETWEEN 1 AND 5";
export const QUALITY_STYLE_SQL="SELECT style,count(*) AS ratings,avg(rating) AS average FROM quality_cases WHERE rating BETWEEN 1 AND 5 GROUP BY style ORDER BY ratings DESC";
export const QUALITY_COMP_SQL="INSERT INTO wallet_events(id,user_id,kind,delta,source,reference,created_at) SELECT 'quality:comp:'||q.id,q.user_id,'quality_compensation',1,'support',q.id,:now FROM quality_cases q WHERE q.id=:id AND q.status='open' AND (:kind='free' OR (:kind='paid' AND EXISTS(SELECT 1 FROM wallet_events d WHERE d.id='debit:'||q.id AND d.user_id=q.user_id AND d.kind='generation' AND d.delta=-1) AND NOT EXISTS(SELECT 1 FROM wallet_events r WHERE r.id='restore:'||q.id))) ON CONFLICT(id) DO NOTHING";
export const QUALITY_CLOSE_SQL="UPDATE quality_cases SET status='closed',admin_id=:admin,decision=:decision,updated_at=:now WHERE id=:id AND status='open' AND NOT EXISTS(SELECT 1 FROM wallet_events w WHERE w.id='quality:comp:'||quality_cases.id)";
export const QUALITY_MARK_COMP_SQL="UPDATE quality_cases SET status='closed',admin_id=:admin,decision='compensated',updated_at=:now WHERE id=:id AND status='open' AND EXISTS(SELECT 1 FROM wallet_events w WHERE w.id='quality:comp:'||quality_cases.id)";

// Reserve the complete batch in memory before persisting a single account update.
export function reserveBatchAccount(raw,mids,now=Date.now(),creditMode=false,admin=false,paidAvailable=0,price=1,exclusive=false){
 const initial=normalizeAccount(raw);
 if(!Array.isArray(mids)||mids.length<2||mids.length>5||new Set(mids).size!==mids.length||!mids.every(qualityMid))return {ok:false,reason:'invalid_batch',account:initial};
 let a=initial,paid=paidAvailable;
 for(const mid of mids){
  const next=reserveAccount(a,mid,now,creditMode,admin,paid,price,exclusive);
  if(!next.ok)return {ok:false,reason:next.reason,account:initial};
  a=next.account;
  paid-=generationCost(a.jobs.find(j=>j.mid===mid)).paid;
 }
 return {ok:true,account:a};
}

// Price-aware support refund; one event per job, same ID as legacy refunds.
export const QUALITY_PRICED_COMP_SQL=QUALITY_COMP_SQL
 .replace("'quality_compensation',1,","'quality_compensation',:cost,")
 .replace("(:kind='free' OR (:kind='paid' AND EXISTS","(:cost BETWEEN 1 AND 5 AND :paid BETWEEN 0 AND :cost AND ((:kind='free' AND :paid=0) OR (:kind='paid' AND :paid>0 AND EXISTS")
 .replace("d.delta=-1","d.delta=-:paid")
 .replace("AND NOT EXISTS(SELECT 1 FROM wallet_events r WHERE r.id='restore:'||q.id)))",")) AND NOT EXISTS(SELECT 1 FROM wallet_events r WHERE r.id='restore:'||q.id))");
