import {publishedStyles} from './economy.js';
import {db,kv,cache,api,fetch,EndpointError} from 'sdk';
import {adminIds,normalizeAccount,qualityRows} from './accountModel.js';
import {policy} from './economyModel.js';
import {configuredUsers,userDirectoryQueries} from './adminUsersModel.js';
import {snapshotUser,ADMIN_STARS_SQL,ADMIN_RUB_SQL} from './adminSnapshotModel.js';
import {pauseView} from './adminOpsModel.js';
import {authorizedAdmin,adminPage,ADMIN_PAGE_SIZE,staffRole,roleAllows,ROLE_RIGHTS,STAFF_LATEST_SQL,ACTION_AUDIT_SQL,verifiedMemberId,memberWork,memberHistory,memberMenuAction,memberPreviewMime,MEMBER_PREVIEW_LIMIT,MEMBER_ORIGINAL_LIMIT,MEMBER_PREVIEW_CHUNK,validPreviewOffset,previewChunk,validArchivePreviewUrl,PERSONAL_LIST_SQL,PERSONAL_GET_SQL,PERSONAL_CREATE_SQL,PERSONAL_UPDATE_SQL,PERSONAL_DELETE_SQL} from './nativeAdminModel.js';
export async function readAdminDashboard(input,ctx){
 // ctx is populated and verified by Telegram, never by the client payload.
 const cfg=await kv.get('private:config',{consistent:true});
 const access=await resolveStaff(ctx,cfg);
 if(!access)throw new EndpointError('Доступ только администраторам.',{code:'ADMIN_DENIED'});
 if(!roleAllows(access.role,'overview'))return {access,generatedAt:Date.now(),users:[],page:0,pages:1};
 const admins=adminIds(cfg),p=policy(await kv.get('economy:policy:v1',{consistent:true}));
 const q=userDirectoryQueries(configuredUsers(cfg,p));
 const [total,stars,rub]=await Promise.all([db.get(q.count),db.get(ADMIN_STARS_SQL),db.get(ADMIN_RUB_SQL)]);
 const {page,pages,offset}=adminPage(input?.page,total.n);
 const rows=await db.all(q.page,{':limit':ADMIN_PAGE_SIZE,':offset':offset});
 const users=await Promise.all(rows.map(async row=>{
  let raw,identity,active=null;
  try{raw=(await kv.get('account:v1:'+row.user_id,{consistent:true}))??null;}catch{}
  try{identity=await kv.get('user:identity:v1:'+row.user_id,{consistent:true});}catch{}
  try{active=(await cache.get('busy:'+row.user_id))!=null;}catch{}
  return snapshotUser(row,raw,identity,admins.includes(row.user_id),active);
 }));
 for(const n of [stars?.amount,stars?.purchases,rub?.amount,rub?.purchases])if(!Number.isSafeInteger(n)||n<0)throw Error('ADMIN_TOTALS_INVALID');
 return {access,generatedAt:Date.now(),userCount:total.n,paused:p.paused,control:pauseView(p),stars:stars.amount,rubMinor:rub.amount,starsPurchases:stars.purchases,rubPurchases:rub.purchases,page,pages,users};
}

export async function resolveStaff(ctx,cfg){
 const u=ctx?.initData?.user;
 if(!Number.isSafeInteger(u?.id)||u.id<=0||u.is_bot===true)return null;
 const config=cfg??await kv.get('private:config',{consistent:true});
 if(authorizedAdmin(config,ctx))return {id:u.id,role:'owner',rights:[...ROLE_RIGHTS.owner]};
 const record=await db.get(STAFF_LATEST_SQL,{':uid':u.id});
 const role=staffRole(config,ctx,record);
 return role?{id:u.id,role,rights:[...ROLE_RIGHTS[role]]}:null;
}
export async function requireStaff(ctx,right){
 const a=await resolveStaff(ctx);
 if(!a||!roleAllows(a.role,right))throw new EndpointError('Доступ только администраторам.',{code:'ADMIN_DENIED'});
 return a;
}
export async function auditAction(actor,action,target=''){
 try{const now=Date.now();await db.run(ACTION_AUDIT_SQL,{':id':actor+':'+now+':'+String(Math.random()),':actor':actor,':action':action,':target':typeof target==='string'?target.slice(0,100):'',':now':now});}catch{}
}

