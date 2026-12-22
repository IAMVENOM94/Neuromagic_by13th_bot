import { Driver } from '@ydbjs/core';
import { query } from '@ydbjs/query';
import { MetadataCredentialsProvider } from '@ydbjs/auth/metadata';
import { MaxWallet } from './wallet.mjs';
import { ydbWalletStore } from './ydb-wallet.mjs';

// Accept only the dedicated cloud database, never connection strings supplied by clients.
export function validateYdbEndpoint(value){
  const u=new URL(value);
  if(u.protocol!=='grpcs:'||u.hostname!=='ydb.serverless.yandexcloud.net'||u.port!=='2135'||u.username||u.password||u.hash||
     u.searchParams.get('database')!=='/ru-central1/b1ggsoerpa1ccp4v3avh/etn6c5481a0f9kjlbgrt')throw new Error('Invalid MAX YDB endpoint');
  return u.href;
}
export function createRuntimeWallet(connectionString){
  const endpoint=validateYdbEndpoint(connectionString);
  const driver=new Driver(endpoint,{credentialsProvider:new MetadataCredentialsProvider(),'ydb.sdk.application':'neuromagic-max'});
  let initialized;
  async function get(){
    if(!initialized){
      initialized=driver.ready(AbortSignal.timeout(8000)).then(()=>{const sql=query(driver);return {wallet:new MaxWallet(ydbWalletStore(sql)),sql};});
      initialized.catch(()=>{initialized=undefined;});
    }
    return initialized;
  }
  return {
    async account(id){return (await get()).wallet.account(id);},
    async check(){
      const {sql}=await get();
      await sql`SELECT user_id FROM max_accounts WHERE user_id = CAST(${'0'} AS Utf8);
        SELECT job_id FROM max_jobs WHERE user_id = CAST(${'0'} AS Utf8);
        SELECT operation_id FROM max_ledger WHERE user_id = CAST(${'0'} AS Utf8);
        SELECT media_id FROM max_media WHERE user_id = CAST(${'0'} AS Utf8);`.timeout(5000);
      return true;
    },
    close(){driver.close();}
  };
}
