import test from 'node:test';
import assert from 'node:assert/strict';
import {styles,size,buildPrompt,styleKeyboard} from './tgcloud/lib/styles.js';
import {decodeBase64} from './tgcloud/lib/base64.js';
test('all 8 styles, exact 9:16, face rule',()=>{assert.equal(Object.keys(styles).length,8);const [w,h]=size.split('x').map(Number);assert.equal(w*16,h*9);assert.equal(w%16,0);assert.equal(h%16,0);for(const s of Object.keys(styles))assert.match(buildPrompt(s,'wolf'),/preserve the original person/);assert.throws(()=>buildPrompt('__proto__'));});
test('callback lengths',()=>{for(const r of styleKeyboard(123456789).inline_keyboard)assert.ok(r[0].callback_data.length<=64);});
test('base64 binary conversion',()=>{for(let n=0;n<100;n++){const b=Buffer.from(Array.from({length:n},(_,i)=>(i*31+n)%256));assert.deepEqual(Buffer.from(decodeBase64(b.toString('base64'))),b);}assert.throws(()=>decodeBase64('bad!'));});

import { encodeBase64 } from './tgcloud/lib/base64.js';
test('base64 encoder matches Node for arbitrary byte lengths',()=>{for(let n=0;n<100;n++){const b=Buffer.from(Array.from({length:n},(_,i)=>(i*31+n)%256));assert.equal(encodeBase64(b),b.toString('base64'));assert.deepEqual(Buffer.from(decodeBase64(encodeBase64(b))),b);}});

import {presetList,getPreset,presetKeyboard,detailsLabel} from './tgcloud/lib/styles.js';
test('guided styles have distinct presets and bounded callback IDs',()=>{
 for(const id of Object.keys(styles)){
  if(id==='custom'){assert.equal(presetList(id).length,0);continue;}
  const ps=presetList(id);assert.ok(ps.length>=4);assert.equal(new Set(ps.map(p=>p[0])).size,ps.length);
  assert.ok(getPreset(id,'auto'));
  for(const row of presetKeyboard(id,'r1234567890123456789').inline_keyboard)
   for(const btn of row)assert.ok(Buffer.byteLength(btn.callback_data)<=64);
  for(const p of ps)assert.ok(buildPrompt(id,'',p[0]).includes(p[2]));
 }
 assert.equal(presetList('magic').length,presetList('art1').length);
 assert.equal(getPreset('fairy','__proto__'),undefined);
});
test('fairy transformation is explicit while identity remains protected',()=>{
 const p=buildPrompt('fairy','keep my dress','snowqueen');
 assert.match(p,/Full cinematic character transformation/);
 assert.match(p,/Ice-magic queen/);
 assert.match(p,/keep my dress/);
 assert.match(p,/preserve the original person/);
 assert.match(p,/explicitly requested preservation/);
 assert.match(buildPrompt('fairy'),/Choose a fully realized/);
 assert.match(buildPrompt('magic','','wolf'),/dark wolf spirit/);
 assert.match(detailsLabel({style:'fairy',preset:'elsa',details:'без короны'}),/Эльза — без короны/);
});

import {intensities,normalizeIntensity,normalizeDetails,addDetail,intensityKeyboard,normalizeDraft,MAX_DETAILS} from './tgcloud/lib/styles.js';
test('legacy recipes migrate without losing text and default to medium',()=>{
 assert.deepEqual(normalizeDraft({details:'без короны'}),{details:['без короны'],intensity:'medium'});
 assert.equal(normalizeIntensity('__proto__'),'medium');
});
test('refinements accumulate in order, ignore empties and stop at limit',()=>{
 let d=addDetail('без короны','грудь не увеличивать');
 d=addDetail(d,'сохранить цвет волос');
 assert.deepEqual(d,['без короны','грудь не увеличивать','сохранить цвет волос']);
 assert.deepEqual(addDetail(d,'  '),d);
 for(let i=0;i<20;i++)d=addDetail(d,'detail '+i);
 assert.equal(d.length,MAX_DETAILS);
 assert.equal(normalizeDetails('x'.repeat(600))[0].length,500);
});
test('all intensity choices preserve face, body and hair rules',()=>{
 for(const level of Object.keys(intensities)){
  const p=buildPrompt('fairy',['без короны','грудь не увеличивать'],'elsa',level);
  assert.ok(p.includes(intensities[level].prompt));
  assert.match(p,/IDENTITY LOCK/);assert.match(p,/BODY LOCK/);assert.match(p,/HAIR LOCK/);
  assert.match(p,/Do not enlarge breasts/);assert.match(p,/retain original hair color/);
  assert.ok(p.indexOf('без короны')<p.indexOf('грудь не увеличивать'));
 }
 assert.equal(new Set(Object.keys(intensities).map(x=>buildPrompt('magic','','wolf',x))).size,3);
 for(const row of intensityKeyboard('r1234567890123456789').inline_keyboard)
  for(const btn of row)assert.ok(Buffer.byteLength(btn.callback_data)<=64);
});

