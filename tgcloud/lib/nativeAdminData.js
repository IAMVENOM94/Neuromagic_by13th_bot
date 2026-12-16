import {db,kv,cache,api,EndpointError} from 'sdk';
import {adminIds,normalizeAccount,qualityRows} from './accountModel.js';
import {policy} from './economyModel.js';
import {configuredUsers,userDirectoryQueries} from './adminUsersModel.js';
import {snapshotUser,ADMIN_STARS_SQL,ADMIN_RUB_SQL} from './adminSnapshotModel.js';
import {pauseView} from './adminOpsModel.js';
import {authorizedAdmin,adminPage,ADMIN_PAGE_SIZE,staffRole,roleAllows,ROLE_RIGHTS,STAFF_LATEST_SQL,ACTION_AUDIT_SQL,verifiedMemberId,memberWork,memberHistory,memberMenuAction,memberPreviewMime,MEMBER_PREVIEW_LIMIT} from './nativeAdminModel.js';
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
import {styles,getPreset} from './styles.js';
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
 const a=normalizeAccount(raw),u=ctx.initData.user;
 const lastId=active||last;
 const job=typeof lastId==='string'||Number.isSafeInteger(lastId)?safeLastJob(await cache.get('job:'+id+':'+String(lastId))):null;
 return {profile:{id,name:typeof u.first_name==='string'?u.first_name.slice(0,80):'',username:typeof u.username==='string'&&/^[A-Za-z0-9_]{1,32}$/.test(u.username)?u.username:''},
 balance:balanceSummary(a,paid.balance,admin),started:a.started,completed:a.completed,paused:p.paused,active:active!=null,lastJob:job,
 history:memberHistory(a).map(w=>({mid:w.mid,rootMid:w.rootMid||w.mid,parentMid:w.parentMid||null,version:w.version||null,previewAvailable:w.previewAvailable===true,title:(Object.hasOwn(styles,w.style)?styles[w.style].name:'Портрет')+(getPreset(w.style,w.preset)?.[1]?' · '+getPreset(w.style,w.preset)[1]:''),at:w.at})),
 operations:operations.map(r=>({kind:r.kind,delta:r.delta,source:r.source,created_at:r.created_at})),purchases:safePurchases(purchases)};
}
export async function memberCabinetAction(input,ctx){
 const {id}=await requireMember(ctx);
 const action=input?.action;
 let work,menu;
 if(action==='member_work'){
  work=memberWork(await kv.get('account:v1:'+id,{consistent:true}),input.mid);
  if(!work)throw memberError('Работа не найдена в твоей истории.','MEMBER_WORK_NOT_FOUND');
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
export async function readMemberPreview(input,ctx){
 const {id}=await requireMember(ctx);
 const work=memberWork(await kv.get('account:v1:'+id,{consistent:true}),input.mid);
 if(!work)throw memberError('Работа не найдена в твоей истории.','MEMBER_WORK_NOT_FOUND');
 const lock='member:web:preview:'+id,token=String(Date.now())+':'+Math.random();
 if(!await cache.add(lock,token,{ttl:25}))throw memberError('Предпросмотр уже загружается.','MEMBER_PREVIEW_BUSY');
 try{
  const file=typeof work.previewFileId==='string'&&work.previewFileId.length<=1024&&work.previewFileId?work.previewFileId:work.fileId;
  // Stream to a strict byte limit. Large legacy originals fall back to PNG in chat.
  const result=await api.getFileStream(file);
  if(!result?.body||Number.isFinite(result.file?.file_size)&&result.file.file_size>MEMBER_PREVIEW_LIMIT)return {available:false};
  const chunks=[];let total=0;
  for await(const part of result.body){
   if(!(part instanceof Uint8Array))return {available:false};
   total+=part.length;if(total>MEMBER_PREVIEW_LIMIT)return {available:false};chunks.push(part);
  }
  const bytes=new Uint8Array(total);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  const mime=memberPreviewMime(bytes);if(!mime)return {available:false};
  return {available:true,mime,base64:encodeBase64(bytes)};
 }catch{return {available:false};}
 finally{try{if(String(await cache.get(lock))===token)await cache.delete(lock);}catch{}}
}
