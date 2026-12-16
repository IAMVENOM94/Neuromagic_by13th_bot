import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {TREND_SQL,MONTH_TREND_SQL,REPEAT_PURCHASE_SQL,REPEAT_GENERATION_SQL,D7_SQL,REF_SUMMARY_SQL,REF_LEADERS_SQL,reportWindow,normalizeTrend,ratio,dayIndex} from './tgcloud/lib/adminOpsModel.js';
import {analyticsWorkbook,createXlsx} from './tgcloud/lib/adminOpsModel.js';
test('trends and referral cohort exclude test or uncredited purchases and keep currencies separate',()=>{
 const d=new DatabaseSync(':memory:');
 d.exec("CREATE TABLE payment_orders(id,user_id,package_id,stars,credits,status); CREATE TABLE payment_receipts(order_id,charge_id,user_id,currency,stars,credits,status); CREATE TABLE external_orders(id,user_id,package_id,amount_minor,credits,status,currency,provider); CREATE TABLE external_receipts(order_id,provider_payment_id,amount_minor,currency,provider,status); CREATE TABLE wallet_events(id,user_id,delta,kind,source,reference,created_at); CREATE TABLE referral_users(user_id,referrer_id,created_at); CREATE TABLE generation_metrics(id,created_at,delivered)");
 const now=Date.parse('2026-12-15T12:00Z'),w=reportWindow(7,now),p={since:w.since,until:w.until};
 const purchase=(id,uid,pack,at)=>{d.prepare("INSERT INTO payment_orders VALUES(?,?,?,?,?,'paid')").run(id,uid,pack,120,5);d.prepare("INSERT INTO payment_receipts VALUES(?,?,?,'XTR',120,5,'verified')").run(id,'c'+id,uid);d.prepare("INSERT INTO wallet_events VALUES(?,? ,5,'purchase','stars',?,?)").run('purchase:stars:'+id,uid,'c'+id,at);};
 purchase('a',2,'start',w.since-86400000);purchase('b',2,'start',now-86400000);purchase('c',3,'stars_test',now);
 d.prepare('INSERT INTO referral_users VALUES(?,?,?)').run(2,1,w.since);d.prepare('INSERT INTO referral_users VALUES(?,?,?)').run(3,1,w.since);
 const t=normalizeTrend(d.prepare(TREND_SQL).all(p),7,now);assert.equal(t.length,7);assert.equal(t.reduce((n,x)=>n+x.stars,0),120);
 assert.equal(d.prepare(REPEAT_PURCHASE_SQL).get(p).repeat_buyers,1);assert.equal(d.prepare(REF_SUMMARY_SQL).get(p).buyers,1);assert.equal(d.prepare(REF_LEADERS_SQL).all(p)[0].invited,2);
 assert.ok(normalizeTrend(d.prepare(MONTH_TREND_SQL).all({since:0,until:now}),0,now).length>=1);
 const old=(w.today-9)*86400000-10800000;
 for(const [id,at] of [['1:a',old],['1:b',old+7*86400000],['2:a',now-86400000],['2:b',now]])d.prepare('INSERT INTO generation_metrics VALUES(?,?,1)').run(id,at);
 assert.equal(d.prepare(D7_SQL).get({firstday:0,today:w.today,until:now}).returned,1);
 assert.equal(d.prepare(D7_SQL).get({firstday:0,today:w.today,until:now}).eligible,1);
 assert.equal(d.prepare(REPEAT_GENERATION_SQL).get({firstday:w.firstday,until:now}).returning_users,1);
 assert.equal(ratio(0,0),null);d.close();
});
test('xlsx is a real ZIP workbook with numeric cells and inert inline strings',()=>{
 const bytes=createXlsx([{name:'Сводка',rows:[['Название','Сумма'],['=unsafe()',10],['a<&',null]]}]);
 const b=Buffer.from(bytes);assert.equal(b.readUInt32LE(0),0x04034b50);assert.equal(b.readUInt32LE(b.length-22),0x06054b50);
 const entries={};let p=0;while(b.readUInt32LE(p)===0x04034b50){const size=b.readUInt32LE(p+18),nl=b.readUInt16LE(p+26),ex=b.readUInt16LE(p+28);const n=b.subarray(p+30,p+30+nl).toString();const at=p+30+nl+ex;entries[n]=b.subarray(at,at+size).toString();p=at+size;}
 assert.ok(entries['[Content_Types].xml']);assert.match(entries['xl/workbook.xml'],/Сводка/);const s=entries['xl/worksheets/sheet1.xml'];assert.match(s,/t="inlineStr"/);assert.match(s,/=unsafe\(\)/);assert.doesNotMatch(s,/<f>/);assert.match(s,/<v>10<\/v>/);assert.match(s,/a&lt;&amp;/);
});

import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
test('admin frontend parses and initializes once, preserving directory and analytics',()=>{
 const s=readFileSync(new URL('./admin-web/admin.js',import.meta.url),'utf8');
 assert.doesNotThrow(()=>new Script(s));
 assert.equal(s.split('tg?.ready();tg?.expand();if(memberMode)initMember();else load(0);').length-1,1);
 for(const fn of ['loadDirectory','loadAdvancedAnalytics','loadGenerationMetrics','renderEstimate','renderAdvanced'])assert.equal(s.split('function '+fn+'(').length-1,1);
});