test('legacy long clarification is preserved across migration and fits Telegram summary limit',()=>{
 const old='a'.repeat(500)+'b'.repeat(500);
 assert.equal(normalizeDetails(old).join(''),old);
 assert.ok(MAX_DETAILS*500+500<=4096);
});


import {newAccount,normalizeAccount,reserveAccount,completeAccount,claimAccount,releaseAccount,adminIds,quota,dayKey,nextReset,DAILY_LIMIT,HISTORY_LIMIT} from './tgcloud/lib/accountModel.js';
const before=Date.parse('2026-12-11T20:59:59Z'),after=Date.parse('2026-12-11T21:00:00Z');
test('customer has no daily count limit; balances and duplicate protection determine access',()=>{
 let a=normalizeAccount({credits:null,daily:{day:dayKey(before),used:5},testCredits:60});
 for(let i=0;i<60;i++){const r=reserveAccount(a,'j'+i,before,true);assert.ok(r.ok);a=r.account;}
 assert.equal(a.testCredits,0);assert.equal(quota(a,before).used,65);
 assert.equal(reserveAccount(a,'empty',before,true).reason,'no_credits');
 assert.equal(reserveAccount(a,'j0',after,true).reason,'duplicate');
 assert.ok(reserveAccount(a,'paid',before,true,false,1).ok);
 assert.equal(quota(a,after).used,0);assert.equal(quota(a,after).limit,null);
 assert.equal(reserveAccount(a,'newday',after,true).reason,'no_credits');
 assert.equal(nextReset(before),after);assert.equal(dayKey(after),'2026-12-12');
});
test('submission claim is once only, preflight release is idempotent and cannot refund a submitted request',()=>{
 let a=reserveAccount(null,'a',before).account;
 const claim=claimAccount(a,'a');assert.ok(claim.ok);a=claim.account;
 assert.equal(claimAccount(a,'a').ok,false);
 assert.equal(releaseAccount(a,'a').ok,false);
 a=reserveAccount(a,'b',before).account;
 const release=releaseAccount(a,'b');assert.ok(release.ok);a=release.account;
 assert.equal(quota(a,before).used,1);
 assert.equal(releaseAccount(a,'b').ok,false);assert.equal(claimAccount(a,'b').ok,false);
 a=reserveAccount(a,'old',before).account;a=reserveAccount(a,'today',after).account;
 assert.equal(quota(releaseAccount(a,'old').account,after).used,1);
});
test('delivery and history do not debit credits or count again',()=>{
 let a=reserveAccount(null,'x',before).account;a=claimAccount(a,'x').account;
 const done=completeAccount(a,'x',{fileId:'file',style:'magic',at:1});
 assert.equal(done.completed,1);assert.equal(quota(done,before).used,1);
 assert.deepEqual(completeAccount(done,'x',{fileId:'file',style:'magic',at:2}),done);
 const cleared=normalizeAccount({...done,history:[]});assert.equal(cleared.completed,1);assert.equal(quota(cleared,before).used,1);
 assert.equal(completeAccount(cleared,'x',{fileId:'file',style:'magic',at:2}).history.length,0);
 let h=newAccount();for(let i=0;i<30;i++){const t=before+i*86400000;h=reserveAccount(h,String(i),t).account;h=completeAccount(h,String(i),{fileId:'f'+i,style:'fairy',at:t});}
 assert.equal(h.history.length,HISTORY_LIMIT);assert.equal(h.history[0].fileId,'f29');assert.equal(h.completed,30);
});
test('admin role requires allowlist and no customer daily cap',()=>{
 assert.deepEqual(adminIds({allowedIds:[1,2]}),[1]);
 assert.deepEqual(adminIds({allowedIds:[1,2],adminIds:[2,3]}),[2]);
 assert.equal(quota(newAccount(),before).limit,null);
});

