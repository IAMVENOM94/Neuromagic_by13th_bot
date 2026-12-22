import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {once} from 'node:events';
import {verifyInitData,normalizeUpdate,menu,readConfig,createServer,maxRequest,maxApiFetch,validateDraft} from './server.mjs';

const config={token:'synthetic-token',secret:'a'.repeat(48),botUsername:'example_bot',miniAppEnabled:true};
const signed=(fields,token=config.token)=>{
  const data=Object.entries(fields).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>k+'='+v).join('\n');
  const hash=createHmac('sha256',createHmac('sha256','WebAppData').update(token).digest()).update(data).digest('hex');
  return new URLSearchParams({...fields,hash}).toString();
};
const now=Math.floor(Date.now()/1000);
const valid={auth_date:String(now),user:JSON.stringify({id:42,first_name:'Николай + test'}),query_id:'test'};
const update=(text='/id',type='dialog')=>({update_type:'message_created',message:{sender:{user_id:42,is_bot:false},recipient:{chat_type:type},body:{text}}});

test('MAX signature, Cyrillic and platform identity',()=>{
  assert.deepEqual(verifyInitData(signed(valid),config.token,now),{platform:'max',id:'42',firstName:'Николай + test'});
});
test('Reject tampering, wrong token, duplicate fields and invalid timestamp',()=>{
  const raw=signed(valid);
  for(const candidate of [raw.replace('42','43'),signed(valid,'wrong'),raw+'&auth_date='+now,signed({...valid,auth_date:String(now-3601)}),signed({...valid,auth_date:String(now+31)}),signed({...valid,user:'{"id":9007199254740992}'})])
    assert.equal(verifyInitData(candidate,config.token,now),null);
});
test('Require credentials, ignore group messages and bots',()=>{
  assert.throws(()=>readConfig({}));
  assert.equal(normalizeUpdate(update('/id','chat')),null);
  const m=update();m.message.sender.is_bot=true;
  assert.equal(normalizeUpdate(m),null);
  assert.equal(normalizeUpdate(update('Мой ID')).command,'/id');
  assert.equal(normalizeUpdate({update_type:'bot_started',user:{user_id:42}}).command,'/start');
});
test('Mini App button gated until configured',()=>{
  assert.equal(menu(config).attachments[0].payload.buttons[0][0].type,'open_app');
  assert.equal(menu({...config,miniAppEnabled:false}).attachments[0].payload.buttons[0][0].type,'message');
});
test('Webhook and session endpoints: fail closed, no real API calls',async t=>{
  const calls=[];
  const server=createServer(config,{fetcher:async(url,options)=>{
    calls.push({url,options});
    return new Response(JSON.stringify({message:{body:{mid:'fake'}}}),{status:200});
  }});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>server.close());
  const base='http://127.0.0.1:'+server.address().port;
  const post=(path,body,headers={})=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
  assert.equal((await fetch(base+'/health')).status,200);
  assert.equal((await fetch(base+'/miniapp')).status,200);
  assert.equal((await post('/webhooks/max',update())).status,403);
  assert.equal(calls.length,0);
  assert.equal((await post('/webhooks/max',update('/id','chat'),{'X-Max-Bot-Api-Secret':config.secret})).status,200);
  assert.equal(calls.length,0);
  assert.equal((await post('/webhooks/max',update(),{'X-Max-Bot-Api-Secret':config.secret})).status,200);
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,'https://platform-api2.max.ru/messages?user_id=42');
  assert.equal(calls[0].options.headers.Authorization,config.token);
  assert.match(JSON.parse(calls[0].options.body).text,/MAX ID: 42/);
  assert.equal((await post('/api/max/session',{initData:'user=42'})).status,401);
  const response=await post('/api/max/session',{initData:signed(valid)});
  assert.equal(response.status,200);
  const data=await response.json();
  assert.equal(data.account.id,'42');
  assert.deepEqual(data.capabilities,{generation:false,payments:false,accountLink:false,draftPreview:true});
});
test('MAX API refuses failure payload and non-200',async()=>{
  for(const response of [new Response('{"success":false}'),new Response('{}',{status:401})])
    await assert.rejects(maxRequest(config.token,'/me',{fetcher:async()=>response}));
});

