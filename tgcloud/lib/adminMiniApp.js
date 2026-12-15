import {api,db,kv,cache,fetch} from 'sdk';
import {adminIds} from './accountModel.js';
import {policy} from './economyModel.js';
import {configuredUsers,userDirectoryQueries} from './adminUsersModel.js';
import {adminBridgeConfig,SNAPSHOT_LIMIT,snapshotUser,ADMIN_STARS_SQL,ADMIN_RUB_SQL,validateSnapshot} from './adminSnapshotModel.js';
const send=(id,text,rows)=>api.sendMessage({chat_id:id,text,...(rows?{reply_markup:{inline_keyboard:rows}}:{})});
export async function openAdminMiniApp(id){
 const cfg=await kv.get('private:config',{consistent:true}),admins=adminIds(cfg);
 if(!admins.includes(id))return send(id,'Нет доступа.');
 const bridge=adminBridgeConfig(await kv.get('private:admin-miniapp',{consistent:true}));
 if(!bridge)return send(id,'Админ Mini App подготовлен, но HTTPS-сервер ещё не подключён. /admin — обычное управление.');
 try{
  const p=policy(await kv.get('economy:policy:v1',{consistent:true}));
  const q=userDirectoryQueries(configuredUsers(cfg,p));
  const [total,rows,stars,rub]=await Promise.all([db.get(q.count),db.all(q.page,{':limit':SNAPSHOT_LIMIT,':offset':0}),db.get(ADMIN_STARS_SQL),db.get(ADMIN_RUB_SQL)]);
  const users=[];
  for(const row of rows){
   let raw,identity,active=null;
   try{raw=(await kv.get('account:v1:'+row.user_id,{consistent:true}))??null;}catch{}
   try{identity=await kv.get('user:identity:v1:'+row.user_id,{consistent:true});}catch{}
   try{active=(await cache.get('busy:'+row.user_id))!=null;}catch{}
   users.push(snapshotUser(row,raw,identity,admins.includes(row.user_id),active));
  }
  const data=validateSnapshot({owner:id,generatedAt:Date.now(),userCount:total.n,paused:p.paused,stars:stars.amount,rubMinor:rub.amount,starsPurchases:stars.purchases,rubPurchases:rub.purchases,users});
  if(!data)throw Error('INVALID_SNAPSHOT');
  const response=await fetch(bridge.origin+'/api/admin/publish',{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+bridge.secret,'Content-Type':'application/json'},body:JSON.stringify(data)});
  if(!response.ok)throw Error('ADMIN_SYNC');
  return send(id,'✅ Сводка обновлена. Данные доступны в Mini App 5 минут. Для свежих данных снова нажми /admin_web.',[[{text:'📊 Открыть админ-панель',web_app:{url:bridge.origin+'/admin'}}]]);
 }catch{return send(id,'Не удалось обновить админ Mini App. Обычные команды /users и /payments доступны.');}
}
