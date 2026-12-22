// Domain logic. All operations run in a SERIALIZABLE read-write transaction.
// No external AI/network calls are allowed inside the transaction.
export class WalletError extends Error {
  constructor(code){super(code);this.code=code;}
}
const fail=code=>{throw new WalletError(code);};
const validUser=id=>typeof id==='string' && /^[1-9][0-9]{0,19}$/.test(id);
const validKey=id=>typeof id==='string' && /^[a-zA-Z0-9_-]{1,100}$/.test(id);
const validUnits=n=>Number.isSafeInteger(n)&&n>=0&&n<=1_000_000_000;
function assertUser(id){if(!validUser(id))fail('INVALID_MAX_ID');}
function assertKey(id){if(!validKey(id))fail('INVALID_OPERATION_ID');}
function wallet(row){if(!row||!validUnits(row.paid)||!validUnits(row.bonus))fail('INVALID_WALLET');return row;}
function checkedAdd(a,b){const n=a+b;if(!validUnits(n))fail('INVALID_BALANCE');return n;}
const initial=()=>({paid:0,bonus:0});
export class MaxWallet {
  constructor(store){this.store=store;}
  async account(userId){
    assertUser(userId);
    return this.store.transaction(async tx=>{
      const existing=await tx.getAccount(userId);
      if(existing)return wallet(existing);
      const account=initial();
      await tx.putAccount(userId,account);
      return account;
    });
  }
  // Internal trusted service only. Payment verification and admin auth
  // must happen before credit is called. No public credit endpoint.
  async credit(userId,operationId,{paid=0,bonus=0}={}){
    assertUser(userId);assertKey(operationId);
    if(!validUnits(paid)||!validUnits(bonus)||paid+bonus===0)fail('INVALID_CREDIT');
    return this.store.transaction(async tx=>{
      const key='credit:'+operationId;
      const previous=await tx.getLedger(userId,key);
      const account=wallet(await tx.getAccount(userId)||initial());
      if(previous){
        if(previous.kind!=='credit'||previous.paid!==paid||previous.bonus!==bonus)fail('IDEMPOTENCY_CONFLICT');
        return {account,duplicate:true};
      }
      const updated={paid:checkedAdd(account.paid,paid),bonus:checkedAdd(account.bonus,bonus)};
      await tx.putAccount(userId,updated);
      await tx.putLedger(userId,key,{kind:'credit',paid,bonus});
      return {account:updated,duplicate:false};
    });
  }
  // Cost is supplied by the backend's trusted pricing configuration, never the client.
  async reserve(userId,jobId,{kind,request,cost,allowBonus=false}={}){
    assertUser(userId);assertKey(jobId);
    if(!['photo','video'].includes(kind)||!validUnits(cost)||cost<1||typeof request==='undefined'||typeof allowBonus!=='boolean')fail('INVALID_JOB');
    let body;
    try{body=JSON.stringify(request);}catch{fail('INVALID_JOB');}
    if(typeof body!=='string'||body.length>16000)fail('INVALID_JOB');
    // Free introductory units are not a video payment source.
    const useBonus=kind==='photo'&&allowBonus;
    return this.store.transaction(async tx=>{
      const existing=await tx.getJob(userId,jobId);
      if(existing){
        if(existing.kind!==kind||existing.request!==body||existing.paid+existing.bonus!==cost||(!useBonus&&existing.bonus>0))fail('IDEMPOTENCY_CONFLICT');
        return {job:existing,duplicate:true};
      }
      const account=wallet(await tx.getAccount(userId)||initial());
      const bonus=useBonus?Math.min(account.bonus,cost):0;
      const paid=cost-bonus;
      if(account.paid<paid)fail('INSUFFICIENT_FUNDS');
      const job={kind,request:body,status:'reserved',paid,bonus};
      await tx.putAccount(userId,{paid:account.paid-paid,bonus:account.bonus-bonus});
      await tx.putJob(userId,jobId,job);
      await tx.putLedger(userId,'reserve:'+jobId,{kind:'reserve',paid:-paid,bonus:-bonus});
      return {job,duplicate:false};
    });
  }
  // A worker claims a job once. If it crashes after starting a provider call,
  // reconcile provider status before issuing another call or refunding.
  async claim(userId,jobId){
    assertUser(userId);assertKey(jobId);
    return this.store.transaction(async tx=>{
      const job=await tx.getJob(userId,jobId);
      if(!job)fail('JOB_NOT_FOUND');
      if(job.status!=='reserved')return {job,claimed:false};
      const next={...job,status:'running'};
      await tx.putJob(userId,jobId,next);
      return {job:next,claimed:true};
    });
  }
  // Only for trusted worker outcomes. Unknown upstream outcome MUST stay running.
  async settle(userId,jobId,outcome){
    assertUser(userId);assertKey(jobId);
    if(!['succeeded','failed','cancelled'].includes(outcome))fail('INVALID_OUTCOME');
    return this.store.transaction(async tx=>{
      const job=await tx.getJob(userId,jobId);
      if(!job)fail('JOB_NOT_FOUND');
      if(job.status===outcome)return {job,duplicate:true};
      if(outcome==='cancelled'?job.status!=='reserved':job.status!=='running')fail('INVALID_TRANSITION');
      if(outcome!=='succeeded'){
        const account=wallet(await tx.getAccount(userId));
        await tx.putAccount(userId,{paid:checkedAdd(account.paid,job.paid),bonus:checkedAdd(account.bonus,job.bonus)});
        await tx.putLedger(userId,'refund:'+jobId,{kind:'refund',paid:job.paid,bonus:job.bonus});
      }
      const next={...job,status:outcome};
      await tx.putJob(userId,jobId,next);
      return {job:next,duplicate:false};
    });
  }
}
