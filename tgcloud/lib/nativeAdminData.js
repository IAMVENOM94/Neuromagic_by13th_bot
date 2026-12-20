import {publishedStyles} from './economy.js';
import {db,kv,cache,api,fetch,tasks,InputFile,EndpointError} from 'sdk';
import {adminIds,normalizeAccount,qualityRows,qualityMid,galleryKey,galleryQuery,galleryPage,GALLERY_WORK_SQL,GALLERY_SELECT_SQL,QUALITY_REASONS,QUALITY_REPORT_SQL} from './accountModel.js';
import {decodeReviewFlags,REVIEW_GET,REVIEW_LABELS,REVIEW_WAIT_MS} from './generationMetricsModel.js';
import {policy} from './economyModel.js';
import {configuredUsers,userDirectoryQueries} from './adminUsersModel.js';
import {snapshotUser,ADMIN_STARS_SQL,ADMIN_RUB_SQL} from './adminSnapshotModel.js';
import {pauseView} from './adminOpsModel.js';
import {authorizedAdmin,adminPage,ADMIN_PAGE_SIZE,staffRole,roleAllows,ROLE_RIGHTS,STAFF_LATEST_SQL,ACTION_AUDIT_SQL,verifiedMemberId,memberHistory,memberMenuAction,memberPreviewMime,decodeCatalogCover,MEMBER_PREVIEW_LIMIT,MEMBER_ORIGINAL_LIMIT,MEMBER_ANIMATION_LIMIT,MEMBER_PREVIEW_CHUNK,validPreviewOffset,previewChunk,validArchivePreviewUrl,PERSONAL_LIST_SQL,PERSONAL_GET_SQL,PERSONAL_CREATE_SQL,PERSONAL_UPDATE_SQL,PERSONAL_DELETE_SQL} from './nativeAdminModel.js';
export async function readAdminDashboard(input,ctx){
 // ctx is populated and verified by Telegram, never by the client payload.
 const cfg=await kv.get('private:config',{consistent:true});
 const access=await resolveStaff(ctx,cfg);
 if(!access)throw new EndpointError('Доступ только администраторам.',{code:'ADMIN_DENIED'});
 if(!roleAllows(access.role,'overview'))return {access,generatedAt:Date.now(),users:[],page:0,pages:1};
 const p=policy(await kv.get('economy:policy:v1',{consistent:true}));
 const q=userDirectoryQueries(configuredUsers(cfg,p));
 const [total,stars,rub]=await Promise.all([db.get(q.count),db.get(ADMIN_STARS_SQL),db.get(ADMIN_RUB_SQL)]);
 const {page,pages,offset}=adminPage(input?.page,total.n);
 const rows=await db.all(q.page,{':limit':ADMIN_PAGE_SIZE,':offset':offset});
 const users=await Promise.all(rows.map(async row=>{
  let raw,identity,active=null;
  try{raw=(await kv.get('account:v1:'+row.user_id,{consistent:true}))??null;}catch{}
  try{identity=await kv.get('user:identity:v1:'+row.user_id,{consistent:true});}catch{}
  try{active=(await cache.get('busy:'+row.user_id))!=null;}catch{}
  return snapshotUser(row,raw,identity,(await generationAccessFor(row.user_id,cfg)).unlimited,active);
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
import {USER_WALLET_SQL,safePurchases,safeLastJob,studioJobState} from './adminDirectoryModel.js';
import {balanceSummary} from './balanceModel.js';
import {styles,getPreset,presetList,visiblePresetList,visibleStyle,stylePrice,normalizeDetails,intensities,MAX_DETAILS} from './styles.js';
import {styleInfo} from './uiModel.js';
import {CATALOG_STYLES,catalogChoice,validPersonalStyleId,personalStyleFields,RETOUCH_BRIEF,editorTool} from './photoFlow.js';
import {registerReferral,reconcileReferralBonuses} from './referrals.js';
import {referralLink,REFERRAL_STATS_SQL,REFERRAL_BONUS_COUNT_SQL} from './referralModel.js';
import {promoCode,REDEEM_SQL,offerSpec,OFFER_REDEEM_SQL} from './campaignModel.js';
import {archiveConsent,setArchivePreference} from './archive.js';
const memberError=(message,code)=>new EndpointError(message,{code});
async function requireMember(ctx){
 const id=verifiedMemberId(ctx);
 if(id===null)throw memberError('Открой кабинет из своего Telegram.','MEMBER_DENIED');
 const [cfg,rawPolicy]=await Promise.all([kv.get('private:config',{consistent:true}),kv.get('economy:policy:v1',{consistent:true})]);
 const p=policy(rawPolicy);
 if(!hasStudioAccess(cfg,p,id))throw memberError('Студия пока недоступна для этого аккаунта.','MEMBER_DENIED');
 return {id,admin:adminIds(cfg).includes(id),p};
}
import {memberFavoriteIds,memberComparisonFile} from './nativeAdminModel.js';
export async function readMemberCabinet(input,ctx){
 const {id,admin,p}=await requireMember(ctx);
 const access=await generationAccessFor(id);
 // All data keys are derived exclusively from verified Telegram context.
 const [raw,paid,operations,purchases,active,last,favorites]=await Promise.all([
  kv.get('account:v1:'+id,{consistent:true}),
  db.get(BALANCE_SQL,{':uid':id}),
  db.all(USER_WALLET_SQL,{':uid':id}),
  db.all(PURCHASE_HISTORY_SQL,{':uid':id}),
  cache.get('busy:'+id),cache.get('lastjob:'+id),kv.get(favoriteKey(id),{consistent:true})
 ]);
 if(!Number.isSafeInteger(paid?.balance)||paid.balance<0)throw memberError('Баланс временно недоступен.','MEMBER_BALANCE');
 const a=normalizeAccount(raw),u=ctx.initData.user,definitions=await publishedStyles();
 const lastId=active||last;
 const job=typeof lastId==='string'||Number.isSafeInteger(lastId)?safeLastJob(await cache.get('job:'+id+':'+String(lastId))):null;
 return {profile:{id,name:typeof u.first_name==='string'?u.first_name.slice(0,80):'',username:typeof u.username==='string'&&/^[A-Za-z0-9_]{1,32}$/.test(u.username)?u.username:''},
 teamRole:access.role,balance:balanceSummary(a,paid.balance,access.unlimited),started:a.started,completed:a.completed,paused:p.paused,active:active!=null,lastJob:job,
 catalog:await memberCatalog(definitions),catalogOwner:admin,photoFormats:await memberPhotoFormats(),personalStyles:await db.all(PERSONAL_LIST_SQL,{':uid':id}),
 favorites:memberFavoriteIds(a,favorites),history:memberHistory(a).map(w=>({mid:w.mid,style:w.style,...(['sticker','logo','sticker_animation'].includes(w.kind)?{kind:w.kind}:{}),...(w.brand?{brand:w.brand}:{}),rootMid:w.rootMid||w.mid,parentMid:w.parentMid||null,version:w.version||null,previewAvailable:w.previewAvailable===true,title:(w.kind==='sticker'?'Стикер'+(w.phrase?' · '+w.phrase:''):w.kind==='sticker_animation'?'Анимация · GIF':w.kind==='logo'?'Логотип'+(w.brand?' · '+w.brand:'')+(w.mid.startsWith('batch_')?' · Концепция '+w.mid.split('-p').pop():''):Object.hasOwn(definitions,w.style)?definitions[w.style].name:'Портрет')+(getPreset(w.style,w.preset,definitions)?.[1]?' · '+getPreset(w.style,w.preset,definitions)[1]:''),at:w.at})),
 operations:operations.map(r=>({kind:r.kind,delta:r.delta,source:r.source,created_at:r.created_at})),purchases:safePurchases(purchases)};
}
async function memberPreferences(id){
 const [consent,stored,news,cfg,recommendations]=await Promise.all([archiveConsent(id),kv.get('archive:consent:'+id,{consistent:true}),db.get('SELECT enabled FROM broadcast_subscribers WHERE user_id=:uid',{':uid':id}),kv.get('private:config',{consistent:true}),kv.get('member:recommend:v1:'+id,{consistent:true})]);
 const name=typeof cfg?.supportUsername==='string'&&/^@?[A-Za-z0-9_]{5,32}$/.test(cfg.supportUsername)?cfg.supportUsername.replace(/^@/,''):null;
 return {archive:consentValid(consent)?'enabled':stored?.enabled===false?'disabled':'not_yet_enabled',news:news?.enabled===1,supportAvailable:true,supportUsername:name,
  offersEnabled:cfg?.studioOffersEnabled===true,
  recommendations:recommendations?.enabled===true?{enabled:true,style:recommendations.style}:{enabled:false}};
}
export async function memberGallery(input,ctx){
 const {id}=await requireMember(ctx);
 const params={':uid':id},action=input.action;
 if(action==='member_gallery_review'||action==='member_gallery_complaint'){
  const work=await ownedGalleryWork(id,input.mid);
  if(!work)throw memberError('Работа не найдена.','MEMBER_WORK_NOT_FOUND');
  const key={':id':galleryKey(id,work.mid)};
  if(action==='member_gallery_complaint'){
   const comment=typeof input.comment==='string'?input.comment.trim():'';
   if(input.confirmed!==true||!Object.hasOwn(QUALITY_REASONS,input.reason)||comment.length>500)throw memberError('Выбери причину и подтверди жалобу.','QUALITY_COMPLAINT');
   await db.run(QUALITY_REPORT_SQL,{...key,':uid':id,':mid':work.mid,':style':work.style||'custom',':reason':input.reason,':comment':comment,':now':Date.now()});
  }
  const [review,complaint]=await Promise.all([
   db.get(REVIEW_GET,key),db.get("SELECT status FROM quality_cases WHERE id=:id AND user_id=:uid AND status<>'none'",{...key,...params})
  ]);
  const flags=decodeReviewFlags(review?.flags);
  const pending=['queued','running','submitted'].includes(review?.status);
  const status=pending&&Date.now()-review.created_at>=REVIEW_WAIT_MS?'timeout':
   ['passed','issues','uncertain'].includes(review?.status)&&!flags?'failed':review?.status??'absent';
  return {status,complaint:complaint?.status??null,criteria:flags?Object.entries(flags).map(([k,value])=>({name:REVIEW_LABELS[k],value})):[]};
 }
 await backfillGallery(id,await account(id),await publishedStyles());
 if(action==='member_gallery'){
  let page;
  try{page=galleryQuery(id,input);}catch{throw memberError('Проверь фильтры галереи.','GALLERY_FILTER');}
  const [rows,projects,styles]=await Promise.all([
   db.all(page.sql,page.params),
   db.all('SELECT p.id,p.name,w.mid AS cover FROM gallery_projects p LEFT JOIN gallery_works w ON w.user_id=p.user_id AND w.project_id=p.id AND w.mid=p.cover_mid AND w.hidden=0 WHERE p.user_id=:uid ORDER BY p.name,p.id LIMIT 100',params),
   db.all('SELECT DISTINCT style FROM gallery_works WHERE user_id=:uid AND hidden=0 ORDER BY style LIMIT 200',params)
  ]);
  return {...galleryPage(rows,page.limit),projects:projects.map(p=>({id:p.id.split(':')[1],name:p.name,cover:p.cover})),styles:styles.map(s=>s.style)};
 }
 if(action==='member_gallery_project'){
  const name=typeof input.name==='string'?input.name.trim():'';
  if(!qualityMid(input.project)||!name||name.length>80||/[\u0000-\u001f]/.test(name))throw memberError('Введи название до 80 символов.','GALLERY_PROJECT');
  const p={...params,':project':galleryKey(id,input.project),':name':name};
  if(input.create===true){
   await db.run(`INSERT INTO gallery_projects(id,user_id,name,cover_mid)
    SELECT :project,:uid,:name,NULL WHERE (SELECT count(*) FROM gallery_projects WHERE user_id=:uid)<100
    ON CONFLICT(id) DO NOTHING`,p);
  }else await db.run('UPDATE gallery_projects SET name=:name WHERE id=:project AND user_id=:uid',p);
  const project=await db.get('SELECT name FROM gallery_projects WHERE id=:project AND user_id=:uid',{...params,':project':p[':project']});
  if(project?.name!==name)throw memberError('Не удалось сохранить проект.','GALLERY_PROJECT');
  return {saved:true};
 }
 if(action==='member_gallery_version'||action==='member_gallery_cover'||action==='member_favorite_set'){
  if(!qualityMid(input.mid))throw memberError('Работа не найдена.','MEMBER_WORK_NOT_FOUND');
  const k={...params,':id':galleryKey(id,input.mid)};
  const w=await db.get(GALLERY_WORK_SQL,k);
  if(!w)throw memberError('Работа не найдена.','MEMBER_WORK_NOT_FOUND');
  if(action==='member_gallery_version'){
   await db.run(GALLERY_SELECT_SQL,{...params,':id':galleryKey(id,w.root_mid),':mid':w.mid,':root':w.root_mid});
  }else if(action==='member_gallery_cover'){
   if(!w.project_id)throw memberError('Сначала перемести работу в проект.','GALLERY_PROJECT');
   await db.run('UPDATE gallery_projects SET cover_mid=:mid WHERE id=:project AND user_id=:uid',{...params,':mid':w.mid,':project':w.project_id});
  }else{
   if(typeof input.enabled!=='boolean')throw memberError('Проверь настройку избранного.','MEMBER_FAVORITE_INVALID');
   await db.run('UPDATE gallery_works SET favorite=:value WHERE id=:id AND user_id=:uid AND hidden=0',{...k,':value':input.enabled?1:0});
  }
  return {saved:true};
 }
 const move=action==='member_gallery_move',trash=action==='member_gallery_trash',restore=action==='member_gallery_restore';
 if(!move&&!trash&&!restore)throw memberError('Неизвестное действие.','GALLERY_ACTION');
 const mids=Array.isArray(input.mids)?[...new Set(input.mids)]:[];
 if(input.confirmed!==true||!mids.length||mids.length>24||!mids.every(qualityMid))throw memberError('Выбери до 24 работ и подтверди действие.','GALLERY_ACTION');
 const keys=mids.map((mid,i)=>{const k=':work'+i;params[k]=galleryKey(id,mid);return k;}).join(',');
 params[':n']=mids.length;
 params[':hidden']=restore?1:0;
 let change=trash?'hidden=1':'hidden=0',guard='';
 if(move){
  if(input.project!==null&&!qualityMid(input.project))throw memberError('Проект не найден.','GALLERY_PROJECT');
  params[':project']=input.project===null?null:galleryKey(id,input.project);
  change='project_id=:project';
  guard=' AND (:project IS NULL OR EXISTS (SELECT 1 FROM gallery_projects WHERE id=:project AND user_id=:uid))';
 }
 // The count guard is evaluated in the same statement as the update.
 const result=await db.run(`UPDATE gallery_works SET ${change}
  WHERE user_id=:uid AND hidden=:hidden AND id IN (${keys}) ${guard}
  AND (SELECT count(*) FROM gallery_works WHERE user_id=:uid AND hidden=:hidden AND id IN (${keys}))=:n`,params);
 if(result.rowsAffected!==mids.length)throw memberError('Работы или проект больше недоступны. Обнови галерею.','GALLERY_ACTION');
 return {saved:true};
}
export async function memberCabinetAction(input,ctx){
 const {id,admin}=await requireMember(ctx);
 const action=input?.action;
 if(action==='member_preferences')return memberPreferences(id);
 if(action==='member_recommendation_set'){
  if(typeof input.enabled!=='boolean')throw memberError('Проверь настройку рекомендаций.','MEMBER_RECOMMENDATION');
  if(input.enabled){
   const definitions=await publishedStyles();
   if(typeof input.style!=='string'||input.style==='custom'||!visibleStyle(input.style,definitions))throw memberError('Выбери опубликованный стиль.','MEMBER_RECOMMENDATION');
   await kv.set('member:recommend:v1:'+id,{enabled:true,style:input.style});
  }else await kv.delete('member:recommend:v1:'+id);
  return memberPreferences(id);
 }
 if(action==='member_archive_set'||action==='member_news_set'){
  if(input.confirmed!==true||typeof input.enabled!=='boolean')throw memberError('Подтверди изменение настройки.','MEMBER_PREF_INVALID');
  if(action==='member_archive_set')await setArchivePreference(id,input.enabled);
  else await db.run("INSERT INTO broadcast_subscribers(user_id,enabled,changed_at) VALUES(:uid,:enabled,:now) ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled,changed_at=excluded.changed_at WHERE broadcast_subscribers.enabled<>excluded.enabled",{':uid':id,':enabled':input.enabled?1:0,':now':Date.now()});
  return memberPreferences(id);
 }
 if(action==='member_archive_delete'){
  if(input.confirmed!==true)throw memberError('Подтверди запрос удаления.','MEMBER_PREF_INVALID');
  return memberRetention(id,{...input,scope:'archive',action:'member_retention_request'});
 }
 if(action?.startsWith('member_retention_'))return memberRetention(id,input);
 if(action==='member_support_send'||action==='member_support_list')return memberSupport(id,input);
 if(action==='member_offer_redeem'){
  const cfg=await kv.get('private:config',{consistent:true});
  if(cfg?.studioOffersEnabled!==true||admin)return {status:'disabled'};
  const code=promoCode(input.code);
  if(!code||input.confirmed!==true)throw memberError('Введи код и подтверди активацию.','OFFER_INVALID');
  const event='offer:'+code+':'+id,params={':event':event,':uid':id,':code':code,':now':Date.now()};
  const result=await db.run(OFFER_REDEEM_SQL,params);
  const old=await db.get('SELECT delta FROM wallet_events WHERE id=:event AND user_id=:uid',{':event':event,':uid':id});
  return old?{status:result.rowsAffected===1?'credited':'already',credits:old.delta}:{status:'unavailable'};
 }
 if(action==='member_referral'){
  if(!await registerReferral(id))throw memberError('Реферальный раздел недоступен.','MEMBER_REFERRAL_STORAGE');
  await reconcileReferralBonuses(id);
  const [stats,bonus]=await Promise.all([db.get(REFERRAL_STATS_SQL,{':uid':id}),db.get(REFERRAL_BONUS_COUNT_SQL,{':uid':id})]);
  return {link:referralLink(id),invited:stats?.invited??0,buyers:stats?.buyers??0,earned:bonus?.earned??0};
 }
 if(action==='member_promo'){
  if(admin)throw memberError('Промокоды доступны обычным участникам студии.','MEMBER_PROMO_ADMIN');
  const code=promoCode(input.code);
  if(!code)throw memberError('Введи корректный промокод.','MEMBER_PROMO_INVALID');
  if(!await cache.add('member:promo:'+id,'1',{ttl:3}))throw memberError('Попробуй ещё раз через несколько секунд.','MEMBER_PROMO_BUSY');
  const result=await db.run(REDEEM_SQL,{':uid':id,':code':code,':now':Date.now()});
  const old=await db.get('SELECT delta FROM wallet_events WHERE id=:id AND user_id=:uid',{':id':'promo:'+code+':'+id,':uid':id});
  if(!Number.isSafeInteger(old?.delta)||old.delta<=0){
   if(result.rowsAffected===1)throw memberError('Начисление пока не подтверждено. Повтори тот же код.','MEMBER_PROMO_UNKNOWN');
   return {status:'unavailable'};
  }
  return {status:result.rowsAffected===1?'credited':'already',credits:old.delta};
 }
 let work,menu;
 if(action==='member_work'){
  work=await ownedGalleryWork(id,input.mid);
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
  await api.sendDocument({chat_id:id,document:work.fileId,caption:work.kind==='sticker_animation'?'✨ GIF-анимация из личного кабинета.':'✨ Оригинал из личного кабинета. Новый запрос OpenAI не отправлен.',...(work.kind==='sticker_animation'?{}:{reply_markup:{inline_keyboard:[[{text:'✏️ Доработать результат',callback_data:'edit:'+work.mid}],...qualityRows(work.mid)]}})});
 }else{
  await api.sendMessage({chat_id:id,text:menu.text+'\nПродолжи в чате с ботом.',reply_markup:{inline_keyboard:[[{text:menu.text,callback_data:menu.callback}]]}});
 }
 return {sent:true};
}

const memberCaseStatus=Object.freeze({open:'Открыто',answered:'Есть ответ',closed:'Закрыто',pending:'Ожидает рассмотрения',reviewed:'Рассмотрено'});
function publicSupport(row){
 return {id:row.id.split(':')[1],mid:row.mid,body:row.body,reply:row.reply,status:row.status,statusLabel:memberCaseStatus[row.status],createdAt:row.created_at};
}
async function memberSupport(id,input){
 const params={':uid':id};
 if(input.action==='member_support_list'){
  const tickets=await db.all('SELECT * FROM support_tickets WHERE user_id=:uid ORDER BY updated_at DESC LIMIT 20',params);
  return {tickets:tickets.map(publicSupport)};
 }
 const text=typeof input.text==='string'?input.text.trim():'';
 if(input.confirmed!==true||!text||text.length>1500||!studioSessionId(input.requestId))throw memberError('Опиши проблему и подтверди отправку.','MEMBER_SUPPORT_INVALID');
 const mid=input.mid||null;
 if(mid&&(!qualityMid(mid)||!await ownedGalleryWork(id,mid)&&
  !await db.get('SELECT mid FROM studio_activity WHERE id=:id AND user_id=:uid',{...params,':id':galleryKey(id,mid)})))throw memberError('Задача не найдена.','STUDIO_JOB_NOT_FOUND');
 const key={...params,':id':galleryKey(id,input.requestId)};
 await db.run(`INSERT INTO support_tickets(id,user_id,mid,body,reply,status,created_at,updated_at,agent)
  SELECT :id,:uid,:mid,:body,'','open',:now,:now,NULL
  WHERE NOT EXISTS(SELECT 1 FROM support_tickets WHERE user_id=:uid AND created_at>:since)
  ON CONFLICT(id) DO NOTHING`,{...key,':mid':mid,':body':text,':now':Date.now(),':since':Date.now()-60000});
 const ticket=await db.get('SELECT * FROM support_tickets WHERE id=:id AND user_id=:uid',key);
 if(ticket&&(ticket.body!==text||ticket.mid!==mid))throw memberError('Обнови обращение и повтори.','MEMBER_SUPPORT_INVALID');
 return ticket?{status:'sent',ticket:publicSupport(ticket)}:{status:'recent'};
}
async function memberRetention(id,input){
 const scope=input.scope;
 if(!['archive','gallery','all'].includes(scope))throw memberError('Выбери область запроса.','MEMBER_PREF_INVALID');
 const params={':uid':id};
 if(scope!=='archive')await backfillGallery(id,await account(id),await publishedStyles());
 const [archive,gallery,requests,cfg]=await Promise.all([
  db.get("SELECT count(*) AS n FROM archive_items WHERE user_id=:uid AND status IN ('saved','pending','uploading','failed')",params),
  db.get('SELECT count(*) AS n FROM gallery_works WHERE user_id=:uid',params),
  db.all('SELECT scope,estimate,status,created_at FROM erasure_requests WHERE user_id=:uid ORDER BY created_at DESC LIMIT 20',params),
  kv.get('private:config',{consistent:true})
 ]);
 const estimate=(scope==='gallery'?0:archive.n)+(scope==='archive'?0:gallery.n);
 const days=cfg?.retentionPolicy?.plannedDays;
 if(input.action==='member_retention_estimate')return {scope,estimate,archive:archive.n,gallery:gallery.n,requests,plannedDays:Number.isSafeInteger(days)&&days>0&&days<=3650?days:null};
 if(input.confirmed!==true||!studioSessionId(input.requestId))throw memberError('Подтверди запрос.','MEMBER_PREF_INVALID');
 const key={...params,':id':galleryKey(id,input.requestId),':scope':scope};
 await db.run(`INSERT INTO erasure_requests(id,user_id,scope,estimate,status,created_at,updated_at)
  SELECT :id,:uid,:scope,:estimate,'pending',:now,:now
  WHERE NOT EXISTS(SELECT 1 FROM erasure_requests WHERE user_id=:uid AND scope=:scope AND status='pending')
  ON CONFLICT(id) DO NOTHING`,{...key,':estimate':estimate,':now':Date.now()});
 const request=await db.get("SELECT scope,estimate,status FROM erasure_requests WHERE user_id=:uid AND scope=:scope AND (id=:id OR status='pending') ORDER BY created_at DESC LIMIT 1",key);
 if(!request)throw memberError('Запрос требует проверки.','MEMBER_PREF_INVALID');
 return {status:'recorded',request:{...request}};
}
export async function adminCasework(input,ctx){
 const {id}=await requireStaff(ctx,'casework');
 if(input.action==='admin_casework_list'){
  const [tickets,requests]=await Promise.all([
   db.all("SELECT * FROM support_tickets ORDER BY (status='open') DESC,updated_at DESC LIMIT 30"),
   db.all("SELECT id,user_id,scope,estimate,status,created_at FROM erasure_requests ORDER BY (status='pending') DESC,created_at DESC LIMIT 30")
  ]);
  return {tickets:tickets.map(row=>({...publicSupport(row),userId:row.user_id,version:row.updated_at})),requests:requests.map(r=>({...r,id:r.id.split(':')[1]}))};
 }
 if(!Number.isSafeInteger(input.userId)||input.userId<=0||!studioSessionId(input.id)||input.confirmed!==true)throw memberError('Проверь обращение.','CASE_INVALID');
 const key={':uid':input.userId,':id':galleryKey(input.userId,input.id),':now':Date.now()};
 if(input.action==='admin_casework_review'){
  const result=await db.run("UPDATE erasure_requests SET status='reviewed',updated_at=:now WHERE id=:id AND user_id=:uid AND status='pending'",key);
  if(result.rowsAffected!==1)throw memberError('Запрос уже рассмотрен или недоступен.','CASE_STALE');
  await auditAction(id,'erasure_review',key[':id']);
  return {saved:true};
 }
 const text=typeof input.reply==='string'?input.reply.trim():'';
 if(input.action!=='admin_casework_reply'||!text||text.length>1500||!Number.isSafeInteger(input.version))throw memberError('Введи ответ до 1500 символов.','CASE_INVALID');
 const result=await db.run("UPDATE support_tickets SET reply=:reply,status=:status,updated_at=max(updated_at+1,:now),agent=:agent WHERE id=:id AND user_id=:uid AND updated_at=:version",
  {...key,':reply':text,':status':input.close===true?'closed':'answered',':agent':id,':version':input.version});
 if(result.rowsAffected!==1)throw memberError('Обращение уже обновилось.','CASE_STALE');
 await auditAction(id,'support_reply',key[':id']);
 return {saved:true};
}
export async function adminOfferDrafts(input,ctx){
 await requireStaff(ctx,'settings');
 if(input.action==='admin_offer_draft'){
  let offer;try{offer=offerSpec(input);}catch{throw memberError('Проверь поля предложения.','OFFER_INVALID');}
  const saved=await db.run(`INSERT INTO studio_offers(code,kind,credits,amount,currency,max_uses,expires_at,enabled,created_at)
   VALUES(:code,:kind,:credits,:amount,:currency,:limit,:expires,0,:now) ON CONFLICT(code) DO NOTHING`,offer);
  if(saved.rowsAffected!==1)throw memberError('Предложение с таким кодом уже существует.','OFFER_EXISTS');
 }
 const offers=await db.all('SELECT * FROM studio_offers ORDER BY created_at DESC LIMIT 30');
 return {offers};
}

import {encodeBase64,decodeBase64} from './base64.js';
// Bounded read-only previews. Never send a Telegram file ID, token, or URL
// to the browser. The browser receives only validated image bytes for its owner.
// Every preview request rechecks ownership, including continuation chunks.
import {archiveSpec,effectiveArchiveConsent,consentValid} from './archiveModel.js';
export async function readMemberPreview(input,ctx){
 const {id}=await requireMember(ctx);
 const work=await ownedGalleryWork(id,input.mid);
 if(!work)throw memberError('Работа не найдена в твоей истории.','MEMBER_WORK_NOT_FOUND');
 if(work.kind==='sticker_animation')return readOwnedPreview(id,work,'animation',id,input.offset??0);
 if(input.compare===true){
  const offset=input.offset??0;
  if(!validPreviewOffset(offset))throw memberError('Неверный диапазон изображения.','MEMBER_ACTION_INVALID');
  // A refinement is compared to the exact retained parent, never a guessed image.
  if(work.parentMid){
   const parent=await ownedGalleryWork(id,work.parentMid);
   if(parent){const x=await readOwnedPreview(id,parent,'compare-parent',id,offset);if(x.available)return {...x,source:'previous_version'};if(offset!==0)return {available:false,reason:'SOURCE_READ_FAILED'};}
  }
  // Existing work recipes may still be retained for 24 hours. Never accept a file ID from the browser.
  let file=memberComparisonFile(work,null);
  if(!file){const recipe=await kv.get('recipe:'+id+':'+work.mid,{consistent:true});file=memberComparisonFile(work,recipe);}
  if(file){
   const original=await readOwnedPreview(id,{fileId:file},'compare-source',id,offset);
   if(original.available)return {...original,source:work.parentMid?'previous_version':'telegram_source'};
   if(offset!==0)return {available:false,reason:'SOURCE_READ_FAILED'};
  }
  if(offset!==0)return {available:false,reason:'SOURCE_READ_FAILED'};
  const source=await archivedPreview(id,work,'original');
  return source?{available:true,source:'archive_original',mime:memberPreviewMime(source),base64:encodeBase64(source)}:{available:false,reason:file?'SOURCE_READ_FAILED':'SOURCE_NOT_LINKED'};
 }
 return readOwnedPreview(id,work,input.original===true?'original':'private',id,input.offset??0);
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
async function archivedPreview(owner,work,kind='result'){
 try{
  const key=archiveSpec(owner,work.mid,kind,'image/png');
  const row=await db.get("SELECT status,epoch,mime FROM archive_items WHERE id=:id AND user_id=:uid AND kind=:kind",{':id':key.id,':uid':owner,':kind':kind});
  if(row?.status!=='saved')return null;
  const spec=archiveSpec(owner,work.mid,kind,kind==='original'?row.mime:'image/png');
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
async function telegramOriginalChunk(file,offset,allowGif=false){
 const limit=allowGif?MEMBER_ANIMATION_LIMIT:MEMBER_ORIGINAL_LIMIT;
 // Old originals may be larger than an endpoint response. Read a bounded
 // window and send it separately; do not persist image bytes in the KV.
 try{
  const result=await api.getFileStream(file),total=result.file?.file_size;
  if(Number.isSafeInteger(total)){
   if(total>limit)return {available:false,reason:'PREVIEW_TOO_LARGE'};
   if(total<12||offset>=total)return null;
   if(!result.body)throw Error('PREVIEW_STREAM');
   const bytes=new Uint8Array(Math.min(MEMBER_PREVIEW_CHUNK,total-offset));
   let pos=0,written=0;
   for await(const part of result.body){
    if(!(part instanceof Uint8Array))return null;
    const start=Math.max(0,offset-pos),end=Math.min(part.length,offset+bytes.length-pos);
    if(end>start){bytes.set(part.subarray(start,end),written);written+=end-start;}
    pos+=part.length;if(written===bytes.length)break;
   }
   if(written!==bytes.length)return null;
   const info=previewChunk(bytes,offset,total,null,allowGif);
   return info?{available:true,...info,base64:encodeBase64(bytes)}:null;
  }
 }catch{}
 // Some SDK versions do not provide the size on the streamed result.
 try{
  const bytes=await api.getFileContent(file);
  if(!(bytes instanceof Uint8Array))return null;
  if(bytes.length>limit)return {available:false,reason:'PREVIEW_TOO_LARGE'};
  const part=bytes.subarray(offset,offset+MEMBER_PREVIEW_CHUNK),info=previewChunk(part,offset,bytes.length,null,allowGif);
  return info?{available:true,...info,base64:encodeBase64(part)}:null;
 }catch{return null;}
}
async function readOwnedPreview(id,work,category='private',owner=id,offset=0){
 if(!validPreviewOffset(offset,category==='animation'))throw memberError('Неверный диапазон изображения.','MEMBER_ACTION_INVALID');
 const lock='member:web:preview:'+category+':'+id,token=String(Date.now())+':'+Math.random();
 if(!await cache.add(lock,token,{ttl:25}))throw memberError('Предпросмотр уже загружается.','MEMBER_PREVIEW_BUSY');
 try{
  if(offset===0&&category!=='original'&&category!=='compare-source'&&category!=='pack-original'&&category!=='animation'){
   const thumb=await telegramThumbnail(work.previewFileId);
   if(thumb)return {available:true,source:'telegram_preview',mime:memberPreviewMime(thumb),base64:encodeBase64(thumb)};
   const archive=await archivedPreview(owner,work);
   if(archive)return {available:true,source:'archive_preview',mime:memberPreviewMime(archive),base64:encodeBase64(archive)};
  }
  const part=category==='animation'?await telegramOriginalChunk(work.fileId,offset,true):await telegramOriginalChunk(work.fileId,offset);
  if(part?.available===false)return part;
  if(!part)return {available:false,reason:'PREVIEW_READ_FAILED'};
  return (category==='animation'?(offset!==0||part.mime==='image/gif'):(category!=='original'||offset!==0||part.mime==='image/png'))?{...part,source:'telegram_original'}:{available:false,reason:'PREVIEW_FORMAT'};
 }catch{return {available:false};}
 finally{try{if(String(await cache.get(lock))===token)await cache.delete(lock);}catch{}}
}

// Uploaded covers are independent of private gallery works; legacy covers remain linked
// to their owner's live work. Preset keys are separate from the collection key.
const catalogKey=(style,preset='')=>preset?'catalog:presets:v1:'+style:'catalog:sample:v1:'+style;
const qualityMidSafe=mid=>typeof mid==='string'&&/^[A-Za-z0-9_-]{1,48}$/.test(mid);
const coverFileId=id=>typeof id==='string'&&id.length>0&&id.length<=1024;
function catalogTarget(style,preset,definitions,publicOnly=false){
 if(typeof style!=='string'||style==='custom'||!Object.hasOwn(definitions,style)||(publicOnly&&!visibleStyle(style,definitions)))return false;
 if(preset===undefined||preset==='')return true;
 return typeof preset==='string'&&(publicOnly?visiblePresetList(style,definitions):presetList(style,definitions)).some(p=>p[0]===preset);
}
async function catalogRecord(style,preset=''){
 const raw=await kv.get(catalogKey(style,preset),{consistent:true});
 const item=preset&&raw&&Object.hasOwn(raw,preset)?raw[preset]:preset?null:raw;
 if(!Number.isSafeInteger(item?.owner))return null;
 if(item.kind==='upload')return coverFileId(item.fileId)?item:null;
 return qualityMidSafe(item.mid)?item:null;
}
export async function catalogWork(style,preset=''){
 const item=await catalogRecord(style,preset);
 if(!item)return null;
 const cfg=await kv.get('private:config',{consistent:true});
 if(!adminIds(cfg).includes(item.owner))return null;
 if(item.kind==='upload')return {fileId:item.fileId,previewFileId:item.fileId,ownerId:item.owner};
 const work=await ownedGalleryWork(item.owner,item.mid);
 return work?.style===style?{...work,ownerId:item.owner}:null;
}
async function memberCatalog(definitions){
 definitions=definitions||await publishedStyles();
 const owners=adminIds(await kv.get('private:config',{consistent:true}));
 return Promise.all(Object.keys(definitions).filter(id=>id!=='custom'&&visibleStyle(id,definitions)).map(async style=>{
  const [cover,presets]=await Promise.all([catalogWork(style),kv.get(catalogKey(style,'preset'),{consistent:true})]);
  return {id:style,title:styleInfo(style,definitions).title,description:styleInfo(style,definitions).description,price:definitions[style].price??1,exclusive:definitions[style].exclusive===true,
   presets:visiblePresetList(style,definitions).map(p=>{const r=presets&&Object.hasOwn(presets,p[0])?presets[p[0]]:null;return {id:p[0],name:p[1],sampleAvailable:r?.kind==='upload'&&owners.includes(r.owner)&&coverFileId(r.fileId)};}),sampleAvailable:!!cover};
 }));
}
export async function readCatalogPreview(input,ctx,{adminOnly=false}={}){
 const {id,admin}=await requireMember(ctx);
 const preset=input?.preset??'';
 if(adminOnly&&!admin||!catalogTarget(input?.style,preset,await publishedStyles(),!adminOnly))throw memberError('Образ недоступен.','MEMBER_ACTION_INVALID');
 const work=await catalogWork(input.style,preset);
 return work?readOwnedPreview(id,work,'catalog',work.ownerId,input.offset??0):{available:false};
}
export async function manageCatalogSample(input,ctx,{returnCatalog=true}={}){
 const {id,admin}=await requireMember(ctx);
 const preset=input?.preset??'';
 if(!admin||input?.confirmed!==true||!catalogTarget(input.style,preset,await publishedStyles()))throw memberError('Действие недоступно.','MEMBER_DENIED');
 const key=catalogKey(input.style,preset),lock='lock:'+key,token=String(Date.now())+':'+Math.random();
 if(!await cache.add(lock,token,{ttl:60}))throw memberError('Обложка обновляется.','MEMBER_PREVIEW_BUSY');
 try{
  const variants=preset?{...await kv.get(key,{consistent:true})}:null;
  const save=async record=>{
   if(!preset)return record?kv.set(key,record):kv.delete(key);
   if(record)Object.defineProperty(variants,preset,{value:record,enumerable:true,configurable:true,writable:true});else delete variants[preset];
   return Object.keys(variants).length?kv.set(key,variants):kv.delete(key);
  };
  if(input.action==='member_catalog_remove'){
   await save(null);
   await auditAction(id,'catalog_sample_remove',input.style+(preset?':'+preset:''));
  }else if(input.action==='member_catalog_publish'){
   const work=await ownedGalleryWork(id,input.mid);
   if(preset||!work||work.style!==input.style)throw memberError('Выбери свою работу в этом стиле.','MEMBER_WORK_NOT_FOUND');
   await save({owner:id,mid:work.mid});
   await auditAction(id,'catalog_sample_publish',input.style+(preset?':'+preset:''));
  }else if(input.action==='member_catalog_upload'){
   let bytes;try{bytes=decodeCatalogCover(input.body);}catch{throw memberError('Нужен JPEG 540 × 960 до 192 КБ.','COVER_INVALID');}
   const sent=await api.sendDocument({chat_id:id,document:new InputFile(bytes,'cover.jpg',{type:'image/jpeg'}),disable_notification:true,caption:'Обложка каталога Нейромагии'});
   const message=sent?.result||sent;
   if(!coverFileId(message?.document?.file_id)||!Number.isSafeInteger(message.message_id))throw memberError('Telegram не подтвердил загрузку.','COVER_UPLOAD_UNKNOWN');
   try{
    // Re-check the published target before replacing the previous cover.
    if(!catalogTarget(input.style,preset,await publishedStyles()))throw memberError('Стиль изменился.','MEMBER_DENIED');
    await save({owner:id,kind:'upload',fileId:message.document.file_id});
    await auditAction(id,'catalog_sample_upload',input.style+(preset?':'+preset:''));
   }finally{try{await api.deleteMessage({chat_id:id,message_id:message.message_id});}catch{}}
  }else throw memberError('Неизвестное действие.','MEMBER_ACTION_INVALID');
 }finally{try{if(String(await cache.get(lock))===token)await cache.delete(lock);}catch{}}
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

import {studioSessionId,studioSources,studioChunkInfo,studioQuote,sameStudioPrice,studioSavedDraft,STUDIO_UPLOAD_CHUNK,STUDIO_UPLOAD_MAX,STUDIO_SESSION_TTL,STUDIO_CHUNK_WRITE,STUDIO_CHUNK_READ,STUDIO_CHUNK_ONE,STUDIO_CHUNK_DELETE,STUDIO_CHUNK_SLOT_DELETE,STUDIO_CHUNK_PRUNE} from './nativeAdminModel.js';
import {reserveGeneration,releaseGeneration,tryWelcome,account,ownedGalleryWork,backfillGallery,favoriteKey,generationAccessFor} from './accounts.js';
import {startBatch,batchOverview,jobKey,mark,noteStudioJob,batchDeliveryCandidate,batchRetryCandidate} from './generation.js';
import {activeJob,isBatchParent} from './resetModel.js';
import {markArchiveNotice,queueArchive} from './archive.js';
import {state,clear,removePanel,clearBatchIntake} from './state.js';
const studioKey=id=>'web:studio:'+id;
const studioLaunchKey=(id,session)=>'web:launch:'+id+':'+session;
const studioLatestLaunch=id=>'web:launch:latest:'+id;
const savedDraftKey=id=>'web:draft:v1:'+id;
const studioMutex=id=>'web:studio:mutex:'+id;
const studioError=(message,code='STUDIO_INVALID')=>memberError(message,code);
async function studioLocked(id,fn){
 const lock=studioMutex(id),token=String(Date.now())+':'+Math.random();
 if(!await cache.add(lock,token,{ttl:90}))throw studioError('Другая операция ещё выполняется.','STUDIO_BUSY');
 try{return await fn();}finally{try{if(await cache.get(lock)===token)await cache.delete(lock);}catch{}}
}
async function studioDraft(id,session){
 if(!studioSessionId(session))throw studioError('Неверный сеанс.');
 const draft=await cache.get(studioKey(id));
 if(draft?.session!==session||draft.expires<=Date.now())throw studioError('Сеанс истёк. Подготовь обработку заново.','STUDIO_EXPIRED');
 return draft;
}
async function saveStudioDraft(id,draft){await cache.set(studioKey(id),draft,{ttl:STUDIO_SESSION_TTL});}
import {stickerSettings,logoSettings,stickerPhraseBatch,logoConceptBatch,photoFormats,editorReferences,imageDimensions,photoShoot} from './photoFlow.js';
import {studioSettings} from './economy.js';
import {effectiveImageModel} from './economyModel.js';
async function memberPhotoFormats(){
 const [settings,cfg]=await Promise.all([studioSettings(),kv.get('private:config',{consistent:true})]);
 return photoFormats(effectiveImageModel(settings,cfg?.model));
}
import {STICKER_PACK_LIMIT,STICKER_PACK_BYTES,STICKER_PACK_EMOJI,stickerPackTitle,stickerPackName,stickerPackRows,stickerApiResult,stickerSetCount,stickerSetContains,stickerSetIds,stickerAddition,stickerTrackedMembers,stickerPackPublic,stickerPackErrorKind,stickerPackErrorText} from './nativeAdminModel.js';
async function studioSettingsFromInput(id,input,definitions){
 const mode=input.mode;
 if(!['ready','custom','retouch','editor','personal','sticker','logo','shoot'].includes(mode))throw studioError('Выбери инструмент.');
 const raw=input.details??[];
 if(!Array.isArray(raw)||raw.length>MAX_DETAILS||raw.some(t=>typeof t!=='string'||!t.trim()||t.length>500))throw studioError('До 7 уточнений по 500 символов.');
 let details=normalizeDetails(raw),style='custom',preset='',intensity='medium',editor=null,personal=null,sticker=null,logo=null;
 if(mode==='ready'){
  const choice=catalogChoice(input.style,input.preset,definitions);
  if(!choice||!Object.hasOwn(intensities,input.intensity))throw studioError('Стиль или образ недоступен.');
  style=choice.style;preset=choice.preset;intensity=input.intensity;
 }else if(mode==='sticker'){try{sticker=stickerSettings(input.sticker);}catch{throw studioError('Выбери стиль и обводку. Фраза — до 80 символов, произвольный стиль — до 500 символов.');}}
 else if(mode==='logo'){try{logo=logoSettings(input.logo);}catch{throw studioError('Проверь название, стиль, палитру и параметры логотипа.');}}
 else if(mode==='retouch'){details=normalizeDetails([RETOUCH_BRIEF,...details]);}
 else if(mode==='editor'){
  if(!editorTool(input.tool))throw studioError('Выбери инструмент редактора.');
  editor=input.tool;
 }else if(mode==='personal'){
  if(!validPersonalStyleId(input.personalId))throw studioError('Личный стиль недоступен.');
  const row=await db.get(PERSONAL_GET_SQL,{':uid':id,':id':input.personalId});
  if(!row)throw studioError('Личный стиль недоступен.');
  personal=personalStyleFields(row);details=normalizeDetails([personal.prompt,...details]);
 }
 if((mode==='custom'||mode==='editor')&&!details.length)throw studioError('Опиши желаемые изменения.');
 if((mode==='retouch'||mode==='personal')&&raw.length>=MAX_DETAILS)throw studioError('Слишком много дополнительных уточнений.');
 return {style,preset,intensity,details,mode:mode==='personal'?'custom':mode,refinement:false,...(editor?{editorTool:editor}:{}),...(personal?{personalStyleName:personal.name}:{}),...(sticker?{sticker}:{}),...(logo?{logo}:{})};
}
async function studioCurrentQuote(id,admin,p,s,count,definitions){
 const pricing=stylePrice(s.style,definitions),a=await account(id),wallet=await db.get(BALANCE_SQL,{':uid':id});
 if(!Number.isSafeInteger(wallet?.balance)||wallet.balance<0)throw studioError('Баланс недоступен.','MEMBER_BALANCE');
 return studioQuote(pricing.price,pricing.exclusive,count,admin,p.creditMode,a.testCredits,wallet.balance);
}
async function launchStudioSingle(id,s,quote,key){
 const mid=s.messageId,lock='busy:'+id;
 if(!await cache.add(lock,mid,{ttl:900})){await kv.delete(key);return {started:false,reason:'busy'};}
 let reserved=false,enqueueAttempted=false,started=false,unknown=false;
 try{
  const reservation=await reserveGeneration(id,mid,quote.price,quote.exclusive,quote.charged);
  if(!reservation.ok){
   if(String(await cache.get(lock))===mid)await cache.delete(lock);
   await kv.delete(key);return {started:false,reason:reservation.reason};
  }
  reserved=true;
  await cache.set('lastjob:'+id,mid,{ttl:86400});
  await cache.set(jobKey(id,mid),{stage:'Запуск обработки',updated:Date.now()},{ttl:86400});
  await noteStudioJob(id,mid,'Запуск обработки');
  if(!await activeJob({cache,kv},id,mid))throw Error('STUDIO_CANCELLED');
  enqueueAttempted=true;await tasks.enqueue('generate',{id,...s});started=true;
 }catch{
  if(!enqueueAttempted&&reserved){try{await releaseGeneration(id,mid);}catch{}}
  if(!enqueueAttempted&&String(await cache.get(lock))===mid)await cache.delete(lock);
  if(enqueueAttempted){try{await mark(id,mid,'Запуск не подтверждён','STUDIO_ENQUEUE_UNKNOWN');}catch{}}
  unknown=true;
 }
 if(started||enqueueAttempted)try{await tasks.enqueue('watchGeneration',{id,mid},{delay:300});}catch{}
 return {started,unknown,mid};
}
async function writeStudioLaunch(id,session,mid,count){
 const key=studioLaunchKey(id,session);
 await kv.set(key,{mid,status:'pending',count},{ttl:604800});
 await kv.set(studioLatestLaunch(id),session,{ttl:604800});
}
async function studioLaunchStatus(id,session){
 if(!studioSessionId(session))return {known:false,started:false,unknown:false,mid:null,terminal:false};
 const known=await kv.get(studioLaunchKey(id,session),{consistent:true});
 const job=known?await cache.get(jobKey(id,known.mid)):null;
 const unknown=known?.status==='pending'||known?.unknown===true;
 const batch=unknown&&job?.stage==='Пакет завершён'?await batchOverview(id,known.mid):null;
 const terminal=job?.stage==='Готово'||!!batch&&batch.success===batch.total||
  job?.stage==='Ошибка'&&(await account(id)).jobs.some(j=>j.mid===known.mid&&j.status==='preflight_failed');
 return {known:!!known,started:known?.status==='started',unknown,mid:known?.mid??null,terminal:!!terminal};
}
export async function memberStudio(input,ctx){
 const action=input?.action;
 // The chunk path is authenticated by Telegram and a short-lived session previously
 // authorized by requireMember. Avoid two consistent KV reads per chunk.
 if(action==='member_studio_chunk'){
  const id=verifiedMemberId(ctx);
  if(id===null)throw studioError('Открой приложение из Telegram.','MEMBER_DENIED');
  const draft=await studioDraft(id,input.session),slot=input.slot;
  if(!Number.isInteger(slot)||slot<0||slot>=draft.sources.length||draft.sources[slot].fileId)throw studioError('Файл недоступен.');
  const source=draft.sources[slot];let count;
  try{count=studioChunkInfo(source,input.offset,input.body);}catch{throw studioError('Неверный фрагмент файла.');}
  if(input.offset===0&&memberPreviewMime(decodeBase64(input.body),STUDIO_UPLOAD_MAX)!==source.mime)throw studioError('Формат файла не совпадает. Используй JPG, PNG или WEBP.');
  const params={':uid':id,':session':draft.session,':slot':slot,':offset':input.offset};
  const result=await db.run(STUDIO_CHUNK_WRITE,{...params,':body':input.body,':now':Date.now()});
  if(result.rowsAffected!==1){
   const old=await db.get(STUDIO_CHUNK_ONE,params);
   if(old?.body!==input.body)throw studioError('Фрагмент изменился. Начни загрузку заново.');
  }
  return {received:input.offset+count};
 }
 const {id,p}=await requireMember(ctx);
 // Only price-sensitive operations need a fresh entitlement. Administrative
 // member actions continue to use requireMember's owner-only flag.
 const admin=['member_studio_prepare','member_studio_start','member_studio_retry_prepare','member_studio_retry_start'].includes(action)?(await generationAccessFor(id)).unlimited:false;
 if(action==='member_studio_draft_get'){
  const stored=await kv.get(savedDraftKey(id),{consistent:true});
  const pending=await kv.get(studioLatestLaunch(id),{consistent:true});
  const launch=await studioLaunchStatus(id,pending);
  const pendingSession=launch.unknown&&!launch.terminal?pending:null;
  if(!stored)return {draft:null,pendingSession};
  const {mid,...draft}=studioSavedDraft(stored);
  const work=mid?await ownedGalleryWork(id,mid):null;
  const refs=await Promise.all(draft.references.map(async ref=>{
   const w=await ownedGalleryWork(id,ref.mid);
   return w?{...ref,title:'Референс · '+ref.mid}:null;
  }));
  return {draft:{...draft,references:refs.filter(Boolean)},pendingSession,work:work?{mid,title:work.kind==='logo'?'Логотип · '+(work.brand||''):'Работа из галереи',kind:work.kind,brand:work.brand}:null,missing:!!mid&&!work||refs.some(ref=>!ref)};
 }
 if(action==='member_studio_draft_save'||action==='member_studio_draft_delete')return studioLocked(id,async()=>{
  if(action==='member_studio_draft_delete'){
   await kv.delete(savedDraftKey(id));return {saved:true};
  }
  let draft;
  try{draft=studioSavedDraft(input.draft);}catch{throw studioError('Проверь поля черновика.','DRAFT_INVALID');}
  if(draft.mid&&!await ownedGalleryWork(id,draft.mid))throw studioError('Работа для черновика больше недоступна.','MEMBER_WORK_NOT_FOUND');
  for(const ref of draft.references){
   const w=await ownedGalleryWork(id,ref.mid);
   if(!w||w.kind&&w.kind!=='photo')throw studioError('Референс для черновика недоступен.','MEMBER_WORK_NOT_FOUND');
  }
  const {mid,...fields}=draft;
  await kv.set(savedDraftKey(id),{...fields,...(mid?{mid}:{})},{ttl:604800});
  return {saved:true};
 });
 if(action==='member_studio_launch_status'){
  if(!studioSessionId(input.session))throw studioError('Неверный сеанс.');
  return studioLaunchStatus(id,input.session);
 }
 if(action==='member_studio_retry_prepare'||action==='member_studio_retry_start')return studioLocked(id,async()=>{
  if(!studioSessionId(input.session)||!qualityMid(input.mid))throw studioError('Проверь задачу и сеанс.');
  const key=studioLaunchKey(id,input.session),retryKey='web:retry-of:'+id+':'+input.mid;
  const known=await kv.get(key,{consistent:true});
  if(known)return {started:known.status==='started',unknown:known.status==='pending',mid:known.mid,count:1};
  if(p.paused||await cache.get('busy:'+id)||await kv.get('state:'+id,{consistent:true}))throw studioError('Освободи текущую студию перед новым запуском.','STUDIO_BUSY');
  if(await kv.get(retryKey,{consistent:true}))throw studioError('Повтор этой задачи уже зарегистрирован.','STUDIO_DUPLICATE');
  const recipe=await batchRetryCandidate(id,input.mid);
  if(!recipe)throw studioError('Допустим повтор только подтверждённого сбоя.','STUDIO_RETRY_UNAVAILABLE');
  const definitions=await publishedStyles();
  if(recipe.style!=='custom'&&!catalogChoice(recipe.style,recipe.preset,definitions))throw studioError('Стиль больше недоступен.');
  const quote=await studioCurrentQuote(id,admin,p,recipe,1,definitions);
  const priceKey='web:retry-price:'+id+':'+input.session;
  if(action==='member_studio_retry_prepare'){
   await cache.set(priceKey,{mid:input.mid,quote},{ttl:STUDIO_SESSION_TTL});
   return {quote};
  }
  if(input.confirmed!==true)throw studioError('Подтверди запуск и стоимость.');
  const prior=await cache.get(priceKey);
  if(prior?.mid!==input.mid)throw studioError('Рассчитай стоимость повторно.','STUDIO_EXPIRED');
  if(!sameStudioPrice(prior.quote,quote)||!quote.affordable)return {quote,started:false};
  const mid='web_'+input.session;
  await kv.set(retryKey,mid,{ttl:604800});
  await writeStudioLaunch(id,input.session,mid,1);
  const {styleSpec,...settings}=recipe;
  const result=await launchStudioSingle(id,{...settings,messageId:mid,priceQuote:quote,...(styleSpec?{styleSpec:definitions[recipe.style]}:{})},quote,key);
  if(result.started)await kv.set(key,{mid,status:'started',count:1},{ttl:604800});
  else if(result.reason)await kv.delete(retryKey);
  return {...result,count:1};
 });
 if(action==='member_studio_cancel_chat')return studioLocked(id,async()=>{
  if(input.confirmed!==true)throw studioError('Подтверди отмену черновика.');
  if(await cache.get('busy:'+id))throw studioError('Активная обработка не отменяется этой кнопкой.','STUDIO_BUSY');
  const draft=await state(id);if(draft){await clearBatchIntake(id,draft);await removePanel(id,draft);const latest=await state(id);if(latest&&String(latest.messageId)===String(draft.messageId))await clear(id);}
  return {cancelled:true};
 });
 if(action==='member_studio_recover_png'){
  if(input.confirmed!==true||typeof input.mid!=='string'||!await batchDeliveryCandidate(id,input.mid))throw studioError('Восстановление PNG пока недоступно.');
  if(!await cache.add('batch:recover-request:'+id+':'+input.mid,'1',{ttl:30}))throw studioError('Проверка уже запрошена.');
  await tasks.enqueue('pollGeneration',{id,mid:input.mid,batchDeliveryRecovery:true});
  return {requested:true};
 }
 if(action==='member_studio_status'){
  const active=await cache.get('busy:'+id);
  const activity=await db.all('SELECT mid,stage,code,updated_at FROM studio_activity WHERE user_id=:uid AND parent IS NULL ORDER BY updated_at DESC LIMIT 12',{':uid':id});
  let last=active||await cache.get('lastjob:'+id);
  if(input.mid!==undefined){
   if(!qualityMid(input.mid)||!activity.some(row=>row.mid===input.mid))throw studioError('Задача не найдена.','STUDIO_JOB_NOT_FOUND');
   last=input.mid;
  }
  const saved=activity.find(row=>row.mid===String(last));
  const job=last!=null?safeLastJob(await cache.get(jobKey(id,String(last)))??(saved?{stage:saved.stage,code:saved.code,updated:saved.updated_at}:null)):null;
  const batch=isBatchParent(last)?await batchOverview(id,String(last)):null;
  const rows=batch?await Promise.all(batch.rows.map(async(v,i)=>({index:i+1,mid:v.mid,done:v.done,stage:v.stage,code:v.code,state:studioJobState(v),
   recoverable:(!v.done||v.stage!=='Готово'||v.code==='PNG_HISTORY_UNCONFIRMED')&&!!await batchDeliveryCandidate(id,v.mid),
   retryable:!active&&!!await batchRetryCandidate(id,v.mid)&&!await kv.get('web:retry-of:'+id+':'+v.mid,{consistent:true})}))):null;
  const single=!batch&&qualityMid(String(last))?{mid:String(last),recoverable:!!await batchDeliveryCandidate(id,String(last))}:null;
  return {active:active!=null,job:job?{...job,state:studioJobState(job)}:null,single,activity,batch:batch?{total:batch.total,finished:batch.finished,success:batch.success,kind:batch.kind||'photo',rows}:null};
 }
 if(action==='member_studio_prepare')return studioLocked(id,async()=>{
  if(p.paused)throw studioError('Студия временно приостановлена.','STUDIO_PAUSED');
  if(await cache.get('busy:'+id))throw studioError('Обработка уже выполняется.','STUDIO_BUSY');
  if(await kv.get('state:'+id,{consistent:true}))throw studioError('В чате остался незавершённый выбор. Отмени его командой /cancel.','STUDIO_CHAT_DRAFT');
  if(!studioSessionId(input.session))throw studioError('Неверный сеанс.');
  if(await kv.get(studioLaunchKey(id,input.session),{consistent:true}))throw studioError('Этот сеанс уже использован.','STUDIO_DUPLICATE');
  const previous=await cache.get(studioKey(id));
  if(previous?.session===input.session&&previous.expires>Date.now())return {session:previous.session,quote:previous.quote};
  let sources;try{sources=['logo','sticker'].includes(input.mode)&&Array.isArray(input.sources)&&input.sources.length===0?[{kind:'text'}]:studioSources(input.sources);if(input.mode==='logo'&&sources.length!==1)throw Error('LOGO_SOURCE');}catch{throw studioError(input.mode==='logo'?'Для логотипа нужен максимум один референс.':'Выбери 1–5 фото до 10 МБ каждое и до 20 МБ суммарно.');}
  const definitions=await publishedStyles();
  if(input.stickerPhrases!==undefined){
   if(input.mode!=='sticker'||!Array.isArray(input.sources)||input.sources.length!==0)throw studioError('Пакет фраз создаётся без фотографий.');
   try{const rows=stickerPhraseBatch(input.sticker,input.stickerPhrases);sources=rows.map(v=>({kind:'text',phrase:v.phrase}));input={...input,sticker:rows[0]};}catch{throw studioError('Введи 2–5 разных непустых фраз, до 80 символов каждая.');}
  }
  if(input.stickerPhotoPhrases!==undefined){
   if(input.mode!=='sticker'||input.stickerPhrases!==undefined||input.sticker?.composition==='text'||sources.length<2||!sources.every(v=>v.kind==='upload')||!Array.isArray(input.stickerPhotoPhrases)||input.stickerPhotoPhrases.length!==sources.length)throw studioError('Нужно 2–5 фотографий с отдельными фразами.');
   try{const rows=stickerPhraseBatch(input.sticker,input.stickerPhotoPhrases);sources=sources.map((v,i)=>({...v,phrase:rows[i].phrase}));input={...input,sticker:rows[0]};}catch{throw studioError('Для каждого фото введи отдельную непустую фразу до 80 символов.');}
  }
  if(input.logoCount!==undefined){
   if(input.mode!=='logo'||!Number.isInteger(input.logoCount)||input.logoCount<1||input.logoCount>5)throw studioError('Выбери от 1 до 5 концепций.');
   if(input.logoCount>1){
    if(!Array.isArray(input.sources)||input.sources.length!==0)throw studioError('Несколько концепций доступны без референса.');
    try{sources=logoConceptBatch(input.logo,input.logoCount).map(v=>({kind:'text',concept:v.concept}));}catch{throw studioError('Проверь параметры логотипа.');}
   }
  }
  const settings=await studioSettingsFromInput(id,input,definitions);
  if(settings.mode==='shoot'){
   const name=typeof input.projectName==='string'?input.projectName.trim():'';
   if(sources.length!==1||!name||name.length>80||/[\u0000-\u001f]/.test(name))throw studioError('Выбери одно исходное фото и назови проект.','STUDIO_SHOOT');
   try{settings.shoot=photoShoot(settings.details[0],input.shots);}catch{throw studioError('Добавь общий бриф и от 2 до 5 разных кадров.','STUDIO_SHOOT');}
   settings.projectName=name;
  }
  if(input.mask!==undefined)throw studioError('Обработка с маской недоступна на текущем подключении.','STUDIO_MASK_DISABLED');
  if(!['logo','sticker'].includes(settings.mode)){
   const ratio=input.ratio??'9:16';
   if(!(await memberPhotoFormats()).includes(ratio))throw studioError('Этот формат недоступен для текущей модели.','STUDIO_RATIO');
   settings.ratio=ratio;
  }
  if(input.references!==undefined){
   if(settings.mode!=='editor'||sources.length!==1)throw studioError('Референсы доступны для редактирования одного фото.','STUDIO_REFERENCES');
   let refs;
   try{refs=editorReferences(input.references);}catch{throw studioError('Выбери до четырёх работ с разными ролями.','STUDIO_REFERENCES');}
   if(refs.some(ref=>ref.mid===sources[0].mid))throw studioError('Выбери отдельную работу для референса.','STUDIO_REFERENCES');
   await Promise.all(refs.map(async ref=>{
    const w=await ownedGalleryWork(id,ref.mid);
    if(!w||w.kind&&w.kind!=='photo')throw studioError('Референс недоступен. Выбери своё фото.','STUDIO_REFERENCES');
   }));
   settings.references=refs;
  }
  if(settings.mode==='logo'&&settings.logo.editScope&&(sources.length!==1||sources[0].kind==='text'||!settings.details.length))throw studioError('Для редактирования нужен один исходный логотип и описание правки.');
  if(settings.mode==='sticker'){
   if(settings.sticker.composition==='text'&&sources[0].kind!=='text')throw studioError('Для текстового стикера убери выбранные фотографии.');
   if(sources[0].kind==='text'&&!settings.sticker.phrase&&!settings.sticker.customStylePrompt&&!settings.details.length)throw studioError('Опиши стикер или введи фразу.');
  }
  if(sources.some(v=>v.kind==='history')){
   const work=await ownedGalleryWork(id,sources[0].mid);
   if(!work||work.kind==='sticker_animation')throw studioError('Работа не найдена или не является стикером.');
   if(settings.mode==='logo'&&settings.logo.editScope){if(work.kind!=='logo')throw studioError('Выбери логотип из галереи.');settings.logo={...settings.logo,name:settings.logo.newName||work.brand||''};}
   sources=[{kind:'history',mid:work.mid,fileId:work.fileId,mime:'image/png'}];
  }
  if(!admin&&p.creditMode)await tryWelcome(id);
  const count=settings.shoot?.plan.length??sources.length;
  const quote=await studioCurrentQuote(id,admin,p,settings,count,definitions);
  if(previous?.session)await db.run(STUDIO_CHUNK_DELETE,{':uid':id,':session':previous.session});
  await db.run(STUDIO_CHUNK_PRUNE,{':before':Date.now()-STUDIO_SESSION_TTL*1000});
  // Cleanup is scheduled before any bytes can be accepted; never send a provider request here.
  await tasks.enqueue('watchGeneration',{studioCleanup:true,id,session:input.session},{delay:STUDIO_SESSION_TTL+60});
  await saveStudioDraft(id,{session:input.session,expires:Date.now()+STUDIO_SESSION_TTL*1000,sources,settings,quote});
  return {session:input.session,quote};
 });
 if(action==='member_studio_discard')return studioLocked(id,async()=>{
  const draft=await studioDraft(id,input.session);
  await db.run(STUDIO_CHUNK_DELETE,{':uid':id,':session':draft.session});
  await cache.delete(studioKey(id));return {discarded:true};
 });
 if(action==='member_studio_seal')return studioLocked(id,async()=>{
  const draft=await studioDraft(id,input.session),slot=input.slot,source=draft.sources[slot];
  if(!Number.isInteger(slot)||slot<0||!source||source.kind!=='upload')throw studioError('Файл недоступен.');
  if(source.fileId)return {ready:true};
  if(await cache.get('busy:'+id))throw studioError('Обработка уже выполняется.','STUDIO_BUSY');
  const bytes=new Uint8Array(source.bytes),params={':uid':id,':session':draft.session,':slot':slot};
  let offset=0;
  while(offset<bytes.length){
   const rows=await db.all(STUDIO_CHUNK_READ,{...params,':offset':offset});
   if(!rows.length)throw studioError('Загружены не все части файла.','STUDIO_INCOMPLETE');
   for(const row of rows){
    if(row.offset!==offset)throw studioError('Загружены не все части файла.','STUDIO_INCOMPLETE');
    studioChunkInfo(source,offset,row.body);const part=decodeBase64(row.body);bytes.set(part,offset);offset+=part.length;
   }
  }
  if(memberPreviewMime(bytes,STUDIO_UPLOAD_MAX)!==source.mime||!imageDimensions(bytes,source.mime))throw studioError('Файл повреждён, превышает 40 Мп или имеет неподдерживаемый формат.');
  const claim='web:seal:'+id+':'+draft.session+':'+slot;
  if(!await cache.add(claim,'1',{ttl:STUDIO_SESSION_TTL}))throw studioError('Загрузка уже начата или её результат неизвестен. Не повторяй отправку.','STUDIO_UPLOAD_UNKNOWN');
  // Telegram file IDs are minted by our bot, never accepted from the client.
  // A temporary private chat document makes the existing worker/archive path reusable.
  const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[source.mime];
  const sent=await api.sendDocument({chat_id:id,document:new InputFile(bytes,'source.'+ext,{type:source.mime}),disable_notification:true,caption:'Исходник из Mini App · обработка ещё не запущена.'});
  const message=sent?.result||sent;
  if(!message?.document?.file_id||!Number.isSafeInteger(message.message_id))throw studioError('Telegram не подтвердил загрузку.','STUDIO_UPLOAD_UNKNOWN');
  source.fileId=message.document.file_id;source.mid=String(message.message_id);
  await saveStudioDraft(id,draft);
  // Batch workers consume the verified original chunks directly; keep them until worker read/TTL cleanup.
  if(draft.sources.length===1)try{await db.run(STUDIO_CHUNK_SLOT_DELETE,params);}catch{}
  try{await api.deleteMessage({chat_id:id,message_id:message.message_id});}catch{}
  return {ready:true};
 });
 if(action==='member_studio_start')return studioLocked(id,async()=>{
  if(input.confirmed!==true)throw studioError('Подтверди запуск и стоимость.');
  const key=studioLaunchKey(id,input.session);
  if(!studioSessionId(input.session))throw studioError('Неверный сеанс.');
  const known=await kv.get(key,{consistent:true});
  if(known)return {started:known.status==='started',unknown:known.status!=='started'||known.unknown===true,mid:known.mid,count:known.count??1};
  const draft=await studioDraft(id,input.session);
  if(draft.settings.mode==='sticker_animation')throw studioError('Анимация больше недоступна.','ANIMATION_DISABLED');
  if(p.paused)throw studioError('Студия временно приостановлена.','STUDIO_PAUSED');
  if(await cache.get('busy:'+id))throw studioError('Обработка уже выполняется.','STUDIO_BUSY');
  if(await kv.get('state:'+id,{consistent:true}))throw studioError('Отмени незавершённый выбор в чате.','STUDIO_CHAT_DRAFT');
  if(draft.settings.mode==='logo'&&draft.settings.logo.editScope&&(draft.sources.length!==1||draft.sources[0].kind==='text'||!draft.settings.details.length))throw studioError('Редактирование требует исходник и описание правки.');
  const logoBatch=draft.settings.mode==='logo'&&draft.sources.length>1;
  if(logoBatch){try{const concepts=logoConceptBatch(draft.settings.logo,draft.sources.length);if(!draft.sources.every((v,i)=>v.kind==='text'&&v.concept===concepts[i].concept))throw Error('LOGO_BATCH_INVALID');}catch{throw studioError('Пакет концепций повреждён. Подготовь заново.');}}
  const phraseBatch=draft.settings.mode==='sticker'&&draft.sources.length>1&&draft.sources.every(v=>v.kind==='text');
  const paired=draft.settings.mode==='sticker'&&draft.sources.some(v=>v.kind==='upload'&&v.phrase!==undefined);
  if(paired&&(!draft.sources.every(v=>v.kind==='upload')||draft.settings.sticker.composition==='text'))throw studioError('Пакет фото повреждён. Подготовь заново.');
  if(phraseBatch||paired){try{stickerPhraseBatch(draft.settings.sticker,draft.sources.map(v=>v.phrase));}catch{throw studioError('Пакет фраз повреждён. Подготовь заново.');}}
  if(draft.sources.some(v=>!v.fileId&&!(v.kind==='text'&&['logo','sticker'].includes(draft.settings.mode)&&(draft.sources.length===1||phraseBatch||logoBatch))))throw studioError('Загрузка не завершена.');
  if(draft.sources[0].kind==='history'){
   const work=await ownedGalleryWork(id,draft.sources[0].mid);
   if(!work||work.fileId!==draft.sources[0].fileId||work.kind==='sticker_animation')throw studioError('Работа больше недоступна.');
  }
  const definitions=await publishedStyles(),settings=draft.settings;
  if(settings.ratio&&!(await memberPhotoFormats()).includes(settings.ratio))throw studioError('Формат изменился. Подготовь заявку заново.','STUDIO_RATIO');
  let references=[];
  if(settings.references)references=await Promise.all(settings.references.map(async ref=>{
   const w=await ownedGalleryWork(id,ref.mid);
   if(!w||w.kind&&w.kind!=='photo')throw studioError('Референс больше недоступен.','STUDIO_REFERENCES');
   return {role:ref.role,fileId:w.fileId};
  }));
  if(settings.style!=='custom'&&!catalogChoice(settings.style,settings.preset,definitions))throw studioError('Стиль скрыт. Выбери другой.');
  const count=settings.shoot?.plan.length??draft.sources.length;
  const quote=await studioCurrentQuote(id,admin,p,settings,count,definitions);
  if(!sameStudioPrice(draft.quote,quote)||!quote.affordable){draft.quote=quote;await saveStudioDraft(id,draft);return {started:false,reason:!quote.affordable?'no_credits':'price_changed',quote};}
  const multi=count>1,mid=(multi?'batch_':'web_')+draft.session;
  const s={...settings,...(references.length?{references}:{}),...(draft.sources[0].kind==='history'?{sourceMid:draft.sources[0].mid}:{}),...(draft.sources[0].kind==='history'&&settings.mode==='custom'&&!settings.personalStyleName?{refinement:true}:{}),messageId:mid,...(draft.sources[0].kind==='text'?{textOnly:true}:{fileId:draft.sources[0].fileId,mime:draft.sources[0].mime}),priceQuote:quote,...(settings.style!=='custom'?{styleSpec:{...definitions[settings.style],description:definitions[settings.style].description||''}}:{})};
  if(settings.shoot){
   s.projectId='shoot_'+draft.session;
   await db.run(`INSERT INTO gallery_projects(id,user_id,name,cover_mid) SELECT :id,:uid,:name,NULL
    WHERE (SELECT count(*) FROM gallery_projects WHERE user_id=:uid)<100 ON CONFLICT(id) DO NOTHING`,
   {':id':galleryKey(id,s.projectId),':uid':id,':name':settings.projectName});
   if(!await db.get('SELECT id FROM gallery_projects WHERE id=:id AND user_id=:uid',{':id':galleryKey(id,s.projectId),':uid':id}))throw studioError('Лимит проектов достигнут.','GALLERY_PROJECT');
  }else if(phraseBatch)s.stickerPhrases=draft.sources.map(v=>v.phrase);
  else if(logoBatch)s.logoCount=draft.sources.length;
  else if(multi){s.batchItems=draft.sources.map(v=>({mid:v.mid,fileId:v.fileId,mime:v.mime}));s.studioUploads=draft.sources.map((v,slot)=>({session:draft.session,slot,bytes:v.bytes}));if(paired)s.stickerPhotoPhrases=draft.sources.map(v=>v.phrase);}
  await markArchiveNotice(id);
  // Durable idempotency marker is persisted before account reservation/enqueue.
  await writeStudioLaunch(id,draft.session,mid,count);
  let started=false,unknown=false;
  if(multi){
   const result=await startBatch(id,s,null);
   if(!result.ok){if(['no_credits','price_changed','busy','invalid_batch'].includes(result.reason)){await kv.delete(key);return {started:false,reason:result.reason};}return {started:false,unknown:true,mid};}
   started=true;unknown=!!result.unknown||result.count!==count;
  }else{
   const result=await launchStudioSingle(id,s,quote,key);
   if(result.reason)return result;
   ({started,unknown}=result);
   if(started&&draft.sources[0].kind==='upload')try{await queueArchive(id,mid,'original',s.mime,s.fileId);}catch{}
  }
  if(started)await kv.set(key,{mid,status:'started',count,unknown},{ttl:604800});
  if(started||unknown){try{if(!multi)await db.run(STUDIO_CHUNK_DELETE,{':uid':id,':session':draft.session});await cache.delete(studioKey(id));}catch{}}
  return {started,unknown,mid,count};
 });
 throw studioError('Неизвестное действие.');
}

import {nativeStarsShop,nativeStarsInvoice,nativeStarsOrderStatus} from './payments.js';
import {nativeRubShop,nativeRubInvoice,nativeRubOrderStatus} from './rubTelegram.js';
export async function memberPayment(input,ctx){
 const {id}=await requireMember(ctx);
 if(input.action==='member_payment_rub_shop')return nativeRubShop(id);
 if(input.action==='member_payment_rub_status'){const order=await nativeRubOrderStatus(id,input.order);if(!order)throw memberError('Заказ не найден.','PAY_ORDER');return {order};}
 if(input.action==='member_payment_rub_invoice'){
  try{return await nativeRubInvoice(id,input);}catch(e){const code=['PAY_CONFIRM','PAY_PRICE','PAY_DISABLED','PAY_BUSY','PAY_ORDER','PAY_LINK'].includes(e?.message)?e.message:'PAY_UNKNOWN';throw memberError(code==='PAY_PRICE'?'Тариф изменился. Обнови цены.':code==='PAY_DISABLED'?'Оплата ЮKassa сейчас недоступна.':'Счёт не подтверждён. Не повторяй оплату, если уже было списание.',code);}
 }
 if(input.action==='member_payment_shop')return nativeStarsShop(id);
 if(input.action==='member_payment_status'){const order=await nativeStarsOrderStatus(id,input.order);if(!order)throw memberError('Заказ не найден.','PAY_ORDER');return {order};}
 if(input.action==='member_payment_invoice'){
  try{return await nativeStarsInvoice(id,input);}catch(e){const code=['PAY_CONFIRM','PAY_PRICE','PAY_DISABLED','PAY_BUSY','PAY_ORDER','PAY_LINK'].includes(e?.message)?e.message:'PAY_UNKNOWN';throw memberError(code==='PAY_PRICE'?'Тариф изменился. Обнови цены.':code==='PAY_DISABLED'?'Покупки Stars сейчас недоступны.':'Счёт не подтверждён. Не повторяй оплату, если уже было списание.',code);}
 }
 throw memberError('Неизвестное действие.','MEMBER_ACTION_INVALID');
}


// Each pack mutation belongs to the verified Telegram user. A prepared PNG is
// supplied by their Mini App, revalidated on the server and never billed as AI.
const packKey=id=>'member:packs:v1:'+id;
const packDraftKey=id=>'member:pack:draft:'+id;
const packOpKey=(id,session)=>'member:pack:op:'+id+':'+session;
const packError=(message,code='PACK_INVALID')=>memberError(message,code);
const packViewKey=(id,session)=>'member:pack:view:'+id+':'+session;
async function packLocked(id,fn){
 const key='member:pack:lock:'+id,token=String(Date.now())+':'+Math.random();
 if(!await cache.add(key,token,{ttl:120}))throw packError('Операция с набором уже выполняется.','PACK_BUSY');
 try{return await fn();}finally{try{if(await cache.get(key)===token)await cache.delete(key);}catch{}}
}
async function packDraft(id,session){
 if(!studioSessionId(session))throw packError('Неверный сеанс.');
 const draft=await cache.get(packDraftKey(id));
 if(draft?.session!==session||draft.expires<=Date.now())throw packError('Сеанс истёк. Подготовь стикер заново.','PACK_EXPIRED');
 return draft;
}
export async function memberStickerPack(input,ctx){
 const {id}=await requireMember(ctx),action=input.action;
 if(action==='member_pack_list'){
  const own=stickerPackRows(await kv.get(packKey(id),{consistent:true})),packs=[];
  // Bounded concurrent reads. A failed read is unknown, never an old number.
  for(let i=0;i<own.length;i+=3) packs.push(...await Promise.all(own.slice(i,i+3).map(async p=>{
   try{const set=await api.getStickerSet({name:p.name});if(p.status==='pending'&&stickerApiResult(set)?.title!==p.title)throw Error('PACK_UNCONFIRMED');return {...stickerPackPublic(p,set),status:p.status};}
   catch(e){const kind=stickerPackErrorKind(e);return {...stickerPackPublic(p,null),readCode:kind};}
  })));
  return {packs};
 }
 if(action==='member_pack_contents'||action==='member_pack_preview'){
  const own=stickerPackRows(await kv.get(packKey(id),{consistent:true})).find(p=>p.name===input.name&&p.status==='ready');
  if(!own||!studioSessionId(input.session))throw packError('Набор недоступен.');
  const key=packViewKey(id,input.session);
  if(action==='member_pack_contents'){
   const page=input.page??0;if(!Number.isInteger(page)||page<0||page>=10)throw packError('Неверная страница.');
   const set=stickerApiResult(await api.getStickerSet({name:own.name})),count=stickerSetCount(set,own.name);
   const start=page*12;if(start>=count&&page!==0)throw packError('Страница больше недоступна.');
   const items=set.stickers.slice(start,start+12).map((v,index)=>({index:start+index,fileId:typeof v.file_id==='string'&&v.file_id.length<=1024?v.file_id:'',thumbId:typeof v.thumbnail?.file_id==='string'&&v.thumbnail.file_id.length<=1024?v.thumbnail.file_id:'',emoji:typeof v.emoji==='string'?v.emoji.slice(0,32):'',static:!v.is_animated&&!v.is_video}));
   await cache.set(key,{name:own.name,items},{ttl:300});
   return {count,page,items:items.map(v=>({index:v.index,emoji:v.emoji,static:v.static,preview:!!v.thumbId}))};
  }
  const view=await cache.get(key),item=view?.name===own.name&&Array.isArray(view.items)?view.items.find(v=>v.index===input.index):null;
  if(!item||!(item.static?item.fileId:item.thumbId))throw packError('Предпросмотр недоступен. Обнови набор.');
  return readOwnedPreview(id,{fileId:item.static?item.fileId:item.thumbId},'pack-original',id,input.offset??0);
 }
 return packLocked(id,async()=>{
  let packs=stickerPackRows(await kv.get(packKey(id),{consistent:true}));
  if(action==='member_pack_delete'){
   const p=packs.find(v=>v.name===input.name);
   if(!p||input.confirmed!==true)throw packError('Подтверди удаление своего набора.');
   // Confirm absence through getStickerSet after a failed or uncertain delete.
   // Telegram may already have removed the set while our local registry still has it.
   let alreadyAbsent=false;
   try{const deleted=stickerApiResult(await api.deleteStickerSet({name:p.name}));if(deleted!==true)throw Error('PACK_DELETE_UNKNOWN');}
   catch(e){
    const reason=stickerPackErrorKind(e);
    try{const set=await api.getStickerSet({name:p.name});stickerSetCount(set,p.name);}
    catch(check){if(stickerPackErrorKind(check)==='PACK_NOT_FOUND')alreadyAbsent=true;}
    if(!alreadyAbsent)throw packError(stickerPackErrorText(reason==='PACK_NOT_FOUND'?'PACK_UNKNOWN':reason),reason==='PACK_NOT_FOUND'?'PACK_DELETE_UNKNOWN':reason);
   }
   packs=packs.filter(v=>v.name!==p.name);await kv.set(packKey(id),packs);
   return {deleted:true,alreadyAbsent,packs:packs.map(v=>stickerPackPublic(v,null))};
  }
  if(action==='member_pack_check'){
   const p=packs.find(v=>v.name===input.name);if(!p)throw packError('Набор не найден.');
   try{const x=stickerApiResult(await api.getStickerSet({name:p.name}));const count=stickerSetCount(x,p.name);if(x.title!==p.title&&p.status==='pending')throw Error('PACK_UNCONFIRMED');
    packs=packs.map(v=>v.name===p.name?{...v,title:typeof x.title==='string'?x.title.slice(0,64):v.title,status:'ready',count}:v);
    await kv.set(packKey(id),packs);return {packs:packs.map(v=>v.name===p.name?stickerPackPublic(v,x):stickerPackPublic(v,null)),count};
   }catch(e){const kind=stickerPackErrorKind(e);throw packError(stickerPackErrorText(kind),kind);}
  }
  if(action==='member_pack_prepare'){
   if(!studioSessionId(input.session)||!Number.isSafeInteger(input.bytes)||input.bytes<45||input.bytes>STICKER_PACK_BYTES||!STICKER_PACK_EMOJI.includes(input.emoji))throw packError('Неверный формат или эмодзи.');
   const work=await ownedGalleryWork(id,input.mid);
   if(work?.kind!=='sticker')throw packError('Выбери статичный стикер из своей галереи.');
   let title='',name='';
   if(input.name){const p=packs.find(v=>v.name===input.name&&v.status==='ready');if(!p)throw packError('Набор не найден.');name=p.name;title=p.title;}
   else{if(packs.length>=STICKER_PACK_LIMIT)throw packError('Доступно до 10 наборов в студии.');try{title=stickerPackTitle(input.title);}catch{throw packError('Название — от 1 до 64 символов.');}}
   if(await kv.get(packOpKey(id,input.session),{consistent:true}))throw packError('Этот сеанс уже использован.','PACK_UNKNOWN');
   const old=await cache.get(packDraftKey(id));if(old?.session)await db.run(STUDIO_CHUNK_DELETE,{':uid':id,':session':'pack_'+old.session});
   await db.run(STUDIO_CHUNK_PRUNE,{':before':Date.now()-STUDIO_SESSION_TTL*1000});
   await cache.set(packDraftKey(id),{session:input.session,mid:work.mid,kind:'upload',mime:'image/png',bytes:input.bytes,emoji:input.emoji,title,name,expires:Date.now()+STUDIO_SESSION_TTL*1000},{ttl:STUDIO_SESSION_TTL});
   return {ready:true};
  }
  if(!studioSessionId(input.session))throw packError('Неверный сеанс.');
  if(action==='member_pack_commit'){
   const known=await kv.get(packOpKey(id,input.session),{consistent:true});if(known)return known;
  }
  const draft=await packDraft(id,input.session),params={':uid':id,':session':'pack_'+draft.session,':slot':0};
  if(action==='member_pack_chunk'){
   let n;try{n=studioChunkInfo(draft,input.offset,input.body);}catch{throw packError('Повреждён фрагмент PNG.');}
   const p={...params,':offset':input.offset};const x=await db.run(STUDIO_CHUNK_WRITE,{...p,':body':input.body,':now':Date.now()});
   if(x.rowsAffected!==1){const old=await db.get(STUDIO_CHUNK_ONE,p);if(old?.body!==input.body)throw packError('Фрагмент изменился.');}
   return {received:input.offset+n};
  }
  if(action!=='member_pack_commit'||input.confirmed!==true)throw packError('Подтверди публикацию.');
  const work=await ownedGalleryWork(id,draft.mid);
  if(work?.kind!=='sticker'||draft.mime!=='image/png')throw packError('Работа больше недоступна или не является статичным стикером.');
  const bytes=new Uint8Array(draft.bytes);let offset=0;
  while(offset<bytes.length){
   const rows=await db.all(STUDIO_CHUNK_READ,{...params,':offset':offset});if(!rows.length)throw packError('PNG загружен не полностью.');
   for(const row of rows){if(row.offset!==offset)throw packError('PNG загружен не полностью.');studioChunkInfo(draft,offset,row.body);const part=decodeBase64(row.body);bytes.set(part,offset);offset+=part.length;}
  }
  if(bytes.length<45||memberPreviewMime(bytes,STICKER_PACK_BYTES)!=='image/png'||String.fromCharCode(...bytes.subarray(12,16))!=='IHDR'||new DataView(bytes.buffer).getUint32(8)!==13||new DataView(bytes.buffer).getUint32(16)!==512||new DataView(bytes.buffer).getUint32(20)!==512)throw packError('Нужен PNG 512 × 512.','PACK_PNG_INVALID');
  let name=draft.name;
  if(name){if(!packs.some(p=>p.name===name&&p.status==='ready'))throw packError('Набор недоступен.');}
  else{
   if(packs.length>=STICKER_PACK_LIMIT)throw packError('Лимит наборов.');
   const me=stickerApiResult(await api.getMe());name=stickerPackName(draft.session,me?.username);
   if(packs.some(p=>p.name===name))throw packError('Этот набор уже зарегистрирован.');
  }
  const uploaded=stickerApiResult(await api.uploadStickerFile({user_id:id,sticker:new InputFile(bytes,'sticker.png',{type:'image/png'}),sticker_format:'static'}));
  if(typeof uploaded?.file_id!=='string'||!uploaded.file_id)throw packError('Telegram не подтвердил загрузку PNG.');
  const sticker={sticker:uploaded.file_id,format:'static',emoji_list:[draft.emoji]};
  let before=0,prior={name,stickers:[]};
  const remember=(pack,identity,count)=>({...pack,status:'ready',count,members:[...stickerTrackedMembers(pack).filter(v=>v.mid!==draft.mid),{mid:draft.mid,id:identity}].slice(-120)});
  if(draft.name){
   prior=await api.getStickerSet({name});before=stickerSetCount(prior,name);
   const p=packs.find(v=>v.name===name),tracked=stickerTrackedMembers(p).find(v=>v.mid===draft.mid),ids=stickerSetIds(prior);
   const duplicate=tracked&&ids.includes(tracked.id)?{id:tracked.id}:stickerAddition(prior,prior,uploaded);
   if(duplicate){
    packs=packs.map(v=>v.name===name?remember(v,duplicate.id,before):v);await kv.set(packKey(id),packs);
    const result={ok:true,duplicate:true,name,title:draft.title,count:before};await kv.set(packOpKey(id,draft.session),result,{ttl:86400});try{await db.run(STUDIO_CHUNK_DELETE,{':uid':id,':session':params[':session']});await cache.delete(packDraftKey(id));}catch{}return result;
   }
   if(before>=120)throw packError('В наборе уже 120 стикеров.');
  }
  // Persist the uncertain state BEFORE issuing the one external mutation.
  const pending={unknown:true,name,title:draft.title,before};
  await kv.set(packOpKey(id,draft.session),pending,{ttl:86400});
  if(!draft.name){packs=[{name,title:draft.title,status:'pending'},...packs];await kv.set(packKey(id),packs);}
  try{
   const ok=draft.name?await api.addStickerToSet({user_id:id,name,sticker}):await api.createNewStickerSet({user_id:id,name,title:draft.title,stickers:[sticker],sticker_type:'regular'});
   if(stickerApiResult(ok)!==true)throw Error('PACK_UNKNOWN');
   let after=await api.getStickerSet({name}),count=stickerSetCount(after,name),addition=stickerAddition(prior,after,uploaded);
   // One additional read is safe; never repeat the mutation on an unclear response.
   if(!addition){after=await api.getStickerSet({name});count=stickerSetCount(after,name);addition=stickerAddition(prior,after,uploaded);}
   if(!addition)throw Error('PACK_NO_CHANGE');
   packs=packs.map(p=>p.name===name?remember(p,addition.id,count):p);await kv.set(packKey(id),packs);
   const result={ok:true,name,title:draft.title,count,duplicate:addition.duplicate};await kv.set(packOpKey(id,draft.session),result,{ttl:86400});
   return result;
  }catch(e){const code=e?.message==='PACK_NO_CHANGE'?'PACK_NO_CHANGE':'PACK_UNKNOWN';const result={...pending,code};try{await kv.set(packOpKey(id,draft.session),result,{ttl:86400});}catch{}return result;}
  finally{try{await db.run(STUDIO_CHUNK_DELETE,{':uid':id,':session':params[':session']});await cache.delete(packDraftKey(id));}catch{}}
 });
}