import {hasStudioAccess} from './launchModel.js';
import {BALANCE_SQL,PURCHASE_HISTORY_SQL} from './walletSql.js';
import {USER_WALLET_SQL,safePurchases,safeLastJob} from './adminDirectoryModel.js';
import {balanceSummary} from './balanceModel.js';
import {styles,getPreset,presetList,visiblePresetList,visibleStyle} from './styles.js';
import {styleInfo} from './uiModel.js';
import {CATALOG_STYLES,catalogChoice,validPersonalStyleId,personalStyleFields} from './photoFlow.js';
const memberError=(message,code)=>new EndpointError(message,{code});
async function requireMember(ctx){
 const id=verifiedMemberId(ctx);
 if(id===null)throw memberError('Открой кабинет из своего Telegram.','MEMBER_DENIED');
 const [cfg,rawPolicy]=await Promise.all([kv.get('private:config',{consistent:true}),kv.get('economy:policy:v1',{consistent:true})]);
 const p=policy(rawPolicy);
 if(!hasStudioAccess(cfg,p,id))throw memberError('Студия пока недоступна для этого аккаунта.','MEMBER_DENIED');
 return {id,admin:adminIds(cfg).includes(id),p};
}
export async function readMemberCabinet(input,ctx){
 const {id,admin,p}=await requireMember(ctx);
 // All data keys are derived exclusively from verified Telegram context.
 const [raw,paid,operations,purchases,active,last]=await Promise.all([
  kv.get('account:v1:'+id,{consistent:true}),
  db.get(BALANCE_SQL,{':uid':id}),
  db.all(USER_WALLET_SQL,{':uid':id}),
  db.all(PURCHASE_HISTORY_SQL,{':uid':id}),
  cache.get('busy:'+id),cache.get('lastjob:'+id)
 ]);
 if(!Number.isSafeInteger(paid?.balance)||paid.balance<0)throw memberError('Баланс временно недоступен.','MEMBER_BALANCE');
 const a=normalizeAccount(raw),u=ctx.initData.user,definitions=await publishedStyles();
 const lastId=active||last;
 const job=typeof lastId==='string'||Number.isSafeInteger(lastId)?safeLastJob(await cache.get('job:'+id+':'+String(lastId))):null;
 return {profile:{id,name:typeof u.first_name==='string'?u.first_name.slice(0,80):'',username:typeof u.username==='string'&&/^[A-Za-z0-9_]{1,32}$/.test(u.username)?u.username:''},
 balance:balanceSummary(a,paid.balance,admin),started:a.started,completed:a.completed,paused:p.paused,active:active!=null,lastJob:job,
 catalog:await memberCatalog(definitions),catalogOwner:admin,personalStyles:await db.all(PERSONAL_LIST_SQL,{':uid':id}),
 history:memberHistory(a).map(w=>({mid:w.mid,style:w.style,rootMid:w.rootMid||w.mid,parentMid:w.parentMid||null,version:w.version||null,previewAvailable:w.previewAvailable===true,title:(Object.hasOwn(definitions,w.style)?definitions[w.style].name:'Портрет')+(getPreset(w.style,w.preset,definitions)?.[1]?' · '+getPreset(w.style,w.preset,definitions)[1]:''),at:w.at})),
 operations:operations.map(r=>({kind:r.kind,delta:r.delta,source:r.source,created_at:r.created_at})),purchases:safePurchases(purchases)};
}
export async function memberCabinetAction(input,ctx){
 const {id}=await requireMember(ctx);
 const action=input?.action;
 let work,menu;
 if(action==='member_work'){
  work=memberWork(await kv.get('account:v1:'+id,{consistent:true}),input.mid);
  if(!work)throw memberError('Работа не найдена в твоей истории.','MEMBER_WORK_NOT_FOUND');
 }else if(action==='member_personal_choose'){
  if(!validPersonalStyleId(input.id))throw memberError('Стиль не найден.','MEMBER_ACTION_INVALID');
  const row=await db.get(PERSONAL_GET_SQL,{':uid':id,':id':input.id});
  if(!row)throw memberError('Стиль не найден.','MEMBER_ACTION_INVALID');
  menu={text:'✦ '+row.name,callback:'personal:'+row.id};
 }else if(action==='member_catalog_choose'){
  const definitions=await publishedStyles(),choice=catalogChoice(input.style,input.preset,definitions);
  if(!choice)throw memberError('Образ недоступен.','MEMBER_ACTION_INVALID');
  menu={text:'✦ '+definitions[choice.style].name+' · '+getPreset(choice.style,choice.preset,definitions)[1],callback:'catalog:'+choice.style+':'+choice.preset};
 }else if(action==='member_menu'){
  menu=memberMenuAction(input.menu);
  if(!menu)throw memberError('Неизвестный раздел.','MEMBER_ACTION_INVALID');
 }else throw memberError('Неизвестное действие.','MEMBER_ACTION_INVALID');
 // Per-user throttle bounds repeated sends, not generation access or balance.
 if(!await cache.add('member:web:send:'+id,'1',{ttl:8}))throw memberError('Недавняя отправка уже обрабатывается. Проверь чат.','MEMBER_SEND_BUSY');
 if(work){
  await api.sendDocument({chat_id:id,document:work.fileId,caption:'✨ Оригинал из личного кабинета. Новый запрос OpenAI не отправлен.',reply_markup:{inline_keyboard:[[{text:'✏️ Доработать результат',callback_data:'edit:'+work.mid}],...qualityRows(work.mid)]}});
 }else{
  await api.sendMessage({chat_id:id,text:menu.text+'\nПродолжи в чате с ботом.',reply_markup:{inline_keyboard:[[{text:menu.text,callback_data:menu.callback}]]}});
 }
 return {sent:true};
}

