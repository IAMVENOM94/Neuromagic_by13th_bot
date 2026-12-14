import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createDemoServer} from './server.mjs';
test('local storefront: same-origin demo checkout, isolation and replay safety',async()=>{
 const app=createDemoServer(),base=await app.listen();
 try{
  const html=await fetch(base);assert.equal(html.status,200);assert.match(await html.text(),/Демонстрационная витрина/);
  const a=await fetch(base+'/api/session'),cookie=a.headers.get('set-cookie').split(';')[0],catalog=await a.json();
  assert.equal(catalog.mode,'demo');assert.deepEqual(catalog.catalog.map(p=>p.id),['start','magic','premium','vip']);
  const call=(path,data,ck=cookie,origin=base)=>fetch(base+path,{method:'POST',headers:{cookie:ck,origin,'content-type':'application/json'},body:JSON.stringify(data)});
  const key=randomUUID();
  const order=(await (await call('/api/orders',{packageId:'start',requestKey:key,price:1,userId:2})).json()).order;
  assert.equal(order.price,149);
  assert.equal((await (await call('/api/orders',{packageId:'start',requestKey:key})).json()).order.id,order.id);
  const path='/api/orders/'+order.id+'/simulate';
  assert.equal((await call(path,{},cookie,'https://evil.example')).status,403);
  const other=(await fetch(base+'/api/session')).headers.get('set-cookie').split(';')[0];
  assert.equal((await call(path,{},other)).status,404);
  assert.equal((await call(path,{},'')).status,401);
  const first=await (await call(path,{})).json(),second=await (await call(path,{})).json();
  assert.equal(first.balance,5);assert.equal(second.balance,5);assert.equal(second.result,'already_credited');
  assert.equal((await (await fetch(base+'/api/session',{headers:{cookie:other}})).json()).balance,0);
  assert.equal((await fetch(base+'/webhooks/yookassa',{method:'POST'})).status,404);
 }finally{await new Promise(resolve=>app.server.close(resolve));}
});