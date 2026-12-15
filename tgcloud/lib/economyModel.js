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


// Private runtime settings. Package IDs and credit counts are immutable so
// reconciliation of previously issued orders does not depend on new prices.
export const STUDIO_SETTINGS_KEY='private:studio-settings:v1';
export const STYLE_SETTING_IDS=Object.freeze(['magic','art1','winter','fairy','cinema','dark','mafia']);
export const DEFAULT_IMAGE_MODEL='gpt-image-2.6-sunburst';
export const IMAGE_MODEL_ID=/^gpt-image-[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;
const priceOk=(n,max)=>Number.isSafeInteger(n)&&n>=1&&n<=max;
export function defaultStudioSettings(){
 return {version:0,tariffVersion:0,updatedAt:0,updatedBy:0,model:'',tariffs:PACKAGES.map(p=>({id:p.id,stars:p.draftStars,rub:p.draftRub,starsEnabled:true,rubEnabled:true})),styleExtras:{}};
}
function validTariff(p){return p&&PACKAGES.some(x=>x.id===p.id)&&priceOk(p.stars,100000)&&priceOk(p.rub,100000)&&typeof p.starsEnabled==='boolean'&&typeof p.rubEnabled==='boolean';}
function validExtra(s){return typeof s==='string'&&s.length<=600&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s);}
export function normalizeStudioSettings(raw){
 if(raw==null)return defaultStudioSettings();
 if(!Number.isSafeInteger(raw.version)||raw.version<0||!Number.isSafeInteger(raw.tariffVersion)||raw.tariffVersion<0||raw.tariffVersion>raw.version||!Number.isSafeInteger(raw.updatedAt)||raw.updatedAt<0||!Number.isSafeInteger(raw.updatedBy)||raw.updatedBy<0||typeof raw.model!=='string'||(raw.model!==''&&!IMAGE_MODEL_ID.test(raw.model))||!Array.isArray(raw.tariffs)||raw.tariffs.length!==PACKAGES.length||!raw.tariffs.every(validTariff)||new Set(raw.tariffs.map(p=>p.id)).size!==PACKAGES.length||!raw.styleExtras||typeof raw.styleExtras!=='object'||Array.isArray(raw.styleExtras)||Object.entries(raw.styleExtras).some(([k,v])=>!STYLE_SETTING_IDS.includes(k)||!validExtra(v)))throw Error('SETTINGS_INVALID');
 return {version:raw.version,tariffVersion:raw.tariffVersion,updatedAt:raw.updatedAt,updatedBy:raw.updatedBy,model:raw.model,tariffs:PACKAGES.map(p=>{const t=raw.tariffs.find(t=>t.id===p.id);return {id:t.id,stars:t.stars,rub:t.rub,starsEnabled:t.starsEnabled,rubEnabled:t.rubEnabled};}),styleExtras:Object.fromEntries(Object.entries(raw.styleExtras))};
}
export function effectivePackages(settings,channel,enabledOnly=true){
 if(!['stars','rub'].includes(channel))throw Error('SETTINGS_INVALID');
 const s=normalizeStudioSettings(settings);
 return PACKAGES.map(p=>{const t=s.tariffs.find(x=>x.id===p.id);return {...p,stars:t.stars,draftStars:t.stars,draftRub:t.rub,enabled:channel==='stars'?t.starsEnabled:t.rubEnabled};}).filter(p=>!enabledOnly||p.enabled);
}
export function selectNewPackage(settings,selection,channel){
 const s=normalizeStudioSettings(settings),m=/^([a-z]+)(?::(\d{1,12}))?$/.exec(String(selection||''));
 if(!m||Number(m[2]??0)!==s.tariffVersion)return null;
 return effectivePackages(s,channel).find(p=>p.id===m[1])||null;
}
export function effectiveImageModel(settings,configured){return normalizeStudioSettings(settings).model||configured||DEFAULT_IMAGE_MODEL;}
export function patchStudioSettings(raw,input,admin,now=Date.now()){
 const s=normalizeStudioSettings(raw);
 if(input?.confirmed!==true||!Number.isSafeInteger(admin)||admin<=0||!Number.isSafeInteger(input?.expectedVersion)||input.expectedVersion!==s.version)throw Error('SETTINGS_STALE');
 if(input.section==='tariff'){
  const t=input.tariff;
  if(!validTariff(t))throw Error('SETTINGS_INVALID');
  s.tariffs=s.tariffs.map(p=>p.id===t.id?{id:t.id,stars:t.stars,rub:t.rub,starsEnabled:t.starsEnabled,rubEnabled:t.rubEnabled}:p);
  s.tariffVersion++;
 }else if(input.section==='model'){
  if(typeof input.model!=='string'||(input.model!==''&&!IMAGE_MODEL_ID.test(input.model)))throw Error('SETTINGS_INVALID');
  s.model=input.model;
 }else if(input.section==='style'){
  if(!STYLE_SETTING_IDS.includes(input.style)||!validExtra(input.extra))throw Error('SETTINGS_INVALID');
  if(input.extra.trim())s.styleExtras[input.style]=input.extra.trim();else delete s.styleExtras[input.style];
 }else throw Error('SETTINGS_INVALID');
 s.version++;s.updatedAt=now;s.updatedBy=admin;
 return normalizeStudioSettings(s);
}