import {encodeBase64} from './base64.js';
// Bounded read-only previews. Never send a Telegram file ID, token, or URL
// to the browser. The browser receives only validated image bytes for its owner.
// Every preview request rechecks ownership, including continuation chunks.
import {archiveSpec,effectiveArchiveConsent,consentValid} from './archiveModel.js';
export async function readMemberPreview(input,ctx){
 const {id}=await requireMember(ctx);
 const work=memberWork(await kv.get('account:v1:'+id,{consistent:true}),input.mid);
 if(!work)throw memberError('Работа не найдена в твоей истории.','MEMBER_WORK_NOT_FOUND');
 return readOwnedPreview(id,work,'private',id,input.offset??0);
}
async function smallImage(body,limit=MEMBER_PREVIEW_LIMIT){
 if(!body)return null;
 const chunks=[];let total=0;
 for await(const part of body){
  if(!(part instanceof Uint8Array))return null;
  total+=part.length;if(total>limit)return null;
  chunks.push(part);
 }
 const bytes=new Uint8Array(total);let offset=0;
 for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 return memberPreviewMime(bytes,limit)?bytes:null;
}
async function archivedPreview(owner,work){
 try{
  const spec=archiveSpec(owner,work.mid,'result','image/png');
  const row=await db.get("SELECT status,epoch FROM archive_items WHERE id=:id AND user_id=:uid AND kind='result'",{':id':spec.id,':uid':owner});
  if(row?.status!=='saved')return null;
  const [config,stored,notice,archive]=await Promise.all([kv.get('private:config'),kv.get('archive:consent:'+owner,{consistent:true}),kv.get('archive:notice:v1:'+owner),kv.get('private:archive',{consistent:true})]);
  const consent=effectiveArchiveConsent(stored,adminIds(config).includes(owner),!!notice);
  if(!archive?.token||!consentValid(consent)||consent.epoch!==row.epoch)return null;
  const meta=await fetch('https://cloud-api.yandex.net/v1/disk/resources?path='+encodeURIComponent(spec.path)+'&preview_size=M&preview_crop=false&fields=type,preview',{headers:{Authorization:'OAuth '+archive.token}});
  if(!meta.ok)return null;
  const data=await meta.json();
  if(data?.type!=='file'||!validArchivePreviewUrl(data.preview))return null;
  // Signed preview URL is used only server-side; never forward OAuth or expose the URL.
  const image=await fetch(data.preview);
  if(!image.ok)return null;
  const bytes=await smallImage(image.body);
  if(!bytes)return null;
  const fresh=await kv.get('archive:consent:'+owner,{consistent:true});
  if(!consentValid(effectiveArchiveConsent(fresh,adminIds(config).includes(owner),!!notice))||effectiveArchiveConsent(fresh,adminIds(config).includes(owner),!!notice).epoch!==row.epoch)return null;
  return bytes;
 }catch{return null;}
}
async function telegramThumbnail(file){
 if(typeof file!=='string'||!file||file.length>1024)return null;
 try{
  const bytes=await api.getFileContent(file);
  if(memberPreviewMime(bytes))return bytes;
 }catch{}
 try{
  const result=await api.getFileStream(file);
  if(Number.isFinite(result.file?.file_size)&&result.file.file_size>MEMBER_PREVIEW_LIMIT)return null;
  return await smallImage(result.body);
 }catch{return null;}
}
async function telegramOriginalChunk(file,offset){
 // Old originals may be larger than an endpoint response. Read a bounded
 // window and send it separately; do not persist image bytes in the KV.
 try{
  const result=await api.getFileStream(file),total=result.file?.file_size;
  if(Number.isSafeInteger(total)){
   if(total<12||total>MEMBER_ORIGINAL_LIMIT||offset>=total||!result.body)return null;
   const bytes=new Uint8Array(Math.min(MEMBER_PREVIEW_CHUNK,total-offset));
   let pos=0,written=0;
   for await(const part of result.body){
    if(!(part instanceof Uint8Array))return null;
    const start=Math.max(0,offset-pos),end=Math.min(part.length,offset+bytes.length-pos);
    if(end>start){bytes.set(part.subarray(start,end),written);written+=end-start;}
    pos+=part.length;if(written===bytes.length)break;
   }
   if(written!==bytes.length)return null;
   const info=previewChunk(bytes,offset,total);
   return info?{available:true,...info,base64:encodeBase64(bytes)}:null;
  }
 }catch{}
 // Some SDK versions do not provide the size on the streamed result.
 try{
  const bytes=await api.getFileContent(file);
  if(!(bytes instanceof Uint8Array)||bytes.length>MEMBER_ORIGINAL_LIMIT)return null;
  const part=bytes.subarray(offset,offset+MEMBER_PREVIEW_CHUNK),info=previewChunk(part,offset,bytes.length);
  return info?{available:true,...info,base64:encodeBase64(part)}:null;
 }catch{return null;}
}
async function readOwnedPreview(id,work,category='private',owner=id,offset=0){
 if(!validPreviewOffset(offset))throw memberError('Неверный диапазон изображения.','MEMBER_ACTION_INVALID');
 const lock='member:web:preview:'+category+':'+id,token=String(Date.now())+':'+Math.random();
 if(!await cache.add(lock,token,{ttl:25}))throw memberError('Предпросмотр уже загружается.','MEMBER_PREVIEW_BUSY');
 try{
  if(offset===0){
   const thumb=await telegramThumbnail(work.previewFileId);
   if(thumb)return {available:true,source:'telegram_preview',mime:memberPreviewMime(thumb),base64:encodeBase64(thumb)};
   const archive=await archivedPreview(owner,work);
   if(archive)return {available:true,source:'archive_preview',mime:memberPreviewMime(archive),base64:encodeBase64(archive)};
  }
  const part=await telegramOriginalChunk(work.fileId,offset);
  return part?{...part,source:'telegram_original'}:{available:false};
 }catch{return {available:false};}
 finally{try{if(String(await cache.get(lock))===token)await cache.delete(lock);}catch{}}
}

