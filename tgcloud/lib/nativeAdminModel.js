import {adminIds,normalizeAccount,qualityMid} from './accountModel.js';
import {editorReferences,imageDimensions} from './photoFlow.js';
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
 owner:Object.freeze(['overview','members','finance','marketing','technical','settings','lab','quality','quality_close','quality_compensate','notices','staff','gift','pause','export','casework']),
 administrator:Object.freeze(['overview','members','finance','marketing','technical','quality','quality_close','quality_compensate','casework']),
 moderator:Object.freeze(['quality','quality_close']),
 support:Object.freeze(['quality','technical','casework'])
});
// The caller must supply a trusted server-side identity and the latest role event.
export function staffRoleForId(cfg,id,record){
 if(!Number.isSafeInteger(id)||id<=0)return null;
 if(adminIds(cfg).includes(id))return 'owner';
 return ['administrator','moderator','support'].includes(record?.role)?record.role:null;
}
export function staffRole(cfg,ctx,record){
 const u=ctx?.initData?.user;
 if(u?.is_bot===true)return null;
 return staffRoleForId(cfg,u?.id,record);
}
// Financial entitlement only; never use this to authorize an admin command.
export function unlimitedGenerationForRole(role){return role==='owner'||role==='administrator';}
export const STAFF_USAGE_SQL="SELECT count(*) AS measured,count(c.id) AS priced,sum(c.rub_minor) AS known_rub_minor FROM generation_metrics m LEFT JOIN generation_costs c ON c.id=m.id WHERE m.id>=:min AND m.id<:max";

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
export const MEMBER_WEB_URL=ADMIN_WEB_URL+'?view=profile&v=wallet1';
export function verifiedMemberId(ctx){
 const u=ctx?.initData?.user;
 return Number.isSafeInteger(u?.id)&&u.id>0&&u.is_bot!==true?u.id:null;
}
export function memberWork(raw,mid){
 if(!qualityMid(mid))return null;
 return normalizeAccount(raw).history.find(w=>w.mid===mid&&typeof w.fileId==='string'&&w.fileId.length>0&&w.fileId.length<=1024)||null;
}
// Source references come only from the owned history or its server-side recipe.
export function memberComparisonFile(work,recipe){
 if(!work)return null;
 for(const file of [work.sourceFileId,recipe?.fileId]){
  if(typeof file==='string'&&file.length>0&&file.length<=1024&&file!==work.fileId)return file;
 }
 return null;
}
export function memberHistory(raw){
 return normalizeAccount(raw).history.filter(w=>memberWork(raw,w.mid)&&Number.isSafeInteger(w.at)&&w.at>=0).map(w=>({mid:w.mid,style:typeof w.style==='string'?w.style:'custom',preset:typeof w.preset==='string'?w.preset:'',at:w.at,...(['sticker','logo','sticker_animation'].includes(w.kind)?{kind:w.kind}:{}),...(w.kind==='sticker'&&typeof w.phrase==='string'&&w.phrase?{phrase:w.phrase.slice(0,80)}:{}),...(w.kind==='logo'&&typeof w.brand==='string'?{brand:w.brand.slice(0,80)}:{}),...(qualityMid(w.rootMid)?{rootMid:w.rootMid,version:Number.isSafeInteger(w.version)&&w.version>0?w.version:1}:{}),...(qualityMid(w.parentMid)&&w.parentMid!==w.mid?{parentMid:w.parentMid}:{}),...(typeof w.previewFileId==='string'&&w.previewFileId.length>0?{previewAvailable:true}:{})}));
}
export const MEMBER_MENU_ACTIONS=Object.freeze({create:{text:'🪄 Создать новый портрет',callback:'create'},editor:{text:'🛠 Умный фоторедактор',callback:'photo_editor'},batch:{text:'📚 Обработать несколько фото',callback:'photo_batch'},shop:{text:'💎 Выбрать пакет генераций',callback:'shop'},referral:{text:'🎁 Пригласить друзей',callback:'referral'},privacy:{text:'🔒 Настройки конфиденциальности',callback:'archive'},support:{text:'🛟 Связаться с поддержкой',callback:'support'},profile:{text:'👤 Кабинет в чате',callback:'profile'}});
export function memberMenuAction(action){
 return typeof action==='string'&&Object.hasOwn(MEMBER_MENU_ACTIONS,action)?MEMBER_MENU_ACTIONS[action]:null;
}

