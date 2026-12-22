import http from 'node:http';
import https from 'node:https';
import { createHmac, timingSafeEqual, X509Certificate } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const catalog=JSON.parse(await readFile(new URL('./catalog.json',import.meta.url),'utf8'));
export const studioCapabilities=Object.freeze({generation:false,payments:false,accountLink:false,draftPreview:true});
export function validateDraft(input){
  if(!input||typeof input!=='object'||Array.isArray(input)) return null;
  const style=catalog.styles.find(s=>s.id===input.style);
  if(!style||!catalog.intensities.some(x=>x.id===input.intensity)||!['9:16','1:1','16:9','4:5'].includes(input.aspect)||!Number.isInteger(input.photoCount)||input.photoCount<1||input.photoCount>5||!Number.isInteger(input.resultCount)||input.resultCount<1||input.resultCount>5||typeof input.details!=='string'||input.details.length>1000) return null;
  if(style.variants.length? !style.variants.some(v=>v.id===input.variant):input.variant!=='') return null;
  const details=input.details.trim();
  if(style.id==='custom'&&!details)return null;
  return {style:style.id,variant:input.variant,intensity:input.intensity,aspect:input.aspect,photoCount:input.photoCount,resultCount:input.resultCount,details};
}

const API = 'https://platform-api2.max.ru';
const LIMIT = 128 * 1024;
const MAX_AGE_SECONDS = 3600;
const safeId = id => Number.isSafeInteger(id) && id > 0;
const equal = (a,b) => typeof a === 'string' && typeof b === 'string' &&
  Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a),Buffer.from(b));

export function verifyInitData(raw, token, now = Math.floor(Date.now()/1000)) {
  if(typeof raw !== 'string' || raw.length > 24000 || !token) return null;
  try {
    const pairs = new URLSearchParams(raw);
    const fields = new Map();
    for(const [key,value] of pairs) {
      if(fields.has(key)) return null;
      fields.set(key,value);
    }
    const hash = fields.get('hash');
    if(!/^[a-f0-9]{64}$/.test(hash || '')) return null;
    fields.delete('hash');
    const data = [...fields].sort(([a],[b]) => a<b?-1:a>b?1:0).map(([key,value]) => key+'='+value).join('\n');
    const secret = createHmac('sha256','WebAppData').update(token).digest();
    const expected = createHmac('sha256',secret).update(data).digest('hex');
    if(!equal(hash,expected)) return null;
    const time = fields.get('auth_date');
    if(!/^\d+$/.test(time || '')) return null;
    const age = now-Number(time);
    if(!Number.isSafeInteger(Number(time)) || age > MAX_AGE_SECONDS || age < -30) return null;
    const user = JSON.parse(fields.get('user'));
    if(!safeId(user?.id)) return null;
    return { platform:'max', id:String(user.id), firstName:typeof user.first_name === 'string' ? user.first_name.slice(0,100) : '' };
  } catch { return null; }
}

export function readConfig(env = process.env) {
  const token=env.MAX_BOT_TOKEN;
  const secret=env.MAX_WEBHOOK_SECRET;
  const botUsername=env.MAX_BOT_USERNAME || '';
  if(!token || !/^[A-Za-z0-9_-]{32,256}$/.test(secret || '')) throw new Error('Missing MAX bot credentials or webhook secret');
  if(botUsername && !/^[a-zA-Z0-9_]+$/.test(botUsername)) throw new Error('Invalid MAX_BOT_USERNAME');
  return {token,secret,botUsername,miniAppEnabled:env.MAX_MINIAPP_ENABLED==='true',walletEnabled:env.MAX_YDB_ENABLED==='true',ydbEndpoint:env.MAX_YDB_ENDPOINT||''};
}

export function normalizeUpdate(update) {
  if(update?.update_type==='bot_started' && safeId(update?.user?.user_id) && !update.user.is_bot)
    return {id:update.user.user_id,command:'/start'};
  const m=update?.message;
  if(update?.update_type!=='message_created' || m?.recipient?.chat_type!=='dialog' || m?.sender?.is_bot || !safeId(m?.sender?.user_id)) return null;
  const input=typeof m.body?.text==='string' ? m.body.text.trim().toLowerCase() : '';
  const command=input==='мой id'?'/id':input==='помощь'?'/help':input==='баланс'?'/balance':input.split(/\s+/)[0];
  return {id:m.sender.user_id,command,hasMedia:Array.isArray(m.body?.attachments)&&m.body.attachments.length>0};
}

