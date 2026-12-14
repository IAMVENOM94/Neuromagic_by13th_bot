import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {configuredUsers,userDirectoryQueries,pageInfo,userBalanceText,usersPageRows,telegramUsername,usernameLabel} from './tgcloud/lib/adminUsersModel.js';
import {commandsFor} from './tgcloud/lib/commandModel.js';
test('admin directory includes registered, historical buyers and configured users without duplication',()=>{
 const db=new DatabaseSync(':memory:');
 for(const table of ['referral_users','payment_orders','payment_receipts','external_orders','order_requests','archive_items'])db.exec('CREATE TABLE '+table+'(user_id INTEGER)');
 db.exec('CREATE TABLE wallet_events(user_id INTEGER,delta INTEGER); INSERT INTO referral_users VALUES(11),(12); INSERT INTO wallet_events VALUES(11,5),(11,-1),(13,15); INSERT INTO payment_orders VALUES(11),(14); INSERT INTO external_orders VALUES(15); INSERT INTO archive_items VALUES(16);');
 const queries=userDirectoryQueries(configuredUsers({allowedIds:[11,17,17,18],adminIds:[18]},{pilotIds:[19]}));
 assert.equal(db.prepare(queries.count).get().n,9);
 const rows=db.prepare(queries.page).all({limit:8,offset:0});
 assert.deepEqual(rows.map(r=>r.user_id),[11,12,13,14,15,16,17,18]);
 assert.equal(rows[0].paid,4);assert.equal(rows[1].paid,0);
 assert.equal(db.prepare(queries.page).all({limit:8,offset:8})[0].user_id,19);
 db.close();
});
test('directory shows true wallet total and quota, handles storage failure, and exposes commands only to admins',()=>{
 const now=Date.UTC(2026,11,14,10);
 assert.match(userBalanceText(11,{testCredits:4,completed:1},3,false,now),/Всего: 7/);
 assert.match(userBalanceText(11,{testCredits:4,completed:1},3,false,now),/Доступно: 7/);
 assert.match(userBalanceText(11,{},0,true,now),/без лимита/);
 assert.match(userBalanceText(11,undefined,3),/временно недоступен/);
 assert.deepEqual(pageInfo(99,9),{page:1,pages:2,offset:8});
 assert.equal(usersPageRows(0,2)[0][0].callback_data,'admin_users:1');
 assert.equal(commandsFor('admin').some(c=>c.command==='users'),true);
 assert.equal(commandsFor('member').some(c=>c.command==='users'),false);
 assert.equal(commandsFor('visitor').some(c=>c.command==='users'),false);
});

test('username is shown with real id and balance, removed usernames and lookup failures are distinct',()=>{
 assert.deepEqual(telegramUsername({id:11,username:'artist_13'},11),{username:'artist_13'});
 assert.deepEqual(telegramUsername({id:11},11),{username:''});
 assert.equal(telegramUsername({id:12,username:'wrong'},11),null);
 assert.equal(telegramUsername({id:11,is_bot:true},11),null);
 assert.equal(usernameLabel(null),'Username неизвестен');
 assert.equal(usernameLabel({username:''}),'Без username');
 assert.match(usernameLabel({username:'old_name',cached:true}),/последний известный/);
 assert.match(userBalanceText(11,{testCredits:4},15,false,0,{username:'artist_13'}),/@artist_13\nID: 11[\s\S]*Всего: 19/);
 assert.doesNotMatch(userDirectoryQueries([11,'12);DROP TABLE wallet_events',NaN]).page,/DROP/);
});
