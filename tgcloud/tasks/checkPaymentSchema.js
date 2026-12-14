import {db,kv,cache} from 'sdk';
import {withEconomyLock,budgetRetryDelay} from '../lib/budgetContention.js';
import {configuredUsers,userDirectoryQueries,USER_PAGE_SIZE} from '../lib/adminUsersModel.js';
import {economyPolicy} from '../lib/economy.js';
import {recoverStarsHistory} from '../lib/payments.js';
import {STARS_AUDIT_SQL,summarizeStarsAudit} from '../lib/starsAuditModel.js';
import {activateProductionStars} from '../lib/economy.js';
import {rubSettings} from '../lib/rubTelegram.js';
import {grantWelcomeStored} from '../lib/welcomeStore.js';
import {reconcileReferralBonuses} from '../lib/referrals.js';
import {LEDGER_TTL,storageSafe,reserveGlobal,settleGlobal,summarize,unmeteredAdmission} from '../lib/economyModel.js';
export default async function(){
 const o=await db.get('SELECT count(*) AS n FROM payment_orders');
 const r=await db.get('SELECT count(*) AS n FROM payment_receipts');
 const e=await db.get('SELECT count(*) AS n FROM external_orders');
 const er=await db.get('SELECT count(*) AS n FROM external_receipts');
 const w=await db.get('SELECT count(*) AS n FROM wallet_events');
 const q=await db.get('SELECT count(*) AS n FROM order_requests');
 if(!Number.isSafeInteger(q?.n)||!Number.isSafeInteger(w?.n)||!Number.isSafeInteger(e?.n)||!Number.isSafeInteger(er?.n)||!Number.isSafeInteger(o?.n)||!Number.isSafeInteger(r?.n))throw Error('PAYMENT_SCHEMA_UNAVAILABLE');
 // Exercise the real runtime storage with an isolated synthetic ledger.
 // Does not consume any user or global generation quota; no external API.
 const key='smoke:budget:'+Date.now()+':'+Math.floor(Math.random()*1000000);
 try{
  if(!await cache.add(key,'1',{ttl:30}))throw Error('BUDGET_SMOKE_LOCK');
  const now=Date.now(),r=reserveGlobal(null,{cap:2,reserveCents:20,budgetCents:40},'smoke:1',now);
  if(!r.ok)throw Error('BUDGET_SMOKE_RESERVE');
  await kv.set(key,storageSafe(r.ledger),{ttl:LEDGER_TTL});
  const saved=await kv.get(key,{consistent:true});
  if(summarize(saved,r.day).requests!==1)throw Error('BUDGET_SMOKE_READ');
  const settled=settleGlobal(saved,r.day,'smoke:1',{status:'completed',usage:{total_tokens:10}});
  await kv.set(key,storageSafe(settled.ledger),{ttl:LEDGER_TTL});
  const report=summarize(await kv.get(key,{consistent:true}),r.day);
  if(report.completed!==1||report.baseTokens!==10||report.imageReported!==0)throw Error('BUDGET_SMOKE_SETTLE');
 }finally{try{await kv.delete(key);}finally{await cache.delete(key);}}
 // Check contention on an isolated real cache lock, never production balance.
 const probe=key+':parallel';
 try{
  if(!await cache.add(probe,'first',{ttl:30}))throw Error('PARALLEL_PROBE_LOCK');
  const waiting=await withEconomyLock(cache,async()=>{throw Error('PARALLEL_PROBE_UNEXPECTED');},probe);
  if(waiting.acquired||budgetRetryDelay('busy',0)===null)throw Error('PARALLEL_PROBE_WAIT');
  await cache.delete(probe);
  const resumed=await withEconomyLock(cache,async()=>true,probe);
  if(!resumed.acquired||resumed.value!==true)throw Error('PARALLEL_PROBE_RESUME');
 }finally{await cache.delete(probe);}
 const archive=await db.get('SELECT count(*) AS n FROM archive_items');
 if(!Number.isSafeInteger(archive?.n))throw Error('ARCHIVE_SCHEMA_UNAVAILABLE');
 const referrals=await db.get('SELECT count(*) AS n FROM referral_users');
 if(!Number.isSafeInteger(referrals?.n))throw Error('REFERRAL_SCHEMA_UNAVAILABLE');
 await reconcileReferralBonuses();
 const welcomeKey='smoke:welcome:'+Date.now()+':'+Math.floor(Math.random()*1000000);
 const welcomeLock=welcomeKey+':lock';
 try{
  const first=await grantWelcomeStored({kv,cache},welcomeKey,welcomeLock);
  if(!first.granted||first.account.testCredits!==5)throw Error('WELCOME_SMOKE_GRANT');
  const second=await grantWelcomeStored({kv,cache},welcomeKey,welcomeLock);
  if(second.granted||second.account.testCredits!==5||!second.account.welcomeGranted)throw Error('WELCOME_SMOKE_REPLAY');
 }finally{try{await kv.delete(welcomeKey);}finally{await cache.delete(welcomeLock);}}
 const stars=await activateProductionStars();
 let starsRecovery;
 try{starsRecovery=await recoverStarsHistory();}catch{starsRecovery={apiReady:false};}
 const starsAudit=summarizeStarsAudit(await db.all(STARS_AUDIT_SQL));
 const directory=userDirectoryQueries(configuredUsers(await kv.get('private:config',{consistent:true}),await economyPolicy()));
 const users=await db.get(directory.count);
 const page=await db.all(directory.page,{':limit':USER_PAGE_SIZE,':offset':0});
 if(!Number.isSafeInteger(users?.n)||!Array.isArray(page)||page.length!==Math.min(users.n,USER_PAGE_SIZE))throw Error('USER_DIRECTORY_UNAVAILABLE');
 return {unmeteredProduction:unmeteredAdmission(await economyPolicy()),parallelBudgetReady:true,userDirectoryReady:true,userCount:users.n,starsAudit,schemaReady:true,budgetStorageReady:true,archiveSchemaReady:true,referralSchemaReady:true,welcomeStorageReady:true,starsRecovery,rubEnabled:!!(await rubSettings())?.enabled,stars};
}
