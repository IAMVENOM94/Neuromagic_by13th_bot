import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseWebGift,applyWebGift,giftHistory,GIFT_WINDOW} from './tgcloud/lib/adminGiftModel.js';
import {reserveAccount,releaseAccount,grantWelcome,grantGift,normalizeAccount} from './tgcloud/lib/accountModel.js';
const now=1760000000000,requestId=now+'-'+'a'.repeat(32),input={target:12,count:5,requestId};
test('web gift is atomic with free balance, survives account changes and cannot be replayed',()=>{
 const first=applyWebGift({testCredits:2},input,42,now);
 assert.equal(first.account.testCredits,7);
 const spent=reserveAccount(first.account,'job',now,true).account;
 const restored=releaseAccount(spent,'job').account;
 const welcome=grantWelcome(restored).account;
 const duplicate=applyWebGift(welcome,input,42,now+1);
 assert.equal(duplicate.ok,false);assert.equal(duplicate.account.testCredits,12);
 assert.throws(()=>applyWebGift(welcome,{...input,count:6},42,now+1),/GIFT_CONFLICT/);
 assert.equal(giftHistory(first.account)[0].source,'miniapp');
 assert.equal(parseWebGift(input,now+GIFT_WINDOW+1),null);
 assert.throws(()=>applyWebGift(first.account,input,42,now+GIFT_WINDOW+1));
});
test('recent idempotency records survive unrelated chat gifts and cannot be evicted by web gifts',()=>{
 let a=applyWebGift({},input,42,now).account;
 for(let i=0;i<220;i++)a=grantGift(a,1,42,'chat:'+i,now).account;
 assert.equal(applyWebGift(a,input,42,now+1).duplicate,true);
 assert.equal(normalizeAccount(a).webGiftRequests.length,1);
 a={...a,webGiftRequests:Array.from({length:200},(_,i)=>({key:'other:'+i,count:1,stamp:now}))};
 assert.throws(()=>applyWebGift(a,input,42,now+1),/GIFT_RATE_LIMIT/);
});
test('invalid inputs never change balance and endpoint checks trusted role before database',()=>{
 for(const bad of [{...input,count:0},{...input,count:1001},{...input,count:'5'},{...input,target:0},{...input,requestId:'invalid'}])assert.equal(parseWebGift(bad,now),null);
 const src=readFileSync(new URL('./tgcloud/lib/nativeAdminGift.js',import.meta.url),'utf8');
 assert.ok(src.indexOf('if(!authorizedAdmin(cfg,ctx))')<src.indexOf('db.get(q.exists'));
 assert.match(src,/adminIds\(cfg\)\.includes\(target\)/);
});
