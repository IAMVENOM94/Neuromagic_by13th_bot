// Read-only client for an independent external storefront. No checkout
// or Telegram sales are enabled by this module.
const BASE='https://api.yookassa.ru/v3';
export function paymentIdValid(id){return typeof id==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id);}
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
function kopecks(a){if(a?.currency!=='RUB'||typeof a.value!=='string'||!/^(0|[1-9]\d{0,10})\.\d{2}$/.test(a.value))return null;const [r,k]=a.value.split('.');return Number(r)*100+Number(k);}
 // Pure validation, not a payment or wallet mutation. Order must be a
 // server-owned independently created external storefront order.
export function verifyExternalPayment(order,payment,shopId,expectedTest=false){
 if(!order||order.provider!=='yookassa'||order.currency!=='RUB'||!['pending','paid'].includes(order.status)||!Number.isSafeInteger(order.amount_minor)||order.amount_minor<=0||!Number.isSafeInteger(order.credits)||order.credits<1||order.credits>1000||!Number.isSafeInteger(order.user_id)||order.user_id<=0||typeof order.id!=='string'||!paymentIdValid(order.provider_payment_id))return false;
 return payment?.id===order.provider_payment_id&&payment.status==='succeeded'&&payment.paid===true&&payment.test===expectedTest&&payment.recipient?.account_id===shopId&&kopecks(payment.amount)===order.amount_minor&&kopecks(payment.refunded_amount)===0&&payment.metadata?.order_id===order.id;
}
