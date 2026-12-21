import test from 'node:test';
import assert from 'node:assert/strict';
import {renderScreenWith,styleInfo,memberRows,STYLE_INFO,memberHomeText,guidePage,guideAction} from './tgcloud/lib/uiModel.js';
import {publicAction,publicRows} from './tgcloud/lib/catalogModel.js';
import {styles} from './tgcloud/lib/styles.js';
test('all actual collections have safe public detail screens',()=>{
 assert.deepEqual(Object.keys(STYLE_INFO).sort(),Object.keys(styles).sort());
 for(const key of Object.keys(styles)){assert.ok(styleInfo(key));assert.equal(publicAction('style_info:'+key),true);}
 for(const key of ['constructor','__proto__','bad']){assert.equal(styleInfo(key),null);assert.equal(publicAction('style_info:'+key),false);}
 assert.ok(publicRows().flat().every(b=>publicAction(b.callback_data)));
 assert.equal(memberRows(false).flat().some(b=>b.callback_data==='admin'),false);
 assert.equal(memberRows(true).flat().some(b=>b.callback_data==='admin'),true);
 assert.equal(publicAction('create'),false);
});
test('navigation edits current screen, falls back on stale messages and does not duplicate unchanged screen',async()=>{
 const log=[];const rows=[[{text:'Home',callback_data:'public_menu'}]];
 const api={editMessageText:async p=>{log.push(['edit',p]);},sendMessage:async p=>{log.push(['send',p]);}};
 await renderScreenWith(api,123,'hello',rows,42);
 assert.equal(log.length,1);assert.equal(log[0][0],'edit');assert.equal(log[0][1].message_id,42);
 api.editMessageText=async()=>{throw Error('message is not modified');};
 await renderScreenWith(api,123,'hello',rows,42);assert.equal(log.length,1);
 api.editMessageText=async()=>{throw Error('message not found');};
 await renderScreenWith(api,123,'hello',rows,42);assert.equal(log[1][0],'send');assert.equal(log[1][1].chat_id,123);
 await renderScreenWith(api,123,'hello',rows);assert.equal(log[2][0],'send');assert.equal(log[2][1].message_id,undefined);
});

import {paymentRows,miniAppUrl,starsRows,previewRows,starsTopupButton,packageRows} from './tgcloud/lib/shopModel.js';
test('payment chooser exposes two methods, previews only in admin submenu and configured Mini App',()=>{
 const rows=paymentRows();assert.deepEqual(rows.slice(0,2).map(r=>r[0].callback_data),['shop_stars','shop_rub']);
 assert.ok(rows.slice(0,2).every(r=>publicAction(r[0].callback_data)));
 assert.ok(!rows.flat().some(b=>String(b.callback_data).startsWith('invoice_preview:')));
 assert.ok(!starsRows().flat().some(b=>String(b.callback_data).startsWith('invoice_preview:')));
 assert.equal(previewRows().filter(r=>r[0].callback_data.startsWith('invoice_preview:')).length,4);
 assert.ok(!paymentRows({paymentsMiniAppUrl:'https://pay.example.com/miniapp'}).flat().some(b=>b.web_app));
 for(const a of ['http://pay.example.com/miniapp','https://evil.example.com@pay.example.com/miniapp','https://127.0.0.1/miniapp','https://localhost/miniapp','https://pay.example.com/miniapp?token=foo','https://pay.example.com/other'])assert.equal(miniAppUrl(a),null);
});

import {starsPackages} from './tgcloud/lib/paymentModel.js';
test('package offers official Telegram top-up without changing payment callback',()=>{
 for(const p of starsPackages){
  const rows=packageRows(p,true);
  assert.equal(rows[0][0].url,'tg://stars_topup?balance='+p.stars);
  assert.equal(rows[1][0].callback_data,'stars_buy:'+p.id);
  assert.equal(packageRows(p,true,true)[0][0].url,'https://t.me/PremiumBot');
  assert.ok(!packageRows(p,false).flat().some(b=>b.url||String(b.callback_data).startsWith('stars_buy:')));
 }
 for(const v of [0,-1,1.5,'120'])assert.throws(()=>starsTopupButton(v));
});

test('member home is a compact Mini App entry with recovery and admin-only controls',()=>{
 const member=memberRows(false).flat(),admin=memberRows(true).flat();
 assert.equal(member.length,4);assert.equal(member[0].text,'✦ Открыть Нейромагию');
 assert.ok(member[0].web_app.url.includes('view=profile'));
 assert.ok(member.some(b=>b.web_app?.url.endsWith('&tab=wallet')));assert.ok(member.some(b=>b.web_app?.url.endsWith('&tab=more')));
 assert.deepEqual(member.filter(b=>b.callback_data).map(b=>b.callback_data),['guide']);
 assert.equal(admin.length,6);assert.ok(admin.some(b=>b.callback_data==='admin_web'));assert.ok(admin.some(b=>b.callback_data==='admin'));
 assert.ok(!member.some(b=>['admin','admin_web'].includes(b.callback_data)));
});


test('home stays within banner caption limit and discloses archive for all member roles',()=>{
 for(const admin of [false,true])for(const paid of [null,7]){
  const caption=memberHomeText({testCredits:5,completed:77},paid,admin);
  assert.ok(caption.length<=1024);assert.ok(caption.includes('Яндекс Диск'));assert.ok(caption.includes('/archive'));
  assert.ok(caption.includes('77'));
  if(!admin)assert.ok(caption.includes(paid===null?'баланс уточняется':'Доступно: 12'));
 }
});
test('guide routes are public, bounded and role-aware; recovery remains available',()=>{
 const index=guidePage();
 assert.equal(index.rows.length,7);
 for(const row of index.rows.slice(0,-1)){
  const data=row[0].callback_data;assert.ok(guideAction(data));assert.ok(publicAction(data));
  const page=guidePage(data.slice(6),false);
  assert.ok(page.text.length<4096);assert.ok(page.rows.flat().every(b=>publicAction(b.callback_data)));
 }
 for(const bad of ['guide:__proto__','guide:constructor','guide:private'])assert.equal(publicAction(bad),false);
 assert.ok(guidePage('troubleshooting',true).rows.flat().some(b=>b.callback_data==='generation_reset'));
 assert.ok(!guidePage('troubleshooting',false).rows.flat().some(b=>b.callback_data==='generation_reset'));
 assert.ok(guidePage('privacy',true).rows.flat().some(b=>b.callback_data==='archive'));
});
