import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {referralLink,parseReferrer,referralRows,REGISTER_REFERRAL_SQL,REFERRAL_STATS_SQL,REFERRAL_ADMIN_SQL} from './tgcloud/lib/referralModel.js';
test('valid personalized Telegram links, self-invite and malformed payload rejected',()=>{
 assert.equal(referralLink(123),'https://t.me/Neuromagic_by13th_bot?start=ref_123');
 assert.equal(parseReferrer('/start ref_123',456),123);
 for(const input of ['/start ref_456','/start ref_0','/start ref_0123','/start ref_9999999999999999','/start ref_123 extra','/start shop','/start ref_-4'])assert.equal(parseReferrer(input,456),0);
 assert.ok(referralRows(123)[0][0].url.includes(encodeURIComponent(referralLink(123))));
});
test('immutable first-touch referral; duplicate, existing customer, unknown inviter and repeat payments do not inflate stats',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE referral_users(user_id INTEGER PRIMARY KEY,referrer_id INTEGER NOT NULL,created_at INTEGER NOT NULL); CREATE TABLE wallet_events(user_id INTEGER,kind TEXT,source TEXT,reference TEXT); CREATE TABLE payment_receipts(user_id INTEGER,status TEXT,currency TEXT);');
 const add=(uid,ref=0)=>db.prepare(REGISTER_REFERRAL_SQL).run({uid,ref,now:1});
 add(100);add(200,100);add(200,100);add(300,100);add(200,300);add(400,400);add(500,999);
 add(600);add(600,100);
 db.exec("INSERT INTO wallet_events(user_id,kind,source) VALUES(700,'purchase','stars'); INSERT INTO payment_receipts VALUES(800,'verified','XTR');");
 add(700,100);add(800,100);
 db.exec("INSERT INTO payment_receipts VALUES(200,'verified','XTR'),(200,'verified','XTR'),(300,'review','XTR');");
 const stats=db.prepare(REFERRAL_STATS_SQL).get({uid:100});
 assert.equal(stats.invited,2);assert.equal(stats.buyers,1);
 const global=db.prepare(REFERRAL_ADMIN_SQL).get();
 assert.equal(global.users,8);assert.equal(global.invited,2);assert.equal(global.buyers,1);
 assert.equal(db.prepare('SELECT referrer_id FROM referral_users WHERE user_id=200').get().referrer_id,100);
 db.close();
});
