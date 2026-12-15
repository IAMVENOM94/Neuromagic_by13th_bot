import {db,kv,EndpointError} from 'sdk';
import {authorizedAdmin} from './nativeAdminModel.js';
import {salesWindow} from './adminOpsModel.js';
import {metricEntry,METRIC_INSERT_SQL,METRIC_DELIVER_SQL,METRIC_GROUP_SQL} from './generationMetricsModel.js';
export async function recordMetric(id,mid,style,data){
 const entry=metricEntry(id,String(mid),style,data);
 if(entry)try{await db.run(METRIC_INSERT_SQL,entry);}catch{}
}
export async function markMetricDelivered(id,mid){try{await db.run(METRIC_DELIVER_SQL,{':id':id+':'+mid});}catch{}}
export async function readMetrics(input,ctx){
 if(!authorizedAdmin(await kv.get('private:config',{consistent:true}),ctx))throw new EndpointError('Доступ только администраторам.',{code:'ADMIN_DENIED'});
 let window;try{window=salesWindow(input?.days??7);}catch{throw new EndpointError('Некорректный период.',{code:'INVALID_PERIOD'});}
 return {rows:await db.all(METRIC_GROUP_SQL,{':since':window.since,':until':window.until})};
}
