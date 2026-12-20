import {normalizeAccount} from './accountModel.js';
import {METRIC_VARIANT_GROUP} from './generationMetricsModel.js';
import {styleInfo} from './uiModel.js';
import {db,kv,api,cache,InputFile,EndpointError,fetch,FormData,tasks} from 'sdk';
import {authorizedAdmin,staffChangeSpec,STAFF_LATEST_SQL,STAFF_LIST_SQL,STAFF_CHANGE_SQL,STAFF_EVENT_SQL,STAFF_AUDIT_SQL,ACTION_LIST_SQL,ROLE_RIGHTS,unlimitedGenerationForRole,STAFF_USAGE_SQL} from './nativeAdminModel.js';
import {requireStaff,auditAction,manageCatalogSample,catalogWork,readCatalogPreview} from './nativeAdminData.js';
import {autoReviewAdminView,saveAutoReviewSettings} from './generationMetrics.js';
import {AUTO_COMP_STATS_SQL,AUTO_COMP_RECENT_SQL} from './walletSql.js';
import {setStudioPauseFromWeb,studioSettingsView,saveStudioSettings,makeSettingsBackup,listSettingsBackups,getSettingsBackup,applySettingsBackup,readStyleRegistry,saveStyleRegistry} from './economy.js';
import {salesWindow,summarizeSales,SALES_GROUP_SQL,SALES_RECENT_SQL,ERROR_COUNT_SQL,ERROR_RECENT_SQL,ERROR_TTL_MS} from './adminOpsModel.js';
async function requireAdmin(ctx){
 if(!authorizedAdmin(await kv.get('private:config',{consistent:true}),ctx))throw new EndpointError('Доступ только администраторам.',{code:'ADMIN_DENIED'});
 return ctx.initData.user.id;
}
export async function readAdminInsights(input,ctx){
 await requireStaff(ctx,'finance');
 let window;try{window=salesWindow(input?.days??7);}catch{throw new EndpointError('Некорректный период.',{code:'INVALID_PERIOD'});}
 const params={':since':window.since,':until':window.until},errParams={':since':Date.now()-ERROR_TTL_MS};
 const [groups,recent,errorCount,errors]=await Promise.all([db.all(SALES_GROUP_SQL,params),db.all(SALES_RECENT_SQL,params),db.get(ERROR_COUNT_SQL,errParams),db.all(ERROR_RECENT_SQL,errParams)]);
 return {days:input?.days??7,generatedAt:Date.now(),sales:summarizeSales(groups),recent,errorCount:errorCount.n,errors};
}
export async function changeAdminPause(input,ctx){
 const id=await requireAdmin(ctx);
 if(typeof input?.paused!=='boolean'||typeof input?.expectedPaused!=='boolean'||!Number.isSafeInteger(input?.expectedVersion)||input.expectedVersion<0)throw new EndpointError('Некорректная операция.',{code:'PAUSE_INVALID'});
 try{const result=await setStudioPauseFromWeb(id,input);await auditAction(id,input.paused?'pause':'resume','');return result;}
 catch(e){const code=['PAUSE_STALE','PAUSE_INVALID','ECONOMY_BUSY','ADMIN_DENIED'].includes(e?.message)?e.message:'PAUSE_UNKNOWN';throw new EndpointError('Состояние не подтверждено. Обнови данные перед новой операцией.',{code});}
}