const catalogKey=style=>'catalog:sample:v1:'+style;
const qualityMidSafe=mid=>typeof mid==='string'&&/^[A-Za-z0-9_-]{1,48}$/.test(mid);
async function catalogRecord(style){
 const item=await kv.get(catalogKey(style),{consistent:true});
 if(!Number.isSafeInteger(item?.owner)||!qualityMidSafe(item?.mid))return null;
 return item;
}
export async function catalogWork(style){
 const item=await catalogRecord(style);
 if(!item)return null;
 const cfg=await kv.get('private:config',{consistent:true});
 if(!adminIds(cfg).includes(item.owner))return null;
 const work=memberWork(await kv.get('account:v1:'+item.owner,{consistent:true}),item.mid);
 return work?.style===style?{...work,ownerId:item.owner}:null;
}
async function memberCatalog(definitions){
 definitions=definitions||await publishedStyles();
 return Promise.all(Object.keys(definitions).filter(id=>id!=='custom'&&visibleStyle(id,definitions)).map(async style=>({
  id:style,title:styleInfo(style,definitions).title,description:styleInfo(style,definitions).description,price:definitions[style].price??1,exclusive:definitions[style].exclusive===true,
  presets:visiblePresetList(style,definitions).map(p=>({id:p[0],name:p[1]})),sampleAvailable:!!await catalogWork(style)
 })));
}
export async function readCatalogPreview(input,ctx){
 const {id}=await requireMember(ctx);
 if(input?.style==='custom'||!visibleStyle(input?.style,await publishedStyles()))throw memberError('Образ недоступен.','MEMBER_ACTION_INVALID');
 const work=await catalogWork(input.style);
 return work?readOwnedPreview(id,work,'catalog',work.ownerId,input.offset??0):{available:false};
}
export async function manageCatalogSample(input,ctx,{returnCatalog=true}={}){
 const {id,admin}=await requireMember(ctx);
 if(!admin||input?.confirmed!==true||(input.style==='custom'||!Object.hasOwn(await publishedStyles(),input.style)))throw memberError('Действие недоступно.','MEMBER_DENIED');
 if(input.action==='member_catalog_remove'){
  await kv.delete(catalogKey(input.style));
  await auditAction(id,'catalog_sample_remove',input.style);
 }else if(input.action==='member_catalog_publish'){
  const work=memberWork(await kv.get('account:v1:'+id,{consistent:true}),input.mid);
  if(!work||work.style!==input.style)throw memberError('Выбери свою работу в этом стиле.','MEMBER_WORK_NOT_FOUND');
  await kv.set(catalogKey(input.style),{owner:id,mid:work.mid});
  await auditAction(id,'catalog_sample_publish',input.style);
 }else throw memberError('Неизвестное действие.','MEMBER_ACTION_INVALID');
 return returnCatalog?{catalog:await memberCatalog()}:{saved:true};
}