export const MEMBER_PREVIEW_LIMIT=384*1024;
export const STUDIO_DRAFT_FIELDS=Object.freeze({
 'studio-prompt':500,'studio-style':64,'studio-preset':64,'studio-intensity':20,
 'studio-tool':30,'studio-personal-select':48,'studio-logo-action':12,'studio-logo-edit-scope':30,
 'studio-logo-edit-name':80,'studio-logo-edit-bg':24,'studio-logo-name':80,'studio-logo-tagline':100,
 'studio-logo-palette':120,'studio-logo-custom':500,'studio-logo-layout':24,'studio-logo-background':24,
 'studio-logo-count':1,'studio-logo-look':24,'studio-sticker-composition':24,'studio-sticker-phrase':80,
 'studio-sticker-phrases':410,'studio-sticker-custom-style':500,'studio-sticker-look':24,
 'studio-sticker-outline':24,'studio-sticker-batch':true,'studio-ratio':8,'studio-shoot-plan':1500,'studio-shoot-name':80
});
export function studioSavedDraft(input){
 const {mode,fields,extra,localCount}=input??{};
 const mid=input?.mid??null;
 if(!['ready','custom','retouch','editor','personal','sticker','logo','shoot'].includes(mode)||
    !fields||typeof fields!=='object'||Array.isArray(fields)||!Array.isArray(extra)||extra.length>6||
    extra.some(s=>typeof s!=='string'||s.length>500)||(mid!==null&&!qualityMid(mid))||
    !Number.isInteger(localCount)||localCount<0||localCount>5)throw Error('DRAFT_INVALID');
 const clean={};
 for(const [name,value] of Object.entries(fields)){
  if(!Object.hasOwn(STUDIO_DRAFT_FIELDS,name))continue;
  const max=STUDIO_DRAFT_FIELDS[name];
  if(max===true?typeof value!=='boolean':typeof value!=='string'||value.length>max)throw Error('DRAFT_INVALID');
  clean[name]=value;
 }
 return {mode,fields:clean,extra,mid,localCount,references:mode==='editor'?editorReferences(input.references??[]):[]};
}
export const MEMBER_ORIGINAL_LIMIT=10*1024*1024;
export const MEMBER_ANIMATION_LIMIT=20*1024*1024;
export const MEMBER_PREVIEW_CHUNK=192*1024;
export function memberPreviewMime(bytes,max=MEMBER_PREVIEW_LIMIT){
 if(!(bytes instanceof Uint8Array)||bytes.length<12||bytes.length>max)return null;
 if([137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))return 'image/png';
 if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
 if(bytes[0]===82&&bytes[1]===73&&bytes[2]===70&&bytes[3]===70&&bytes[8]===87&&bytes[9]===69&&bytes[10]===66&&bytes[11]===80)return 'image/webp';
 return null;
}

