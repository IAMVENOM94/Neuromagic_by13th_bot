import {normalizeAccount,adminIds} from './accountModel.js';
import {balanceSummary} from './balanceModel.js';
export const USER_PAGE_SIZE=8;
const validId=n=>Number.isSafeInteger(n)&&n>0;
export function configuredUsers(cfg,policy){return [...new Set([...(Array.isArray(cfg?.allowedIds)?cfg.allowedIds:[]),...adminIds(cfg),...(Array.isArray(policy?.pilotIds)?policy.pilotIds:[])].filter(validId))];}
// UNION deduplicates users known by registration, existing transactions,
// archives, orders, or explicit configuration. No Telegram group scraping.
// Use plain UNION and validated numeric literals for configured IDs. This
// avoids optional SQLite JSON extensions in the production runtime.
export function userDirectoryQueries(configured=[]){
 const ids=[...new Set(configured.filter(validId))];
 const extras=ids.length?" UNION SELECT column1 AS user_id FROM (VALUES "+ids.map(id=>'('+id+')').join(',')+")":"";
 const known="SELECT user_id FROM referral_users UNION SELECT user_id FROM wallet_events UNION SELECT user_id FROM payment_orders UNION SELECT user_id FROM payment_receipts UNION SELECT user_id FROM external_orders UNION SELECT user_id FROM order_requests UNION SELECT user_id FROM archive_items"+extras;
 return {
  known,
  count:"SELECT count(*) AS n FROM ("+known+") AS known WHERE user_id>0",
  exists:"SELECT user_id FROM ("+known+") AS known WHERE user_id=:uid LIMIT 1",
  page:"SELECT k.user_id,(SELECT coalesce(sum(w.delta),0) FROM wallet_events w WHERE w.user_id=k.user_id) AS paid FROM ("+known+") AS k WHERE k.user_id>0 ORDER BY k.user_id LIMIT :limit OFFSET :offset"
 };
}
export function normalizeUsername(value){
 return typeof value==='string'&&/^[A-Za-z0-9_]{1,32}$/.test(value)?value:'';
}
export function usernameLabel(profile){
 if(!profile||typeof profile.username!=='string')return 'Username неизвестен';
 const username=normalizeUsername(profile.username);
 return username?'@'+username+(profile.cached?' (последний известный)':''):'Без username';
}
export function telegramUsername(user,uid){
 if(!user||user.id!==uid||user.is_bot===true||!validId(uid))return null;
 return {username:normalizeUsername(user.username)};
}
export function pageInfo(requested,count){
 if(!Number.isSafeInteger(count)||count<0)throw Error('INVALID_USER_COUNT');
 const pages=Math.max(1,Math.ceil(count/USER_PAGE_SIZE)),page=Math.min(pages-1,Number.isSafeInteger(requested)&&requested>=0?requested:0);
 return {page,pages,offset:page*USER_PAGE_SIZE};
}
export function userBalanceText(uid,raw,paid,admin=false,now=Date.now(),profile=null){
 const title=usernameLabel(profile)+'\nID: '+uid+(admin?' · 👑 Админ':'');
 if(raw===undefined)return title+'\n⚠️ Бесплатный баланс временно недоступен\n💎 Купленные + бонусные: '+(Number.isSafeInteger(paid)&&paid>=0?paid:'—');
 const a=normalizeAccount(raw),b=balanceSummary(a,paid,admin,now);
 return title+'\n🎁 '+b.free+'  ·  💎 '+(b.paid??'—')+'  ·  Всего: '+(b.total??'—')+'\nДоступно: '+(admin?'без лимита':(b.total??'—'))+'  ·  Готово: '+a.completed;
}
export function usersPageRows(page,pages){
 const nav=[];
 if(page>0)nav.push({text:'‹ Назад',callback_data:'admin_users:'+(page-1)});
 if(page+1<pages)nav.push({text:'Далее ›',callback_data:'admin_users:'+(page+1)});
 return [...(nav.length?[nav]:[]),[{text:'🔄 Обновить',callback_data:'admin_users:'+page}],[{text:'⚙️ Админ-панель',callback_data:'admin'},{text:'🎁 Выдать генерации',callback_data:'gift_help'}],[{text:'⌂ Главное меню',callback_data:'public_menu'}]];
}
