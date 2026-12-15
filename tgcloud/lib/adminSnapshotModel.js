import {miniAppUrl} from './shopModel.js';
import {normalizeAccount} from './accountModel.js';
import {normalizeUsername} from './adminUsersModel.js';
export const SNAPSHOT_LIMIT=100;
export const ADMIN_SNAPSHOT_TTL=300000;
export const validAdminSecret=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
export function adminOrigin(s){
 if(typeof s!=='string'||!miniAppUrl(s+'/miniapp')||s.endsWith('/'))return null;
 return s;
}
export function adminBridgeConfig(raw){
 const origin=adminOrigin(raw?.origin);
 return origin&&validAdminSecret(raw?.secret)?{origin,secret:raw.secret}:null;
}
const count=n=>Number.isSafeInteger(n)&&n>=0?n:null;
export const ADMIN_STARS_SQL="SELECT count(*) AS purchases,coalesce(sum(o.stars),0) AS amount FROM payment_orders o JOIN payment_receipts r ON r.order_id=o.id JOIN wallet_events w ON w.id='purchase:stars:'||o.id AND w.reference=r.charge_id AND w.user_id=o.user_id AND w.delta=o.credits AND w.kind='purchase' AND w.source='stars' WHERE o.status='paid' AND r.status='verified' AND r.user_id=o.user_id AND r.currency='XTR' AND r.stars=o.stars AND r.credits=o.credits";
export const ADMIN_RUB_SQL="SELECT count(*) AS purchases,coalesce(sum(o.amount_minor),0) AS amount FROM external_orders o JOIN external_receipts r ON r.order_id=o.id JOIN wallet_events w ON w.id='purchase:rub:'||o.id AND w.reference=r.provider_payment_id AND w.user_id=o.user_id AND w.delta=o.credits AND w.kind='purchase' AND w.source='rub' WHERE o.status='paid' AND r.status='verified' AND r.amount_minor=o.amount_minor AND o.currency='RUB' AND r.currency=o.currency AND r.provider=o.provider";
export function snapshotUser(row,raw,identity,admin,active){
 const a=raw===undefined?null:normalizeAccount(raw),paid=count(row.paid),free=a?count(a.testCredits):null;
 return {id:row.user_id,username:normalizeUsername(identity?.username),usernameKnown:typeof identity?.username==='string',free,paid,total:free===null||paid===null?null:free+paid,completed:a?count(a.completed):null,admin:admin===true,active:typeof active==='boolean'?active:null};
}
export function validateSnapshot(s,now=Date.now()){
 if(!s||!Number.isSafeInteger(s.owner)||s.owner<=0||!Number.isSafeInteger(s.generatedAt)||s.generatedAt>now+30000||now-s.generatedAt>ADMIN_SNAPSHOT_TTL||count(s.userCount)===null||!Array.isArray(s.users)||s.users.length>SNAPSHOT_LIMIT||s.users.length>s.userCount||typeof s.paused!=='boolean')return null;
 const validRow=u=>u&&Number.isSafeInteger(u.id)&&u.id>0&&typeof u.username==='string'&&normalizeUsername(u.username)===u.username&&['usernameKnown','admin'].every(k=>typeof u[k]==='boolean')&&(u.active===null||typeof u.active==='boolean')&&['free','paid','total','completed'].every(k=>u[k]===null||count(u[k])!==null)&&u.total===(u.free===null||u.paid===null?null:u.free+u.paid);
 if(!s.users.every(validRow)||new Set(s.users.map(u=>u.id)).size!==s.users.length)return null;
 if(!['stars','rubMinor','starsPurchases','rubPurchases'].every(k=>count(s[k])!==null))return null;
 return {owner:s.owner,generatedAt:s.generatedAt,userCount:s.userCount,paused:s.paused,stars:s.stars,rubMinor:s.rubMinor,starsPurchases:s.starsPurchases,rubPurchases:s.rubPurchases,users:s.users.map(u=>({id:u.id,username:u.username,usernameKnown:u.usernameKnown,free:u.free,paid:u.paid,total:u.total,completed:u.completed,admin:u.admin,active:u.active}))};
}
