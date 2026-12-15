import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,randomUUID} from 'node:crypto';
import {request} from 'node:http';
import {verifyTelegramInitData} from './telegram-auth.mjs';
import {createMiniAppServer} from './miniapp.mjs';
const botId='12345',origin='https://preview.example.com';
const {publicKey,privateKey}=generateKeyPairSync('ed25519');
function assertion(userId=42,date=Math.floor(Date.now()/1000),forBot=botId){
 const pairs={auth_date:String(date),query_id:'test',user:JSON.stringify({id:userId,first_name:'Test'})};
 const data=forBot+':WebAppData\n'+Object.entries(pairs).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>k+'='+v).join('\n');
 return new URLSearchParams({...pairs,hash:'a'.repeat(64),signature:sign(null,Buffer.from(data),privateKey).toString('base64url')}).toString();
}
const auth=(raw,id)=>verifyTelegramInitData(raw,id,{key:publicKey});
test('Telegram auth accepts a fresh signed identity and rejects tampering, replay beyond TTL and wrong bot',()=>{
 const raw=assertion();assert.deepEqual(auth(raw,botId),{userId:42});
 const modified=new URLSearchParams(raw);modified.set('user',JSON.stringify({id:99}));assert.equal(auth(modified.toString(),botId),null);
 assert.equal(auth(raw,'54321'),null);assert.equal(auth(assertion(42,Math.floor(Date.now()/1000)-601),botId),null);
 assert.equal(auth(raw+'&user=%7B%22id%22%3A99%7D',botId),null);assert.equal(auth(assertion(0),botId),null);
});
test('Mini App shows server prices; only signed account can create drafts and payments stay disabled',async()=>{
 const server=createMiniAppServer({origin,filename:':memory:',botId,authenticate:auth});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const addr='http://127.0.0.1:'+server.address().port;
 const call=(path,data,siteOrigin=origin)=>new Promise((resolve,reject)=>{
  const req=request(addr+path,{method:data===undefined?'GET':'POST',headers:{host:'preview.example.com',...(data===undefined?{}:{origin:siteOrigin,'content-type':'application/json'})}},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve({status:res.statusCode,text:Buffer.concat(chunks).toString(),json:()=>JSON.parse(Buffer.concat(chunks).toString())}));});req.on('error',reject);req.end(data===undefined?undefined:JSON.stringify(data));
 });
 try{
  assert.match((await call('/miniapp')).text,/Оплата через/);
  const c=(await call('/api/miniapp/catalog')).json();assert.equal(c.live,false);assert.equal(c.catalog.find(x=>x.id==='start').price,149);
  assert.equal((await call('/api/miniapp/orders',{packageId:'start',userId:42,requestKey:randomUUID()})).status,401);
  const data={initData:assertion(),packageId:'start',requestKey:randomUUID(),price:1,userId:99};
  assert.equal((await call('/api/miniapp/orders',data,'https://evil.example')).status,403);
  const a=(await call('/api/miniapp/orders',data)).json().order;assert.equal(a.price,149);assert.equal(a.credits,5);assert.equal(a.status,'draft');
  assert.equal((await call('/api/miniapp/orders',data)).json().order.id,a.id);
  assert.equal((await call('/api/miniapp/orders',{...data,packageId:'vip'})).status,409);
  assert.equal((await call('/api/miniapp/session',{initData:assertion(99)})).json().orders.length,0);
  assert.equal((await call('/api/miniapp/checkout',{initData:assertion(99),orderId:a.id})).status,404);
  const checkout=await call('/api/miniapp/checkout',{initData:assertion(),orderId:a.id});assert.equal(checkout.status,409);assert.equal(checkout.json().result.status,'disabled');
 }finally{await new Promise(r=>server.close(r));}
});

test('admin HTTP endpoints reject unsigned clients, wrong roles and missing bridge token',async()=>{
 const secret='c'.repeat(64),server=createMiniAppServer({origin,filename:':memory:',botId,authenticate:auth,adminIds:[42],adminSyncSecret:secret});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const addr='http://127.0.0.1:'+server.address().port;
 const call=(path,data,headers={})=>new Promise((resolve,reject)=>{
  const req=request(addr+path,{method:data===undefined?'GET':'POST',headers:{host:'preview.example.com',origin,'content-type':'application/json',...headers}},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve({status:res.statusCode,text:Buffer.concat(chunks).toString()}));});req.on('error',reject);req.end(data===undefined?undefined:JSON.stringify(data));
 });
 try{
  assert.match((await call('/admin')).text,/Панель администратора/);
  const snapshot={owner:42,generatedAt:Date.now(),userCount:1,paused:false,stars:1,rubMinor:0,starsPurchases:1,rubPurchases:0,users:[{id:12,username:'test_user',usernameKnown:true,free:2,paid:3,total:5,completed:0,admin:false,active:true}]};
  assert.equal((await call('/api/admin/publish',snapshot)).status,403);
  assert.equal((await call('/api/admin/publish',snapshot,{authorization:'Bearer '+secret})).status,200);
  assert.equal((await call('/api/admin/dashboard',{userId:42})).status,401);
  assert.equal((await call('/api/admin/dashboard',{initData:assertion(43)})).status,403);
  assert.equal((await call('/api/admin/dashboard',{initData:assertion()},{origin:'https://evil.example'})).status,403);
  const ok=await call('/api/admin/dashboard',{initData:assertion()});
  assert.equal(ok.status,200);assert.equal(JSON.parse(ok.text).users[0].total,5);
 }finally{await new Promise(r=>server.close(r));}
});