export function menu(config) {
  const buttons=[];
  if(config.miniAppEnabled && config.botUsername) buttons.push([{type:'open_app',text:'Открыть фотостудию',web_app:config.botUsername}]);
  if(config.walletEnabled) buttons.push([{type:'message',text:'Баланс'}]);
  buttons.push([{type:'message',text:'Мой ID'},{type:'message',text:'Помощь'}]);
  return {text:'✦ Нейромагия | by 13th\n\nMAX: каталог и подготовка фотозапроса. Генерация, видео и галерея пока доступны в Telegram. Аккаунты и балансы двух платформ независимы.',attachments:[{type:'inline_keyboard',payload:{buttons}}]};
}

export function replyFor(event,config) {
  if(event.command==='/id') return {text:'Ваш MAX ID: '+event.id+'\nЭто не Telegram ID.'};
  if(event.command==='/help') return {text:'MAX подключается поэтапно. /start — меню, /id — ID. Генерации, оплата и объединение аккаунтов пока отключены. Не отправляйте токены или платёжные данные.'};
  if(event.hasMedia) return {text:'Приём медиа для генерации пока отключён. Файл не загружен в Нейромагию и не передан AI.'};
  return menu(config);
}

// The Russian CA is trusted only for the fixed MAX API origin, not globally.
let maxCa;
export async function maxApiFetch(input, options={}) {
  const url = new URL(input);
  if(url.origin!==API || url.username || url.password) throw new Error('Invalid MAX API origin');
  if(!maxCa) {
    maxCa=await Promise.all([
      ['max-root.crt','D2:6D:2D:02:31:B7:C3:9F:92:CC:73:85:12:BA:54:10:35:19:E4:40:5D:68:B5:BD:70:3E:97:88:CA:8E:CF:31'],
      ['max-sub.crt','BB:BD:E2:10:3E:79:0B:99:9E:C6:2B:D0:3C:F6:25:A5:A2:E7:C3:16:E1:0A:FE:6A:49:0E:ED:EA:D8:B3:FD:9B']
    ].map(async ([name,fingerprint])=>{
      const cert=new X509Certificate(await readFile(new URL('./'+name,import.meta.url)));
      if(cert.fingerprint256!==fingerprint) throw new Error('MAX CA fingerprint mismatch');
      return cert.toString();
    }));
  }
  return new Promise((resolve,reject)=>{
    const req=https.request(url,{method:options.method,headers:options.headers,signal:options.signal,
      ca:maxCa,rejectUnauthorized:true,agent:false},res=>{
      const chunks=[];let size=0;
      res.on('error',reject);
      res.on('data',chunk=>{
        size+=chunk.length;
        if(size>1024*1024) {res.destroy(new Error('MAX response too large'));return;}
        chunks.push(chunk);
      });
      res.on('end',()=>{
        const status=res.statusCode;
        resolve({status,ok:status>=200&&status<300,json:async()=>JSON.parse(Buffer.concat(chunks).toString('utf8'))});
      });
    });
    req.on('error',reject);
    req.end(options.body);
  });
}

export async function maxRequest(token,path,{method='GET',body,fetcher=maxApiFetch}={}) {
  if(typeof path!=='string'||!path.startsWith('/')||new URL(API+path).origin!==API) throw new Error('Invalid MAX API path');
  const res=await fetcher(API+path,{
    method,headers:{Authorization:token,'Content-Type':'application/json'},
    ...(body===undefined?{}:{body:JSON.stringify(body)}),
    redirect:'error',signal:AbortSignal.timeout(7000)
  });
  if(!res.ok) throw new Error('MAX API HTTP '+res.status);
  const data=await res.json();
  if(data?.success===false || data?.success==='false' || data?.code) throw new Error('MAX API rejected request');
  return data;
}

