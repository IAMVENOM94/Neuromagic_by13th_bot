import {kv} from 'sdk';
import {adminIds} from '../lib/accountModel.js';
import {readAdminDashboard} from '../lib/nativeAdminData.js';
export default async function(){
 const ids=adminIds(await kv.get('private:config',{consistent:true}));
 if(!ids.length)throw Error('ADMIN_MISSING');
 let denied=false;
 try{await readAdminDashboard({userId:ids[0]},{});}catch(e){if(e?.parameters?.code==='ADMIN_DENIED'||e?.message==='Доступ только администраторам.')denied=true;else throw e;}
 if(!denied)throw Error('ADMIN_AUTH_FAILED');
 // Simulated authenticated context from the trusted CLI smoke test, never a public input.
 const result=await readAdminDashboard({page:0},{initData:{user:{id:ids[0]}}});
 if(!Number.isSafeInteger(result.userCount)||!Array.isArray(result.users)||result.users.length>20)throw Error('ADMIN_DATA_INVALID');
 // Never log individual user IDs, names, balances or credentials.
 return {nativeAdminReady:true,unauthenticatedDenied:denied,userCount:result.userCount,rows:result.users.length};
}
