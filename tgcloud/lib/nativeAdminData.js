import {db,kv,cache,EndpointError} from 'sdk';
import {adminIds} from './accountModel.js';
import {policy} from './economyModel.js';
import {configuredUsers,userDirectoryQueries} from './adminUsersModel.js';
import {snapshotUser,ADMIN_STARS_SQL,ADMIN_RUB_SQL} from './adminSnapshotModel.js';
import {pauseView} from './adminOpsModel.js';
import {authorizedAdmin,adminPage,ADMIN_PAGE_SIZE,staffRole,roleAllows,ROLE_RIGHTS,STAFF_LATEST_SQL,ACTION_AUDIT_SQL} from './nativeAdminModel.js';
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
