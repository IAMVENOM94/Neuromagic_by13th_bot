import {editorScope} from './photoFlow.js';
import {db,kv,EndpointError,cache,api,fetch,tasks,FormData,InputFile} from 'sdk';
import {requireStaff} from './nativeAdminData.js';
import {salesWindow} from './adminOpsModel.js';
import {metricEntry,METRIC_INSERT_SQL,METRIC_DELIVER_SQL,METRIC_GROUP_SQL,METRIC_VARIANT_INSERT,metricVariant} from './generationMetricsModel.js';
export async function recordMetric(id,mid,style,data,preset,mode){
 const entry=metricEntry(id,String(mid),style,data);
 if(entry){
  try{await db.run(METRIC_INSERT_SQL,entry);}catch{}
  if(preset!==undefined)try{await db.run(METRIC_VARIANT_INSERT,{':id':entry[':id'],':preset':metricVariant(preset)});}catch{}
  const service=['logo','sticker','editor','retouch','shoot'].includes(mode)?mode:'photo';
  try{await db.run('INSERT INTO generation_services(id,mode) VALUES(:id,:mode) ON CONFLICT(id) DO NOTHING',{':id':entry[':id'],':mode':service});}catch{}
 }
}
export async function markMetricDelivered(id,mid){try{await db.run(METRIC_DELIVER_SQL,{':id':id+':'+mid});}catch{}}
export async function readMetrics(input,ctx){
 await requireStaff(ctx,'finance');
 let window;try{window=salesWindow(input?.days??7);}catch{throw new EndpointError('Некорректный период.',{code:'INVALID_PERIOD'});}
 return {rows:await db.all(METRIC_GROUP_SQL,{':since':window.since,':until':window.until})};
}

// Quality review shares the existing module to stay within the Serverless module limit.
import {adminIds,dayKey} from './accountModel.js';
import {economyPolicy,reserveBudget,settleBudget} from './economy.js';
import {activeJob} from './resetModel.js';
import {styles,getPreset,normalizeDetails,normalizeIntensity,isRefinement,withStyleSnapshot} from './styles.js';
import {prepareBackground,submitBackground,BASE_RESPONSE_MODEL} from './backgroundTransport.js';
import {downloadSource} from './downloadSource.js';
import {uploadVisionFile,deleteVisionFile,terminalResponse} from './visionFile.js';
import {decodeBase64} from './base64.js';
import {imageResult} from './generationDiagnostics.js';
import {REVIEW_WAIT_MS,REVIEW_MAX_MS,REVIEW_SETTINGS_GET,REVIEW_SETTINGS_SAVE,REVIEW_GET,REVIEW_RESERVE,REVIEW_START,REVIEW_SUBMITTED,REVIEW_FINISH,REVIEW_DAY,REVIEW_RECENT,reviewSettings,reviewEnabled,reviewSettingsUpdate,validReviewJob,reviewCaption,decodeReviewFlags,makeReviewPayload,reviewOutcome} from './generationMetricsModel.js';

const key=(id,mid)=>id+':'+mid;
const responseKey=(id,mid)=>'quality:response:'+key(id,mid);
const validResponse=id=>typeof id==='string'&&/^resp_[A-Za-z0-9_-]{1,200}$/.test(id);
const pending=row=>['queued','running','submitted'].includes(row?.status);
const getReview=(id,mid)=>db.get(REVIEW_GET,{':id':key(id,mid)});
const getSettings=async()=>reviewSettings(await db.get(REVIEW_SETTINGS_GET));
const finishRow=(id,mid,outcome)=>db.run(REVIEW_FINISH,{':id':key(id,mid),':status':outcome.status,':flags':outcome.flags||'',':tokens':outcome.tokens??-1,':now':Date.now()});
async function policyAllows(id){
 const [cfg,settings,p]=await Promise.all([kv.get('private:config',{consistent:true}),getSettings(),economyPolicy()]);
 return {cfg,settings,allowed:!!cfg?.openaiKey&&reviewEnabled(settings,adminIds(cfg).includes(id),p.paused)};
}

