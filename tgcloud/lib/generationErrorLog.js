import {db} from 'sdk';
import {errorEntry,ERROR_INSERT_SQL,ERROR_PRUNE_SQL,ERROR_TTL_MS} from './adminOpsModel.js';
// Best-effort logging must never prevent unlock, delivery, or refund.
// No raw exceptions, photos, prompts, file IDs or provider IDs are stored.
export async function recordGenerationError(uid,mid,code){
 const entry=errorEntry(uid,String(mid),code);
 if(!entry)return;
 try{await db.run(ERROR_INSERT_SQL,entry);}catch{}
 try{await db.run(ERROR_PRUNE_SQL,{':since':Date.now()-ERROR_TTL_MS});}catch{}
}