test('Scoped MAX TLS refuses foreign origins before loading certificates or connecting',async()=>{
  await assert.rejects(maxApiFetch('https://example.com/me'),/Invalid MAX API origin/);
  await assert.rejects(maxApiFetch('https://user@platform-api2.max.ru/me'),/Invalid MAX API origin/);
  await assert.rejects(maxApiFetch('http://platform-api2.max.ru/me'),/Invalid MAX API origin/);
});

test('Only known styles and valid photo drafts; custom requires details',()=>{
 const draft={style:'magic',variant:'wolf',intensity:'medium',aspect:'9:16',photoCount:2,resultCount:1,details:'  золотой свет  '};
 assert.equal(validateDraft(draft).details,'золотой свет');
 for(const x of [{style:'unknown'},{variant:'unknown'},{photoCount:6},{photoCount:0},{resultCount:0},{aspect:'2:7'},{style:'custom',variant:'',details:' '},{intensity:'bad'}])assert.equal(validateDraft({...draft,...x}),null);
 assert.equal(validateDraft({...draft,style:'custom',variant:'',details:'Мой запрос'}).style,'custom');
});
test('Draft endpoint validates session, never submits or charges',async t=>{
 let calls=0; const server=createServer(config,{fetcher:async()=>{calls++;throw Error('unexpected');}});
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
 const url='http://127.0.0.1:'+server.address().port+'/api/max/draft';
 const draft={style:'magic',variant:'wolf',intensity:'medium',aspect:'9:16',photoCount:2,resultCount:1,details:'test'};
 const send=body=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 assert.equal((await send({initData:'user=42',draft})).status,401);
 assert.equal((await send({initData:signed(valid),draft:{...draft,photoCount:9}})).status,400);
 const res=await send({initData:signed(valid),draft});assert.equal(res.status,200);
 const data=await res.json();assert.equal(data.status,'validated');assert.equal(data.submitted,false);assert.equal(data.charged,false);assert.equal(calls,0);
});
test('wallet endpoint authenticates MAX identity, ignores fabricated wallet ID and refuses public credit',async t=>{
  const ids=[];const wallet={account:async id=>{ids.push(id);return {paid:7,bonus:3};}};
  const server=createServer(config,{wallet});
  server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
  const post=(path,body)=>fetch('http://127.0.0.1:'+server.address().port+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.equal((await post('/api/max/wallet',{initData:'user=42'})).status,401);
  assert.deepEqual(ids,[]);
  const res=await post('/api/max/wallet',{initData:signed(valid),userId:'999',paid:999});
  assert.equal(res.status,200);assert.deepEqual(await res.json(),{platform:'max',balance:{paid:7,bonus:3},paymentsEnabled:false});
  assert.deepEqual(ids,['42']);
  assert.equal((await post('/api/max/credit',{initData:signed(valid),paid:999})).status,404);
});
test('wallet storage failure is not reported as zero balance',async t=>{
  const server=createServer(config,{wallet:{account:async()=>{throw Error('unavailable');}}});
  server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
  const res=await fetch('http://127.0.0.1:'+server.address().port+'/api/max/wallet',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:signed(valid)})});
  assert.equal(res.status,503);assert.deepEqual(await res.json(),{error:'WALLET_UNAVAILABLE'});
});
test('YDB readiness check is secret protected and fails closed',async t=>{
  let checks=0;const server=createServer(config,{wallet:{check:async()=>{checks++;return true;}}});
  server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
  const url='http://127.0.0.1:'+server.address().port+'/internal/ydb-check';
  const post=secret=>fetch(url,{method:'POST',headers:{'X-Max-Bot-Api-Secret':secret}});
  assert.equal((await post('bad')).status,403);assert.equal(checks,0);
  assert.deepEqual(await (await post(config.secret)).json(),{ok:true,storage:'ydb',verifiedTables:4});
  assert.equal(checks,1);
});
