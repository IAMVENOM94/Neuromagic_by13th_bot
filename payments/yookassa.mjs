// Read-only client for an independent external storefront. No checkout
// or Telegram sales are enabled by this module.
const BASE='https://api.yookassa.ru/v3';
import {paymentIdValid} from '../tgcloud/lib/externalModel.js';
export {paymentIdValid,verifyExternalPayment} from '../tgcloud/lib/externalModel.js';
export function createReadClient({shopId,secret,fetchImpl=fetch}){
 if(typeof shopId!=='string'||!/^\d{1,20}$/.test(shopId)||typeof secret!=='string'||secret.length<10||/\s/.test(secret))throw Error('YOOKASSA_CONFIG_INVALID');
 const authorization='Basic '+Buffer.from(shopId+':'+secret,'utf8').toString('base64');
 async function get(path){
  let r;try{r=await fetchImpl(BASE+path,{method:'GET',headers:{Authorization:authorization,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(20000)});}catch{throw Error('YOOKASSA_NETWORK');}
  if(!r.ok)throw Error('YOOKASSA_HTTP_'+(Number.isInteger(r.status)?r.status:500));
  try{return await r.json();}catch{throw Error('YOOKASSA_RESPONSE');}
 }
 return {
  async check(){const data=await get('/payments?limit=1');if(data?.type!=='list'||!Array.isArray(data.items))throw Error('YOOKASSA_RESPONSE');return {authenticated:true};},
  async payment(id){if(!paymentIdValid(id))throw Error('YOOKASSA_PAYMENT_ID');const data=await get('/payments/'+encodeURIComponent(id));if(data?.id!==id)throw Error('YOOKASSA_RESPONSE');return data;}
 };
}
