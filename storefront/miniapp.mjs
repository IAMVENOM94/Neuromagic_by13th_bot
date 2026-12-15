// A dedicated, preview-only Telegram Mini App host. Never opens a real checkout.
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {verifyTelegramInitData} from './telegram-auth.mjs';
import {createAdminApi} from './admin-api.mjs';
import {RUB_PACKAGES} from '../tgcloud/lib/catalogModel.js';
import {openStore,createOrder,LIVE_CHECKOUT} from '../payments/checkout.mjs';
import {beginLiveCheckout} from '../payments/live-checkout.mjs';
import {paymentIdValid} from '../payments/yookassa.mjs';
const catalog=RUB_PACKAGES.map(p=>({id:p.id,credits:p.credits,price:p.draftRub}));
const assets={'/admin':['admin.html','text/html; charset=utf-8'],'/admin.js':['admin.js','text/javascript; charset=utf-8'],'/admin.css':['admin.css','text/css; charset=utf-8'],'/miniapp':['miniapp.html','text/html; charset=utf-8'],'/miniapp.js':['miniapp.js','text/javascript; charset=utf-8'],'/miniapp.css':['miniapp.css','text/css; charset=utf-8']};
const security={'Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'self' https://telegram.org; style-src 'self'; connect-src 'self'; frame-ancestors https://web.telegram.org https://*.telegram.org; base-uri 'none'; form-action 'none'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'};
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8',...security});res.end(JSON.stringify(data));};
const view=o=>({id:o.id,packageId:o.package_id,credits:o.credits,price:o.amount_minor/100,status:o.status});
async function body(req,maxBytes=12288){if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw Error('BAD_BODY');let len=0,parts=[];for await(const p of req){len+=p.length;if(len>maxBytes)throw Error('BAD_BODY');parts.push(p);}try{return JSON.parse(Buffer.concat(parts).toString());}catch{throw Error('BAD_BODY');}}
export function createMiniAppServer({origin,filename,botId,authenticate=verifyTelegramInitData,adminIds=[],adminSyncSecret}){
 if(LIVE_CHECKOUT)throw Error('MINIAPP_PREVIEW_ONLY');
 const site=new URL(origin);
 if(site.protocol!=='https:'||site.pathname!=='/'||site.username||site.password||site.search||site.hash||!/^\d{1,20}$/.test(botId||'')||!filename)throw Error('MINIAPP_CONFIG');
 const admin=createAdminApi({adminIds,syncSecret:adminSyncSecret});
 const db=openStore(filename);db.exec('PRAGMA busy_timeout=5000;');
 const server=createServer({requestTimeout:15000,headersTimeout:10000,maxHeaderSize:12288},async(req,res)=>{
  try{
   if(req.headers.host!==site.host)return json(res,403,{error:'INVALID_HOST'});
   const path=new URL(req.url,site.origin).pathname;
   if(req.method==='GET'&&(Object.hasOwn(assets,path)||path==='/')){
    const [file,type]=assets[path]||assets['/miniapp'];res.writeHead(200,{'Content-Type':type,...security});return res.end(await readFile(new URL('./public/'+file,import.meta.url)));
   }
   if(req.method==='GET'&&path==='/api/miniapp/catalog')return json(res,200,{catalog,live:false});
   if(req.method==='POST'&&path==='/api/admin/publish'){
    const result=admin.publish(req.headers.authorization,await body(req,131072));
    return json(res,result.status,result.data);
   }
   if(req.method==='POST'&&path==='/api/admin/dashboard'){
    if(req.headers.origin!==site.origin)return json(res,403,{error:'INVALID_ORIGIN'});
    const p=await body(req),result=admin.read(authenticate(p?.initData,botId));
    return json(res,result.status,result.data);
   }
   if(req.method!=='POST'||!['/api/miniapp/session','/api/miniapp/orders','/api/miniapp/checkout'].includes(path))return json(res,404,{error:'NOT_FOUND'});
   if(req.headers.origin!==site.origin)return json(res,403,{error:'INVALID_ORIGIN'});
   const p=await body(req),identity=authenticate(p?.initData,botId);
   if(!identity)return json(res,401,{error:'TELEGRAM_AUTH_REQUIRED'});
   const uid=identity.userId;
   if(path==='/api/miniapp/session')return json(res,200,{orders:db.prepare('SELECT * FROM external_orders WHERE user_id=? ORDER BY created_at DESC LIMIT 20').all(uid).map(view),live:false});
   if(path==='/api/miniapp/orders'){
    if(!paymentIdValid(p.requestKey)||!catalog.some(c=>c.id===p.packageId))return json(res,400,{error:'INVALID_ORDER'});
    const existing=db.prepare('SELECT * FROM external_orders WHERE user_id=? AND request_key=?').get(uid,p.requestKey);
    if(existing&&existing.package_id!==p.packageId)return json(res,409,{error:'REQUEST_CONFLICT'});
    if(!existing&&db.prepare('SELECT count(*) n FROM external_orders WHERE user_id=? AND created_at>=?').get(uid,Date.now()-86400000).n>=20)return json(res,429,{error:'PREVIEW_LIMIT'});
    return json(res,200,{order:view(createOrder(db,uid,p.packageId,p.requestKey)),live:false});
   }
   if(!paymentIdValid(p.orderId)||!db.prepare('SELECT id FROM external_orders WHERE id=? AND user_id=?').get(p.orderId,uid))return json(res,404,{error:'NOT_FOUND'});
   // The existing payment service hard gate is checked before any API operation.
   const result=await beginLiveCheckout(db,uid,p.orderId,null,site.origin);
   return json(res,409,{error:'LIVE_CHECKOUT_DISABLED',result});
  }catch(e){return json(res,e.message==='BAD_BODY'?400:500,{error:e.message==='BAD_BODY'?'BAD_BODY':'MINIAPP_ERROR'});}
 });
 server.on('close',()=>{admin.close();db.close();});return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const {MINIAPP_ORIGIN:origin,MINIAPP_DB:filename,TELEGRAM_BOT_ID:botId}=process.env;
 if(!filename||filename===':memory:')throw Error('MINIAPP_DB_REQUIRED');await mkdir(dirname(filename),{recursive:true,mode:0o700});
 const adminIds=String(process.env.ADMIN_TELEGRAM_IDS||'').split(',').map(s=>Number(s.trim())).filter(x=>Number.isSafeInteger(x)&&x>0);
 createMiniAppServer({origin,filename,botId,adminIds,adminSyncSecret:process.env.ADMIN_MINIAPP_SYNC_SECRET}).listen(8787,'0.0.0.0',()=>console.log('Mini App preview ready; live checkout disabled.'));
}
