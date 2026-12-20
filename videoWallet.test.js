import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {VIDEO_HOLD_SQL,VIDEO_SETTLE_SQL,videoWalletKeys,BALANCE_SQL} from './tgcloud/lib/walletSql.js';
import {videoCreditSettlement} from './tgcloud/lib/nativeAdminModel.js';

test('video credit holds and terminal settlement are atomic, user scoped and idempotent',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  db.exec('CREATE TABLE wallet_events(id TEXT PRIMARY KEY,user_id INTEGER NOT NULL,kind TEXT NOT NULL,delta INTEGER NOT NULL,source TEXT NOT NULL,reference TEXT NOT NULL,created_at INTEGER NOT NULL)');
  const add=db.prepare('INSERT INTO wallet_events VALUES(?,?,?,?,?,?,?)');
  add.run('purchase-a',31,'purchase',20,'rub','a',0);
  add.run('purchase-b',32,'purchase',100,'rub','b',0);
  const a=videoWalletKeys(31,'a'.repeat(32)),b=videoWalletKeys(31,'b'.repeat(32));
  const balance=uid=>db.prepare(BALANCE_SQL).get({uid}).balance;
  const hold=(k,uid,credits)=>db.prepare(VIDEO_HOLD_SQL).run({hold:k.hold,uid,credits,job:k.job,now:1}).changes;
  const settle=(k,uid,charged)=>db.prepare(VIDEO_SETTLE_SQL).run({settle:k.settle,hold:k.hold,uid,charged,job:k.job,now:2}).changes;
  assert.equal(hold(a,31,14),1);assert.equal(balance(31),6);
  assert.equal(hold(a,31,14),0);assert.equal(hold(b,31,7),0);assert.equal(balance(31),6);
  assert.equal(videoCreditSettlement(14,'unknown',null),null);assert.equal(balance(31),6);
  const done=videoCreditSettlement(14,'completed',156.5);assert.equal(done.chargedCredits,11);
  assert.equal(settle(a,32,0),0);assert.equal(settle(a,31,15),0);assert.equal(settle(a,31,11),1);
  assert.equal(balance(31),9);assert.equal(settle(a,31,0),0);assert.equal(balance(31),9);assert.equal(balance(32),100);
  assert.equal(hold(b,31,9),1);assert.equal(balance(31),0);
  assert.equal(settle(b,31,0),1);assert.equal(settle(b,31,0),0);assert.equal(balance(31),9);
  const c=videoWalletKeys(31,'c'.repeat(32));assert.equal(hold(c,31,9),1);assert.equal(settle(c,31,9),1);assert.equal(settle(c,31,0),0);assert.equal(balance(31),0);
 }finally{db.close();}
});
