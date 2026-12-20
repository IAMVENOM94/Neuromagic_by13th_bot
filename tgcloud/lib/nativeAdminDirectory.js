import {db,kv,cache,EndpointError} from 'sdk';
import {requireStaff} from './nativeAdminData.js';
import {generationAccessFor} from './accounts.js';
import {authorizedAdmin,adminPage,ADMIN_PAGE_SIZE} from './nativeAdminModel.js';
import {configuredUsers} from './adminUsersModel.js';
import {normalizeAccount} from './accountModel.js';
import {policy} from './economyModel.js';
import {snapshotUser} from './adminSnapshotModel.js';
import {giftHistory} from './adminGiftModel.js';
import {PURCHASE_HISTORY_SQL} from './walletSql.js';
import {directorySearch,indexParams,INDEX_BACKFILL_SQL,USER_WALLET_SQL,USER_ERROR_SQL,safePurchases,safeLastJob} from './adminDirectoryModel.js';
import {ERROR_TTL_MS} from './adminOpsModel.js';
const safe=async fn=>{try{return await fn();}catch{return undefined;}};
async function requireAdmin(ctx){
 const cfg=await kv.get('private:config',{consistent:true});
 await requireStaff(ctx,'members');
 const p=policy(await kv.get('economy:policy:v1',{consistent:true}));
 return {cfg,configured:configuredUsers(cfg,p)};
}
async function userSnapshot(row,cfg){
 const [raw,identity,lock]=await Promise.all([safe(async()=>await kv.get('account:v1:'+row.user_id,{consistent:true})??null),safe(()=>kv.get('user:identity:v1:'+row.user_id,{consistent:true})),safe(async()=>({active:(await cache.get('busy:'+row.user_id))!=null}))]);
 return snapshotUser(row,raw,identity??(typeof row.indexed_username==='string'?{username:row.indexed_username}:null),(await generationAccessFor(row.user_id,cfg)).unlimited,lock?.active??null);
}
export async function backfillAdminIdentity(configured,limit=100){
 const q=directorySearch(configured,''),rows=await db.all(q.backfill,{':limit':limit});
 let copied=0;
 for(const row of rows){
  // Do not infer a username or contact unknown Telegram accounts.
  const p=await safe(()=>kv.get('user:identity:v1:'+row.user_id,{consistent:true}));
  const params=indexParams(row.user_id,p);
  if(!params)continue;
  const r=await db.run(INDEX_BACKFILL_SQL,{':uid':params[':uid'],':name':params[':name']});
  copied+=r.rowsAffected===1?1:0;
 }
 return {copied,...await db.get(q.coverage)};
}
export async function readDirectory(input,ctx){
 const {cfg,configured}=await requireAdmin(ctx);
 let q;try{q=directorySearch(configured,input?.query);}catch{throw new EndpointError('Введи Telegram ID или username.',{code:'SEARCH_INVALID'});}
 const [total,coverage]=await Promise.all([db.get(q.count,q.params),db.get(q.coverage)]);
 const {page,pages,offset}=adminPage(input?.page,total.n);
 const rows=await db.all(q.page,{...q.params,':limit':ADMIN_PAGE_SIZE,':offset':offset});
 return {query:q.query,mode:q.mode,count:total.n,coverage,page,pages,users:await Promise.all(rows.map(row=>userSnapshot(row,cfg)))};
}
export async function readUserCard(input,ctx){
 const {cfg,configured}=await requireAdmin(ctx),uid=input?.target;
 if(!Number.isSafeInteger(uid)||uid<=0)throw new EndpointError('Некорректный ID.',{code:'USER_INVALID'});
 const q=directorySearch(configured,''),row=await db.get(q.one,{':uid':uid});
 if(!row)throw new EndpointError('Пользователь не найден.',{code:'USER_NOT_FOUND'});
 const [user,raw,purchases,wallet,errors,lock,last,news]=await Promise.all([
  userSnapshot(row,cfg),safe(()=>kv.get('account:v1:'+uid,{consistent:true})),
  db.all(PURCHASE_HISTORY_SQL,{':uid':uid}),db.all(USER_WALLET_SQL,{':uid':uid}),
  db.all(USER_ERROR_SQL,{':uid':uid,':since':Date.now()-ERROR_TTL_MS}),
  safe(()=>cache.get('busy:'+uid)),safe(()=>cache.get('lastjob:'+uid)),
  db.get('SELECT enabled FROM broadcast_subscribers WHERE user_id=:uid',{':uid':uid})
 ]);
 const mid=lock||last,job=mid?await safe(()=>cache.get('job:'+uid+':'+mid)):null;
 return {user,started:raw===undefined?null:normalizeAccount(raw).started,gifts:raw===undefined?null:giftHistory(raw),purchases:safePurchases(purchases),wallet,errors,lastJob:safeLastJob(job),news:news?.enabled===1};
}