// Only the generated PNG is authoritative. Never block its delivery because
// of a review failure, daily cap, or a failed auxiliary task submission.
export async function qualityReviewGate(id,mid,recipe){
 mid=String(mid);
 if(!validReviewJob(id,mid)||!recipe?.fileId)return {wait:false,caption:''};
 try{
  if(!Object.hasOwn(withStyleSnapshot(styles,recipe.style,recipe.styleSpec),recipe.style))return {wait:false,caption:''};
  let row=await getReview(id,mid);
  if(!row){
   const rec=await kv.get('response:'+key(id,mid),{consistent:true});
   if(!validResponse(rec?.responseId)||!Number.isFinite(rec.started)||Date.now()-rec.started>=450000)return {wait:false,caption:''};
   const p=await policyAllows(id);
   if(!p.allowed||!await activeJob({cache,kv},id,mid))return {wait:false,caption:''};
   const now=Date.now();
   const claim=await db.run(REVIEW_RESERVE,{':id':key(id,mid),':day':dayKey(now),':now':now,':limit':p.settings.limit});
   if(claim.rowsAffected===1){
    try{await tasks.enqueue('pollGeneration',{id,mid,quality:true});}
    catch{await finishRow(id,mid,{status:'failed'});}
   }
   row=await getReview(id,mid);
  }
  if(!row)return {wait:false,caption:''};
  if(!pending(row))return {wait:false,caption:reviewCaption(row)};
  if(Date.now()-row.created_at>=REVIEW_WAIT_MS){
   // A submitted review may finish separately for admin analytics. Do not
   // delay the user's original result or issue another paid request.
   if(row.status==='queued')await finishRow(id,mid,{status:'timeout'});
   return {wait:false,caption:reviewCaption({status:'timeout'})};
  }
  const delay=Math.min(15,Math.max(1,Math.ceil((REVIEW_WAIT_MS-(Date.now()-row.created_at))/1000)));
  try{await tasks.enqueue('pollGeneration',{id,mid},{delay});}
  catch{return {wait:false,caption:reviewCaption({status:'failed'})};}
  return {wait:true,caption:''};
 }catch{return {wait:false,caption:''};}
}

