import {adminIds,normalizeAccount,qualityMid} from './accountModel.js';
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

// Shared native hosting, but an independent, user-scoped access path.
export const MEMBER_WEB_URL=ADMIN_WEB_URL+'?view=profile&v=editor1';
export function verifiedMemberId(ctx){
 const u=ctx?.initData?.user;
 return Number.isSafeInteger(u?.id)&&u.id>0&&u.is_bot!==true?u.id:null;
}
export function memberWork(raw,mid){
 if(!qualityMid(mid))return null;
 return normalizeAccount(raw).history.find(w=>w.mid===mid&&typeof w.fileId==='string'&&w.fileId.length>0&&w.fileId.length<=1024)||null;
}
export function memberHistory(raw){
 return normalizeAccount(raw).history.filter(w=>memberWork(raw,w.mid)&&Number.isSafeInteger(w.at)&&w.at>=0).map(w=>({mid:w.mid,style:typeof w.style==='string'?w.style:'custom',preset:typeof w.preset==='string'?w.preset:'',at:w.at,...(qualityMid(w.rootMid)?{rootMid:w.rootMid,version:Number.isSafeInteger(w.version)&&w.version>0?w.version:1}:{}),...(qualityMid(w.parentMid)&&w.parentMid!==w.mid?{parentMid:w.parentMid}:{}),...(typeof w.previewFileId==='string'&&w.previewFileId.length>0?{previewAvailable:true}:{})}));
}
export const MEMBER_MENU_ACTIONS=Object.freeze({create:{text:'🪄 Создать новый портрет',callback:'create'},editor:{text:'🛠 Умный фоторедактор',callback:'photo_editor'},batch:{text:'📚 Обработать несколько фото',callback:'photo_batch'},shop:{text:'💎 Выбрать пакет генераций',callback:'shop'},referral:{text:'🎁 Пригласить друзей',callback:'referral'},privacy:{text:'🔒 Настройки конфиденциальности',callback:'archive'},support:{text:'🛟 Связаться с поддержкой',callback:'support'},profile:{text:'👤 Кабинет в чате',callback:'profile'}});
export function memberMenuAction(action){
 return typeof action==='string'&&Object.hasOwn(MEMBER_MENU_ACTIONS,action)?MEMBER_MENU_ACTIONS[action]:null;
}

export const MEMBER_PREVIEW_LIMIT=384*1024;
export const MEMBER_ORIGINAL_LIMIT=10*1024*1024;
export const MEMBER_PREVIEW_CHUNK=192*1024;
export function memberPreviewMime(bytes,max=MEMBER_PREVIEW_LIMIT){
 if(!(bytes instanceof Uint8Array)||bytes.length<12||bytes.length>max)return null;
 if([137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))return 'image/png';
 if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
 if(bytes[0]===82&&bytes[1]===73&&bytes[2]===70&&bytes[3]===70&&bytes[8]===87&&bytes[9]===69&&bytes[10]===66&&bytes[11]===80)return 'image/webp';
 return null;
}

export function validPreviewOffset(offset){return Number.isSafeInteger(offset)&&offset>=0&&offset<MEMBER_ORIGINAL_LIMIT&&offset%MEMBER_PREVIEW_CHUNK===0;}
export function validArchivePreviewUrl(url){
 return typeof url==='string'&&url.length<=8192&&/^https:\/\/downloader\.disk\.yandex\.(?:ru|net)\/preview\/[^\s]+$/i.test(url);
}
export function previewChunk(bytes,offset,total,mime){
 if(!(bytes instanceof Uint8Array)||!validPreviewOffset(offset)||!Number.isSafeInteger(total)||total<12||total>MEMBER_ORIGINAL_LIMIT||offset>=total||bytes.length!==Math.min(MEMBER_PREVIEW_CHUNK,total-offset))return null;
 if(offset===0&&!memberPreviewMime(bytes,MEMBER_ORIGINAL_LIMIT))return null;
 return {offset,total,nextOffset:offset+bytes.length<total?offset+bytes.length:null,mime:offset===0?memberPreviewMime(bytes,MEMBER_ORIGINAL_LIMIT):mime||null};
}

// Personal templates are scoped to a verified Telegram account and updated
// with compare-and-swap revisions. Replays never create a second template.
export const PERSONAL_LIST_SQL="SELECT id,name,prompt,version,updated_at FROM personal_styles WHERE user_id=:uid ORDER BY updated_at DESC,id LIMIT 20";
export const PERSONAL_GET_SQL="SELECT id,name,prompt,version,updated_at FROM personal_styles WHERE user_id=:uid AND id=:id";
export const PERSONAL_CREATE_SQL=`INSERT INTO personal_styles(key,user_id,id,name,prompt,version,updated_at)
SELECT :uid||':'||:id,:uid,:id,:name,:prompt,1,:now WHERE (SELECT count(*) FROM personal_styles WHERE user_id=:uid)<20
ON CONFLICT(key) DO NOTHING`;
export const PERSONAL_UPDATE_SQL="UPDATE personal_styles SET name=:name,prompt=:prompt,version=version+1,updated_at=:now WHERE user_id=:uid AND id=:id AND version=:version";
export const PERSONAL_DELETE_SQL="DELETE FROM personal_styles WHERE user_id=:uid AND id=:id AND version=:version";
