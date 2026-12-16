// Independent browser storefront, not a Telegram Mini App.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {RUB_PACKAGES} from '../tgcloud/lib/catalogModel.js';
import {openStore,createOrder,LIVE_CHECKOUT} from '../payments/checkout.mjs';
import {beginLiveCheckout,deliverExternalPayment} from '../payments/live-checkout.mjs';
import {paymentIdValid} from '../payments/yookassa.mjs';
import {beginLogin,exchangeLogin,randomToken} from './web-auth.mjs';
const catalog=RUB_PACKAGES.map(p=>({id:p.id,credits:p.credits,price:p.draftRub}));
const security={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"};
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8',...security});res.end(JSON.stringify(data));};
const redirect=(res,url)=>{res.writeHead(303,{Location:url,...security});res.end();};
const digest=s=>createHash('sha256').update(s).digest('hex');
const cookie=(name,value,age)=>name+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+age;
function readCookie(req,name){return new RegExp('(?:^|;\\s*)'+name+'=([A-Za-z0-9_-]{43})(?:;|$)').exec(req.headers.cookie||'')?.[1];}
async function body(req){
 if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw Error('BAD_BODY');
 let n=0,parts=[];for await(const c of req){n+=c.length;if(n>4096)throw Error('BAD_BODY');parts.push(c);}return JSON.parse(Buffer.concat(parts));
}
function orderView(o){return {id:o.id,packageId:o.package_id,credits:o.credits,price:o.amount_minor/100,status:o.status};}
export function createWebsite({origin,clientId,clientSecret,filename,client,deliver,login=exchangeLogin}){
 const u=new URL(origin);
 if(u.protocol!=='https:'||u.origin!==origin||u.username||u.password||!/^\d{1,20}$/.test(clientId)||typeof clientSecret!=='string'||clientSecret.length<16||!filename||filename===':memory:')throw Error('WEBSITE_CONFIG');
 const db=openStore(filename);
 db.exec("CREATE TABLE IF NOT EXISTS web_login(token TEXT PRIMARY KEY,state TEXT NOT NULL,verifier TEXT NOT NULL,nonce TEXT NOT NULL,expires INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS web_sessions(token TEXT PRIMARY KEY,user_id INTEGER NOT NULL,expires INTEGER NOT NULL);");
 // Release gate is still false. Even a future gate change requires a provider and a trusted wallet delivery adapter.
 const enabled=LIVE_CHECKOUT&&!!client&&typeof deliver==='function';
 const assets={'/':['website.html','text/html; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8'],'/website.js':['website.js','text/javascript; charset=utf-8']};
 const server=createServer(async(req,res)=>{
  try{
   if(req.headers.host!==u.host)return json(res,403,{error:'INVALID_HOST'});
   const url=new URL(req.url,origin),path=url.pathname,now=Date.now();
   if(req.method==='GET'&&(Object.hasOwn(assets,path)||/^\/orders\/[0-9a-f-]{36}$/.test(path))){
    const [file,type]=assets[path]||assets['/'];res.writeHead(200,{'Content-Type':type,...security});return res.end(await readFile(new URL('./public/'+file,import.meta.url)));
   }
   if(req.method==='GET'&&path==='/auth/login'){
    db.prepare('DELETE FROM web_login WHERE expires<=?').run(now);
    if(db.prepare('SELECT count(*) AS n FROM web_login').get().n>=1000)return json(res,429,{error:'LOGIN_BUSY'});
    const t=randomToken(),flow=beginLogin(origin,clientId);
    db.prepare('INSERT INTO web_login VALUES(?,?,?,?,?)').run(digest(t),flow.state,flow.verifier,flow.nonce,now+600000);
    res.setHeader('Set-Cookie',cookie('nm_login',t,600));return redirect(res,flow.url);
   }
   if(req.method==='GET'&&path==='/auth/callback'){
    const t=readCookie(req,'nm_login'),state=url.searchParams.get('state'),code=url.searchParams.get('code');
    const flow=t&&db.prepare('SELECT * FROM web_login WHERE token=? AND expires>?').get(digest(t),now);
    if(!flow||state!==flow.state||!code)return json(res,401,{error:'LOGIN_STATE'});
    if(db.prepare('DELETE FROM web_login WHERE token=?').run(digest(t)).changes!==1)return json(res,401,{error:'LOGIN_STATE'});
    const user=await login({origin,clientId,clientSecret,code,verifier:flow.verifier,nonce:flow.nonce});
    if(!Number.isSafeInteger(user?.userId)||user.userId<=0)return json(res,401,{error:'LOGIN_INVALID'});
    db.prepare('DELETE FROM web_sessions WHERE expires<=?').run(now);
    const previous=readCookie(req,'nm_session');if(previous)db.prepare('DELETE FROM web_sessions WHERE token=?').run(digest(previous));
    const s=randomToken();db.prepare('INSERT INTO web_sessions VALUES(?,?,?)').run(digest(s),user.userId,now+3600000);
    res.setHeader('Set-Cookie',[cookie('nm_login','',0),cookie('nm_session',s,3600)]);return redirect(res,'/');
   }
   const t=readCookie(req,'nm_session'),session=t&&db.prepare('SELECT * FROM web_sessions WHERE token=? AND expires>?').get(digest(t),now);
   if(req.method==='GET'&&path==='/api/session'){
    const orders=session?db.prepare('SELECT * FROM external_orders WHERE user_id=? ORDER BY created_at DESC LIMIT 20').all(session.user_id).map(orderView):[];
    return json(res,200,{authenticated:!!session,userId:session?.user_id??null,enabled,catalog,orders});
   }
   if(!session)return json(res,401,{error:'LOGIN_REQUIRED'});
   if(req.method==='POST'&&req.headers.origin!==origin)return json(res,403,{error:'INVALID_ORIGIN'});
   if(req.method==='POST'&&path==='/auth/logout'){
    db.prepare('DELETE FROM web_sessions WHERE token=?').run(digest(t));res.setHeader('Set-Cookie',cookie('nm_session','',0));return json(res,200,{ok:true});
   }
   if(req.method==='POST'&&path==='/api/orders'){
    if(!enabled)return json(res,503,{error:'SALES_DISABLED'});
    const p=await body(req);
    if(!paymentIdValid(p?.requestKey)||!catalog.some(x=>x.id===p.packageId))return json(res,400,{error:'INVALID_ORDER'});
    const o=createOrder(db,session.user_id,p.packageId,p.requestKey);
    return json(res,200,{order:orderView(o)});
   }
   const m=/^\/api\/orders\/([0-9a-f-]{36})\/(checkout|verify)$/.exec(path);
   if(req.method==='POST'&&m&&paymentIdValid(m[1])){
    if(!enabled)return json(res,503,{error:'SALES_DISABLED'});
    const o=db.prepare('SELECT * FROM external_orders WHERE id=? AND user_id=?').get(m[1],session.user_id);
    if(!o)return json(res,404,{error:'NOT_FOUND'});
    if(m[2]==='checkout')return json(res,200,await beginLiveCheckout(db,session.user_id,o.id,client,origin));
    if(!o.provider_payment_id)return json(res,409,{error:'PAYMENT_NOT_CREATED'});
    return json(res,200,await deliverExternalPayment(db,o.provider_payment_id,{client,deliver}));
   }
   return json(res,404,{error:'NOT_FOUND'});
  }catch{return json(res,500,{error:'REQUEST_UNCONFIRMED'});}
 });
 server.requestTimeout=30000;server.headersTimeout=10000;
 server.on('close',()=>db.close());return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const server=createWebsite({origin:process.env.WEBSITE_ORIGIN,clientId:process.env.TELEGRAM_LOGIN_CLIENT_ID,clientSecret:process.env.TELEGRAM_LOGIN_CLIENT_SECRET,filename:process.env.WEBSITE_DB||'/data/website.sqlite'});
 server.listen(8787,'0.0.0.0');
}
