import http from 'node:http';
import {timingSafeEqual} from 'node:crypto';
import {mkdir,readFile,writeFile,rename,stat,rm,readdir} from 'node:fs/promises';
import {createReadStream,createWriteStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {Readable,Transform} from 'node:stream';
import {join,resolve} from 'node:path';
import {renderTimeline,validateTimeline} from './render.mjs';

const ID=/^[a-f0-9]{32}$/,FILE=/^[A-Za-z0-9_-]{1,1024}$/,OWNER=/^[1-9][0-9]{0,15}$/;
const MAX_INPUT=20*1024*1024,MAX_TOTAL=180*1024*1024,MAX_JSON=32768,TTL=24*3600000;
const json=(res,status,value)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(value));};
const readJson=async req=>{const parts=[];let n=0;for await(const chunk of req){n+=chunk.length;if(n>MAX_JSON)throw Error('RENDER_BODY');parts.push(chunk);}return JSON.parse(Buffer.concat(parts));};
const same=(a,b)=>{if(typeof a!=='string')return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);};
export function createRenderer({token,botToken,ownerIds,dataRoot,fetchImpl=fetch,render=renderTimeline}){
 if(typeof token!=='string'||token.length<32||!Array.isArray(ownerIds)||!ownerIds.length||!ownerIds.every(x=>OWNER.test(String(x)))||typeof botToken!=='string'||!/^[0-9]+:[A-Za-z0-9_-]+$/.test(botToken))throw Error('RENDER_CONFIG');
 const root=resolve(dataRoot),owners=new Set(ownerIds.map(String)),running=new Set();let serial=Promise.resolve();
 const dir=(owner,id)=>join(root,owner,id),statePath=(owner,id)=>join(dir(owner,id),'state.json');
 const read=async(owner,id)=>{try{return JSON.parse(await readFile(statePath(owner,id),'utf8'));}catch{return null;}};
 const save=async(owner,id,obj)=>{const d=dir(owner,id);await mkdir(d,{recursive:true,mode:0o700});const tmp=join(d,'state.tmp');await writeFile(tmp,JSON.stringify(obj),{mode:0o600});await rename(tmp,statePath(owner,id));};
 const publicState=j=>({id:j.id,status:j.status,code:j.code??null,result:j.result??null});
 function plan(input){
  if(!ID.test(input?.id??'')||!Array.isArray(input?.clips)||!Array.isArray(input?.tracks)||input.clips.some(x=>!FILE.test(x?.fileId??''))||input.tracks.some(x=>!FILE.test(x?.fileId??'')))throw Error('RENDER_INVALID');
  return validateTimeline({aspect:input.aspect,resolution:input.resolution,fit:input.fit,clips:input.clips.map(({fileId,start,end,caption,volume})=>({file:fileId,start,end,caption,volume})),tracks:input.tracks.map(({fileId,offset,volume,loop})=>({file:fileId,offset,volume,loop}))});
 }
 async function file(fileId,path,budget){
  const r=await fetchImpl('https://api.telegram.org/bot'+botToken+'/getFile',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({file_id:fileId}),redirect:'error',signal:AbortSignal.timeout(30000)});
  if(!r.ok)throw Error('RENDER_DOWNLOAD');
  const obj=await r.json(),p=obj.result?.file_path;
  if(obj.ok!==true||typeof p!=='string'||!/^([A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+$/.test(p)||p.split('/').some(x=>x==='.'||x==='..')||obj.result.file_size>MAX_INPUT)throw Error('RENDER_DOWNLOAD');
  const resp=await fetchImpl('https://api.telegram.org/file/bot'+botToken+'/'+p,{redirect:'error',signal:AbortSignal.timeout(90000)});
  if(!resp.ok||!resp.body)throw Error('RENDER_DOWNLOAD');
  let n=0;const limiter=new Transform({transform(chunk,_,cb){n+=chunk.length;budget.bytes+=chunk.length;if(n>MAX_INPUT||budget.bytes>MAX_TOTAL)cb(Error('RENDER_SIZE'));else cb(null,chunk);}});
  await pipeline(Readable.fromWeb(resp.body),limiter,createWriteStream(path,{mode:0o600}));
 }
 async function perform(owner,id,manifest){
  const d=dir(owner,id),key=owner+'/'+id;
  try{
   await save(owner,id,{id,status:'in_progress',at:Date.now()});
   const budget={bytes:0},files=new Map();
   for(const asset of [...manifest.clips,...manifest.tracks]){
    const f=asset.file;
    if(!files.has(f)){const path=join(d,'media-'+files.size);await file(f,path,budget);files.set(f,path);}
    asset.file=files.get(f);
   }
   const result=await render(manifest,join(d,'result.mp4'));
   await save(owner,id,{id,status:'completed',result,at:Date.now()});
  }catch(e){const code=/^RENDER_[A-Z_]+$/.test(e?.message??'')?e.message:'RENDER_FAILED';await save(owner,id,{id,status:'failed',code,at:Date.now()});}
  finally{running.delete(key);try{for(const n of await readdir(d))if(n.startsWith('media-'))await rm(join(d,n),{force:true});}catch{}}
 }
 async function cleanup(owner){
  const d=join(root,owner);await mkdir(d,{recursive:true,mode:0o700});
  const names=(await readdir(d)).filter(x=>ID.test(x));
  for(const id of names){const j=await read(owner,id);if(!running.has(owner+'/'+id)&&j&&Date.now()-j.at>TTL)await rm(dir(owner,id),{recursive:true,force:true});}
  return (await readdir(d)).filter(x=>ID.test(x)).length;
 }
 return http.createServer(async(req,res)=>{
  const owner=req.headers['x-owner-id'],auth=req.headers.authorization;
  if(typeof owner!=='string'||!owners.has(owner)||!same(auth,'Bearer '+token))return json(res,403,{code:'RENDER_DENIED'});
  const path=new URL(req.url,'http://renderer.local').pathname;
  try{
   if(req.method==='GET'&&path==='/health')return json(res,200,{ok:true});
   if(req.method==='POST'&&path==='/jobs'){
    const input=await readJson(req),manifest=plan(input),id=input.id,key=owner+'/'+id;
    const existing=await read(owner,id);if(existing)return json(res,200,publicState(existing));
    // Reserve in memory before awaiting filesystem writes; cap concurrent requests.
    if(running.has(key)||running.size>=2)return json(res,429,{code:'RENDER_BUSY'});
    running.add(key);
    try{if(await cleanup(owner)>=40){running.delete(key);return json(res,429,{code:'RENDER_STORAGE'});}await save(owner,id,{id,status:'queued',at:Date.now()});}
    catch(e){running.delete(key);throw e;}
    serial=serial.then(()=>perform(owner,id,manifest)).catch(()=>{running.delete(key);});
    return json(res,202,{id,status:'queued'});
   }
   const match=/^\/jobs\/([a-f0-9]{32})(\/content)?$/.exec(path);
   if(req.method!=='GET'||!match)return json(res,404,{code:'RENDER_NOT_FOUND'});
   const id=match[1],j=await read(owner,id);if(!j)return json(res,404,{code:'RENDER_NOT_FOUND'});
   if(['queued','in_progress'].includes(j.status)&&!running.has(owner+'/'+id)){j.status='failed';j.code='RENDER_INTERRUPTED';await save(owner,id,j);}
   if(!match[2])return json(res,200,publicState(j));
   if(j.status!=='completed')return json(res,409,{code:'RENDER_NOT_READY'});
   const filePath=join(dir(owner,id),'result.mp4'),info=await stat(filePath);
   const range=/^bytes=(\d+)-(\d+)$/.exec(req.headers.range??'');
   if(req.headers.range){
    const first=range?Number(range[1]):-1,last=range?Math.min(Number(range[2]),info.size-1):-1;
    if(!Number.isSafeInteger(first)||!Number.isSafeInteger(last)||first<0||last<first||last-first+1>12*1024*1024)return json(res,416,{code:'RENDER_RANGE'});
    res.writeHead(206,{'content-type':'video/mp4','content-length':last-first+1,'content-range':'bytes '+first+'-'+last+'/'+info.size,'accept-ranges':'bytes','cache-control':'no-store'});createReadStream(filePath,{start:first,end:last}).pipe(res);
   }else{res.writeHead(200,{'content-type':'video/mp4','content-length':info.size,'cache-control':'no-store'});createReadStream(filePath).pipe(res);}
  }catch(e){if(!res.headersSent)json(res,400,{code:/^RENDER_[A-Z_]+$/.test(e?.message??'')?e.message:'RENDER_FAILED'});else res.destroy();}
 });
}
if(process.argv[1]&&resolve(process.argv[1])===new URL(import.meta.url).pathname){
 const server=createRenderer({token:process.env.RENDERER_TOKEN,botToken:process.env.TELEGRAM_BOT_TOKEN,ownerIds:(process.env.RENDERER_OWNER_IDS??'').split(',').map(s=>s.trim()).filter(Boolean),dataRoot:process.env.RENDERER_DATA??'./data'});
 server.listen(Number(process.env.PORT??8080),'0.0.0.0',()=>console.log('NeuroMagic renderer ready'));
}
