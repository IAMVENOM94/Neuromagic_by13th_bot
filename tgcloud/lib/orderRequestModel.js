import {publicPackage} from './catalogModel.js';
export function requestSpec(uid,packageId,callbackId,now=Date.now()){
 const p=publicPackage(packageId);
 if(!p||!Number.isSafeInteger(uid)||uid<1||typeof callbackId!=='string'||!/^\d{1,32}$/.test(callbackId)||!Number.isSafeInteger(now))throw Error('INVALID_REQUEST');
 return {id:'rq_'+callbackId,userId:uid,packageId:p.id,credits:p.credits,amountMinor:p.draftRub*100,createdAt:now};
}
export function validRequestId(id){return typeof id==='string'&&/^rq_\d{1,32}$/.test(id);}
export const CREATE_REQUEST_SQL=`
INSERT INTO order_requests(id,user_id,package_id,credits,amount_minor,currency,status,created_at)
SELECT :id,:uid,:package,:credits,:amount,'RUB','requested',:now
WHERE NOT EXISTS(SELECT 1 FROM order_requests WHERE user_id=:uid AND status='requested')
AND (SELECT count(*) FROM order_requests WHERE user_id=:uid AND created_at>=:since)<5
ON CONFLICT(id) DO NOTHING`;
export const CANCEL_REQUEST_SQL="UPDATE order_requests SET status='cancelled' WHERE id=:id AND user_id=:uid AND status='requested'";
export const USER_REQUESTS_SQL="SELECT id,package_id,credits,amount_minor,status,created_at FROM order_requests WHERE user_id=:uid ORDER BY created_at DESC LIMIT 10";
export const ADMIN_REQUESTS_SQL="SELECT id,user_id,package_id,credits,amount_minor,status,created_at FROM order_requests WHERE status='requested' ORDER BY created_at DESC LIMIT 15";
export function requestLabel(row){
 return row.credits+(row.credits===1?' генерация':' генераций')+' · '+(row.amount_minor/100).toLocaleString('ru-RU')+' ₽';
}
