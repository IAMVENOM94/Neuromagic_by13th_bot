import {adminIds} from './accountModel.js';
export const ADMIN_WEB_URL='https://app9066784995.tgcloud.ai/';
export const ADMIN_PAGE_SIZE=20;
export function authorizedAdmin(cfg,ctx){
 const u=ctx?.initData?.user;
 return Number.isSafeInteger(u?.id)&&u.id>0&&u.is_bot!==true&&adminIds(cfg).includes(u.id);
}
export function adminPage(requested,total){
 if(!Number.isSafeInteger(total)||total<0)throw Error('INVALID_COUNT');
 const pages=Math.max(1,Math.ceil(total/ADMIN_PAGE_SIZE));
 const page=Math.min(pages-1,Number.isSafeInteger(requested)&&requested>=0?requested:0);
 return {page,pages,offset:page*ADMIN_PAGE_SIZE};
}

export const STAFF_ROLES=Object.freeze(['administrator','moderator','support','none']);
export const ROLE_RIGHTS=Object.freeze({
 owner:Object.freeze(['overview','members','finance','marketing','technical','settings','lab','quality','quality_close','quality_compensate','notices','staff','gift','pause','export']),
 administrator:Object.freeze(['overview','members','finance','marketing','technical','quality','quality_close','quality_compensate']),
 moderator:Object.freeze(['quality','quality_close']),
 support:Object.freeze(['quality','technical'])
});
export function staffRole(cfg,ctx,record){
 const u=ctx?.initData?.user;
 if(!Number.isSafeInteger(u?.id)||u.id<=0||u.is_bot===true)return null;
 if(authorizedAdmin(cfg,ctx))return 'owner';
 return ['administrator','moderator','support'].includes(record?.role)?record.role:null;
}
export function roleAllows(role,right){return Object.hasOwn(ROLE_RIGHTS,role)&&ROLE_RIGHTS[role].includes(right);}
export const STAFF_LATEST_SQL="SELECT role,version,actor_id,created_at FROM staff_role_events WHERE target_id=:uid ORDER BY version DESC LIMIT 1";
export const STAFF_LIST_SQL="SELECT e.target_id,e.role,e.version,e.actor_id,e.created_at FROM staff_role_events e WHERE e.version=(SELECT max(x.version) FROM staff_role_events x WHERE x.target_id=e.target_id) ORDER BY e.created_at DESC LIMIT 200";
export const STAFF_CHANGE_SQL="INSERT INTO staff_role_events(id,target_id,role,version,actor_id,request_id,created_at) SELECT :id,:target,:role,:version+1,:actor,:request,:now WHERE coalesce((SELECT max(version) FROM staff_role_events WHERE target_id=:target),0)=:version ON CONFLICT(id) DO NOTHING";
export const STAFF_EVENT_SQL="SELECT id,target_id,role,version,actor_id,request_id FROM staff_role_events WHERE id=:id";
export const STAFF_AUDIT_SQL="SELECT target_id,role,version,actor_id,created_at FROM staff_role_events ORDER BY created_at DESC,id DESC LIMIT 50";
export const ACTION_AUDIT_SQL="INSERT INTO admin_action_audit(id,actor_id,action,target,created_at) VALUES(:id,:actor,:action,:target,:now) ON CONFLICT(id) DO NOTHING";
export const ACTION_LIST_SQL="SELECT actor_id,action,target,created_at FROM admin_action_audit ORDER BY created_at DESC,id DESC LIMIT 50";
export function staffChangeSpec(input,actor,owners,now=Date.now()){
 if(input?.confirmed!==true||!Number.isSafeInteger(actor)||!owners.includes(actor)||!Number.isSafeInteger(input.target)||input.target<=0||owners.includes(input.target)||!STAFF_ROLES.includes(input.role)||!Number.isSafeInteger(input.expectedVersion)||input.expectedVersion<0||input.expectedVersion>=Number.MAX_SAFE_INTEGER||typeof input.requestId!=='string'||!/^[a-f0-9]{32}$/.test(input.requestId))throw Error('STAFF_INVALID');
 return {':id':input.target+':'+(input.expectedVersion+1),':target':input.target,':role':input.role,':version':input.expectedVersion,':actor':actor,':request':input.requestId,':now':now};
}