const json=(res,status,data)=>{
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  res.end(JSON.stringify(data));
};
async function readJson(req){
  if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')) throw Object.assign(new Error(),{status:415});
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>LIMIT) throw Object.assign(new Error(),{status:413});chunks.push(chunk);}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw Object.assign(new Error(),{status:400});}
}

export function createServer(config,{fetcher=maxApiFetch,wallet=null}={}) {
  return http.createServer(async(req,res)=>{
    const path=new URL(req.url,'http://localhost').pathname;
    try {
      if(req.method==='GET' && path==='/health') return json(res,200,{ok:true,service:'neuromagic-max',stage:'integration',studio:'draft-preview-v1'});
      if(req.method==='GET' && (path==='/'||path==='/miniapp')) {
        const html=await readFile(new URL('./miniapp.html',import.meta.url));
        res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});return res.end(html);
      }
      if(req.method==='POST' && path==='/api/max/session'){
        const data=await readJson(req);
        const account=verifyInitData(data?.initData,config.token);
        if(!account) return json(res,401,{error:'INVALID_MAX_SESSION'});
        return json(res,200,{account,capabilities:wallet?{...studioCapabilities,wallet:true}:studioCapabilities,catalog});
      }
      if(req.method==='POST' && path==='/internal/ydb-check'){
        if(!equal(req.headers['x-max-bot-api-secret'],config.secret))return json(res,403,{error:'FORBIDDEN'});
        try{
          if(!wallet?.check||!await wallet.check())throw Error('disabled');
          return json(res,200,{ok:true,storage:'ydb',verifiedTables:4});
        }catch{return json(res,503,{error:'YDB_UNAVAILABLE'});}
      }
      if(req.method==='POST' && path==='/api/max/wallet'){
        const data=await readJson(req);
        const account=verifyInitData(data?.initData,config.token);
        if(!account)return json(res,401,{error:'INVALID_MAX_SESSION'});
        if(!wallet)return json(res,503,{error:'WALLET_UNAVAILABLE'});
        try{
          const balance=await wallet.account(account.id);
          return json(res,200,{balance,platform:'max',paymentsEnabled:false});
        }catch{return json(res,503,{error:'WALLET_UNAVAILABLE'});}
      }
      if(req.method==='POST' && path==='/api/max/draft'){
        const data=await readJson(req);
        if(!verifyInitData(data?.initData,config.token))return json(res,401,{error:'INVALID_MAX_SESSION'});
        const draft=validateDraft(data?.draft);
        if(!draft)return json(res,400,{error:'INVALID_DRAFT'});
        return json(res,200,{status:'validated',draft,submitted:false,charged:false});
      }
      if(req.method==='POST' && path==='/webhooks/max'){
        if(!equal(req.headers['x-max-bot-api-secret'],config.secret)) return json(res,403,{error:'FORBIDDEN'});
        const update=await readJson(req);
        const event=normalizeUpdate(update);
        if(event){
          let body=replyFor(event,config);
          if(event.command==='/balance'){
            try{
              if(!wallet)throw Error('disabled');
              const balance=await wallet.account(String(event.id));
              body={text:'Баланс MAX: '+balance.paid+' ед.\nБесплатные фотогенерации: '+balance.bonus+'\nБаланс Telegram отдельный. Пополнение пока отключено.'};
            }catch{body={text:'Баланс MAX временно недоступен. Списаний нет.'};}
          }
          await maxRequest(config.token,'/messages?user_id='+event.id,{method:'POST',body,fetcher});
        }
        return json(res,200,{ok:true});
      }
      return json(res,404,{error:'NOT_FOUND'});
    } catch(err) {
      // Do not log request content, raw initData or bot tokens.
      if(!res.headersSent) json(res,err.status||502,{error:err.status?'INVALID_REQUEST':'UPSTREAM_ERROR'});
    }
  });
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const config=readConfig();
  const port=Number(process.env.PORT||8080);
  const wallet=config.walletEnabled?(await import('./ydb-runtime.mjs')).createRuntimeWallet(config.ydbEndpoint):null;
  createServer(config,{wallet}).listen(port,'0.0.0.0',()=>console.info('MAX integration listening on port '+port));
}
