import test from 'node:test';
import assert from 'node:assert/strict';
import {policy} from './tgcloud/lib/economyModel.js';
import {hasStudioAccess,canBuyStars,launchSettings,initialPublicLaunch} from './tgcloud/lib/launchModel.js';
import {starsPackages,invoiceSpec} from './tgcloud/lib/paymentModel.js';
test('Stars launch is off by default; pilot restricts access and public requires an explicit mode',()=>{
 const cfg={openaiKey:'test-only',allowedIds:[1,2]};
 const off=policy(null);
 assert.equal(canBuyStars(cfg,off,2),false);
 const pilot=policy(launchSettings(off,'pilot'));
 assert.equal(canBuyStars(cfg,pilot,2),true);
 assert.equal(canBuyStars(cfg,pilot,1),true);
 assert.equal(canBuyStars(cfg,pilot,3),false);
 assert.equal(canBuyStars(cfg,{...pilot,paused:true},2),false);
 assert.equal(canBuyStars(cfg,{...pilot,pilotIds:[3]},3),true);
 const pub=policy(launchSettings(pilot,'public'));
 assert.equal(canBuyStars(cfg,pub,3),true);
 const paused=policy(launchSettings(pub,'pause'));
 assert.equal(canBuyStars(cfg,paused,3),false);
 assert.equal(canBuyStars(cfg,paused,1),false);
 assert.equal(hasStudioAccess(cfg,paused,3),true);
 assert.equal(paused.creditMode,true);
 assert.equal(hasStudioAccess({},pub,3),false);
});
test('Stars invoice packages use the previously defined prices',()=>{
 assert.deepEqual(starsPackages.map(p=>[p.credits,p.stars]),[[5,120],[15,320],[30,560],[60,960]]);
 for(const p of starsPackages){
  const inv=invoiceSpec({id:'nm_test',user_id:2,package_id:p.id,credits:p.credits,stars:p.stars});
  assert.equal(inv.currency,'XTR');assert.equal(inv.prices[0].amount,p.stars);
 }
});

test('production launch activates once and preserves subsequent operator pause',()=>{
 const first=policy(initialPublicLaunch(policy({paused:true,cap:25,budgetCents:100,reserveCents:5})));
 assert.equal(first.publicAccess,true);
 assert.equal(first.starsEnabled,true);
 assert.equal(first.creditMode,true);
 assert.equal(first.paused,false);
 assert.equal(first.publicLaunchVersion,1);
 assert.equal(first.budgetCents,100);
 const paused=policy(launchSettings(first,'pause'));
 assert.deepEqual(initialPublicLaunch(paused),paused);
 assert.throws(()=>initialPublicLaunch(policy({cap:0})),/STUDIO_CAP_ZERO/);
});
