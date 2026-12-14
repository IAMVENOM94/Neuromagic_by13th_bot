import {externalMetadata} from '../tgcloud/lib/externalModel.js';
// Standalone LOCAL demo. No live credentials are read, no external HTTP calls.
import {createServer} from 'node:http';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {openStore,createOrder,bindPayment,processNotification,balance,LIVE_CHECKOUT} from '../payments/checkout.mjs';
import {RUB_PACKAGES} from '../tgcloud/lib/catalogModel.js';
import {paymentIdValid} from '../payments/yookassa.mjs';
const catalog=RUB_PACKAGES.map(p=>({id:p.id,credits:p.credits,price:p.draftRub}));
const assets={'/':['index.html','text/html; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8'],'/app.js':['app.js','text/javascript; charset=utf-8']};
const security={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"};
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8',...security});res.end(JSON.stringify(data));};
async function body(req){
 if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw Error('BAD_BODY');
 let n=0,parts=[];for await(const chunk of req){n+=chunk.length;if(n>4096)throw Error('BAD_BODY');parts.push(chunk);}
 try{return JSON.parse(Buffer.concat(parts).toString('utf8'));}catch{throw Error('BAD_BODY');}
}
function orderView(o){return {id:o.id,packageId:o.package_id,credits:o.credits,price:o.amount_minor/100,status:o.status};}
export function createDemoServer(){
 if(LIVE_CHECKOUT)throw Error('DEMO_REQUIRES_LIVE_DISABLED');
 const db=openStore(),sessions=new Map();
 let origin;
 const server=createServer(async(req,res)=>{
  try{
   if(!origin||req.headers.host!==new URL(origin).host)return json(res,403,{error:'INVALID_HOST'});
   const path=new URL(req.url,origin).pathname;
   if(req.method==='GET'&&Object.hasOwn(assets,path)){
    const [file,type]=assets[path];const data=await readFile(new URL('./public/'+file,import.meta.url));
    res.writeHead(200,{'Content-Type':type,...security});return res.end(data);
   }
   if(!path.startsWith('/api/'))return json(res,404,{error:'NOT_FOUND'});
   const token=/(?:^|;\s*)nm_demo=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie||'')?.[1];
   const session=token&&sessions.get(token);
   if(req.method==='GET'&&path==='/api/session'){
    let s=session;
    if(!s||s.expires<Date.now()){
     for(const [k,v] of sessions)if(v.expires<Date.now())sessions.delete(k);
     if(sessions.size>=500)return json(res,429,{error:'DEMO_LIMIT'});
     let uid;do{uid=randomBytes(6).readUIntBE(0,6)+1;}while([...sessions.values()].some(x=>x.uid===uid));
     const key=randomBytes(32).toString('hex');s={uid,expires:Date.now()+3600000,requests:0};sessions.set(key,s);
     res.setHeader('Set-Cookie','nm_demo='+key+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=3600');
    }
    const orders=db.prepare('SELECT * FROM external_orders WHERE user_id=? ORDER BY created_at DESC LIMIT 20').all(s.uid).map(orderView);
    return json(res,200,{mode:'demo',catalog,balance:balance(db,s.uid),orders});
   }
   if(!session||session.expires<Date.now())return json(res,401,{error:'SESSION_REQUIRED'});
   if(req.method==='POST'&&req.headers.origin!==origin)return json(res,403,{error:'INVALID_ORIGIN'});
   if(req.method==='POST'&&++session.requests>80)return json(res,429,{error:'DEMO_LIMIT'});
   if(req.method==='POST'&&path==='/api/orders'){
    const p=await body(req);
    if(!p||typeof p.packageId!=='string'||!paymentIdValid(p.requestKey))return json(res,400,{error:'INVALID_ORDER'});
    const o=createOrder(db,session.uid,p.packageId,p.requestKey);
    return json(res,200,{order:orderView(o)});
   }
   const match=/^\/api\/orders\/([0-9a-f-]{36})(\/simulate)?$/.exec(path);
   if(match&&paymentIdValid(match[1])){
    let o=db.prepare('SELECT * FROM external_orders WHERE id=? AND user_id=?').get(match[1],session.uid);
    if(!o)return json(res,404,{error:'NOT_FOUND'});
    if(req.method==='GET'&&!match[2])return json(res,200,{order:orderView(o),balance:balance(db,session.uid)});
    if(req.method==='POST'&&match[2]){
     // Only a server-created synthetic payment, never a browser-supplied receipt.
     if(o.status==='draft')o=bindPayment(db,o.id,randomUUID());
     const id=o.provider_payment_id;
     const shop='999999999';
     const synthetic={id,status:'succeeded',paid:true,test:true,recipient:{account_id:shop},amount:{value:(o.amount_minor/100).toFixed(2),currency:'RUB'},refunded_amount:{value:'0.00',currency:'RUB'},metadata:externalMetadata(o),payment_method:{type:'bank_card'}};
     const result=await processNotification(db,{type:'notification',event:'payment.succeeded',object:{id}},{payment:async requested=>{if(requested!==id)throw Error('DEMO_ID');return synthetic;}},shop,true);
     o=db.prepare('SELECT * FROM external_orders WHERE id=?').get(o.id);
     return json(res,200,{mode:'demo',result:result.status,order:orderView(o),balance:balance(db,session.uid)});
    }
   }
   return json(res,404,{error:'NOT_FOUND'});
  }catch(e){const code=['INVALID_ORDER','REQUEST_CONFLICT','BAD_BODY'].includes(e?.message)?e.message:null;return json(res,code?400:500,{error:code||'DEMO_ERROR'});}
 });
 server.on('close',()=>db.close());
 return {server,async listen(port=0){await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});origin='http://127.0.0.1:'+server.address().port;return origin;}};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const app=createDemoServer();
 const port=Number(process.env.PORT||8787);
 console.log('Neuromagic local demo: '+await app.listen(port)+' — no real charges');
}
