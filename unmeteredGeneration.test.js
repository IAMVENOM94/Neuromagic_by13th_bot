import test from 'node:test';
import assert from 'node:assert/strict';
import {unmeteredAdmission} from './tgcloud/lib/economyModel.js';
import {reserveAccount,releaseAccount,claimAccount} from './tgcloud/lib/accountModel.js';
test('unlimited paid production skips shared daily ledger only with no configured budget',()=>{
 assert.equal(unmeteredAdmission({creditMode:true,cap:25,budgetCents:0}),true);
 for(const settings of [{creditMode:true,cap:0},{creditMode:true,paused:true},{creditMode:true,budgetCents:100,reserveCents:5},{creditMode:false}])assert.equal(unmeteredAdmission(settings),false);
});
test('reset and submission claim are mutually exclusive; a reserved credit is restored at most once',()=>{
 const first=reserveAccount({testCredits:1},'job',Date.now(),true).account;
 const released=releaseAccount(first,'job');assert.ok(released.ok);assert.equal(released.account.testCredits,1);
 assert.equal(claimAccount(released.account,'job').ok,false);
 assert.equal(releaseAccount(released.account,'job').ok,false);
 const submitted=claimAccount(first,'job');assert.ok(submitted.ok);
 assert.equal(releaseAccount(submitted.account,'job').ok,false);
});