export function validPreviewOffset(offset,allowGif=false){return Number.isSafeInteger(offset)&&offset>=0&&offset<(allowGif?MEMBER_ANIMATION_LIMIT:MEMBER_ORIGINAL_LIMIT)&&offset%MEMBER_PREVIEW_CHUNK===0;}
export function validArchivePreviewUrl(url){
 return typeof url==='string'&&url.length<=8192&&/^https:\/\/downloader\.disk\.yandex\.(?:ru|net)\/preview\/[^\s]+$/i.test(url);
}
export function previewChunk(bytes,offset,total,mime,allowGif=false){
 if(!(bytes instanceof Uint8Array)||!validPreviewOffset(offset,allowGif)||!Number.isSafeInteger(total)||total<12||total>(allowGif?MEMBER_ANIMATION_LIMIT:MEMBER_ORIGINAL_LIMIT)||offset>=total||bytes.length!==Math.min(MEMBER_PREVIEW_CHUNK,total-offset))return null;
 const detected=offset===0?(allowGif&&['GIF87a','GIF89a'].includes(String.fromCharCode(...bytes.subarray(0,6)))?'image/gif':memberPreviewMime(bytes,MEMBER_ORIGINAL_LIMIT)):mime||null;
 if(offset===0&&!detected)return null;
 return {offset,total,nextOffset:offset+bytes.length<total?offset+bytes.length:null,mime:detected};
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

// Mini App inputs are untrusted; only server-owned upload slots and history IDs are accepted.
export const STUDIO_UPLOAD_CHUNK=192*1024,STUDIO_UPLOAD_MAX=10*1024*1024,STUDIO_TOTAL_MAX=20*1024*1024,STUDIO_SESSION_TTL=1800;
export const studioSessionId=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
export function studioSources(raw){
 if(!Array.isArray(raw)||raw.length<1||raw.length>5)throw Error('STUDIO_INVALID');
 let total=0;const items=raw.map(x=>{
  if(x?.kind==='history'&&qualityMid(x.mid))return {kind:'history',mid:x.mid};
  if(x?.kind!=='upload'||!['image/jpeg','image/png','image/webp'].includes(x.mime)||!Number.isSafeInteger(x.bytes)||x.bytes<12||x.bytes>STUDIO_UPLOAD_MAX)throw Error('STUDIO_INVALID');
  total+=x.bytes;return {kind:'upload',mime:x.mime,bytes:x.bytes};
 });
 if(total>STUDIO_TOTAL_MAX||items.length>1&&items.some(x=>x.kind!=='upload'))throw Error('STUDIO_INVALID');
 return items;
}
export function studioChunkInfo(slot,offset,encoded){
 if(slot?.kind!=='upload'||!Number.isSafeInteger(offset)||offset<0||offset>=slot.bytes||offset%STUDIO_UPLOAD_CHUNK!==0||typeof encoded!=='string'||encoded.length>4*Math.ceil(STUDIO_UPLOAD_CHUNK/3)||encoded.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))throw Error('STUDIO_CHUNK_INVALID');
 const count=encoded.length/4*3-(encoded.endsWith('==')?2:encoded.endsWith('=')?1:0);
 if(count!==Math.min(STUDIO_UPLOAD_CHUNK,slot.bytes-offset))throw Error('STUDIO_CHUNK_INVALID');
 return count;
}
export const STUDIO_CHUNK_WRITE=`INSERT INTO studio_upload_chunks(id,user_id,session_id,slot,offset,body,created_at)
VALUES(:uid||':'||:session||':'||:slot||':'||:offset,:uid,:session,:slot,:offset,:body,:now)
ON CONFLICT(id) DO NOTHING`;
export const STUDIO_CHUNK_READ="SELECT offset,body FROM studio_upload_chunks WHERE user_id=:uid AND session_id=:session AND slot=:slot AND offset>=:offset ORDER BY offset LIMIT 4";
export const STUDIO_CHUNK_ONE="SELECT body FROM studio_upload_chunks WHERE user_id=:uid AND session_id=:session AND slot=:slot AND offset=:offset";
export const STUDIO_CHUNK_DELETE="DELETE FROM studio_upload_chunks WHERE user_id=:uid AND session_id=:session";
export const STUDIO_CHUNK_SLOT_DELETE=STUDIO_CHUNK_DELETE+" AND slot=:slot";
export const STUDIO_CHUNK_PRUNE="DELETE FROM studio_upload_chunks WHERE created_at<:before";
export function studioQuote(price,exclusive,count,admin,creditMode,free,paid){
 const charged=!admin&&(creditMode||exclusive),total=charged?price*count:0,bonus=charged&&!exclusive?Math.min(free,total):0,wallet=total-bonus;
 return {price,exclusive,charged,count,total,free:bonus,paid:wallet,affordable:!charged||(Number.isSafeInteger(paid)&&paid>=wallet)};
}
export function sameStudioPrice(a,b){return !!a&&!!b&&['price','exclusive','charged','count','total','free','paid'].every(k=>a[k]===b[k]);}