export async function autoReviewAdminView(){
 const [settings,stats,rows]=await Promise.all([getSettings(),db.get(REVIEW_DAY,{':day':dayKey()}),db.all(REVIEW_RECENT)]);
 const now=Date.now();
 return {settings,model:BASE_RESPONSE_MODEL,stats,rows:rows.map(r=>({id:r.id,status:pending(r)&&now-r.created_at>=REVIEW_MAX_MS?'timeout':r.status,created_at:r.created_at,flags:decodeReviewFlags(r.flags),base_tokens:r.base_tokens}))};
}
export async function saveAutoReviewSettings(input){
 const current=await getSettings(),next=reviewSettingsUpdate(current,input);
 const result=await db.run(REVIEW_SETTINGS_SAVE,{':mode':next.mode,':limit':next.limit,':next':next.version,':expected':current.version});
 if(result.rowsAffected!==1)throw Error('REVIEW_SETTINGS_STALE');
 return autoReviewAdminView();
}
function reviewBrief(recipe,definitions=styles){
 const details=normalizeDetails(recipe.details).join('\n');
 if(recipe.mode==='sticker')return 'Evaluate the standalone square illustrated sticker, recognizable identity, exact caption and clean isolated outline. Settings: '+JSON.stringify(recipe.sticker)+'\n'+details;
 if(recipe.mode==='editor')return 'Selected photo editing tool: '+editorScope(recipe)+'\nOriginal user clarifications:\n'+details;
 if(isRefinement({...recipe,refinement:recipe.refinement===true}))return 'Edit the existing source canvas. User request:\n'+details;
 return 'Selected style: '+(definitions[recipe.style]?.name||recipe.style)+'\nBase artistic direction: '+(definitions[recipe.style]?.prompt||'')+'\nSelected concept: '+(getPreset(recipe.style,recipe.preset,definitions)?.[2]||'user or automatic concept')+'\nIntensity: '+normalizeIntensity(recipe.intensity)+'\nOriginal user clarifications:\n'+details;
}
async function cleanup(cfg,rec){
 for(const f of rec.files||[])await deleteVisionFile(fetch,cfg.openaiKey,f);
 if(validResponse(rec.responseId))try{await fetch('https://api.openai.com/v1/responses/'+encodeURIComponent(rec.responseId),{method:'DELETE',headers:{Authorization:'Bearer '+cfg.openaiKey}});}catch{}
}
async function finishResponse(id,mid,data,cfg,rec){
 try{if(rec.budgetDay)await settleBudget(id,'qa-'+mid,rec.budgetDay,data);}catch{}
 try{await finishRow(id,mid,reviewOutcome(data));}finally{
  await cleanup(cfg,rec);
  try{await kv.delete(responseKey(id,mid));}catch{}
 }
}
async function queuePoll(id,mid){await tasks.enqueue('pollGeneration',{id,mid,quality:true,qualityPoll:true},{delay:15});}
async function pollReview(id,mid,row){
 if(row.status!=='submitted')return;
 if(Date.now()-row.created_at>=REVIEW_MAX_MS){await finishRow(id,mid,{status:'timeout'});return;}
 const lock='quality:poll:'+key(id,mid),token=String(Date.now())+':'+Math.random();
 if(!await cache.add(lock,token,{ttl:120}))return;
 try{
  const [rec,cfg]=await Promise.all([kv.get(responseKey(id,mid),{consistent:true}),kv.get('private:config')]);
  if(!validResponse(rec?.responseId)||!cfg?.openaiKey){await finishRow(id,mid,{status:'failed'});return;}
  try{
   const r=await fetch('https://api.openai.com/v1/responses/'+encodeURIComponent(rec.responseId),{headers:{Authorization:'Bearer '+cfg.openaiKey}});
   if(r.status===429||r.status>=500){await queuePoll(id,mid);return;}
   if(!r.ok){await finishRow(id,mid,{status:'failed'});return;}
   const data=await r.json();
   if(terminalResponse(data)){await finishResponse(id,mid,data,cfg,rec);return;}
   if(['queued','in_progress'].includes(data?.status)){await queuePoll(id,mid);return;}
   await finishRow(id,mid,{status:'failed'});
  }catch{
   // Only retry a GET, not a POST. No duplicate paid requests.
   try{await queuePoll(id,mid);}catch{await finishRow(id,mid,{status:'failed'});}
  }
 }finally{try{if(String(await cache.get(lock))===token)await cache.delete(lock);}catch{}}
}
export async function runQualityReview({id,mid,poll=false}={}){
 mid=String(mid||'');
 if(!validReviewJob(id,mid))return;
 const row=await getReview(id,mid);
 if(!row)return;
 if(poll)return pollReview(id,mid,row);
 if(row.status!=='queued')return;
 if(Date.now()-row.created_at>=REVIEW_WAIT_MS||!await activeJob({cache,kv},id,mid)){await finishRow(id,mid,{status:'timeout'});return;}
 const started=await db.run(REVIEW_START,{':id':key(id,mid),':now':Date.now()});
 if(started.rowsAffected!==1)return;
 let files=[],cfg,postAttempted=false,budgetDay='';
 try{
  const allowed=await policyAllows(id);cfg=allowed.cfg;
  if(!allowed.allowed)throw Error('REVIEW_DISABLED');
  const rec=await kv.get('response:'+key(id,mid),{consistent:true}),recipe=rec?.recipe;
  if(!validResponse(rec?.responseId)||!recipe?.fileId)throw Error('REVIEW_SOURCE_MISSING');
  const definitions=withStyleSnapshot(styles,recipe.style,recipe.styleSpec);
  if(!Object.hasOwn(definitions,recipe.style))throw Error('REVIEW_SOURCE_MISSING');
  const original=await downloadSource(api,recipe.fileId);
  const gen=await fetch('https://api.openai.com/v1/responses/'+encodeURIComponent(rec.responseId),{headers:{Authorization:'Bearer '+cfg.openaiKey}});
  if(!gen.ok)throw Error('REVIEW_RESULT_MISSING');
  const data=await gen.json(),image=imageResult(data);
  if(data.status!=='completed'||!image||image.result.length>14*1024*1024)throw Error('REVIEW_RESULT_MISSING');
  const result=decodeBase64(image.result);
  if(result.length<8||result.length>10*1024*1024||result[0]!==137||result[1]!==80||result[2]!==78||result[3]!==71)throw Error('REVIEW_RESULT_INVALID');
  if(Date.now()-row.created_at>=REVIEW_WAIT_MS||!await activeJob({cache,kv},id,mid))throw Error('REVIEW_EXPIRED');
  files.push(await uploadVisionFile({fetch,FormData,InputFile},cfg.openaiKey,original,recipe.mime));
  if(Date.now()-row.created_at>=REVIEW_WAIT_MS||!await activeJob({cache,kv},id,mid))throw Error('REVIEW_EXPIRED');
  files.push(await uploadVisionFile({fetch,FormData,InputFile},cfg.openaiKey,result,'image/png'));
  // Respect both the separate review count and the existing global API budget.
  if(Date.now()-row.created_at>=REVIEW_WAIT_MS||!await activeJob({cache,kv},id,mid)||!(await policyAllows(id)).allowed)throw Error('REVIEW_EXPIRED');
  const payload=makeReviewPayload({sourceId:files[0],resultId:files[1],brief:reviewBrief({...recipe,messageId:mid},definitions)});
  const prepared=prepareBackground(payload);
  const budget=await reserveBudget(id,'qa-'+mid);
  if(!budget.ok)throw Error('REVIEW_BUDGET');
  budgetDay=budget.day;
  if(Date.now()-row.created_at>=REVIEW_WAIT_MS||!await activeJob({cache,kv},id,mid))throw Error('REVIEW_EXPIRED');
  postAttempted=true;
  const r=await submitBackground(fetch,cfg.openaiKey,null,{prepared});
  if(!r.ok)throw Error('REVIEW_HTTP');
  const review=await r.json();
  if(!validResponse(review?.id))throw Error('REVIEW_RESPONSE_MISSING');
  const saved={responseId:review.id,files,budgetDay};
  await kv.set(responseKey(id,mid),saved,{ttl:3600});
  await db.run(REVIEW_SUBMITTED,{':id':key(id,mid),':now':Date.now()});
  if(terminalResponse(review)){await finishResponse(id,mid,review,cfg,saved);return;}
  await queuePoll(id,mid);
 }catch{
  try{await finishRow(id,mid,{status:'failed'});}catch{}
  // No second POST after a possibly accepted request. Temporary uploads expire
  // automatically if the outcome is unknown.
  if(!postAttempted&&cfg?.openaiKey){for(const f of files)await deleteVisionFile(fetch,cfg.openaiKey,f);if(budgetDay)try{await settleBudget(id,'qa-'+mid,budgetDay,{status:'failed'});}catch{}}
 }
}
