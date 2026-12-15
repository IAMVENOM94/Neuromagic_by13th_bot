import {normalizeAccount,grantGift} from './accountModel.js';
export const GIFT_WINDOW=600000;
export const GIFT_REQUEST_LIMIT=200;
export function parseWebGift(input,now=Date.now()){
 const {target,count,requestId}=input||{};
 if(!Number.isSafeInteger(target)||target<=0||!Number.isSafeInteger(count)||count<1||count>1000||typeof requestId!=='string')return null;
 const m=/^(\d{13})-([a-f0-9]{32})$/.exec(requestId);
 if(!m)return null;
 const stamp=Number(m[1]);
 if(stamp>now+30000||now-stamp>GIFT_WINDOW)return null;
 return {target,count,requestId,stamp};
}
export function applyWebGift(raw,input,admin,now=Date.now()){
 const a=normalizeAccount(raw),p=parseWebGift(input,now);
 if(!p||!Number.isSafeInteger(admin)||admin<=0)throw Error('INVALID_GIFT');
 const requests=a.webGiftRequests.filter(r=>Number.isSafeInteger(r?.stamp)&&now-r.stamp<=GIFT_WINDOW);
 const key='web:'+admin+':'+p.requestId;
 const prior=requests.find(r=>r.key===key);
 if(prior){
  if(prior.count!==p.count)throw Error('GIFT_CONFLICT');
  return {ok:false,duplicate:true,account:a};
 }
 if(requests.length>=GIFT_REQUEST_LIMIT)throw Error('GIFT_RATE_LIMIT');
 const result=grantGift(a,p.count,admin,key,now);
 if(!result.ok)throw Error('GIFT_CONFLICT');
 return {ok:true,duplicate:false,account:{...result.account,webGiftRequests:[{key,count:p.count,stamp:p.stamp},...requests]}};
}
export function giftHistory(raw){
 return normalizeAccount(raw).gifts.filter(g=>Number.isSafeInteger(g?.count)&&g.count>0&&Number.isSafeInteger(g?.at)&&Number.isSafeInteger(g?.admin)).slice(0,20).map(g=>({count:g.count,at:g.at,admin:g.admin,source:String(g.requestId||'').startsWith('web:')?'miniapp':'bot'}));
}