export async function managePersonalStyle(input,ctx){
 const {id}=await requireMember(ctx);
 if(!validPersonalStyleId(input?.id))throw memberError('Некорректный стиль.','MEMBER_ACTION_INVALID');
 const params={':uid':id,':id':input.id};
 const action=input.action,version=input.version;
 if(action==='member_personal_create'||action==='member_personal_update'){
  let fields;try{fields=personalStyleFields(input);}catch{throw memberError('Название до 60 символов, промпт от 1 до 500 символов.','PERSONAL_INVALID');}
  const values={...params,':name':fields.name,':prompt':fields.prompt,':now':Date.now()};
  if(action==='member_personal_create'){
   const created=await db.run(PERSONAL_CREATE_SQL,values);
   if(created.rowsAffected!==1){
    const same=await db.get(PERSONAL_GET_SQL,params);
    if(!same||same.name!==fields.name||same.prompt!==fields.prompt)throw memberError('Лимит 20 стилей или этот стиль уже существует. Обнови кабинет.','PERSONAL_LIMIT');
   }
  }else{
   if(!Number.isSafeInteger(version)||version<1||version>=Number.MAX_SAFE_INTEGER)throw memberError('Обнови список стилей.','PERSONAL_STALE');
   const result=await db.run(PERSONAL_UPDATE_SQL,{...values,':version':version});
   if(result.rowsAffected!==1)throw memberError('Стиль изменился. Обнови кабинет.','PERSONAL_STALE');
  }
 }else if(action==='member_personal_delete'){
  if(input.confirmed!==true||!Number.isSafeInteger(version)||version<1)throw memberError('Подтверди удаление.','PERSONAL_INVALID');
  const result=await db.run(PERSONAL_DELETE_SQL,{...params,':version':version});
  if(result.rowsAffected!==1)throw memberError('Стиль изменился. Обнови кабинет.','PERSONAL_STALE');
 }else throw memberError('Неизвестное действие.','MEMBER_ACTION_INVALID');
 return {personalStyles:await db.all(PERSONAL_LIST_SQL,{':uid':id})};
}