import {grantTestCredits} from './tgcloud/lib/accountModel.js';
import {policy,reserveGlobal,settleGlobal,summarize,extractUsage,PACKAGES} from './tgcloud/lib/economyModel.js';
test('global daily cap, pause, duplicates and date rollover',()=>{
 let l;const p={cap:2};for(let i=0;i<2;i++){const r=reserveGlobal(l,p,'j'+i,before);assert.ok(r.ok);l=r.ledger;}
 assert.equal(reserveGlobal(l,p,'j0',before).reason,'duplicate');
 assert.equal(reserveGlobal(l,p,'j2',before).reason,'global_cap');
 assert.equal(reserveGlobal(l,{paused:true},'j2',after).reason,'paused');
 assert.ok(reserveGlobal(l,p,'j2',after).ok);assert.equal(policy(null).cap,25);
});
test('estimated budget is conservative and missing usage is not zero',()=>{
 const p={budgetCents:40,reserveCents:20,cap:25};
 let r=reserveGlobal(null,p,'a',before);r=reserveGlobal(r.ledger,p,'b',before);
 assert.equal(reserveGlobal(r.ledger,p,'c',before).reason,'estimated_budget');
 const d=r.day;
 const done=settleGlobal(r.ledger,d,'a',{status:'completed',usage:{total_tokens:100},tool_usage:{image_gen:{total_tokens:200}}});
 assert.ok(done.ok);assert.equal(settleGlobal(done.ledger,d,'a',{}).ok,false);
 const s=summarize(done.ledger,d);assert.equal(s.baseTokens,100);assert.equal(s.imageTokens,200);assert.equal(s.unresolved,1);assert.equal(s.estimatedCents,40);
 assert.equal(extractUsage({}).image,null);assert.equal(extractUsage({usage:{input_tokens:1}}).base.total,null);
 assert.ok(PACKAGES.every(p=>p.stars===null));
});
test('gift credits may all be used in a single day',()=>{
 let a=grantTestCredits(null,10);assert.equal(a.testCredits,10);
 assert.equal(reserveAccount(null,'none',before,true).reason,'no_credits');
 a=reserveAccount(a,'a',before,true).account;assert.equal(a.testCredits,9);
 a=releaseAccount(a,'a').account;assert.equal(a.testCredits,10);
 for(let i=0;i<5;i++)a=reserveAccount(a,'paid'+i,before,true).account;
 assert.equal(a.testCredits,5);const sixth=reserveAccount(a,'six',before,true);assert.ok(sixth.ok);assert.equal(sixth.account.testCredits,4);
 assert.equal(reserveAccount(null,'free',before).account.testCredits,0);
});

import {LIVE_SALES,validateCheckout,normalizeReceipt,receiptReview,validOrderId} from './tgcloud/lib/paymentModel.js';
test('checkout cannot be opened in production; test validation binds order, user and amount',()=>{
 const now=Date.now(),order={id:'nm_test1',user_id:123,package_id:'start',credits:5,stars:100,created_at:now,status:'issued'};
 const q={invoice_payload:order.id,from:{id:123},currency:'XTR',total_amount:100};
 assert.equal(LIVE_SALES,false);
 assert.equal(validateCheckout(order,q), 'SALES_DISABLED');
 assert.equal(validateCheckout(order,q,true,now),null);
 assert.equal(validateCheckout(order,{...q,from:{id:124}},true,now),'WRONG_USER');
 assert.equal(validateCheckout(order,{...q,total_amount:101},true,now),'WRONG_AMOUNT');
 assert.equal(validateCheckout(order,{...q,currency:'USD'},true,now),'WRONG_AMOUNT');
 assert.equal(validateCheckout(order,q,true,now+3600001),'ORDER_EXPIRED');
 assert.equal(validateCheckout({...order,status:'paid'},q,true,now),'ORDER_EXPIRED');
 assert.equal(validOrderId('nm_test1'),true);
});
test('unexpected successful payment is quarantined, never grants credits',()=>{
 const p={telegram_payment_charge_id:'charge_1',invoice_payload:'nm_test1',currency:'XTR',total_amount:100};
 const r=normalizeReceipt(123,p,42);assert.equal(r.chargeId,'charge_1');assert.equal(r.receivedAt,42);
 assert.equal(receiptReview(null,r),'review_unknown_order');
 const order={id:'nm_test1',user_id:123,package_id:'start',credits:5,stars:100};
 assert.equal(receiptReview(order,r),'review_sales_disabled');
 assert.equal(receiptReview({...order,user_id:124},r),'review_mismatch');
 assert.equal(normalizeReceipt(123,{...p,total_amount:-1}),null);
});

