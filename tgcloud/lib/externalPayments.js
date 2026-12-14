import {api,db,kv,fetch} from 'sdk';
import {adminIds} from './accountModel.js';
import {encodeBase64} from './base64.js';
import {EXTERNAL_SALES} from './externalModel.js';
import {reconcileExternal} from './externalSettlement.js';
const send=(id,text)=>api.sendMessage({chat_id:id,text});
// Only the trusted Serverless task or administrator calls this function.
export async function syncSbp(paymentId){
 if(!EXTERNAL_SALES)return {status:'disabled'};
 const config=await kv.get('private:yookassa');
 if(typeof config?.shopId!=='string'||!/^\d{1,20}$/.test(config.shopId)||typeof config.secret!=='string'||!/^live_\S+$/.test(config.secret))throw Error('YOOKASSA_CONFIG');
 const auth='Basic '+encodeBase64(new TextEncoder().encode(config.shopId+':'+config.secret));
 return reconcileExternal({db,shopId:config.shopId,paymentId,readPayment:async paymentId=>{
  const response=await fetch('https://api.yookassa.ru/v3/payments/'+paymentId,{method:'GET',headers:{Authorization:auth,Accept:'application/json',},redirect:'error'});
  if(!response.ok)throw Error('YOOKASSA_READ_FAILED');return response.json();
 }});
}
export async function reconcileSbp(id,paymentId){
 if(!adminIds(await kv.get('private:config')).includes(id))return send(id,'Нет доступа.');
 try{
  const r=await syncSbp(paymentId);
  if(r.status==='disabled')return send(id,'Сверка СБП с реальным балансом выключена до запуска продаж.');
  return send(id,r.status==='review'?'Платёж требует ручной проверки.':'Сверка: '+r.status+'. Генераций: '+r.credits);
 }catch{return send(id,'Сверка не завершена. Повтори проверку, не создавая новый платёж.');}
}
