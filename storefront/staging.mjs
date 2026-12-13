// Private HTTPS staging. No live charges, no real Telegram balance.
import {createServer} from 'node:http';
import {createHash,timingSafeEqual} from 'node:crypto';
import {readFile,mkdir} from 'node:fs/promises';
import {dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openStore,createOrder,balance,LIVE_CHECKOUT} from '../payments/checkout.mjs';
import {RUB_PACKAGES} from '../tgcloud/lib/catalogModel.js';
import {paymentIdValid} from '../payments/yookassa.mjs';
import {createSandboxClient,initSandbox,beginSandbox,reconcileSandbox} from './sandbox.mjs';
const catalog=RUB_PACKAGES.map(p=>({id:p.id,credits:p.credits,price:p.draftRub}));
const assets={'/':['staging.html','text/html; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8'],'/staging.js':['staging.js','text/javascript; charset=utf-8']};
const hash=s=>createHash('sha256').update(s).digest();
const security={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"};
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8',...security});res.end(JSON.stringify(data));};
async function body(req){
 if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw Error('BAD_BODY');
 let n=0,parts=[];for await(const chunk of req){n+=chunk.length;if(n>4096)throw Error('BAD_BODY');parts.push(chunk);}
 try{return JSON.parse(Buffer.concat(parts).toString('utf8'));}catch{throw Error('BAD_BODY');}
}
function orderView(o){return {id:o.id,packageId:o.package_id,credits:o.credits,price:o.amount_minor/100,status:o.status};}
export function createStaging({origin,password,filename,client=null}){
 if(LIVE_CHECKOUT)throw Error('LIVE_DISABLED_REQUIRED');
 const site=new URL(origin);
 if(site.protocol!=='https:'||site.pathname!=='/'||site.username||site.password||site.search||site.hash||typeof password!=='string'||password.length<24||password.includes(':')||!filename||filename===':memory:')throw Error('STAGING_CONFIG');
 const expected=hash('owner:'+password),db=openStore(filename);
 initSandbox(db);db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000');
 let badCount=0,badSince=Date.now(),postCount=0,postSince=Date.now();
 const server=createServer({requestTimeout:30000,headersTimeout:10000,maxHeaderSize:8192},async(req,res)=>{
  try{
   if(req.headers.host!==site.host)return json(res,403,{error:'INVALID_HOST'});
   const auth=req.headers.authorization||'';
   const raw=auth.startsWith('Basic ')?Buffer.from(auth.slice(6),'base64').toString('utf8'):'';
   if(!timingSafeEqual(hash(raw),expected)){
    if(Date.now()-badSince>=60000){badCount=0;badSince=Date.now();}
    if(++badCount>20)return json(res,429,{error:'RETRY_LATER'});
    res.setHeader('WWW-Authenticate','Basic realm="Neuromagic staging", charset="UTF-8"');
    return json(res,401,{error:'PRIVATE_PREVIEW'});
   }
   const path=new URL(req.url,site.origin).pathname;
   if(req.method==='GET'&&(Object.hasOwn(assets,path)||/^\/orders\/[0-9a-f-]{36}$/.test(path))){
    const [file,type]=assets[path]||assets['/'];const data=await readFile(new URL('./public/'+file,import.meta.url));
    res.writeHead(200,{'Content-Type':type,...security});return res.end(data);
   }
   if(req.method==='GET'&&path==='/health')return json(res,200,{ok:true,mode:'staging'});
   const uid=1; // One private owner preview; NOT a verified Telegram identity.
   const getOrder=id=>db.prepare('SELECT * FROM external_orders WHERE id=? AND user_id=?').get(id,uid);
   if(req.method==='GET'&&path==='/api/session'){
    return json(res,200,{mode:'staging',configured:!!client,catalog,balance:balance(db,uid),orders:db.prepare('SELECT * FROM external_orders WHERE user_id=? ORDER BY created_at DESC LIMIT 50').all(uid).map(orderView)});
   }
   if(req.method==='POST'){
    if(req.headers.origin!==site.origin)return json(res,403,{error:'INVALID_ORIGIN'});
    if(Date.now()-postSince>=60000){postCount=0;postSince=Date.now();}
    if(++postCount>30)return json(res,429,{error:'RETRY_LATER'});
   }
   if(req.method==='POST'&&path==='/api/orders'){
    const p=await body(req);
    if(!p||typeof p.packageId!=='string'||!paymentIdValid(p.requestKey))return json(res,400,{error:'INVALID_ORDER'});
    return json(res,200,{order:orderView(createOrder(db,uid,p.packageId,p.requestKey))});
   }
   const m=/^\/api\/orders\/([0-9a-f-]{36})\/(checkout|check)$/.exec(path);
   if(req.method==='POST'&&m&&paymentIdValid(m[1])){
    const o=getOrder(m[1]);if(!o)return json(res,404,{error:'NOT_FOUND'});
    if(!client)return json(res,409,{error:'SANDBOX_NOT_CONFIGURED'});
    let result;
    if(m[2]==='checkout')result=await beginSandbox(db,o,client,site.origin);
    else if(o.status==='paid'||o.status==='cancelled')result={status:o.status};
    else if(!o.provider_payment_id)result={status:'draft'};
    else result=reconcileSandbox(db,o,await client.payment(o.provider_payment_id),client.shopId);
    return json(res,200,{result,order:orderView(getOrder(o.id)),balance:balance(db,uid)});
   }
   return json(res,404,{error:'NOT_FOUND'});
  }catch(e){const code=['INVALID_ORDER','REQUEST_CONFLICT','BAD_BODY'].includes(e?.message)?e.message:null;return json(res,code?400:502,{error:code||'STAGING_ERROR'});}
 });
 server.on('close',()=>db.close());
 return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const {STAGING_ORIGIN:origin,STAGING_PASSWORD:password,STAGING_DB:filename,YOOKASSA_TEST_SHOP_ID:shopId,YOOKASSA_TEST_SECRET_KEY:secret}=process.env;
 if(!filename)throw Error('STAGING_DB_REQUIRED');
 if(Boolean(shopId)!==Boolean(secret))throw Error('SANDBOX_CONFIG_INCOMPLETE');
 const client=shopId?createSandboxClient({shopId,secret}):null;
 await mkdir(dirname(filename),{recursive:true,mode:0o700});
 const server=createStaging({origin,password,filename,client});
 // Only publish through HTTPS reverse proxy; no direct port mapping.
 server.listen(8787,'0.0.0.0',()=>console.log('Private staging ready. Test API '+(client?'configured':'disabled')+'. Live payments disabled.'));
}