import {parseGift,grantGift} from './tgcloud/lib/accountModel.js';
test('admin bypasses credit debit only when role is supplied',()=>{
 let a=grantTestCredits(null,3);
 for(let i=0;i<5;i++)a=reserveAccount(a,'normal'+i,before).account;
 assert.ok(reserveAccount(a,'six',before,true).ok);
 for(let i=0;i<8;i++){const r=reserveAccount(a,'admin'+i,before,true,true);assert.ok(r.ok);a=r.account;}
 assert.equal(a.testCredits,3);assert.equal(quota(a,before).used,5);
 const released=releaseAccount(a,'admin0').account;
 assert.equal(released.testCredits,3);assert.equal(quota(released,before).used,5);
 assert.equal(reserveAccount(released,'admin1',before,true,true).reason,'duplicate');
 assert.ok(reserveAccount(null,'adminempty',before,true,true).ok);
});
test('gift command validates amount and grants once per admin message',()=>{
 assert.deepEqual(parseGift('/gift 123 5'),{id:123,count:5});
 assert.deepEqual(parseGift('/credits_add 123 5'),{id:123,count:5});
 for(const t of ['/gift 0 1','/gift 123 0','/gift 123 1001','/gift 123 -1','/gift 123 1.5'])assert.equal(parseGift(t),null);
 const r=grantGift(null,5,10,'10:55',before);assert.ok(r.ok);assert.equal(r.account.testCredits,5);
 assert.equal(grantGift(r.account,5,10,'10:55',before).ok,false);
 assert.equal(reserveAccount(r.account,'free',before).account.testCredits,5);
 const spent=reserveAccount(r.account,'gift',before,true).account;
 assert.equal(spent.testCredits,4);assert.equal(releaseAccount(spent,'gift').account.testCredits,5);
});

test('paid credits are fallback after gifts, admins never consume them',()=>{
 let a=grantTestCredits(null,1);
 let r=reserveAccount(a,'gift',before,true,false,5);assert.ok(r.ok);assert.equal(r.account.jobs[0].paid,false);assert.equal(r.account.testCredits,0);
 r=reserveAccount(r.account,'paid',before,true,false,5);assert.ok(r.ok);assert.equal(r.account.jobs[0].paid,true);
 const admin=reserveAccount(r.account,'admin',before,true,true,5);assert.ok(admin.ok);assert.equal(admin.account.jobs[0].paid,false);
 assert.equal(reserveAccount(null,'none',before,true,false,0).reason,'no_credits');
});

import {invoiceSpec,canSettle} from './tgcloud/lib/paymentModel.js';
test('Stars invoice binds immutable user, single price and payload',()=>{
 const o={id:'nm_test',user_id:123,package_id:'start',credits:5,stars:120,status:'issued'};
 const spec=invoiceSpec(o);assert.equal(spec.chat_id,123);assert.equal(spec.currency,'XTR');assert.equal(spec.payload,o.id);assert.equal(spec.prices.length,1);assert.equal(spec.prices[0].amount,120);
 assert.throws(()=>invoiceSpec({...o,stars:0}));assert.throws(()=>invoiceSpec({...o,credits:99}));
 const r={orderId:o.id,userId:123,currency:'XTR',stars:120};
 assert.equal(canSettle(o,r),false);assert.equal(canSettle({...o,status:'approved:q'},r),true);assert.equal(canSettle({...o,status:'paid'},r),true);
 assert.equal(canSettle({...o,status:'approved:q'},{...r,userId:124}),false);
});

