import {db,kv,EndpointError} from 'sdk';
import {authorizedAdmin} from './nativeAdminModel.js';
import {auditAction} from './nativeAdminData.js';
import {adminIds} from './accountModel.js';
import {policy} from './economyModel.js';
import {configuredUsers,userDirectoryQueries} from './adminUsersModel.js';
import {hasStudioAccess} from './launchModel.js';
import {account,grantWebGiftStored} from './accounts.js';
import {parseWebGift,giftHistory} from './adminGiftModel.js';
const denied=(message,code)=>new EndpointError(message,{code});
async function targetContext(input,ctx){
 const cfg=await kv.get('private:config',{consistent:true});
 if(!authorizedAdmin(cfg,ctx))throw denied('Доступ только администраторам.','ADMIN_DENIED');
 const target=input?.target;
 if(!Number.isSafeInteger(target)||target<=0)throw denied('Некорректный ID.','GIFT_INVALID');
 const p=policy(await kv.get('economy:policy:v1',{consistent:true}));
 const q=userDirectoryQueries(configuredUsers(cfg,p));
 if((await db.get(q.exists,{':uid':target}))?.user_id!==target)throw denied('Пользователь не найден.','GIFT_TARGET');
 return {cfg,p,target,admin:ctx.initData.user.id};
}
export async function readGiftHistory(input,ctx){
 const {target}=await targetContext(input,ctx);
 const a=await account(target);
 return {target,free:a.testCredits,history:giftHistory(a)};
}
export async function issueAdminGift(input,ctx){
 const {cfg,p,target,admin}=await targetContext(input,ctx);
 if(!parseWebGift(input)||adminIds(cfg).includes(target)||!hasStudioAccess(cfg,p,target))throw denied('Начисление недоступно или некорректно.','GIFT_INVALID');
 try{const result=await grantWebGiftStored(admin,input);if(!result.duplicate)await auditAction(admin,'gift',String(target));return result;}
 catch(e){
  const code=['GIFT_CONFLICT','GIFT_RATE_LIMIT','INVALID_GIFT','INVALID_CREDITS','ACCOUNT_BUSY'].includes(e?.message)?e.message:'GIFT_UNKNOWN';
  throw denied('Начисление не подтверждено. Проверь историю; повторяй только ту же операцию.',code);
 }
}
