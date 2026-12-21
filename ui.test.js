import test from 'node:test';
import assert from 'node:assert/strict';
import {renderScreenWith,styleInfo,memberRows,STYLE_INFO} from './tgcloud/lib/uiModel.js';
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
 assert.deepEqual(member.filter(b=>b.callback_data).map(b=>b.callback_data),['generation_reset']);
 assert.equal(admin.length,6);assert.ok(admin.some(b=>b.callback_data==='admin_web'));assert.ok(admin.some(b=>b.callback_data==='admin'));
 assert.ok(!member.some(b=>['admin','admin_web'].includes(b.callback_data)));
});

import {welcomeText,BRAND_BANNER_URL,BRAND_BANNER_KEY,BRAND_BANNER_REVISION,bundledWelcomeBytes,cachedWelcomeId,welcomePhotoFileId,renderHomeWith} from './tgcloud/lib/uiModel.js';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
test('welcome caption is compact, scoped to the visitor, and preserves archive notice and recovery commands',()=>{
 const raw={completed:77,testCredits:5};
 const member=welcomeText({member:true,account:raw,paid:3}),admin=welcomeText({member:true,account:raw,paid:3,admin:true}),unknown=welcomeText({member:true,account:raw,paid:null}),visitor=welcomeText({account:raw,paid:3,admin:true});
 for(const text of [member,admin,unknown]){
  assert.ok(text.length<600,'Telegram photo caption has room for diagnostics');
  assert.match(text,/Готовых работ: 77/);
  for(const command of ['/archive','/photo','/shop','/status','/paysupport','/commands'])assert.ok(text.includes(command));
  assert.match(text,/Яндекс Диск/);
  assert.match(text,/автоматически сохраняются/);
  assert.match(text,/если ты не отключил сохранение/);
 }
 assert.match(member,/Баланс: 8 кр\./);assert.match(member,/Бесплатные и подарочные: 5 · Кошелёк: 3/);
 assert.match(admin,/Администратор · генерации бесплатно/);assert.doesNotMatch(admin,/Баланс: 8/);
 assert.match(unknown,/Баланс: не удалось загрузить/);assert.doesNotMatch(unknown,/Баланс: 5 кр/);
 assert.match(visitor,/витрина/i);assert.doesNotMatch(visitor,/Администратор|77|Баланс:/);
});
test('brand banner is a bundled valid JPEG and separately cached',()=>{
 const jpeg=readFileSync(new URL('./admin-web/neuromagic-welcome.jpg',import.meta.url));
 assert.deepEqual([...jpeg.subarray(0,3)],[255,216,255]);assert.ok(jpeg.length>10000&&jpeg.length<1024*1024);
 assert.match(BRAND_BANNER_URL,/^https:\/\/[^/]+\.tgcloud\.ai\/neuromagic-welcome\.jpg\?v=2$/);
 assert.notEqual(BRAND_BANNER_KEY,'studio:disk-banner:v2');
 assert.notEqual(BRAND_BANNER_KEY,'studio:brand-banner:v1');
 assert.deepEqual(Buffer.from(bundledWelcomeBytes()),jpeg);
 assert.equal(createHash('sha256').update(jpeg).digest('hex'),BRAND_BANNER_REVISION);
 assert.equal(cachedWelcomeId({fileId:'old-disk'}),null);
 assert.equal(cachedWelcomeId({revision:'outdated',fileId:'old-brand'}),null);
 assert.equal(cachedWelcomeId({revision:BRAND_BANNER_REVISION,fileId:'current-brand'}),'current-brand');
 assert.equal(welcomePhotoFileId({result:{photo:[{file_id:'small'},{file_id:'large'}]}}),'large');
 assert.equal(welcomePhotoFileId({text:'menu'}),null);
});
test('welcome banner renderer preserves active buttons when photo fails',async()=>{
 const text=welcomeText({member:true,account:{completed:77,testCredits:1},paid:2}),rows=memberRows(true),calls=[];
 const api={sendPhoto:async p=>{calls.push(['photo',p]);throw Error('photo unavailable');},sendMessage:async p=>{calls.push(['text',p]);return {message_id:7,text:p.text};}};
 await renderHomeWith(api,123,text,rows,null,'branded-photo');
 assert.deepEqual(calls.map(x=>x[0]),['photo','text']);
 assert.deepEqual(calls[0][1].reply_markup,calls[1][1].reply_markup);
 assert.equal(calls[1][1].text,text);
});
test('a rejected cached banner retries once with bundled bytes, and never uses old Disk artwork',async()=>{
 const text=welcomeText({member:true}),rows=memberRows(),calls=[],fresh={bytes:bundledWelcomeBytes()};
 const api={editMessageMedia:async p=>{calls.push(['edit',p]);throw Error('wrong file identifier');},sendPhoto:async p=>{calls.push(['photo',p]);if(p.photo==='stale')throw Error('wrong file identifier');return {message_id:43,photo:[{file_id:'new'}]};},deleteMessage:async p=>calls.push(['delete',p])};
 const result=await renderHomeWith(api,123,text,rows,42,'stale',()=>fresh);
 assert.equal(welcomePhotoFileId(result),'new');
 assert.deepEqual(calls.map(x=>x[0]),['edit','photo','photo','delete']);
 assert.equal(calls[2][1].photo,fresh);assert.equal(calls[2][1].caption,text);assert.deepEqual(calls[2][1].reply_markup.inline_keyboard,rows);
 assert.equal(calls[3][1].message_id,42);
});
test('fresh binary uploads are sent as top-level attachments rather than nested edit payloads',async()=>{
 const fresh={bytes:bundledWelcomeBytes()},calls=[],rows=memberRows(true);
 const api={editMessageMedia:async()=>{throw Error('must not edit binary');},sendPhoto:async p=>{calls.push(p);return {message_id:43,photo:[{file_id:'new'}]};},deleteMessage:async()=>{}};
 await renderHomeWith(api,123,'same text',rows,42,fresh);
 assert.equal(calls.length,1);assert.equal(calls[0].photo,fresh);assert.equal(calls[0].caption,'same text');
});
