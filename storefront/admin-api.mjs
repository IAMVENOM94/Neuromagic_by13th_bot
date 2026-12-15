import {timingSafeEqual} from 'node:crypto';
import {validAdminSecret,validateSnapshot,ADMIN_SNAPSHOT_TTL} from '../tgcloud/lib/adminSnapshotModel.js';
export function createAdminApi({adminIds=[],syncSecret,now=Date.now}={}){
 const ids=new Set(adminIds.filter(x=>Number.isSafeInteger(x)&&x>0)),enabled=ids.size>0&&validAdminSecret(syncSecret);
 const snapshots=new Map();
 function expire(){const t=now();for(const [id,s] of snapshots)if(t-s.generatedAt>ADMIN_SNAPSHOT_TTL)snapshots.delete(id);}
 return {
  enabled,
  publish(auth,data){
   if(!enabled)return {status:503,data:{error:'ADMIN_NOT_CONFIGURED'}};
   const actual=Buffer.from(typeof auth==='string'?auth:''),expected=Buffer.from('Bearer '+syncSecret);
   if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return {status:403,data:{error:'ADMIN_SYNC_DENIED'}};
   const s=validateSnapshot(data,now());if(!s||!ids.has(s.owner))return {status:400,data:{error:'INVALID_SNAPSHOT'}};
   expire();const old=snapshots.get(s.owner);
   if(old&&s.generatedAt<=old.generatedAt)return {status:409,data:{error:'STALE_SNAPSHOT'}};
   snapshots.set(s.owner,s);
   return {status:200,data:{ok:true}};
  },
  read(identity){
   if(!identity)return {status:401,data:{error:'TELEGRAM_AUTH_REQUIRED'}};
   if(!enabled||!ids.has(identity.userId))return {status:403,data:{error:'ADMIN_DENIED'}};
   expire();const s=snapshots.get(identity.userId);
   if(!s)return {status:409,data:{error:'SNAPSHOT_REQUIRED'}};
   const {owner,...data}=s;
   return {status:200,data};
  }
 };
}
