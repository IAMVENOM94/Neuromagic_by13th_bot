import {api,db,kv} from 'sdk';
import {adminIds} from './accountModel.js';
import {economyPolicy} from './economy.js';
import {screen} from './ui.js';
import {configuredUsers,userDirectoryQueries,USER_PAGE_SIZE,pageInfo,userBalanceText,usersPageRows} from './adminUsersModel.js';
import {loadUserIdentity} from './userIdentity.js';
export async function showAdminUsers(id,mid,requested=0){
 const cfg=await kv.get('private:config',{consistent:true});
 const admins=adminIds(cfg);
 if(!admins.includes(id))return api.sendMessage({chat_id:id,text:'Нет доступа.'});
 let stage='directory';
 try{
  const queries=userDirectoryQueries(configuredUsers(cfg,await economyPolicy()));
  const count=await db.get(queries.count);
  const {page,pages,offset}=pageInfo(requested,count?.n);
  const records=await db.all(queries.page,{':limit':USER_PAGE_SIZE,':offset':offset});
  stage='profiles';
  const now=Date.now();
  const lines=await Promise.all(records.map(async r=>{
   let raw;
   try{raw=(await kv.get('account:v1:'+r.user_id,{consistent:true}))??null;}catch{}
   const profile=await loadUserIdentity(r.user_id);
   return userBalanceText(r.user_id,raw,r.paid,admins.includes(r.user_id),now,profile);
  }));
  stage='screen';
  return await screen(id,'👥 ПОЛЬЗОВАТЕЛИ СТУДИИ\n━━━━━━━━━━━━━━━━\n\nУчтено пользователей: '+count.n+'\nСтраница '+(page+1)+' из '+pages+'\n\n🎁 Бесплатные и подарочные · 💎 Купленные и реферальные (остатки)\n\n'+(lines.length?lines.join('\n\n'):'Пользователей пока нет.')+'\n\n/gift ID 5 — выдать генерации.\nПоказаны все пользователи, известные реестру и базе операций.',usersPageRows(page,pages),mid);
 }catch{console.warn('Admin users failed',stage);return api.sendMessage({chat_id:id,text:'Список пользователей временно недоступен. Этап: '+stage+'. /users — повторить.'});}
}