import {publicAction,publicPackage,publicRows} from './tgcloud/lib/catalogModel.js';
test('public catalog exposes only read-only storefront actions',()=>{
 for(const a of ['shop','styles','about','support','public_menu','package:start','package:vip'])assert.equal(publicAction(a),true);
 for(const a of ['create','admin','wallet','payments','gift_help','invoice_preview:start','buy:start','g:123','package:__proto__','package:unknown'])assert.equal(publicAction(a),false);
 assert.equal(publicPackage('start').stars,null);
 for(const row of publicRows())for(const btn of row)assert.equal(publicAction(btn.callback_data),true);
});

import {RUB_PACKAGES,packageLabel} from './tgcloud/lib/catalogModel.js';
test('external RUB catalog remains separate from the Telegram Stars shop',()=>{
 assert.deepEqual(RUB_PACKAGES.map(p=>p.draftRub),[149,399,699,1199]);
 assert.equal(publicPackage('single'),null);
 assert.equal(packageLabel(publicPackage('vip')),'60 генераций · 1 199 ₽');
 assert.ok(RUB_PACKAGES.every(p=>p.stars===null&&!packageLabel(p).includes('⭐')));
 assert.equal(publicAction('package:single'),false);
 assert.equal(publicAction('buy:start'),false);
});


test('mafia framing protects both hands across presets and intensity levels without changing other styles',()=>{
 for(const preset of ['classic','luxury','dogs','auto','']){
  for(const intensity of ['low','medium','high']){
   const p=buildPrompt('mafia','Руки на подлокотниках',preset,intensity);
   assert.match(p,/MAFIA COMPOSITION AND HAND ANATOMY/);
   assert.match(p,/both complete hands/);
   assert.match(p,/Never crop through an arm, wrist, palm or fingers/);
   assert.match(p,/five anatomically plausible digits/);
   assert.match(p,/one right arm and one left arm only/);
   assert.match(p,/framing requirement takes precedence/);
   assert.match(p,/unchanged facial identity/);
   assert.match(p,/vertical 9:16/);
   assert.match(p,/Руки на подлокотниках/);
  }
 }
 for(const style of Object.keys(styles).filter(s=>s!=='mafia')){
  assert.doesNotMatch(buildPrompt(style),/MAFIA COMPOSITION AND HAND ANATOMY/);
 }
});

test('paid production does not inherit the 25 or 100 job limits; pause and budget still work',()=>{
 const p={cap:25,creditMode:true};let l;
 for(let i=0;i<125;i++){const r=reserveGlobal(l,p,'paid'+i,before);assert.ok(r.ok);l=r.ledger;}
 assert.equal(summarize(l,dayKey(before)).requests,125);
 assert.equal(reserveGlobal(l,p,'paid0',before).reason,'duplicate');
 assert.equal(reserveGlobal(l,{...p,paused:true},'extra',before).reason,'paused');
 assert.equal(reserveGlobal(l,{...p,cap:0},'extra',before).reason,'global_cap');
 const a=settleGlobal(l,dayKey(before),'paid0',{status:'completed'});assert.ok(a.ok);
 assert.equal(summarize(a.ledger,dayKey(before)).requests,125);
});


test('fantasy and themed portraits remove selfie phones and restore a natural pose by default at every intensity',()=>{
 for(const style of ['magic','art1','winter','fairy','dark','mafia']){
  for(const preset of presetList(style)){
   for(const intensity of ['low','medium','high']){
    const p=buildPrompt(style,'',preset[0],intensity);
    assert.match(p,/SELFIE AND MODERN ACCESSORY CLEANUP/);
    assert.match(p,/Remove smartphones, phone cases/);
    assert.match(p,/remove the phone completely/);
    assert.match(p,/Never leave a phone-shaped grip/);
    assert.match(p,/Preserve facial identity, expression, hair and body proportions/);
    assert.match(p,/not an explicit compatible user request/);
   }
  }
 }
 for(const style of ['custom','cinema'])assert.doesNotMatch(buildPrompt(style,'Adjust lighting only'),/SELFIE AND MODERN ACCESSORY CLEANUP/);
});


