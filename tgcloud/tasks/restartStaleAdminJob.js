import {cache,kv} from 'sdk';
import {adminIds} from '../lib/accountModel.js';
import {releaseStaleSubmission} from '../lib/staleSubmission.js';
// One-time operator-authorized maintenance for the reported stale task.
// The target owner is resolved from the private configuration, never hardcoded.
export default async function(){
 const ids=adminIds(await kv.get('private:config'));
 if(ids.length!==1)return {restart:'admin_not_unique',newRequest:false};
 const result=await releaseStaleSubmission({cache,kv},ids[0],'221');
 return {restart:result,newRequest:false};
}