// Favorites are scoped to the currently retained works, never arbitrary client IDs.
export function memberFavoriteIds(raw,stored){
 const allowed=new Set(memberHistory(raw).map(w=>w.mid));
 return [...new Set(Array.isArray(stored)?stored.filter(mid=>typeof mid==='string'&&allowed.has(mid)):[])];
}
export function updateMemberFavorites(raw,stored,mid,enabled){
 if(typeof enabled!=='boolean'||!memberWork(raw,mid))throw Error('MEMBER_FAVORITE_INVALID');
 const ids=new Set(memberFavoriteIds(raw,stored));if(enabled)ids.add(mid);else ids.delete(mid);return [...ids];
}


// Pack IDs are generated from the verified bot username and a random session;
// no client-supplied Telegram set name is used for creating new sets.
export const STICKER_PACK_LIMIT=10,STICKER_PACK_BYTES=512*1024;
export const STICKER_PACK_EMOJI=Object.freeze(['😊','😂','❤️','🔥','👍','😎','😡','😢','🎉','✨']);
export function stickerPackTitle(value){
 if(typeof value!=='string')throw Error('PACK_TITLE');
 const title=value.trim();if(!title||title.length>64||/[\x00-\x1f\x7f]/.test(title))throw Error('PACK_TITLE');return title;
}
export function stickerPackName(session,bot){
 if(!studioSessionId(session)||typeof bot!=='string'||!/^[A-Za-z0-9_]{5,32}$/.test(bot)||bot.includes('__'))throw Error('PACK_NAME');
 const suffix='_by_'+bot.toLowerCase();return 'nm'+session.slice(0,Math.min(32,62-suffix.length))+suffix;
}
export function stickerPackRows(raw){
 return (Array.isArray(raw)?raw:[]).filter(p=>p&&typeof p.name==='string'&&/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(p.name)&&typeof p.title==='string'&&p.title.length<=64&&['pending','ready'].includes(p.status)).slice(0,STICKER_PACK_LIMIT);
}

export function stickerApiResult(value){
 return value&&typeof value==='object'&&Object.hasOwn(value,'result')?value.result:value;
}
export function stickerSetCount(value,name){
 const set=stickerApiResult(value);
 if(set?.name!==name||!Array.isArray(set.stickers)||set.stickers.length>120)throw Error('PACK_UNCONFIRMED');
 return set.stickers.length;
}
export function stickerSetContains(value,file){
 const set=stickerApiResult(value);
 return Array.isArray(set?.stickers)&&set.stickers.some(s=>(typeof file?.file_unique_id==='string'&&file.file_unique_id&&s.file_unique_id===file.file_unique_id)||(typeof file?.file_id==='string'&&file.file_id&&s.file_id===file.file_id));
}


