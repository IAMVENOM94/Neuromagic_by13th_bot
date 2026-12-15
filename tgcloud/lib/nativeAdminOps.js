import {db,kv,EndpointError} from 'sdk';
import {authorizedAdmin} from './nativeAdminModel.js';
import {setStudioPauseFromWeb} from './economy.js';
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
