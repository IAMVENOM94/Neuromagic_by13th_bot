import {test} from 'node:test';
import assert from 'node:assert/strict';
import {serverless} from './test-support/serverless.mjs';

test('refunds: claw back unspent credits once, never re-credit, never go negative',async t=>{
 const app=await serverless();t.after(app.close);
 const {db,kv,messages}=app;
 const {api}=await import('./test-support/serverless.mjs');
 await kv.set('private:config',{openaiKey:'fixture',adminIds:[900],allowedIds:[900]});
 const handler=(await import('./tgcloud/handlers/message.js')).default;
 const payments=await import('./tgcloud/lib/payments.js');
 const refunds=await import('./tgcloud/lib/refunds.js');
 const {paidBalance}=await import('./tgcloud/lib/wallet.js');
 const {REFERRAL_BONUS_SQL}=await import('./tgcloud/lib/referralModel.js');
 const order=(id,uid,credits=5)=>db.run("INSERT INTO payment_orders VALUES(:id,:uid,'start',:credits,100,:now,'approved:q')",{':id':id,':uid':uid,':credits':credits,':now':Date.now()});
 const paid=(uid,id,charge)=>payments.recordReceipt({from:{id:uid},chat:{id:uid},successful_payment:{currency:'XTR',total_amount:100,invoice_payload:id,telegram_payment_charge_id:charge}});
 const refund=(uid,charge)=>handler({chat:{id:uid,type:'private'},refunded_payment:{currency:'XTR',total_amount:100,invoice_payload:'x',telegram_payment_charge_id:charge}});
 const spend=(uid,n,key)=>db.run("INSERT INTO wallet_events VALUES(:id,:uid,'generation',:d,'paid','job',1)",{':id':key,':uid':uid,':d':-n});
 const status=async charge=>(await db.get('SELECT status FROM payment_receipts WHERE charge_id=:c',{':c':charge})).status;

 // Partly spent purchase: only the remaining 3 are removed; replay is inert.
 await order('nm_31_a',31);await paid(31,'nm_31_a','charge-a');await spend(31,2,'d1');
 await refund(31,'charge-a');
 assert.equal(await paidBalance(31),0);
 assert.equal(await status('charge-a'),'refunded');
 assert.ok(messages.some(m=>m.chat_id===900&&m.text.includes('не списано: 2')));
 const sent=messages.length;
 await refund(31,'charge-a');await paid(31,'nm_31_a','charge-a');await payments.reconcileStars(900,'charge-a');
 assert.equal(await paidBalance(31),0);
 assert.equal(messages.filter(m=>m.chat_id===31).length,messages.slice(0,sent).filter(m=>m.chat_id===31).length);

 // Refund of an older purchase keeps balance from other purchases correct.
 await order('nm_32_a',32);await paid(32,'nm_32_a','charge-b');
 await order('nm_32_b',32);await paid(32,'nm_32_b','charge-c');
 await refunds.refundStars('charge-b');
 assert.equal(await paidBalance(32),5);

 // Duplicate charge on an already credited order takes nothing.
 await paid(32,'nm_32_b','charge-dup');
 await refunds.refundStars('charge-dup');
 assert.equal(await paidBalance(32),5);
 assert.equal((await db.get("SELECT status FROM payment_orders WHERE id='nm_32_b'")).status,'paid');

 // Refunded before settlement: the stored receipt can never credit later.
 await order('nm_33_a',33);
 await db.run("INSERT INTO payment_receipts VALUES('charge-d','nm_33_a',33,'XTR',100,5,'received',1)");
 await refunds.refundStars('charge-d');await payments.reconcileStars(900,'charge-d');
 assert.equal(await paidBalance(33),0);

 // Missed update is picked up from Telegram transaction history.
 await order('nm_34_a',34);await paid(34,'nm_34_a','charge-e');
 api.getStarTransactions=async()=>({transactions:[{id:'charge-e',amount:100,date:1,receiver:{type:'user',user:{id:34}}}]});
 assert.equal((await payments.recoverStarsHistory()).refunded,1);
 assert.equal((await payments.recoverStarsHistory()).refunded,0);
 assert.equal(await paidBalance(34),0);

 // Unknown charge only alerts the owner.
 await refund(31,'nope');
 assert.ok(messages.at(-1).text.includes('чек в базе не найден'));

 // YooKassa: owner only, preview first, then applied once; no referral bonus afterwards.
 await db.run("INSERT INTO external_orders VALUES('nr_35',35,'start',5,14900,'RUB','telegram_yookassa','paid',1)");
 await db.run("INSERT INTO external_receipts VALUES('yk-1','nr_35','telegram_yookassa',14900,'RUB','verified',1)");
 await db.run("INSERT INTO wallet_events VALUES('purchase:rub:nr_35',35,'purchase',5,'rub','yk-1',5)");
 await refunds.rubRefundCommand(35,'/rub_refund yk-1 confirm');
 await refunds.rubRefundCommand(900,'/rub_refund yk-1');
 assert.equal(await paidBalance(35),5);
 await refunds.rubRefundCommand(900,'/rub_refund yk-1 confirm');
 await refunds.rubRefundCommand(900,'/rub_refund yk-1 confirm');
 assert.equal(await paidBalance(35),0);
 await db.run("INSERT INTO referral_users VALUES(31,0,1)");
 await db.run("INSERT INTO referral_users VALUES(35,31,2)");
 assert.equal((await db.run(REFERRAL_BONUS_SQL,{':buyer':35,':inviter':0,':now':9})).rowsAffected,0);
});
