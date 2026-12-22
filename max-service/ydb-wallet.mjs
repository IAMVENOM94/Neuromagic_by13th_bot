// Adapter for @ydbjs/query's tagged-template interface.
// Inject the live query(driver) only after schema and IAM smoke tests.
const one=(results)=>results[0]?.[0]??null;
const num=value=>{
  const n=Number(value);
  if(!Number.isSafeInteger(n))throw new Error('Invalid stored units');
  return n;
};
export function ydbWalletStore(sql){
  if(typeof sql?.begin!=='function')throw new Error('YDB transaction API required');
  return {transaction:fn=>sql.begin({isolation:'serializableReadWrite',idempotent:true,timeout:12000},async q=>fn({
    async getAccount(id){
      const row=one(await q`SELECT paid_units, bonus_units FROM max_accounts WHERE user_id = CAST(${id} AS Utf8)`);
      return row?{paid:num(row.paid_units),bonus:num(row.bonus_units)}:null;
    },
    async putAccount(id,account){
      const exists=one(await q`SELECT user_id FROM max_accounts WHERE user_id=CAST(${id} AS Utf8)`);
      if(exists){
        await q`UPDATE max_accounts SET paid_units=CAST(${BigInt(account.paid)} AS Int64), bonus_units=CAST(${BigInt(account.bonus)} AS Int64)
          WHERE user_id=CAST(${id} AS Utf8)`;
      }else{
        await q`INSERT INTO max_accounts (user_id,paid_units,bonus_units,created_at)
          VALUES (CAST(${id} AS Utf8),CAST(${BigInt(account.paid)} AS Int64),CAST(${BigInt(account.bonus)} AS Int64),CurrentUtcTimestamp())`;
      }
    },
    async getJob(id,key){
      const row=one(await q`SELECT kind,status,request_json,paid_units,bonus_units FROM max_jobs
        WHERE user_id=CAST(${id} AS Utf8) AND job_id=CAST(${key} AS Utf8)`);
      return row?{kind:row.kind,status:row.status,request:row.request_json,paid:num(row.paid_units),bonus:num(row.bonus_units)}:null;
    },
    async putJob(id,key,job){
      const exists=one(await q`SELECT job_id FROM max_jobs WHERE user_id=CAST(${id} AS Utf8) AND job_id=CAST(${key} AS Utf8)`);
      if(exists){
        await q`UPDATE max_jobs SET status=CAST(${job.status} AS Utf8),updated_at=CurrentUtcTimestamp()
          WHERE user_id=CAST(${id} AS Utf8) AND job_id=CAST(${key} AS Utf8)`;
      }else{
        await q`INSERT INTO max_jobs (user_id,job_id,kind,status,request_json,paid_units,bonus_units,created_at,updated_at)
          VALUES (CAST(${id} AS Utf8),CAST(${key} AS Utf8),CAST(${job.kind} AS Utf8),CAST(${job.status} AS Utf8),CAST(${job.request} AS Utf8),
            CAST(${BigInt(job.paid)} AS Int64),CAST(${BigInt(job.bonus)} AS Int64),CurrentUtcTimestamp(),CurrentUtcTimestamp())`;
      }
    },
    async getLedger(id,key){
      const row=one(await q`SELECT kind,paid_delta,bonus_delta FROM max_ledger WHERE user_id=CAST(${id} AS Utf8) AND operation_id=CAST(${key} AS Utf8)`);
      return row?{kind:row.kind,paid:num(row.paid_delta),bonus:num(row.bonus_delta)}:null;
    },
    async putLedger(id,key,row){
      await q`INSERT INTO max_ledger (user_id,operation_id,kind,paid_delta,bonus_delta,created_at)
      VALUES (CAST(${id} AS Utf8),CAST(${key} AS Utf8),CAST(${row.kind} AS Utf8),CAST(${BigInt(row.paid)} AS Int64),CAST(${BigInt(row.bonus)} AS Int64),CurrentUtcTimestamp())`;
    }
  }))}
}
