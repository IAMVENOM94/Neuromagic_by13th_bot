import {normalizeAccount,adminIds} from './accountModel.js';
import {balanceSummary} from './balanceModel.js';
export const USER_PAGE_SIZE=8;
const validId=n=>Number.isSafeInteger(n)&&n>0;
export function configuredUsers(cfg,policy){return [...new Set([...(Array.isArray(cfg?.allowedIds)?cfg.allowedIds:[]),...adminIds(cfg),...(Array.isArray(policy?.pilotIds)?policy.pilotIds:[])].filter(validId))];}
// UNION deduplicates users known by registration, existing transactions,
// archives, orders, or explicit configuration. No Telegram group scraping.
const KNOWN_USERS="WITH known AS (SELECT user_id FROM referral_users UNION SELECT user_id FROM wallet_events UNION SELECT user_id FROM payment_orders UNION SELECT user_id FROM payment_receipts UNION SELECT user_id FROM external_orders UNION SELECT user_id FROM order_requests UNION SELECT user_id FROM archive_items UNION SELECT CAST(value AS INTEGER) FROM json_each(:configured)) ";
export const USERS_COUNT_SQL=KNOWN_USERS+"SELECT count(*) AS n FROM known WHERE user_id>0";
export const USERS_PAGE_SQL=KNOWN_USERS+"SELECT k.user_id,(SELECT coalesce(sum(w.delta),0) FROM wallet_events w WHERE w.user_id=k.user_id) AS paid FROM known k WHERE k.user_id>0 ORDER BY k.user_id LIMIT :limit OFFSET :offset";
export function pageInfo(requested,count){
 if(!Number.isSafeInteger(count)||count<0)throw Error('INVALID_USER_COUNT');
 const pages=Math.max(1,Math.ceil(count/USER_PAGE_SIZE)),page=Math.min(pages-1,Number.isSafeInteger(requested)&&requested>=0?requested:0);
 return {page,pages,offset:page*USER_PAGE_SIZE};
}
export function userBalanceText(uid,raw,paid,admin=false,now=Date.now()){
 const title='ID: '+uid+(admin?' · 👑 Админ':'');
 if(raw===undefined)return title+'\n⚠️ Бесплатный баланс временно недоступен\n💎 Купленные + бонусные: '+(Number.isSafeInteger(paid)&&paid>=0?paid:'—');
 const a=normalizeAccount(raw),b=balanceSummary(a,paid,admin,now);
 return title+'\n🎁 '+b.free+'  ·  💎 '+(b.paid??'—')+'  ·  Всего: '+(b.total??'—')+'\nСегодня: '+(admin?'без лимита':(b.today??'—')+' из '+b.limit)+'  ·  Готово: '+a.completed;
}
export function usersPageRows(page,pages){
 const nav=[];
 if(page>0)nav.push({text:'‹ Назад',callback_data:'admin_users:'+(page-1)});
 if(page+1<pages)nav.push({text:'Далее ›',callback_data:'admin_users:'+(page+1)});
 return [...(nav.length?[nav]:[]),[{text:'🔄 Обновить',callback_data:'admin_users:'+page}],[{text:'⚙️ Админ-панель',callback_data:'admin'},{text:'🎁 Выдать генерации',callback_data:'gift_help'}],[{text:'⌂ Главное меню',callback_data:'public_menu'}]];
}
