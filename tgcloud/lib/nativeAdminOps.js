import {db,kv,api,cache,InputFile,EndpointError} from 'sdk';
import {authorizedAdmin} from './nativeAdminModel.js';
import {setStudioPauseFromWeb,studioSettingsView,saveStudioSettings} from './economy.js';
import {salesWindow,summarizeSales,SALES_GROUP_SQL,SALES_RECENT_SQL,ERROR_COUNT_SQL,ERROR_RECENT_SQL,ERROR_TTL_MS} from './adminOpsModel.js';
async function requireAdmin(ctx){
 if(!authorizedAdmin(await kv.get('private:config',{consistent:true}),ctx))throw new EndpointError('Доступ только администраторам.',{code:'ADMIN_DENIED'});
 return ctx.initData.user.id;
}
export async function readAdminInsights(input,ctx){
 await requireAdmin(ctx);
 let window;try{window=salesWindow(input?.days??7);}catch{throw new EndpointError('Некорректный период.',{code:'INVALID_PERIOD'});}
 const params={':since':window.since,':until':window.until},errParams={':since':Date.now()-ERROR_TTL_MS};
 const [groups,recent,errorCount,errors]=await Promise.all([db.all(SALES_GROUP_SQL,params),db.all(SALES_RECENT_SQL,params),db.get(ERROR_COUNT_SQL,errParams),db.all(ERROR_RECENT_SQL,errParams)]);
 return {days:input?.days??7,generatedAt:Date.now(),sales:summarizeSales(groups),recent,errorCount:errorCount.n,errors};
}
export async function changeAdminPause(input,ctx){
 const id=await requireAdmin(ctx);
 if(typeof input?.paused!=='boolean'||typeof input?.expectedPaused!=='boolean'||!Number.isSafeInteger(input?.expectedVersion)||input.expectedVersion<0)throw new EndpointError('Некорректная операция.',{code:'PAUSE_INVALID'});
 try{return await setStudioPauseFromWeb(id,input);}
 catch(e){const code=['PAUSE_STALE','PAUSE_INVALID','ECONOMY_BUSY','ADMIN_DENIED'].includes(e?.message)?e.message:'PAUSE_UNKNOWN';throw new EndpointError('Состояние не подтверждено. Обнови данные перед новой операцией.',{code});}
}

import {reportWindow,normalizeTrend,ratio,TREND_SQL,MONTH_TREND_SQL,REPEAT_PURCHASE_SQL,REPEAT_GENERATION_SQL,D7_SQL,METRIC_START_SQL,REF_SUMMARY_SQL,REF_LEADERS_SQL,analyticsWorkbook} from './adminOpsModel.js';
import {METRIC_GROUP_SQL} from './generationMetricsModel.js';
async function collect(days){
 const now=Date.now();let w;try{w=reportWindow(days,now);}catch{throw new EndpointError('Некорректный период.',{code:'INVALID_PERIOD'});}
 const p={':since':w.since,':until':w.until},activity={':firstday':w.firstday,':until':w.until};
 const [trend,buyers,usage,d7,start,refs,leaders]=await Promise.all([
 db.all(days===0?MONTH_TREND_SQL:TREND_SQL,p),db.get(REPEAT_PURCHASE_SQL,p),db.get(REPEAT_GENERATION_SQL,activity),db.get(D7_SQL,{...activity,':today':w.today}),db.get(METRIC_START_SQL),db.get(REF_SUMMARY_SQL,p),db.all(REF_LEADERS_SQL,p)]);
 return {days,generatedAt:now,trend:normalizeTrend(trend,days,now),retention:{buyers:buyers.buyers,repeatBuyers:buyers.repeat_buyers,repeatPurchaseRate:ratio(buyers.repeat_buyers,buyers.buyers),active:usage.active,returning:usage.returning_users,returnRate:ratio(usage.returning_users,usage.active),eligible:d7.eligible,returned:d7.returned,d7Rate:ratio(d7.returned,d7.eligible),firstRecordedAt:start.first_at??null},referral:{...refs,conversion:ratio(refs.buyers,refs.invited),leaders}};
}
export async function readAnalytics(input,ctx){await requireAdmin(ctx);return collect(input?.days??7);}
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
 return {sent:true};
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
 try{return await saveStudioSettings(admin,input);}
 catch(e){const code=['SETTINGS_STALE','SETTINGS_INVALID','MODEL_UNAVAILABLE','ECONOMY_BUSY','ADMIN_DENIED'].includes(e?.message)?e.message:'SETTINGS_UNKNOWN';throw new EndpointError(code==='MODEL_UNAVAILABLE'?'Модель недоступна для текущего ключа OpenAI.':'Настройка не подтверждена. Обнови данные перед повтором.',{code});}
}