test('all creative presets harmonize beauty styling without changing identity, with stronger instruction for auto',()=>{
 for(const style of Object.keys(styles).filter(s=>s!=='custom')){
  for(const preset of presetList(style)){
   for(const level of Object.keys(intensities)){
    const p=buildPrompt(style,'Сохранить мой макияж',preset[0],level);
    assert.match(p,/COHERENT BEAUTY STYLING/);
    assert.match(p,/harmonize eyeshadow, eyeliner, lip color/);
    assert.match(p,/Explicit user requests to retain original makeup/);
    assert.match(p,/Never change eye size, nose, lips, jaw/);
    assert.match(p,/no adult glamour makeup/);
    assert.ok(p.includes('Сохранить мой макияж'));
    assert.equal(p.includes('DELEGATED CREATIVE DIRECTION'),preset[0]==='auto');
   }
  }
  assert.match(buildPrompt(style),/DELEGATED CREATIVE DIRECTION/);
 }
 const custom=buildPrompt('custom','Только ретушь кожи');
 assert.match(custom,/CUSTOM BEAUTY SCOPE/);
 assert.match(custom,/Ordinary retouching is not permission to add makeup/);
 assert.doesNotMatch(custom,/COHERENT BEAUTY STYLING|DELEGATED CREATIVE DIRECTION/);
});
test('all styles and intensities protect arm lengths, age-specific anatomy and natural occlusion',()=>{
 for(const style of Object.keys(styles)){
  for(const preset of ['',...presetList(style).map(p=>p[0])]){
   for(const level of Object.keys(intensities)){
    const p=buildPrompt(style,'Девочка 10 лет, рука над головой',preset,level);
    assert.match(p,/UNIVERSAL ANATOMY AND AGE PROPORTIONS/);
    assert.match(p,/shoulder through upper arm, elbow, forearm, wrist and hand/);
    assert.match(p,/Never shorten an upper arm or forearm/);
    assert.match(p,/CHILD AND TEEN ANATOMY/);
    assert.match(p,/Do not impose adult body ratios/);
    assert.match(p,/Natural foreshortening is allowed only/);
    assert.match(p,/do not invent unseen body parts/);
    assert.match(p,/preserve existing visible limb differences/);
    assert.match(p,/FINAL VISUAL SELF-CHECK/);
    assert.ok(p.includes('Девочка 10 лет, рука над головой'));
   }
  }
 }
});


import {editorialRetouchRequested,EDITORIAL_RETOUCH_RULE} from './tgcloud/lib/styles.js';
test('explicit short editorial retouch visibly edits skin while preserving individual faces',()=>{
 for(const brief of ['журнальная ретушь лиц','Журнальная ретушь лица','глянцевая ретушь','magazine face retouch','editorial skin retouching']){
  assert.equal(editorialRetouchRequested(brief),true);
  const p=buildPrompt('custom',brief);
  assert.ok(p.includes(EDITORIAL_RETOUCH_RULE));
  assert.match(p,/each visible face independently/);
  assert.match(p,/not keeping every source pixel/);
  assert.match(p,/realistic fine pores and microtexture/);
  assert.match(p,/preserve the existing scene/);
  assert.match(p,/IDENTITY LOCK/);
  assert.match(p,/Never substitute a generic model/);
 }
 assert.match(buildPrompt('magic','журнальная ретушь лиц','wolf','low'),/EXPLICIT EDITORIAL FACE RETOUCH/);
 assert.doesNotMatch(buildPrompt('custom','Мягкое освещение'),/EXPLICIT EDITORIAL FACE RETOUCH/);
 assert.equal(editorialRetouchRequested('без журнальной ретуши'),false);
 assert.equal(editorialRetouchRequested(['журнальная ретушь лиц','не ретушировать кожу']),false);
 assert.equal(editorialRetouchRequested(['без ретуши','журнальная ретушь лиц']),true);
 assert.equal(editorialRetouchRequested('не делать журнальную ретушь'),false);
 assert.equal(editorialRetouchRequested('without editorial retouching'),false);
});