// Backups contain only normalized, explicitly allowlisted studio settings.
// A snapshot is immutable and keyed by the original version.
export const SETTINGS_BACKUP_INSERT="INSERT INTO studio_settings_backups(version,payload,created_at,actor_id,kind) VALUES(:version,:payload,:now,:actor,:kind) ON CONFLICT(version) DO NOTHING";
export const SETTINGS_BACKUP_ONE="SELECT version,payload,created_at,actor_id,kind FROM studio_settings_backups WHERE version=:version";
export const SETTINGS_BACKUP_LIST="SELECT version,created_at,actor_id,kind FROM studio_settings_backups ORDER BY version DESC LIMIT 20 OFFSET :offset";
export const SETTINGS_BACKUP_COUNT="SELECT count(*) AS n FROM studio_settings_backups";
export const BACKUP_SCOPES=Object.freeze(['all','tariffs','model','styles','style']);
export function backupVersion(v){return Number.isSafeInteger(v)&&v>=0;}
export function snapshotParams(raw,actor,kind,now=Date.now()){
 if(!Number.isSafeInteger(actor)||actor<=0||!['manual','automatic'].includes(kind))throw Error('BACKUP_INVALID');
 const s=normalizeStudioSettings(raw);
 return {':version':s.version,':payload':JSON.stringify(s),':now':now,':actor':actor,':kind':kind};
}
export function readSettingsSnapshot(row){
 if(!row||!backupVersion(row.version)||typeof row.payload!=='string'||row.payload.length>30000)throw Error('BACKUP_INVALID');
 let s;try{const raw=JSON.parse(row.payload);if(!raw||typeof raw!=='object')throw Error('BACKUP_INVALID');s=normalizeStudioSettings(raw);}catch{throw Error('BACKUP_INVALID');}
 if(s.version!==row.version)throw Error('BACKUP_INVALID');
 return s;
}
export function restoreSettingsSnapshot(current,snapshot,input,actor,now=Date.now()){
 const s=normalizeStudioSettings(current),old=normalizeStudioSettings(snapshot);
 if(input?.confirmed!==true||input.expectedVersion!==s.version||!Number.isSafeInteger(actor)||actor<=0)throw Error('SETTINGS_STALE');
 if(!BACKUP_SCOPES.includes(input.scope)||input.backupVersion!==old.version||old.version>s.version||s.version>=Number.MAX_SAFE_INTEGER-1||s.tariffVersion>=999999999999)throw Error('BACKUP_INVALID');
 if(input.scope==='style'&&!STYLE_SETTING_IDS.includes(input.style))throw Error('BACKUP_INVALID');
 if(input.scope==='all'||input.scope==='tariffs'){s.tariffs=old.tariffs;s.tariffVersion++;}
 if(input.scope==='all'||input.scope==='model')s.model=old.model;
 if(input.scope==='all'||input.scope==='styles')s.styleExtras=old.styleExtras;
 if(input.scope==='style'){
  if(Object.hasOwn(old.styleExtras,input.style))s.styleExtras[input.style]=old.styleExtras[input.style];else delete s.styleExtras[input.style];
 }
 s.version++;s.updatedAt=now;s.updatedBy=actor;
 return normalizeStudioSettings(s);
}
export function snapshotDiff(current,snapshot){
 const a=normalizeStudioSettings(current),b=normalizeStudioSettings(snapshot);
 return {model:a.model!==b.model,tariffs:a.tariffs.filter(t=>JSON.stringify(t)!==JSON.stringify(b.tariffs.find(x=>x.id===t.id))).map(t=>t.id),styles:STYLE_SETTING_IDS.filter(k=>(a.styleExtras[k]||'')!==(b.styleExtras[k]||''))};
}