// Track the identity of the actual sticker in the set, not just the upload.
export function stickerSetIds(value){
 const set=stickerApiResult(value);if(!Array.isArray(set?.stickers))throw Error('PACK_UNCONFIRMED');
 const ids=set.stickers.map(s=>typeof s?.file_unique_id==='string'&&s.file_unique_id?'u:'+s.file_unique_id:typeof s?.file_id==='string'&&s.file_id?'f:'+s.file_id:'');
 if(ids.some(x=>!x)||new Set(ids).size!==ids.length)throw Error('PACK_UNCONFIRMED');
 return ids;
}
export function stickerAddition(before,after,uploaded){
 const prev=new Set(stickerSetIds(before)),next=stickerSetIds(after);
 const fresh=next.filter(x=>!prev.has(x));
 // Telegram may convert the uploaded PNG and assign a new sticker identity.
 if(fresh.length===1&&next.length===prev.size+1&&[...prev].every(x=>next.includes(x)))return {id:fresh[0],duplicate:false};
 if(fresh.length===0&&next.length===prev.size&&stickerSetContains(after,uploaded)){
  const s=stickerApiResult(after).stickers.find(s=>stickerSetContains({stickers:[s]},uploaded));
  return {id:stickerSetIds({stickers:[s]})[0],duplicate:true};
 }
 return null;
}
export function stickerTrackedMembers(pack){
 return (Array.isArray(pack?.members)?pack.members:[]).filter(v=>v&&typeof v.mid==='string'&&/^[A-Za-z0-9_-]{1,48}$/.test(v.mid)&&typeof v.id==='string'&&/^[uf]:.{1,1024}$/.test(v.id)).slice(0,120);
}
export function stickerPackPublic(pack,set){
 const base={name:pack.name,title:pack.title,status:pack.status};
 if(!set)return {...base,count:null,live:false,missing:[]};
 const count=stickerSetCount(set,pack.name),ids=new Set(stickerSetIds(set));
 return {...base,status:'ready',title:typeof stickerApiResult(set).title==='string'?stickerApiResult(set).title.slice(0,64):pack.title,count,live:true,missing:stickerTrackedMembers(pack).filter(v=>!ids.has(v.id)).map(v=>v.mid)};
}


// Only explicit Bot API evidence of a nonexistent set can clear a stale record.
// A timeout, permissions error or arbitrary HTTP 400 is NOT proof of deletion.
export function stickerPackErrorKind(error){
 const code=Number(error?.code??error?.error_code??error?.status??error?.statusCode);
 const description=typeof error?.description==='string'?error.description:'';
 if(code===400&&/^(?:Bad Request:\s*)?(?:STICKERSET_INVALID|STICKER_SET_INVALID|sticker set not found|sticker set is invalid|sticker set doesn't exist|sticker set does not exist|stickerset not found)$/i.test(description.trim()))return 'PACK_NOT_FOUND';
 if(code===429)return 'PACK_RATE_LIMIT';
 if(code===401||code===403||code===400&&/owner|creator|not created by|not enough rights|forbidden|STICKERSET_NOT_MODIFIED/i.test(description))return 'PACK_PERMISSION';
 if(Number.isInteger(code)&&code>=400&&code<500)return 'PACK_TELEGRAM_'+code;
 return 'PACK_UNKNOWN';
}
export function stickerPackErrorText(kind){
 if(kind==='PACK_NOT_FOUND')return 'Набор не найден в Telegram.';
 if(kind==='PACK_RATE_LIMIT')return 'Telegram ограничил частоту запросов. Попробуй позже.';
 if(kind==='PACK_PERMISSION')return 'Telegram отказал в доступе. Бот может удалять только созданные им наборы.';
 if(/^PACK_TELEGRAM_4\d\d$/.test(kind))return 'Telegram отклонил запрос (код '+kind.slice(-3)+'). Набор не удалён из списка.';
 return 'Нет подтверждения от Telegram. Проверь набор перед повтором.';
}


import {decodeBase64} from './base64.js';
const COVER_MAX=192*1024;
export function decodeCatalogCover(body){
 if(typeof body!=='string'||body.length>Math.ceil(COVER_MAX/3)*4)throw Error('COVER_INVALID');
 const bytes=decodeBase64(body),size=imageDimensions(bytes,'image/jpeg');
 if(memberPreviewMime(bytes,COVER_MAX)!=='image/jpeg'||size?.width!==540||size?.height!==960||bytes[bytes.length-2]!==255||bytes[bytes.length-1]!==217)throw Error('COVER_INVALID');
 return bytes;
}
