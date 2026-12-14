import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {request as httpRequest} from 'node:http';
import {createStaging} from './staging.mjs';
import {createSandboxClient,checkoutLink} from './sandbox.mjs';
test('sandbox refuses live key and unsafe redirects',()=>{
 assert.throws(()=>createSandboxClient({shopId:'123',secret:'live_abcdefghijklmnop'}),/SANDBOX_KEY_REQUIRED/);
 assert.equal(checkoutLink('https://yoomoney.ru.evil.test/pay'),null);
 assert.ok(checkoutLink('https://yoomoney.ru/checkout'));
});
test('private staging persists orders and uses sandbox API only, repeat check is idempotent',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'nm-stage-')),filename=join(dir,'db.sqlite'),origin='https://preview.example.com',password='private-staging-password-12345';
 let created=0,providerPayment,orderKey;
 const client=createSandboxClient({shopId:'123',secret:'test_abcdefghijklmnop',fetchImpl:async(url,opts)=>{
  if(opts.method==='POST'){
   created++;orderKey=opts.headers['Idempotence-Key'];
   const data=JSON.parse(opts.body);assert.equal(data.payment_method_data.type,'bank_card');
   providerPayment={id:'2419a771-000f-5000-9000-1edaf29243f2',test:true,paid:false,status:'pending',recipient:{account_id:'123'},amount:data.amount,metadata:data.metadata,payment_method:{type:data.payment_method_data.type},confirmation:{confirmation_url:'https://yoomoney.ru/checkout'}};
   return {ok:true,json:async()=>providerPayment};
  }
  assert.equal(url,'https://api.yookassa.ru/v3/payments/'+providerPayment.id);
  return {ok:true,json:async()=>providerPayment};
 }});
 let s,base;
 async function start(){s=createStaging({origin,password,filename,client});await new Promise(r=>s.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+s.address().port;}
 async function stop(){if(s){const old=s;s=null;await new Promise(r=>old.close(r));}}
 async function call(path,data,auth=true,from=origin){
  return new Promise((resolve,reject)=>{
   const headers={host:'preview.example.com',...(auth?{authorization:'Basic '+Buffer.from('owner:'+password).toString('base64')}:{ }),...(data===undefined?{}:{origin:from,'content-type':'application/json'})};
   const req=httpRequest(base+path,{method:data===undefined?'GET':'POST',headers},res=>{
    const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve({status:res.statusCode,json:async()=>JSON.parse(Buffer.concat(chunks).toString())}));res.on('error',reject);
   });req.on('error',reject);req.end(data===undefined?undefined:JSON.stringify(data));
  });
 }
 try{
  await start();
  assert.equal((await call('/api/session',undefined,false)).status,401);
  assert.equal((await call('/api/orders',{},true,'https://evil.example')).status,403);
  const o=(await (await call('/api/orders',{packageId:'start',requestKey:randomUUID(),price:1})).json()).order;
  assert.equal(o.price,149);
  const path='/api/orders/'+o.id;
  const checkout=await (await call(path+'/checkout',{})).json();
  assert.equal(checkout.result.status,'pending');assert.equal(orderKey,o.id);assert.equal(created,1);
  await stop();await start();
  assert.equal((await (await call('/api/session')).json()).orders[0].id,o.id);
  await call(path+'/checkout',{});assert.equal(created,1);
  providerPayment={...providerPayment,status:'succeeded',paid:true,refunded_amount:{currency:'RUB',value:'0.00'}};
  const first=await (await call(path+'/check',{})).json(),second=await (await call(path+'/check',{})).json();
  assert.equal(first.balance,5);assert.equal(second.balance,5);
  assert.equal((await call(path+'/simulate',{})).status,404);
 }finally{await stop();await rm(dir,{recursive:true,force:true});}
});