import {reportWindow,normalizeTrend,ratio,TREND_SQL,MONTH_TREND_SQL,REPEAT_PURCHASE_SQL,REPEAT_GENERATION_SQL,D7_SQL,METRIC_START_SQL,REF_SUMMARY_SQL,REF_LEADERS_SQL,analyticsWorkbook,ACTIVATION_SQL,SERVICE_USAGE_SQL,COMMERCIAL_WALLET_SQL,PAYMENT_RECONCILIATION_SQL,API_COST_SQL,apiEconomics,parseApiCostImport,apiCostImportSql,API_COST_MISSING_SQL} from './adminOpsModel.js';
import {METRIC_GROUP_SQL} from './generationMetricsModel.js';
async function collect(days){
 const now=Date.now();let w;try{w=reportWindow(days,now);}catch{throw new EndpointError('Некорректный период.',{code:'INVALID_PERIOD'});}
 const p={':since':w.since,':until':w.until},activity={':firstday':w.firstday,':until':w.until};
 const [trend,buyers,usage,d7,start,refs,leaders,activation,services,wallet,payments,cost]=await Promise.all([
 db.all(days===0?MONTH_TREND_SQL:TREND_SQL,p),db.get(REPEAT_PURCHASE_SQL,p),db.get(REPEAT_GENERATION_SQL,activity),db.get(D7_SQL,{...activity,':today':w.today}),db.get(METRIC_START_SQL),db.get(REF_SUMMARY_SQL,p),db.all(REF_LEADERS_SQL,p),
 db.get(ACTIVATION_SQL,p),db.all(SERVICE_USAGE_SQL,p),db.all(COMMERCIAL_WALLET_SQL,p),db.all(PAYMENT_RECONCILIATION_SQL,p),db.get(API_COST_SQL,p)]);
 const values=normalizeTrend(trend,days,now),rubMinor=values.reduce((sum,row)=>sum+row.rubMinor,0);
 return {days,generatedAt:now,trend:values,retention:{buyers:buyers.buyers,repeatBuyers:buyers.repeat_buyers,repeatPurchaseRate:ratio(buyers.repeat_buyers,buyers.buyers),active:usage.active,returning:usage.returning_users,returnRate:ratio(usage.returning_users,usage.active),eligible:d7.eligible,returned:d7.returned,d7Rate:ratio(d7.returned,d7.eligible),firstRecordedAt:start.first_at??null},referral:{...refs,conversion:ratio(refs.buyers,refs.invited),leaders},
  economics:{from:w.since,to:w.until,activation:activation.firsts,services,wallet,payments,cost:apiEconomics(cost,rubMinor,wallet,values.reduce((sum,row)=>sum+row.stars,0))}};
}
export async function readAnalytics(input,ctx){await requireStaff(ctx,'finance');return collect(input?.days??7);}
// Owner-only reconciliation. Cannot charge, refund or call a provider.
export async function adminApiCosts(input,ctx){
 const admin=await requireAdmin(ctx);
 if(input?.action==='cost_missing'){
  let w;try{w=reportWindow(input.days??7);}catch{throw new EndpointError('Некорректный период.',{code:'INVALID_PERIOD'});}
  const cursor=input.cursor??null;
  if(cursor&&(!Number.isSafeInteger(cursor.at)||cursor.at<0||typeof cursor.id!=='string'||!/^[1-9]\d{0,15}:[A-Za-z0-9_-]{1,100}$/.test(cursor.id)))throw new EndpointError('Обнови список затрат.',{code:'COST_INVALID'});
  const args={':since':w.since,':until':w.until,':at':cursor?.at??null,':id':cursor?.id??null};
  const rows=await db.all(API_COST_MISSING_SQL,args),items=rows.slice(0,50),last=items.at(-1);
  return {items,cursor:rows.length>50?{at:last.created_at,id:last.id}:null};
 }
 if(!['cost_preview','cost_commit'].includes(input?.action))throw new EndpointError('Неизвестная операция.',{code:'COST_INVALID'});
 let spec;try{spec=apiCostImportSql(parseApiCostImport(input.rows,input.source));}catch{throw new EndpointError('Проверь формат ID;рубли, источник и лимит 50 строк.',{code:'COST_INVALID'});}
 const result=async()=>await db.all(spec.preview,spec.params);
 const summarize=rows=>({rows,ready:rows.every(r=>['new','same'].includes(r.state)),newCount:rows.filter(r=>r.state==='new').length,sameCount:rows.filter(r=>r.state==='same').length,newRubMinor:rows.filter(r=>r.state==='new').reduce((n,r)=>n+r.rub_minor,0)});
 const before=summarize(await result());
 if(input.action==='cost_preview')return before;
 if(input.confirmed!==true)throw new EndpointError('Подтверди запись сверенных затрат.',{code:'COST_CONFIRM'});
 if(!before.ready)return {...before,saved:false};
 const written=await db.run(spec.commit,spec.params);
 const after=summarize(await result());
 if(!after.ready||after.newCount!==0)return {...after,saved:false};
 if(written.rowsAffected>0)await auditAction(admin,'api_cost_reconcile',String(written.rowsAffected));
 return {...after,saved:true,inserted:written.rowsAffected};
}
export async function exportAnalytics(input,ctx){
 const id=await requireAdmin(ctx);
 if(input?.confirmed!==true||typeof input?.requestId!=='string'||!/^[a-f0-9]{32}$/.test(input.requestId))throw new EndpointError('Подтверди экспорт.',{code:'EXPORT_INVALID'});
 const x=await collect(input.days??7),w=reportWindow(x.days,x.generatedAt);
 const metrics=await db.all(METRIC_GROUP_SQL,{':since':w.since,':until':w.until}),bytes=analyticsWorkbook(x,metrics);
 if(bytes.length>2000000)throw new EndpointError('Отчёт слишком большой.',{code:'EXPORT_LIMIT'});
 // A single confirmation must never issue a second document after a timeout.
 if(!await cache.add('admin:export:'+id+':'+input.requestId,'1',{ttl:600}))return {duplicate:true};
 const name='neuromagic-report-'+new Date(x.generatedAt+10800000).toISOString().slice(0,10)+'.xlsx';
 const r=await api.sendDocument({chat_id:id,document:new InputFile(bytes,name,{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),caption:'📊 Отчёт Нейромагии · '+(x.days===0?'за всё время':x.days+' дн.')+' · МСК. Брутто, без комиссий и расходов API.'});
 if(r===false||r?.ok===false)throw new EndpointError('Отправка отчёта не подтверждена.',{code:'EXPORT_UNKNOWN'});
 await auditAction(id,'report_export',String(input.days??7));return {sent:true};
}
export async function checkReport(input,ctx){
 await requireAdmin(ctx);
 const x=await collect(input?.days??7),w=reportWindow(x.days,x.generatedAt);
 const bytes=analyticsWorkbook(x,await db.all(METRIC_GROUP_SQL,{':since':w.since,':until':w.until}));
 return {ready:bytes[0]===80&&bytes[1]===75,bytes:bytes.length};
}

export async function readStudioSettings(input,ctx){await requireAdmin(ctx);return studioSettingsView();}
export async function updateStudioSettings(input,ctx){
 const admin=await requireAdmin(ctx);
 try{const result=await saveStudioSettings(admin,input);await auditAction(admin,'settings_'+input.section,'');return result;}
 catch(e){const code=['SETTINGS_STALE','SETTINGS_INVALID','MODEL_UNAVAILABLE','BACKUP_INVALID','BACKUP_CONFLICT','ECONOMY_BUSY','ADMIN_DENIED'].includes(e?.message)?e.message:'SETTINGS_UNKNOWN';throw new EndpointError(code==='MODEL_UNAVAILABLE'?'Модель недоступна для текущего ключа OpenAI.':'Настройка не подтверждена. Обнови данные перед повтором.',{code});}
}


// Admin-only laboratory, consolidated into existing modules to respect
// Serverless module quota. No production wallet, history, archive or metrics.
import {adminIds,dayKey} from './accountModel.js';
import {studioSettings,economyPolicy,reserveBudget,settleBudget} from './economy.js';
import {effectiveImageModel,extractUsage,IMAGE_MODEL_ID} from './economyModel.js';
import {styles,presetList,intensities,labPreviewSpec,labPhotoSpec,labRunAllowed,labRunActive,labPublicRun,labId,LAB_SLOTS,LAB_DAILY_LIMIT,LAB_START_WINDOW,LAB_POLL_WINDOW,styleDefinitions,STYLE_NEW_LIMIT,visibleStyle} from './styles.js';
import {downloadSource} from './downloadSource.js';
import {useVisionFile,uploadVisionFile,deleteVisionFile,terminalResponse} from './visionFile.js';
import {encodeBase64,decodeBase64} from './base64.js';
import {makePayload,prepareBackground,submitBackground} from './backgroundTransport.js';
import {diagnosticCode,imageResult,responseCode,providerCode} from './generationDiagnostics.js';
const labSourceKey=id=>'lab:source:'+id;
const labSessionKey=id=>'lab:session:'+id;
const labRunKey=(id,s,slot)=>'lab:run:'+id+':'+s+':'+slot;
const labDailyKey=id=>'lab:daily:'+id+':'+dayKey();
const labRead=k=>kv.get(k,{consistent:true});
const labError=(code,message='Операция лаборатории не подтверждена. Обнови данные.')=>new EndpointError(message,{code});
const labResponseId=x=>typeof x==='string'&&/^resp_[A-Za-z0-9_-]{1,200}$/.test(x);
async function labLock(key,fn,ttl=30){
 const token=String(Date.now())+':'+String(Math.random());
 if(!await cache.add(key,token,{ttl}))throw labError('LAB_BUSY','Лаборатория занята. Обнови статус.');
 try{return await fn();}finally{try{if(String(await cache.get(key))===token)await cache.delete(key);}catch{}}
}
async function labSave(id,s,slot,r,patch){
 const next={...r,...patch,updatedAt:Date.now()};
 await kv.set(labRunKey(id,s,slot),next,{ttl:7200});return next;
}
async function labCurrent(id){
 const s=await labRead(labSessionKey(id));
 if(!s||!labId(s.id))return null;
 const [a,b]=await Promise.all(LAB_SLOTS.map(slot=>labRead(labRunKey(id,s.id,slot))));
 return {id:s.id,createdAt:s.createdAt,sourceMessage:s.source.messageId,preview:s.preview,runs:{a:labPublicRun(a),b:labPublicRun(b)},canPrepare:!labRunActive(a)&&!labRunActive(b),canStart:Date.now()-s.createdAt<LAB_START_WINDOW};
}
async function labState(id){
 const [cfg,settings,source,session,daily,p,registry]=await Promise.all([labRead('private:config'),studioSettings(),labRead(labSourceKey(id)),labCurrent(id),labRead(labDailyKey(id)),economyPolicy(),readStyleRegistry()]);
 const definitions=styleDefinitions(registry,true),published=styleDefinitions(registry);
 const owned=(await account(id)).history;
 const collection=Object.entries(definitions).filter(([key])=>key!=='custom').map(([key,v])=>({id:key,name:v.name,description:v.description??styleInfo(key)?.description??'',prompt:v.prompt,hidden:v.hidden===true,order:v.order??1000,price:v.price??1,exclusive:v.exclusive===true,variants:presetList(key,definitions).map(p=>({id:p[0],name:p[1],prompt:p[2],hidden:p[3]===true})),published:Object.hasOwn(published,key),publishedHidden:published[key]?.hidden===true,hasDraft:!!registry.entries[key]?.draft,publishedName:published[key]?.name||'',coverChoices:owned.filter(w=>w.style===key&&qualityMid(w.mid)&&w.fileId).map(w=>({mid:w.mid,at:w.at}))}));
 return {activeModel:effectiveImageModel(settings,cfg?.model),version:settings.version,source:source?{messageId:source.messageId,at:source.at,mime:source.mime}:null,session,remaining:Math.max(0,LAB_DAILY_LIMIT-(Number.isSafeInteger(daily)?daily:0)),paused:p.paused||p.cap===0,catalogVersion:registry.version,collection,styleNewLimit:STYLE_NEW_LIMIT,styles:Object.entries(definitions).map(([id,s])=>({id,name:s.name,extra:settings.styleExtras[id]||'',hasDraft:!!registry.entries[id]?.draft,published:Object.hasOwn(published,id),presets:presetList(id,definitions).map(p=>({id:p[0],name:p[1]})),publishedPresets:presetList(id,published).map(p=>({id:p[0],name:p[1]}))})),intensities:Object.entries(intensities).map(([id,v])=>({id,name:v.label}))};
}
export async function receiveLabPhoto(m){
 const id=m.chat?.id;
 if(!adminIds(await labRead('private:config')).includes(id)){await api.sendMessage({chat_id:id,text:'Лаборатория доступна только администраторам.'});return true;}
 const source=labPhotoSpec(m);
 if(!source){await api.sendMessage({chat_id:id,text:'Пришли JPG, PNG или WebP до 10 МБ с подписью /lab_photo.'});return true;}
 await kv.set(labSourceKey(id),source,{ttl:3600});
 await api.sendMessage({chat_id:id,text:'🧪 Исходник лаборатории принят на 1 час. Не добавлен в обычную историю и архив. Открой /admin_web → Лаборатория. Используй собственное фото или фото с разрешением на обработку.'});
 return true;
}
async function previewLab(input){
 const [settings,cfg,registry]=await Promise.all([studioSettings(),labRead('private:config'),readStyleRegistry()]);
 try{return labPreviewSpec(input,settings,effectiveImageModel(settings,cfg?.model),registry);}
 catch{throw labError('LAB_INVALID','Проверь модели, стиль и параметры промпта.');}
}
export async function adminLab(input,ctx){
 const id=await requireAdmin(ctx),action=input?.action;
 if(action==='lab_state')return labState(id);
 if(action==='lab_style_stats'){
  const days=input.days??30;if(![7,30,90].includes(days))throw labError('LAB_INVALID');
  const now=Date.now(),rows=await db.all(METRIC_VARIANT_GROUP,{':since':now-days*86400000,':until':now});
  return {days,rows};
 }
 if(['lab_style_cover_state','lab_style_cover_preview','lab_style_cover','lab_style_cover_remove','lab_style_cover_upload'].includes(action)){
  const registry=await readStyleRegistry(),definitions=styleDefinitions(registry),preset=input.preset??'';
  if(typeof input.id!=='string'||input.id==='custom'||!Object.hasOwn(definitions,input.id)||(preset!==''&&!presetList(input.id,definitions).some(p=>p[0]===preset)))throw labError('LAB_INVALID');
  if(action==='lab_style_cover_state')return {coverAvailable:!!await catalogWork(input.id,preset)};
  if(action==='lab_style_cover_preview')return readCatalogPreview({style:input.id,preset,offset:input.offset},ctx,{adminOnly:true});
  if((action==='lab_style_cover_upload'||input.expectedCatalogVersion!==undefined)&&input.expectedCatalogVersion!==registry.version)throw labError('STYLE_STALE','Каталог изменился. Обнови лабораторию.');
  const operation={lab_style_cover:'member_catalog_publish',lab_style_cover_remove:'member_catalog_remove',lab_style_cover_upload:'member_catalog_upload'}[action];
  await manageCatalogSample({action:operation,style:input.id,preset,mid:input.mid,body:input.body,confirmed:input.confirmed},ctx,{returnCatalog:false});
  return input.coverOnly===true?{saved:true}:labState(id);
 }
 if(['lab_style_save','lab_style_publish','lab_style_discard'].includes(action)){
  try{await saveStyleRegistry(id,input);await auditAction(id,action,input.id);return labState(id);}
  catch(e){throw labError(['STYLE_STALE','STYLE_LIMIT','STYLE_INVALID'].includes(e?.message)?e.message:'STYLE_SAVE_UNKNOWN','Изменение не подтверждено. Проверь поля, лимит и актуальность версии.');}
 }
 if(action==='lab_preview')return previewLab(input);
 if(action==='lab_model_check'){
  if(typeof input.model!=='string'||!IMAGE_MODEL_ID.test(input.model))throw labError('LAB_INVALID','Некорректный ID модели.');
  const cfg=await labRead('private:config');
  if(!cfg?.openaiKey)throw labError('CONFIG');
  try{const r=await fetch('https://api.openai.com/v1/models/'+encodeURIComponent(input.model),{method:'GET',headers:{Authorization:'Bearer '+cfg.openaiKey}});return {model:input.model,available:r.ok&&(await r.json())?.id===input.model,httpStatus:r.status};}
  catch{return {model:input.model,available:false,unconfirmed:true};}
 }
 if(action==='lab_prepare')return labLock('lab:adminlock:'+id,async()=>{
  if(!labId(input.session)||!Number.isSafeInteger(input.sourceMessage))throw labError('LAB_INVALID');
  const current=await labCurrent(id);
  if(current?.id===input.session)return current;
  if(current&&!current.canPrepare)throw labError('LAB_ACTIVE','Сначала дождись результата или проверь текущие тесты.');
  const source=await labRead(labSourceKey(id));
  if(!source||source.messageId!==input.sourceMessage||Date.now()-source.at>=3600000)throw labError('LAB_SOURCE','Исходник изменился или истёк. Отправь фото с подписью /lab_photo.');
  const preview=await previewLab(input);
  if(preview.version!==input.expectedVersion||preview.catalogVersion!==(input.expectedCatalogVersion??0))throw labError('LAB_STALE','Опубликованные настройки изменились. Обнови предпросмотр.');
  const s={id:input.session,source,preview,createdAt:Date.now()};
  await kv.set(labSessionKey(id),s,{ttl:7200});
  return labCurrent(id);
 });
 if(action==='lab_start')return labLock('lab:adminlock:'+id,async()=>{
  if(input.confirmed!==true||!labId(input.session)||!LAB_SLOTS.includes(input.slot))throw labError('LAB_INVALID');
  const s=await labRead(labSessionKey(id)),slot=input.slot;
  if(s?.id!==input.session)throw labError('LAB_STALE');
  const key=labRunKey(id,s.id,slot),old=await labRead(key);
  if(old)return labPublicRun(old);
  if(!labRunAllowed(s,slot,old)||Date.now()-s.source.at>=3600000)throw labError('LAB_EXPIRED','Срок эксперимента истёк.');
  const p=await economyPolicy();
  if(p.paused||p.cap===0)throw labError('LAB_PAUSED','Студия на аварийной паузе.');
  const daily=await labRead(labDailyKey(id)),n=Number.isSafeInteger(daily)?daily:0;
  if(n>=LAB_DAILY_LIMIT)throw labError('LAB_LIMIT','Лимит лаборатории: 6 тестовых запусков в день.');
  await kv.set(labDailyKey(id),n+1,{ttl:172800});
  const now=Date.now(),r={status:'queued',model:slot==='a'?s.preview.modelA:s.preview.modelB,createdAt:now,updatedAt:now};
  await kv.set(key,r,{ttl:7200});
  // Persist the one-use claim before enqueue. A lost acknowledgement must
  // not create a second paid request. The worker itself claims queued once.
  try{await tasks.enqueue('generate',{lab:{id,session:s.id,slot}});}catch{}
  await auditAction(id,'lab_start',s.id+':'+slot);return labPublicRun(r);
 });
 if(action==='lab_poll'){
  if(!labId(input.session)||!LAB_SLOTS.includes(input.slot))throw labError('LAB_INVALID');
  const s=await labRead(labSessionKey(id)),r=await labRead(labRunKey(id,input.session,input.slot));
  if(s?.id!==input.session||!r||!['submitted','poll_paused'].includes(r.status)||!labResponseId(r.responseId)||Date.now()-r.createdAt>=LAB_POLL_WINDOW)throw labError('LAB_NOT_POLLABLE','Нет сохранённого ответа для повторной проверки.');
  try{await tasks.enqueue('pollGeneration',{lab:{id,session:s.id,slot:input.slot}});}catch{}
  return labPublicRun(r);
 }
 throw labError('LAB_INVALID');
}
function validLabTask(x){return Number.isSafeInteger(x?.id)&&x.id>0&&labId(x.session)&&LAB_SLOTS.includes(x.slot);}
async function labTaskContext(x){
 if(!validLabTask(x))return null;
 const cfg=await labRead('private:config');
 if(!cfg?.openaiKey||!adminIds(cfg).includes(x.id))return null;
 const s=await labRead(labSessionKey(x.id)),r=await labRead(labRunKey(x.id,x.session,x.slot));
 if(s?.id!==x.session||!r)return null;
 return {cfg,s,r};
}
const labBudgetId=(session,slot)=>'lab-'+session+'-'+slot;
async function labApiCode(r,stage){
 let body;try{body=await r.json();}catch{}
 const code=providerCode(body),status=Number.isInteger(r.status)&&r.status>=100&&r.status<=599?r.status:500;
 return diagnosticCode(Error('HTTP_'+status+(code?'_'+code:'')),stage);
}
async function labFinish(x,cfg,r,data){
 const {id,session,slot}=x;
 if(!terminalResponse(data))return r;
 const u=extractUsage(data),stats={elapsedMs:Math.max(0,Date.now()-(r.submittedAt||r.createdAt)),baseTokens:Number.isSafeInteger(u.base?.total)?u.base.total:-1,imageTokens:Number.isSafeInteger(u.image?.total)?u.image.total:-1};
 if(r.budgetDay)try{await settleBudget(id,labBudgetId(session,slot),r.budgetDay,data);}catch{}
 const image=imageResult(data);
 try{
  if(data.status!=='completed'||!image)return await labSave(id,session,slot,r,{status:'failed',code:responseCode(data),...stats});
  let bytes;
  try{bytes=decodeBase64(image.result);if(bytes.length<8||bytes[0]!==137||bytes[1]!==80||bytes[2]!==78||bytes[3]!==71)throw Error('INVALID_PNG');}
  catch(e){return await labSave(id,session,slot,r,{status:'failed',code:diagnosticCode(e,'PNG_DECODE'),...stats});}
  // Persist delivery claim before sending. Never automatically resend an
  // ambiguous Telegram delivery. The destination is the verified admin only.
  r=await labSave(id,session,slot,r,{status:'delivering',...stats});
  try{
   if(!adminIds(await labRead('private:config')).includes(id))throw Error('ADMIN_DENIED');
   const sent=await api.sendDocument({chat_id:id,document:new InputFile(bytes,'lab-'+slot.toUpperCase()+'-'+session.slice(0,8)+'.png',{type:'image/png'}),caption:'🧪 Лаборатория '+slot.toUpperCase()+' · '+session.slice(0,8)+'\n'+r.model+'\nВремя до получения ответа: '+Math.round(stats.elapsedMs/1000)+' сек. · PNG · 9:16\nТест не меняет опубликованные настройки.'});
   if(sent===false||sent?.ok===false)throw Error('DELIVERY_FAILED');
   const messageId=sent?.message_id??sent?.result?.message_id;
   return await labSave(id,session,slot,r,{status:'delivered',...(Number.isSafeInteger(messageId)?{messageId}:{})});
  }catch{return await labSave(id,session,slot,r,{status:'delivery_unknown',code:'LAB_DELIVERY_UNKNOWN'});}
 }finally{if(r.providerFileId)await deleteVisionFile(fetch,cfg.openaiKey,r.providerFileId);}
}
export async function runLabWorker(x){
 if(!validLabTask(x))return;
 return labLock('lab:worker:'+x.id+':'+x.session+':'+x.slot,async()=>{
  const context=await labTaskContext(x);
  if(!context||context.r.status!=='queued')return;
  const {id,session,slot}=x,{cfg,s}=context;
  let r=context.r,fileId='',postAttempted=false,stage='CONFIG';
  // If an old queued task is delivered late, it never submits a request.
  if(Date.now()-s.createdAt>=LAB_START_WINDOW||Date.now()-s.source.at>=3600000)return labSave(id,session,slot,r,{status:'failed',code:'LAB_EXPIRED'});
  try{
   r=await labSave(id,session,slot,r,{status:'preparing'});
   const p=await economyPolicy();if(p.paused||p.cap===0)return labSave(id,session,slot,r,{status:'failed',code:'LAB_PAUSED'});
   stage='DOWNLOAD';const bytes=await downloadSource(api,s.source.fileId);
   if(useVisionFile(bytes.length)){
    stage='FILE_UPLOAD';fileId=await uploadVisionFile({fetch,FormData,InputFile},cfg.openaiKey,bytes,s.source.mime);
   }
   stage='PROMPT';const prepared=prepareBackground(makePayload({imageModel:r.model,size:s.preview.size,prompt:slot==='a'?s.preview.promptA:s.preview.promptB,mime:s.source.mime,...(fileId?{fileId}:{base64:encodeBase64(bytes)})}));
   if(!adminIds(await labRead('private:config')).includes(id))return labSave(id,session,slot,r,{status:'failed',code:'LAB_ADMIN_DENIED'});
   const budget=await reserveBudget(id,labBudgetId(session,slot));
   if(!budget.ok)return labSave(id,session,slot,r,{status:'failed',code:'LAB_BUDGET_DENIED'});
   r=await labSave(id,session,slot,r,{status:'submitting',submittedAt:Date.now(),budgetDay:budget.day||'',...(fileId?{providerFileId:fileId}:{})});
   stage='SUBMIT';postAttempted=true;
   const response=await submitBackground(fetch,cfg.openaiKey,null,{prepared,clientRequestId:'nm-lab-'+session+'-'+slot});
   if(!response.ok)return await labSave(id,session,slot,r,{status:'uncertain',code:await labApiCode(response,'SUBMIT')});
   stage='PARSE';const data=await response.json();
   if(!labResponseId(data?.id))return await labSave(id,session,slot,r,{status:'uncertain',code:'MISSING_RESPONSE_ID'});
   r=await labSave(id,session,slot,r,{status:'submitted',responseId:data.id});
   if(terminalResponse(data))return await labFinish(x,cfg,r,data);
   try{await tasks.enqueue('pollGeneration',{lab:x},{delay:15});}catch{}
  }catch(e){try{await labSave(id,session,slot,r,{status:postAttempted?'uncertain':'failed',code:diagnosticCode(e,stage)});}catch{}}
  finally{if(fileId&&!postAttempted)await deleteVisionFile(fetch,cfg.openaiKey,fileId);}
 },900).catch(()=>{});
}
export async function pollLabWorker(x){
 if(!validLabTask(x))return;
 return labLock('lab:worker:'+x.id+':'+x.session+':'+x.slot,async()=>{
  const context=await labTaskContext(x);
  if(!context||!['submitted','poll_paused'].includes(context.r.status)||!labResponseId(context.r.responseId))return;
  const {id,session,slot}=x,{cfg,r}=context;
  if(Date.now()-r.createdAt>=LAB_POLL_WINDOW)return labSave(id,session,slot,r,{status:'expired',code:'LAB_POLL_LIMIT'});
  let data;
  try{
   const response=await fetch('https://api.openai.com/v1/responses/'+encodeURIComponent(r.responseId),{headers:{Authorization:'Bearer '+cfg.openaiKey}});
   if(!response.ok){await labSave(id,session,slot,r,{status:'poll_paused',code:await labApiCode(response,'POLL_FETCH')});return;}
   data=await response.json();
  }catch(e){await labSave(id,session,slot,r,{status:'poll_paused',code:diagnosticCode(e,'POLL_FETCH')});return;}
  if(terminalResponse(data))return labFinish(x,cfg,r,data);
  if(Date.now()-(r.submittedAt||r.createdAt)>=540000||r.status==='poll_paused')return labSave(id,session,slot,r,{status:'poll_paused',code:'LAB_POLL_LIMIT'});
  await labSave(id,session,slot,r,{status:'submitted'});
  try{await tasks.enqueue('pollGeneration',{lab:x},{delay:15});}catch{}
 },120).catch(()=>{});
}


import {QUALITY_REASONS,qualityMid,qualityOwnership,compensationKind,generationCost,QUALITY_PRICED_COMP_SQL,QUALITY_RATE_SQL,QUALITY_REPORT_SQL,QUALITY_CASE_SQL,QUALITY_LIST_SQL,QUALITY_COUNT_SQL,QUALITY_STATS_SQL,QUALITY_STYLE_SQL,QUALITY_COMP_SQL,QUALITY_CLOSE_SQL,QUALITY_MARK_COMP_SQL} from './accountModel.js';
import {account} from './accounts.js';
const qualitySend=(id,text,rows)=>api.sendMessage({chat_id:id,text,...(rows?{reply_markup:{inline_keyboard:rows}}:{})});
async function qualityContext(id,mid){
 if(!Number.isSafeInteger(id)||id<=0||!qualityMid(mid))return null;
 const [raw,error,metric]=await Promise.all([account(id),db.get('SELECT code FROM generation_errors WHERE id=:id',{':id':id+':'+mid}),db.get('SELECT style,delivered FROM generation_metrics WHERE id=:id',{':id':id+':'+mid})]);
 return qualityOwnership(raw,mid,error,metric);
}
async function qualityReport(id,mid,reason,comment=''){
 const context=await qualityContext(id,mid);
 if(!context?.known||!Object.hasOwn(QUALITY_REASONS,reason))return qualitySend(id,'Не удалось найти эту обработку в твоей истории.');
 const key=id+':'+mid;
 const result=await db.run(QUALITY_REPORT_SQL,{':id':key,':uid':id,':mid':mid,':style':context.style,':reason':reason,':comment':comment,':now':Date.now()});
 if(result.rowsAffected!==1){
  const existing=await db.get(QUALITY_CASE_SQL,{':id':key});
  return qualitySend(id,'Обращение уже зарегистрировано. Статус: '+(existing?.effective_status==='compensated'?'компенсация выдана':existing?.effective_status==='closed'?'закрыто':'на рассмотрении')+'.');
 }
 try{await db.run(NOTICE_QUALITY_OPEN_SQL,{':id':key,':now':Date.now()});}catch{}
 return qualitySend(id,'✅ Жалоба зарегистрирована · '+mid+'\nАдминистратор проверит результат. Жалоба сама по себе не начисляет компенсацию.');
}
export async function qualityCallback(id,data){
 try{
  let m=/^qr:([1-5]):([A-Za-z0-9_-]{1,48})$/.exec(data);
  if(m){
   const mid=m[2],context=await qualityContext(id,mid);
   if(!context?.delivered)return qualitySend(id,'Эта готовая работа не найдена в твоей истории.');
   await db.run(QUALITY_RATE_SQL,{':id':id+':'+mid,':uid':id,':mid':mid,':style':context.style,':rating':Number(m[1]),':now':Date.now()});
   return qualitySend(id,'Спасибо за оценку: '+m[1]+' из 5 ⭐. Её можно изменить кнопками под портретом.');
  }
  m=/^qc:([A-Za-z0-9_-]{1,48})$/.exec(data);
  if(m){
   const mid=m[1],context=await qualityContext(id,mid);
   if(!context?.known)return qualitySend(id,'Работа не найдена.');
   return qualitySend(id,'Что не понравилось? Выбери причину. Для текстового обращения используй /complaint '+mid+' описание (до 500 символов). Текст увидит администратор; не добавляй личные или платёжные данные.',Object.entries(QUALITY_REASONS).map(([k,v])=>[{text:v,callback_data:'qf:'+k+':'+mid}]));
  }
  m=/^qf:([a-z]+):([A-Za-z0-9_-]{1,48})$/.exec(data);
  if(m)return qualityReport(id,m[2],m[1]);
  return qualitySend(id,'Некорректное обращение.');
 }catch{return qualitySend(id,'Не удалось подтвердить сохранение. Попробуй ещё раз: дубликат не создастся.');}
}
export async function qualityCommand(id,text){
 const m=/^\/complaint\s+([A-Za-z0-9_-]{1,48})\s+([\s\S]{1,500})$/.exec(String(text||'').trim());
 if(!m)return qualitySend(id,'Открой «Пожаловаться на результат» под работой. Формат: /complaint ID_задачи описание (до 500 символов).');
 try{return await qualityReport(id,m[1],'other',m[2].trim());}catch{return qualitySend(id,'Не удалось подтвердить жалобу. Повтор не создаст дубликат.');}
}
export async function adminQuality(input,ctx){
 const access=await requireStaff(ctx,'quality'),admin=access.id;
 if(input?.action==='quality_auto_save'){
  await requireAdmin(ctx);
  try{const view=await saveAutoReviewSettings(input);await auditAction(admin,'quality_auto_settings',view.settings.mode);return view;}
  catch{throw labError('QUALITY_AUTO_SETTINGS','Настройки не подтверждены. Обнови данные и проверь лимит.');}
 }
 if(input?.action==='quality_list'){
  const filter=input.filter??'open',page=input.page??0;
  if(!['open','closed','all'].includes(filter)||!Number.isSafeInteger(page)||page<0||page>10000)throw labError('QUALITY_INVALID');
  const p={':filter':filter},[count,stats,styles]=await Promise.all([db.get(QUALITY_COUNT_SQL,p),db.get(QUALITY_STATS_SQL),db.all(QUALITY_STYLE_SQL)]);
  const pages=Math.max(1,Math.ceil(count.n/20)),actual=Math.min(page,pages-1);
  const rows=await db.all(QUALITY_LIST_SQL,{...p,':offset':actual*20});
  let compensation=null,compensationRecent=[];
  try{[compensation,compensationRecent]=await Promise.all([db.get(AUTO_COMP_STATS_SQL),db.all(AUTO_COMP_RECENT_SQL)]);}catch{}
  let automatic=null;
  if(access.role==='owner')try{automatic=await autoReviewAdminView();}catch{}
  return {page:actual,pages,count:count.n,stats,styles,rows,automatic,compensation,compensationRecent};
 }
 if(input?.action!=='quality_resolve'||input.confirmed!==true||typeof input.id!=='string'||!/^[1-9]\d{0,15}:[A-Za-z0-9_-]{1,48}$/.test(input.id)||!['close','compensate'].includes(input.decision))throw labError('QUALITY_INVALID');
 await requireStaff(ctx,input.decision==='compensate'?'quality_compensate':'quality_close');
 const row=await db.get(QUALITY_CASE_SQL,{':id':input.id});
 if(!row||row.status==='none')throw labError('QUALITY_NOT_FOUND');
 if(row.effective_status!=='open')return {status:row.effective_status,duplicate:true};
 const p={':id':row.id,':admin':admin,':now':Date.now()};
 let changed=false;
 if(input.decision==='compensate'){
  const cfg=await kv.get('private:config',{consistent:true});
  if(adminIds(cfg).includes(row.user_id))throw labError('QUALITY_INELIGIBLE','Администратору компенсация не требуется.');
  const context=await qualityContext(row.user_id,row.mid),kind=compensationKind(context?.job);
  if(!kind)throw labError('QUALITY_INELIGIBLE','Нет подтверждения расхода кредита или попытка уже возвращена. Проверь историю.');
  const cost=generationCost(context.job);
  const result=await db.run(QUALITY_PRICED_COMP_SQL,{':id':row.id,':kind':kind,':now':p[':now'],':cost':cost.total,':paid':cost.paid});
  changed=result.rowsAffected===1;
  if(!changed){
   const fresh=await db.get(QUALITY_CASE_SQL,{':id':row.id});
   if(fresh?.effective_status==='compensated'||fresh?.effective_status==='closed')return {status:fresh.effective_status,duplicate:true};
   throw labError('QUALITY_INELIGIBLE','Расход кредита не подтверждён или уже возвращён.');
  }
  // Wallet event is authoritative even if metadata write fails.
  try{await db.run(QUALITY_MARK_COMP_SQL,p);}catch{}
 }else{
  const result=await db.run(QUALITY_CLOSE_SQL,{...p,':decision':'closed_without_compensation'});changed=result.rowsAffected===1;
 }
 const fresh=await db.get(QUALITY_CASE_SQL,{':id':row.id});
 if(changed)try{await qualitySend(row.user_id,fresh.effective_status==='compensated'?'🎁 По обращению '+row.mid+' возвращены кредиты: '+fresh.compensation_amount+'. /wallet — баланс.':'Обращение '+row.mid+' рассмотрено и закрыто без компенсации. По вопросам обратись в поддержку.');}catch{}
 if(changed)await auditAction(admin,input.decision==='compensate'?'quality_compensate':'quality_close',row.id);
 return {status:fresh.effective_status,duplicate:!changed};
}


import {NOTICE_TYPES,NOTICE_WINDOW,NOTICE_QUALITY_OPEN_SQL,NOTICE_LIST_SQL,NOTICE_COUNT_SQL,NOTICE_ONE_SQL,NOTICE_UNREAD_SQL,NOTICE_READ_SQL,NOTICE_CLAIM_SQL,NOTICE_SENT_SQL,NOTICE_PUSH_SQL,NOTICE_DAILY_SQL,NOTICE_DAILY_METRICS_SQL,noticePrefs,changeNoticePrefs,noticeDay,noticeText} from './adminOpsModel.js';
const noticePrefKey=id=>'admin:notice:prefs:'+id;
const noticeKey=(admin,event)=>admin+':'+event;
const noticeParams=(admin,now=Date.now())=>({':admin':admin,':since':now-NOTICE_WINDOW,':until':now});
async function noticeSettings(id){return noticePrefs(await kv.get(noticePrefKey(id),{consistent:true}));}
export async function adminNotices(input,ctx){
 const admin=await requireAdmin(ctx),p=noticeParams(admin);
 if(input?.action==='notice_list'){
  const type=input.type??'all',page=input.page??0,unread=input.unread===true?1:0;
  if(!['all',...NOTICE_TYPES].includes(type)||!Number.isSafeInteger(page)||page<0||page>10000)throw labError('NOTICE_INVALID');
  const filter={...p,':type':type,':unread':unread};
  const [count,total,prefs]=await Promise.all([db.get(NOTICE_COUNT_SQL,filter),db.get(NOTICE_UNREAD_SQL,p),noticeSettings(admin)]);
  const pages=Math.max(1,Math.ceil(count.n/20)),actual=Math.min(page,pages-1);
  const rows=await db.all(NOTICE_LIST_SQL,{...filter,':offset':actual*20});
  return {page:actual,pages,count:count.n,unread:total.n,prefs,rows:rows.map(r=>({...r,text:noticeText(r)}))};
 }
 if(input?.action==='notice_read'){
  if(!Array.isArray(input.ids)||input.ids.length<1||input.ids.length>20||input.ids.some(x=>typeof x!=='string'||x.length>180))throw labError('NOTICE_INVALID');
  for(const event of new Set(input.ids)){
   if(await db.get(NOTICE_ONE_SQL,{...p,':event':event}))await db.run(NOTICE_READ_SQL,{':id':noticeKey(admin,event),':now':Date.now()});
  }
  return {ok:true};
 }
 if(input?.action==='notice_settings')return labLock('notice:settings:'+admin,async()=>{
  let next;try{next=changeNoticePrefs(await noticeSettings(admin),input);}catch{throw labError('NOTICE_STALE','Настройки изменились. Обнови данные.');}
  await kv.set(noticePrefKey(admin),next);await auditAction(admin,'notice_settings','');return next;
 });
 throw labError('NOTICE_INVALID');
}
async function claimNotice(id,event){
 const k=noticeKey(id,event);
 const r=await db.run(NOTICE_CLAIM_SQL,{':id':k,':now':Date.now()});
 return r.rowsAffected===1?k:null;
}
async function sendNoticeBatch(id,rows){
 const claimed=[];
 for(const r of rows){const k=await claimNotice(id,r.id);if(k)claimed.push({k,r});}
 if(!claimed.length)return 0;
 try{
  const result=await api.sendMessage({chat_id:id,text:'🔔 Нейромагия · события студии\n\n'+claimed.map(x=>noticeText(x.r)).join('\n')+'\n\n/admin_web → Уведомления'});
  if(result===false||result?.ok===false)return 0;
  for(const x of claimed)try{await db.run(NOTICE_SENT_SQL,{':id':x.k});}catch{}
  return claimed.length;
 }catch{return 0;}
}
async function sendDailyNotice(id,p,now){
 const d=noticeDay(now);
 if(!p.daily||!d.due||p.daily>now)return 0;
 const params={':since':d.since,':until':d.until};
 const [rows,m,g]=await Promise.all([db.all(NOTICE_DAILY_SQL,params),db.get(NOTICE_DAILY_METRICS_SQL,params),db.all(SALES_GROUP_SQL,{':since':d.since,':until':d.until-1})]);
 const sums=summarizeSales(g),counts=Object.fromEntries(rows.map(r=>[r.type,r.n]));
 const key=await claimNotice(id,'daily:'+d.day);if(!key)return 0;
 const text='📊 Нейромагия · сводка за '+d.day+' (МСК)\n\nПродажи без тестов: '+sums.stars.amount+' ⭐ / '+(sums.rub.amount/100).toFixed(2)+' ₽\nПокупок без тестов: '+(sums.stars.purchases+sums.rub.purchases)+'\nНовых учтённых регистраций: '+(counts.registration||0)+'\nОтветов OpenAI: '+m.terminal+' · PNG доставлено: '+m.delivered+'\nЖалоб: '+(counts.complaint||0)+' · ошибок: '+(counts.error||0)+'\n\nВыручка до комиссий и возвратов. Расходы API не включены.\n/admin_web → Аналитика';
 try{const r=await api.sendMessage({chat_id:id,text});if(r===false||r?.ok===false)return 0;await db.run(NOTICE_SENT_SQL,{':id':key});return 1;}catch{return 0;}
}
// Invoked only by the authenticated deployment CLI's scheduled task branch,
// never by a public endpoint. No user-provided recipient or text.
export async function runAdminNotices({dryRun=false}={}){
 const ids=adminIds(await kv.get('private:config',{consistent:true}));
 let sent=0,digests=0,enabled=0,errors=0;
 for(const id of ids){
  try{
   const p=await noticeSettings(id),now=Date.now();
   if(![...NOTICE_TYPES,'daily'].some(k=>p[k]>0))continue;
   enabled++;
   if(dryRun)continue;
   const args=noticeParams(id,now);
   for(const k of NOTICE_TYPES)args[':'+k]=p[k]||now+1;
   const rows=await db.all(NOTICE_PUSH_SQL,args);
   sent+=await sendNoticeBatch(id,rows);
   digests+=await sendDailyNotice(id,p,now);
  }catch{errors++;}
 }
 return {noticeSchedulerReady:true,dryRun,admins:ids.length,enabled,sent,digests,errors};
}

export async function supportErrors(input,ctx){
 await requireStaff(ctx,'technical');
 const p={':since':Date.now()-ERROR_TTL_MS};
 const [count,errors]=await Promise.all([db.get(ERROR_COUNT_SQL,p),db.all(ERROR_RECENT_SQL,p)]);
 return {errorCount:count.n,errors};
}
export async function adminStaff(input,ctx){
 const actor=(await requireStaff(ctx,'staff')).id,cfg=await kv.get('private:config',{consistent:true}),owners=adminIds(cfg);
 if(input?.action==='staff_list'){
  const [staff,roles,audit]=await Promise.all([db.all(STAFF_LIST_SQL),db.all(STAFF_AUDIT_SQL),db.all(ACTION_LIST_SQL)]);
  return {owners,staff:staff.filter(r=>!owners.includes(r.target_id)).map(r=>({...r,unlimited:unlimitedGenerationForRole(r.role)})),roles,audit};
 }
 if(input?.action==='staff_lookup'){
  const target=input.target;
  if(!Number.isSafeInteger(target)||target<=0||owners.includes(target))throw labError('STAFF_INVALID','Владелец защищён или ID некорректен.');
  const known=await db.get('SELECT user_id FROM referral_users WHERE user_id=:uid',{':uid':target});
  const old=await db.get(STAFF_LATEST_SQL,{':uid':target});
  if(!known&&!old)throw labError('STAFF_UNKNOWN_USER','Сотрудник должен сначала открыть бота и нажать /start.');
  const role=old?.role||'none';
  const [raw,usage]=await Promise.all([
   kv.get('account:v1:'+target,{consistent:true}),
   db.get(STAFF_USAGE_SQL,{':min':String(target)+':',':max':String(target)+';'})
  ]);
  const a=normalizeAccount(raw);
  return {target,role,version:old?.version||0,unlimited:unlimitedGenerationForRole(role),rights:[...(ROLE_RIGHTS[role]||[])],
   usage:{started:a.started,completed:a.completed,giftCredits:a.testCredits,measured:usage.measured,priced:usage.priced,knownRubMinor:usage.known_rub_minor}};

 }
 if(input?.action!=='staff_change')throw labError('STAFF_INVALID');
 let p;try{p=staffChangeSpec(input,actor,owners);}catch{throw labError('STAFF_INVALID','Нельзя изменить владельца или назначить неизвестную роль.');}
 if(input.role!=='none'&&!await db.get('SELECT user_id FROM referral_users WHERE user_id=:uid',{':uid':input.target}))throw labError('STAFF_UNKNOWN_USER','Сотрудник должен сначала открыть бота и нажать /start.');
 const r=await db.run(STAFF_CHANGE_SQL,p),event=await db.get(STAFF_EVENT_SQL,{':id':p[':id']});
 if(!event||event.target_id!==input.target||event.role!==input.role||event.version!==input.expectedVersion+1||event.actor_id!==actor||event.request_id!==input.requestId)throw labError('STAFF_STALE','Роль изменилась. Обнови список.');
 return {ok:true,duplicate:r.rowsAffected!==1};
}


// An exported JSON copy contains only the validated editable configuration.
// This is an offline reference, not an arbitrary JSON import endpoint.
function backupUtf8(s){
 const out=[];
 for(const c of s){const p=c.codePointAt(0);if(p<128)out.push(p);else if(p<2048)out.push(192|p>>6,128|p&63);else if(p<65536)out.push(224|p>>12,128|p>>6&63,128|p&63);else out.push(240|p>>18,128|p>>12&63,128|p>>6&63,128|p&63);}
 return Uint8Array.from(out);
}
export async function adminBackups(input,ctx){
 const admin=await requireAdmin(ctx);
 try{
  if(input?.action==='backup_list')return await listSettingsBackups(admin,input);
  if(input?.action==='backup_get')return await getSettingsBackup(admin,input.version);
  if(input?.action==='backup_create'){
   const r=await makeSettingsBackup(admin,input);await auditAction(admin,'backup_create',String(r.version));return r;
  }
  if(input?.action==='backup_restore'){
   const r=await applySettingsBackup(admin,input);await auditAction(admin,'backup_restore',String(input.backupVersion)+':'+input.scope+(input.scope==='style'?':'+input.style:''));return r;
  }
  if(input?.action==='backup_export'){
   if(input.confirmed!==true||typeof input.requestId!=='string'||!/^[a-f0-9]{32}$/.test(input.requestId))throw Error('BACKUP_INVALID');
   const b=await getSettingsBackup(admin,input.version);
   const payload={format:'neuromagic-studio-settings-v1',snapshot:b.settings,savedAt:b.createdAt};
   if(!await cache.add('admin:backup:export:'+admin+':'+input.requestId,'1',{ttl:600}))return {duplicate:true};
   if(!adminIds(await kv.get('private:config',{consistent:true})).includes(admin))throw Error('ADMIN_DENIED');
   const r=await api.sendDocument({chat_id:admin,document:new InputFile(backupUtf8(JSON.stringify(payload,null,2)),'neuromagic-settings-v'+b.version+'.json',{type:'application/json'}),caption:'Резервная копия настроек v'+b.version+'. Без ключей API, платежей и балансов. Восстановление — из сохранённых версий в админке.'});
   if(r===false||r?.ok===false)throw Error('BACKUP_UNKNOWN');
   await auditAction(admin,'backup_export',String(b.version));return {sent:true};
  }
  throw Error('BACKUP_INVALID');
 }catch(e){
  const code=['BACKUP_INVALID','BACKUP_NOT_FOUND','BACKUP_CONFLICT','SETTINGS_STALE','SETTINGS_INVALID','MODEL_UNAVAILABLE','ADMIN_DENIED','ECONOMY_BUSY'].includes(e?.message)?e.message:'BACKUP_UNKNOWN';
  throw new EndpointError(code==='MODEL_UNAVAILABLE'?'Старая модель недоступна для текущего ключа OpenAI.':'Операция резервного копирования не подтверждена. Обнови данные.',{code});
 }
}
