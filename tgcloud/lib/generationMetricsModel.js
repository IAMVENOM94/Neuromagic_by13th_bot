import {extractUsage} from './economyModel.js';
const valid=n=>Number.isSafeInteger(n)&&n>=0?n:-1;
export const METRIC_INSERT_SQL="INSERT INTO generation_metrics(id,style,status,base_tokens,image_tokens,created_at,delivered) VALUES(:id,:style,:status,:base,:image,:now,0) ON CONFLICT(id) DO NOTHING";
export const METRIC_DELIVER_SQL="UPDATE generation_metrics SET delivered=1 WHERE id=:id";
export const METRIC_GROUP_SQL="SELECT style,count(*) AS terminal,sum(CASE WHEN status='completed' THEN 1 ELSE 0 END) AS completed,sum(delivered) AS delivered,sum(CASE WHEN base_tokens>=0 THEN base_tokens ELSE 0 END) AS base_tokens,sum(CASE WHEN base_tokens>=0 THEN 1 ELSE 0 END) AS base_reported,sum(CASE WHEN image_tokens>=0 THEN image_tokens ELSE 0 END) AS image_tokens,sum(CASE WHEN image_tokens>=0 THEN 1 ELSE 0 END) AS image_reported FROM generation_metrics WHERE created_at BETWEEN :since AND :until GROUP BY style ORDER BY terminal DESC";
export function metricEntry(id,mid,style,data,now=Date.now()){
 if(!Number.isSafeInteger(id)||id<=0||typeof mid!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(mid)||!['completed','failed','cancelled','incomplete'].includes(data?.status))return null;
 const u=extractUsage(data);
 return {':id':id+':'+mid,':style':typeof style==='string'&&/^[a-z0-9_]{1,32}$/.test(style)?style:'unknown',':status':data.status,':base':valid(u.base?.total),':image':valid(u.image?.total),':now':now};
}
