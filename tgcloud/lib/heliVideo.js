import {kv,cache,api,fetch,FormData,InputFile,tasks,EndpointError} from 'sdk';
import {authorizedAdmin,memberPreviewMime} from './nativeAdminModel.js';
import {imageDimensions} from './photoFlow.js';
import {economyPolicy} from './economy.js';
import {downloadSource} from './downloadSource.js';
import {decodeBase64} from './base64.js';
import {HELI_MODELS,VIDEO_PRESET,HELI_KEY,VIDEO_ID,FILE_ID,REQUEST_ID,activeVideo,SOURCE_TTL,RUN_TTL,KEY_TTL,MAX_VIDEO_BYTES,money,videoSpec,providerJob,publicVideo} from './heliVideoModel.js';
const BASE='https://getheli.ru/v1';
const read=k=>kv.get(k,{consistent:true});
const keyId=id=>'private:heli-video:key:'+id, headId=id=>'heli-video:current:'+id, sourceId=id=>'heli-video:source:'+id, runId=(id,r)=>'heli-video:run:'+id+':'+r;
const error=(code,message)=>new EndpointError(message,{code});
const fail=(code,message)=>{throw error(code,message);};
const keyValid=k=>typeof k==='string'&&HELI_KEY.test(k);
async function owner(ctx){if(!authorizedAdmin(await read('private:config'),ctx))fail('ADMIN_DENIED','Видеотесты доступны только владельцу.');return ctx.initData.user.id;}
async function lock(id,fn){
 const k='heli-video:lock:'+id,token=String(Date.now())+':'+Math.random();
 if(!await cache.add(k,token,{ttl:120}))fail('VIDEO_BUSY','Операция уже выполняется. Обнови статус.');
 try{return await fn();}finally{try{if(await cache.get(k)===token)await cache.delete(k);}catch{}}
}
async function request(key,path,init={}){
 try{return await fetch(BASE+path,{...init,headers:{Authorization:'Bearer '+key,...init.headers}});}
 catch{throw Error('HELI_NETWORK');}
}
async function json(key,path,init={}){
 const r=await request(key,path,init);
 if(!r.ok)throw Error('HELI_HTTP_'+r.status);
 try{return await r.json();}catch{throw Error('HELI_BAD_RESPONSE');}
}
const errCode=e=>/^HELI_(HTTP_[1-5][0-9]{2}|NETWORK|BAD_RESPONSE|BAD_FILE|BAD_MODEL|VIDEO_SIZE|VIDEO_CONTENT)$/.test(e?.message??'')?e.message:'VIDEO_INTERNAL';
async function config(id){const c=await read(keyId(id));return keyValid(c?.key)?c:null;}
async function current(id){const rid=await read(headId(id));return REQUEST_ID.test(rid??'')?read(runId(id,rid)):null;}
async function save(id,j,patch={}){const next={...j,...patch,updatedAt:Date.now()};await kv.set(runId(id,j.requestId),next,{ttl:RUN_TTL});return next;}
async function source(id){
 const [a,b]=await Promise.all([read(sourceId(id)),read('lab:source:'+id)]);
 return [a,b].filter(s=>s&&Number.isSafeInteger(s.messageId)&&typeof s.fileId==='string'&&['image/jpeg','image/png','image/webp'].includes(s.mime)&&Date.now()-s.at<SOURCE_TTL*1000).sort((x,y)=>y.at-x.at)[0]??null;
}
async function state(id){
 const [c,s,j,p]=await Promise.all([config(id),source(id),current(id),economyPolicy()]);
 return {connected:!!c,balance:c?.balance??null,balanceAt:c?.checkedAt??null,models:HELI_MODELS.map(m=>({...m,available:c?.available?.includes(m.id)===true})),preset:VIDEO_PRESET,source:s?{messageId:s.messageId,at:s.at}:null,job:publicVideo(j),paused:p.paused||p.cap===0};
}
async function verify(key){
 const status=await json(key,'/key/status');
 if(status?.object!=='key_status'||typeof status.key_id!=='string')throw Error('HELI_BAD_RESPONSE');
 const cat=await json(key,'/models?kind=video');
 if(!Array.isArray(cat?.data))throw Error('HELI_BAD_RESPONSE');
 return {key,keyId:status.key_id,balance:money(status.wallet_remaining_rub),available:HELI_MODELS.filter(m=>cat.data.some(x=>x?.id===m.id)).map(m=>m.id),checkedAt:Date.now()};
}
async function enqueue(id,r,delay=0){
 try{await tasks.enqueue('heliVideoTest',{id,requestId:r},{delay});}catch{}
}
async function requireConfig(id){const c=await config(id);if(!c)fail('VIDEO_KEY','Подключи ключ Heli.');return c;}
export async function videoAdmin(input,ctx){
 const id=await owner(ctx),action=input?.action;
 if(action==='video_state')return state(id);
 return lock(id,async()=>{
  const j=await current(id);
  if(action==='video_connect'){
   const key=typeof input.key==='string'?input.key.trim():'';
   if(!keyValid(key)||input.confirmed!==true)fail('VIDEO_KEY','Введи ключ sk-heli-… и подтверди хранение на сервере на 48 часов.');
   let c;try{c=await verify(key);}catch(e){fail(errCode(e),'Heli не подтвердил подключение: '+errCode(e));}
   if(activeVideo(j)&&j.keyId!==c.keyId)fail('VIDEO_ACTIVE','Нельзя сменить ключ во время активной или неопределённой задачи.');
   await kv.set(keyId(id),c,{ttl:KEY_TTL});return state(id);
  }
  if(action==='video_disconnect'){
   if(activeVideo(j))fail('VIDEO_ACTIVE','Сначала заверши или проверь текущую задачу.');
   await kv.delete(keyId(id));return state(id);
  }
  if(action==='video_balance'){
   const c=await requireConfig(id);
   try{const x=await json(c.key,'/key/status');if(x?.object!=='key_status'||x.key_id!==c.keyId)throw Error('HELI_BAD_RESPONSE');await kv.set(keyId(id),{...c,balance:money(x.wallet_remaining_rub),checkedAt:Date.now()},{ttl:KEY_TTL});}catch(e){fail(errCode(e),'Не удалось проверить баланс Heli: '+errCode(e));}
   return state(id);
  }
  if(action==='video_source'){
   if(activeVideo(j))fail('VIDEO_ACTIVE','Сначала заверши текущий тест.');
   if(typeof input.body!=='string'||input.body.length>192*1024*4/3)fail('VIDEO_SOURCE','JPEG до 192 КБ. Для оригинала отправь фото с подписью /lab_photo.');
   let bytes;try{bytes=decodeBase64(input.body);}catch{fail('VIDEO_SOURCE','Некорректное изображение.');}
   if(memberPreviewMime(bytes,192*1024)!=='image/jpeg'||!imageDimensions(bytes,'image/jpeg'))fail('VIDEO_SOURCE','Некорректный JPEG.');
   const sent=await api.sendDocument({chat_id:id,document:new InputFile(bytes,'video-source.jpg',{type:'image/jpeg'}),disable_notification:true,caption:'Исходник теста Heli · генерация не запущена.'});
   const m=sent?.result||sent;if(!m?.document?.file_id||!Number.isSafeInteger(m.message_id))fail('VIDEO_SOURCE','Telegram не подтвердил загрузку.');
   await kv.set(sourceId(id),{messageId:m.message_id,fileId:m.document.file_id,mime:'image/jpeg',at:Date.now()},{ttl:SOURCE_TTL});
   return state(id);
  }
  const c=await requireConfig(id);
  if(action==='video_start'){
   let spec;try{spec=videoSpec(input,c.available);}catch{fail('VIDEO_INVALID','Проверь модель, длительность, промпт и подтверждение стоимости.');}
   const previous=await read(runId(id,input.requestId));if(previous)return state(id);
   if(activeVideo(j))fail('VIDEO_ACTIVE','Сначала заверши текущую задачу.');
   const p=await economyPolicy();if(p.paused||p.cap===0)fail('VIDEO_PAUSED','Студия на паузе.');
   const s=await source(id);if(!s||s.messageId!==input.sourceMessage)fail('VIDEO_SOURCE','Фото изменилось или истекло. Загрузи ещё раз.');
   const daily='heli-video:daily:'+id+':'+new Date(Date.now()+10800000).toISOString().slice(0,10),count=Number(await read(daily))||0;
   if(count>=6)fail('VIDEO_LIMIT','Лимит: 6 тестов в день.');
   const model=HELI_MODELS.find(m=>m.id===spec.model);
   if(c.balance!==null&&c.balance<model.max*spec.duration)fail('VIDEO_BALANCE','Недостаточный остаток Heli по оценке. Обнови баланс.');
   await kv.set(daily,count+1,{ttl:172800});
   const now=Date.now(),r={requestId:input.requestId,keyId:c.keyId,model:spec.model,duration:spec.duration,spec,source:s,status:'local_queued',createdAt:now,updatedAt:now};
   await save(id,r);await kv.set(headId(id),r.requestId,{ttl:RUN_TTL});await enqueue(id,r.requestId);return state(id);
  }
  if(!j||input.requestId!==j.requestId)fail('VIDEO_STALE','Обнови текущую задачу.');
  if(action==='video_resume'){
   if(j.keyId!==c.keyId)fail('VIDEO_KEY','Нужен исходный ключ Heli.');
   if(j.status==='unknown'&&!j.providerId)fail('VIDEO_UNKNOWN','Найди ID задачи в кабинете Heli или подтверди отсутствие задачи.');
   if(j.status==='completed'&&j.delivery==='unknown')fail('VIDEO_DELIVERY_UNKNOWN','Проверь личный чат: отправка могла уже состояться.');
   if(j.status==='completed'&&j.delivery!=='sent'||activeVideo(j))await enqueue(id,j.requestId);
   return state(id);
  }
  if(action==='video_recover'){
   if(j.status!=='unknown'||j.providerId||!VIDEO_ID.test(input.providerId??'')||j.keyId!==c.keyId||input.confirmed!==true)fail('VIDEO_INVALID','Нужен ID неизвестной задачи.');
   let data;try{data=await json(c.key,'/videos/'+input.providerId);if(data.model!==j.model)throw Error('HELI_BAD_MODEL');data=providerJob(data,input.providerId);}catch(e){fail(errCode(e),'Heli не подтвердил задачу: '+errCode(e));}
   await save(id,j,data);await enqueue(id,j.requestId);return state(id);
  }
  if(action==='video_resolve'){
   if(j.status!=='unknown'||j.providerId||input.confirmed!==true)fail('VIDEO_INVALID','Операция недоступна.');
   await save(id,j,{status:'resolved',code:'MANUAL_RECONCILIATION'});return state(id);
  }
  if(action==='video_cancel'){
   if(!j.providerId||!['queued','in_progress'].includes(j.status)||j.keyId!==c.keyId||input.confirmed!==true)fail('VIDEO_INVALID','Задача не отменяется.');
   try{await save(id,j,providerJob(await json(c.key,'/videos/'+j.providerId+'/cancel',{method:'POST'}),j.providerId));}catch(e){fail(errCode(e),'Отмена не подтверждена. Обнови статус.');}
   return state(id);
  }
  fail('VIDEO_INVALID','Неизвестная операция.');
 });
}
async function contentBytes(r){
 if(!r.ok)throw Error('HELI_HTTP_'+r.status);
 if(!r.body)throw Error('HELI_VIDEO_CONTENT');
 const chunks=[];let total=0;
 for await(const part of r.body){if(!(part instanceof Uint8Array))throw Error('HELI_VIDEO_CONTENT');total+=part.length;if(total>MAX_VIDEO_BYTES)throw Error('HELI_VIDEO_SIZE');chunks.push(part);}
 const b=new Uint8Array(total);let offset=0;for(const p of chunks){b.set(p,offset);offset+=p.length;}
 if(b.length<12||String.fromCharCode(...b.subarray(4,8))!=='ftyp')throw Error('HELI_VIDEO_CONTENT');return b;
}
async function deliver(id,j,c){
 if(j.delivery==='sent'||j.delivery==='unknown')return;
 if(j.delivery==='sending'){await save(id,j,{delivery:'unknown',code:'DELIVERY_UNKNOWN'});return;}
 let bytes;try{bytes=await contentBytes(await request(c.key,'/videos/'+j.providerId+'/content'));}catch(e){await save(id,j,{delivery:'failed',code:errCode(e)});return;}
 j=await save(id,j,{delivery:'sending'});
 try{
  const sent=await api.sendDocument({chat_id:id,document:new InputFile(bytes,'heli-'+j.providerId+'.mp4',{type:'video/mp4'}),caption:'🎬 '+(HELI_MODELS.find(m=>m.id===j.model)?.name||'Heli')+' · '+j.duration+' с\n'+(j.cost===null?'Стоимость в Heli':j.cost+' ₽')+'\n'+j.providerId});
  if(!Number.isSafeInteger((sent?.result||sent)?.message_id))throw Error('DELIVERY_UNKNOWN');
  await save(id,j,{delivery:'sent',code:null});
 }catch{await save(id,j,{delivery:'unknown',code:'DELIVERY_UNKNOWN'});}
}
export async function runHeliVideo(x){
 if(!Number.isSafeInteger(x?.id)||x.id<=0||!REQUEST_ID.test(x.requestId??''))return;
 const id=x.id;if(!authorizedAdmin(await read('private:config'),{initData:{user:{id}}}))return;
 try{await lock(id,async()=>{
  let j=await read(runId(id,x.requestId));if(!j||j.requestId!==(await read(headId(id))))return;
  const c=await config(id);if(!c||j.keyId!==c.keyId)return;
  if(j.status==='uploading'){await save(id,j,{status:'failed',code:'UPLOAD_INTERRUPTED'});return;}
  if(j.status==='submitting'){await save(id,j,{status:'unknown',code:'SUBMISSION_UNKNOWN'});return;}
  if(j.status==='local_queued'){
   const p=await economyPolicy();if(p.paused||p.cap===0||Date.now()-j.createdAt>=SOURCE_TTL*1000){await save(id,j,{status:'failed',code:'START_EXPIRED_OR_PAUSED'});return;}
   j=await save(id,j,{status:'uploading'});
   let file;try{
    const bytes=await downloadSource(api,j.source.fileId);
    if(memberPreviewMime(bytes,10*1024*1024)!==j.source.mime)throw Error('HELI_BAD_FILE');
    const form=new FormData(),ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[j.source.mime];
    form.append('file',new InputFile(bytes,'source.'+ext,{type:j.source.mime}));
    file=await json(c.key,'/files',{method:'POST',body:form});if(!FILE_ID.test(file?.id??''))throw Error('HELI_BAD_FILE');
   }catch(e){await save(id,j,{status:'failed',code:errCode(e)});return;}
   // Commit the paid POST claim before calling Heli. Never retry a submission.
   j=await save(id,j,{status:'submitting'});
   try{j=await save(id,j,providerJob(await json(c.key,'/videos',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...j.spec,image_url:file.id})}))); }
   catch(e){const code=errCode(e);await save(id,j,{status:/^HELI_HTTP_(400|401|402|403|404|413|422|429)$/.test(code)?'failed':'unknown',code});return;}
  }else if(['queued','in_progress'].includes(j.status)&&VIDEO_ID.test(j.providerId??'')){
   try{j=await save(id,j,providerJob(await json(c.key,'/videos/'+j.providerId),j.providerId));}
   catch(e){await save(id,j,{code:errCode(e)});return;}
  }
  if(j.status==='completed')return deliver(id,j,c);
  if(['queued','in_progress'].includes(j.status)&&Date.now()-j.createdAt<30*60000)await enqueue(id,j.requestId,20);
 });}catch{}
}
