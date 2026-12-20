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
 owner:Object.freeze(['overview','members','finance','marketing','technical','settings','lab','video','quality','quality_close','quality_compensate','notices','staff','gift','pause','export','casework']),
 administrator:Object.freeze(['overview','members','finance','marketing','technical','quality','quality_close','quality_compensate','casework']),
 moderator:Object.freeze(['quality','quality_close']),
 support:Object.freeze(['quality','technical','casework'])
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


// Heli video tests share existing modules to respect the app module quota.
export const HELI_MODELS=Object.freeze([
 {id:'minimax/h3-max-turbo/image-to-video',name:'Hailuo H3 Max Turbo',durations:[5,10],resolutions:[],audio:false,min:3.5,max:3.5},
 {id:'kling-video/v2.5-turbo/pro/image-to-video',name:'Kling 2.5 Turbo Pro',durations:[5,10],resolutions:[],audio:false,min:10,max:10},
 {id:'kling-video/v3/pro/image-to-video',name:'Kling 3.0 Pro',durations:[5,10],resolutions:[],audio:true,min:19.5,max:20},
 {id:'bytedance/seedance-2.0-fast',name:'Seedance 2.0 Fast',durations:[5,10,15],resolutions:['480p','720p'],audio:true,min:8,max:17},
 {id:'bytedance/seedance-2.5-flash',name:'Seedance 2.5 Flash',durations:[5,10,15],resolutions:['480p','720p'],audio:true,min:9.5,max:21.5},
 {id:'pixverse/v6/image-to-video',name:'PixVerse V6',durations:[5,10],resolutions:[],audio:true,min:0.7,max:0.7},
 {id:'kling-video/v2.6/pro/image-to-video',name:'Kling 2.6 Pro',durations:[5,10],resolutions:[],audio:true,min:9.78,max:9.78},
 {id:'minimax/h3-max/image-to-video',name:'Hailuo H3 Max',durations:[5,10],resolutions:[],audio:false,min:6.99,max:6.99},
 {id:'minimax/h3-max-turbo/text-to-video',name:'Hailuo H3 Max Turbo',inputKind:'text',durations:[5,10],resolutions:[],audio:false,min:3.49,max:3.49},
 {id:'kling-video/v2.5-turbo/pro/text-to-video',name:'Kling 2.5 Turbo Pro',inputKind:'text',durations:[5,10],resolutions:[],audio:false,min:9.78,max:9.78},
 {id:'kling-video/v3/pro/text-to-video',name:'Kling 3.0 Pro',inputKind:'text',durations:[5,10],resolutions:[],audio:true,min:19.56,max:19.56},
 {id:'pixverse/v6/text-to-video',name:'PixVerse V6',inputKind:'text',durations:[5,10],resolutions:[],audio:true,min:0.7,max:0.7},
 {id:'google/gemini-omni-flash/v1.2/text-to-video',name:'Gemini Omni Flash',inputKind:'text',durations:[5,10],resolutions:[],audio:true,min:3.81,max:3.81}
]);
export const VIDEO_PRESET='Cinematic dark fantasy, one continuous shot. Slow camera push in. Preserve exact identity, expression, facial features, anatomy, outfit and hands. The glowing owl spreads its wings gently; golden sparks drift. The black raven turns its head as violet magic flows around its feathers. Fabric moves gently, mist drifts through the moonlit forest. Natural movement, no cuts, no face morphing, no extra limbs, no flicker.';
// Owner-approved video economics. Money remains in minor units; wallet credits are whole integers.
export const VIDEO_RETAIL_MULTIPLIER=2;
export const VIDEO_CREDIT_RUB_MINOR=3000;
export const VIDEO_CATALOG_TTL=15*60*1000;
const VIDEO_COST_LIMIT_MINOR=100000000;
const toMinor=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=VIDEO_COST_LIMIT_MINOR/100?Math.ceil(v*100-1e-8):null;
export function videoCreditsForCost(costMinor){
 if(!Number.isSafeInteger(costMinor)||costMinor<0||costMinor>VIDEO_COST_LIMIT_MINOR)throw Error('VIDEO_PRICE');
 return Math.ceil(costMinor*VIDEO_RETAIL_MULTIPLIER/VIDEO_CREDIT_RUB_MINOR);
}
export function normalizeVideoRates(catalog){
 if(!Array.isArray(catalog))throw Error('VIDEO_PRICE');
 const rates={};
 for(const m of HELI_MODELS){
  const p=catalog.find(x=>x?.id===m.id)?.pricing;
  if(p?.currency!=='RUB')continue;
  const min=toMinor(p.per_second),max=toMinor(p.per_second_max??p.per_second);
  const image=m.inputKind==='text'||p.per_input_image==null?0:toMinor(p.per_input_image);
  if(min===null||max===null||max<min||max<=0||image===null)continue;
  const resolutions={};
  if(p.per_second_by_resolution&&typeof p.per_second_by_resolution==='object')for(const res of m.resolutions){
   const amount=toMinor(p.per_second_by_resolution[res]);if(amount!==null&&amount<=max)resolutions[res]=amount;
  }
  rates[m.id]={min,max,image,resolutions};
 }
 return rates;
}
export function videoCreditQuote(spec,rates){
 const m=HELI_MODELS.find(x=>x.id===spec?.model),r=m&&rates?.[m.id];
 if(!r||!m.durations.includes(spec.duration)||!['',...m.resolutions].includes(spec.resolution??'')||!Number.isSafeInteger(r.min)||!Number.isSafeInteger(r.max)||!Number.isSafeInteger(r.image)||r.min<0||r.max<r.min||r.max<=0||r.image<0)throw Error('VIDEO_PRICE');
 const selected=r.resolutions?.[spec.resolution];
 const minRate=Number.isSafeInteger(selected)&&selected>=0&&selected<=r.max?selected:r.min;
 const minMinor=minRate*spec.duration+r.image,maxMinor=r.max*spec.duration+r.image;
 return {minMinor,maxMinor,reserveCredits:videoCreditsForCost(maxMinor),minCredits:videoCreditsForCost(minMinor),multiplier:VIDEO_RETAIL_MULTIPLIER,creditRubMinor:VIDEO_CREDIT_RUB_MINOR};
}
// Only a confirmed terminal Heli result can settle a hold. Unknown delivery does not repeat generation.
export function videoCreditSettlement(heldCredits,status,cost){
 if(!Number.isSafeInteger(heldCredits)||heldCredits<1)throw Error('VIDEO_PRICE');
 if(['failed','cancelled','expired'].includes(status))return {chargedCredits:0,refundCredits:heldCredits,overQuote:false};
 if(status!=='completed')return null;
 const minor=toMinor(cost);if(minor===null)return null;
 const actual=videoCreditsForCost(minor),chargedCredits=Math.min(heldCredits,actual);
 return {chargedCredits,refundCredits:heldCredits-chargedCredits,overQuote:actual>heldCredits,costMinor:minor};
}
const VIDEO_IDENTITY='Preserve the exact identity, individual facial features, natural expression, body proportions, outfit and hands from the source image. Keep the existing subject and composition consistent. No face morphing, extra fingers, extra limbs, duplicate subjects, cuts, flicker, or abrupt camera movement.';
export const VIDEO_STYLES=Object.freeze([
 {id:'custom',name:'Свой сценарий',prompt:''},
 {id:'totem',name:'Нейромагия · дух тотема',prompt:'Cinematic moonlit fantasy, continuous slow push-in. Existing spirit animals breathe and move subtly, translucent magic and golden sparks flow around the subject. Soft moonlight, drifting forest mist and natural fabric motion. Maintain the original spirit animals and environment. '+VIDEO_IDENTITY},
 {id:'light_dark',name:'Свет и тьма',prompt:'Cinematic fantasy portrait with the existing contrast of luminous and dark elements. A smooth camera push-in, warm golden particles and cool violet energy flow naturally, background mist swirls, the existing characters move subtly. '+VIDEO_IDENTITY},
 {id:'cinematic',name:'Кинопортрет',prompt:'Premium cinematic portrait, slow stabilized camera push-in with slight parallax. Natural breathing, a gentle blink and subtle natural expression. Soft evolving rim light, realistic shallow depth of field, controlled motion. '+VIDEO_IDENTITY},
 {id:'living',name:'Живая фотография',prompt:'Subtle photorealistic motion in a still portrait, natural breathing and eye movement, a very light breeze. Keep the camera almost still, no forced smile, no background transformation. '+VIDEO_IDENTITY},
 {id:'fashion',name:'Fashion editorial',prompt:'High-end fashion editorial film, confident subtle pose, a graceful head turn and natural clothing motion. Slow controlled dolly with tasteful lighting and premium cinematic depth. '+VIDEO_IDENTITY},
 {id:'epic',name:'Эпичный трейлер',prompt:'Epic cinematic atmosphere, a measured camera approach, dramatic volumetric light, dynamic ambient particles and wind in clothing. Maintain grounded realistic motion and avoid chaotic movement or sudden scene changes. '+VIDEO_IDENTITY},
 {id:'winter',name:'Зимняя сказка',prompt:'Elegant winter fantasy, delicate snow drifting through the scene, soft cool light and warm highlights, natural movement of the existing subject and clothing. Smooth camera push-in, magical atmosphere without adding new characters. '+VIDEO_IDENTITY},
 {id:'orbit',name:'Камера вокруг героя',prompt:'Slow smooth camera arc around the existing subject, a conservative viewing angle, realistic parallax and depth, gentle breathing and environmental motion. No dramatic rotation or reveal of unseen anatomy. '+VIDEO_IDENTITY},
 {id:'product',name:'Рекламный ролик',prompt:'Premium product or brand editorial animation, subtle studio lighting sweep, slow controlled product reveal and elegant parallax. Preserve the existing product, logo, label, materials, text and scene exactly; no new branding or distorted typography.'},
 {id:'romantic',name:'Романтика',prompt:'Warm intimate cinematic portrait, delicate soft light, subtle natural breathing and gaze, gentle fabric and hair movement. Smooth dreamy parallax and a calm, refined atmosphere. '+VIDEO_IDENTITY},
 {id:'neon',name:'Неоновый клип',prompt:'Cinematic neon night ambience, gentle reflections moving across the existing scene, slow tracking movement, subtle natural subject motion and soft light pulses. Keep the original framing and colors grounded. '+VIDEO_IDENTITY},
 {id:'nature',name:'Стихии природы',prompt:'Natural cinematic environmental motion: a controlled breeze, drifting mist and subtle movement of existing foliage or water. Slow stabilized camera motion and realistic lighting. '+VIDEO_IDENTITY},
 {id:'portrait_close',name:'Выразительный крупный план',prompt:'A slow restrained close-up emphasizing the original face, eyes and expression. Tiny natural movements, soft depth of field and carefully controlled lighting without changing facial anatomy. '+VIDEO_IDENTITY},
 {id:'text_fantasy',name:'Фэнтези-сцена',mode:'text',prompt:'A cinematic fantasy scene: [describe the subject and setting]. One continuous stabilized shot, carefully choreographed motion, atmospheric light, realistic materials, coherent geography, natural anatomy, high-quality cinematic framing. No flicker, duplicate characters or abrupt cuts.'},
 {id:'text_ad',name:'Реклама продукта',mode:'text',prompt:'A premium product commercial for [describe the product]. Establish a clean dramatic studio scene, a smooth reveal, controlled camera tracking and tasteful reflections. Natural physical motion and accurate product geometry; no invented labels or unreadable text.'},
 {id:'text_nature',name:'Кинематографическая природа',mode:'text',prompt:'A cinematic nature sequence featuring [describe the landscape]. Gentle continuous camera movement, realistic clouds and wind, atmospheric depth, natural color grading and soft volumetric light. Physically plausible motion, no abrupt transitions.'}
]);
export const HELI_KEY=/^sk-heli-[A-Za-z0-9._-]{8,240}$/;
export const HELI_BRIDGE_KEY=/^nmbridge-[A-Za-z0-9_-]{32,120}$/;
export const VIDEO_ID=/^video_[A-Za-z0-9_-]{1,150}$/;
export const FILE_ID=/^file_[A-Za-z0-9_-]{1,150}$/;
export const REQUEST_ID=/^[a-f0-9]{32}$/;
export const PROVIDER_STATES=['queued','in_progress','completed','failed','expired','cancelled'];
export const CLOSED=['completed','failed','expired','cancelled','resolved'];
export const activeVideo=j=>!!j&&!CLOSED.includes(j.status);
// A Shorts project is a private storyboard. Generated files stay in the owner's chat.
export const SHORTS_TEMPLATES=Object.freeze([
 {id:'magic_ad',name:'Нейромагия · из фото в легенду',title:'Кем бы ты стал в другом мире?',description:'Открой свой магический образ в Нейромагии | by 13th. Попробуй создать свой образ: https://t.me/Neuromagic_by13th_bot\n#shorts #13th_magic #13th_video',scenes:[
 ['Хук','А что, если обычное фото — это только начало?','Кем бы ты стал в другом мире?','Vertical cinematic close-up of an everyday person in a dark atmospheric portrait, a single golden spark reflects in their eyes, slow restrained camera approach. No text or logos, no cuts.'],
 ['Преображение','Представь себя героем собственной легенды.','Твой другой мир','A majestic moonlit fantasy forest with a confident hero and a translucent animal spirit, flowing gold magic, subtle natural motion, premium cinematic portrait, slow camera push-in. No text or logos.'],
 ['Призыв','Попробуй создать свой образ в Нейромагии.','@Neuromagic_by13th_bot','An elegant dark moonlit forest, swirling golden particles forming a subtle luminous ring in the center, calm cinematic motion, clean empty central space for an added title. No lettering, no logo.'] ]},
 {id:'portrait_ad',name:'До / после · нейропортрет',title:'Одна фотография — целая новая история',description:'Нейропортреты, авторские стили и видео в Нейромагии. Попробуй создать свой образ: https://t.me/Neuromagic_by13th_bot\n#shorts #13th_art #13th_video',scenes:[
 ['Хук','У тебя наверняка есть фото, которое ты любишь.','Обычное фото','An understated photorealistic portrait in simple natural light, close-up, subtle camera movement, cinematic vertical framing. No text or logos.'],
 ['Результат','А теперь представь это фото в совершенно новом образе.','Новый образ','A sophisticated high-fashion fantasy portrait with sculpted lighting, rich editorial textures, a slow camera arc and elegant confident movement, premium cinematic aesthetic. No text or logos.'],
 ['Призыв','Твой портрет может рассказать совсем другую историю. Попробуй Нейромагию.','@Neuromagic_by13th_bot','A dark violet and golden cinematic background with a delicate luminous dust trail, refined slow camera movement, empty space for an added call to action. No text or logos.'] ]},
 {id:'video_ad',name:'Реклама видео · оживи фото',title:'А что, если фотография оживёт?',description:'Сделай первый шаг в мир AI-видео. Попробуй создать свой образ: https://t.me/Neuromagic_by13th_bot\n#shorts #13th_video #13th_magic',scenes:[
 ['Хук','Фотография не обязана оставаться неподвижной.','Оживи своё фото','A beautiful still portrait in a moonlit landscape gradually coming to life with subtle natural breathing and eye movement, a gently drifting cloak, shallow depth of field. No text or logos.'],
 ['Возможности','Движение камеры, магия и киноатмосфера — теперь твой кадр становится роликом.','От кадра к кино','A cinematic fantasy hero framed by glowing magical dust and a spirit animal, smooth camera orbit, realistic movement, dramatic light and atmospheric mist. No text or logos.'],
 ['Призыв','Создай свой образ и оживи его в Нейромагии.','@Neuromagic_by13th_bot','A premium dark fantasy film end card background, golden light gently gathers at the center, dark clean space for a readable title and call to action. No generated lettering.'] ]},
 {id:'custom',name:'Мой сценарий',title:'Новый короткий ролик',description:'',scenes:[
 ['Хук','','',''],['Основная сцена','','',''],['Финал','','',''] ]}
]);
const SHORTS_MAX_PROJECTS=12,SHORTS_MAX_RUNS=12;
const shortsStr=(v,max,required=false)=>{if(typeof v!=='string'||v.length>max||required&&!v.trim())throw Error('SHORTS_INVALID');return v.trim();};
export function createShortsProject(id,template,duration,now=Date.now()){
 const t=SHORTS_TEMPLATES.find(x=>x.id===template);
 if(!REQUEST_ID.test(id??'')||!t||![15,30,60].includes(duration))throw Error('SHORTS_INVALID');
 const count=duration===60?6:3,sec=duration/count,list=count===3?t.scenes:template==='custom'?Array.from({length:6},(_,i)=>['Сцена '+(i+1),'','','']):[t.scenes[0],['Завязка','Открой мир новых образов.','Представь невозможное',t.scenes[0][3]],t.scenes[1],['Детали','Каждый кадр — часть собственной истории.','Свет. Движение. Атмосфера.',t.scenes[1][3]],['Финальный образ','','',t.scenes[1][3]],t.scenes[2]];
 return {id,template,name:t.name,title:t.title,description:t.description,aspect:'9:16',version:1,createdAt:now,updatedAt:now,scenes:list.map(([name,voice,caption,prompt],i)=>({id:'s'+(i+1),name,voice,caption,prompt,inputKind:'text',model:'minimax/h3-max-turbo/text-to-video',duration:sec,runs:[]}))};
}
export function editShortsProject(p,input,now=Date.now()){
 if(!p||input?.version!==p.version||!Array.isArray(input.scenes)||input.scenes.length!==p.scenes.length)throw Error('SHORTS_STALE');
 const old=new Map(p.scenes.map(s=>[s.id,s])),seen=new Set();
 const scenes=input.scenes.map(s=>{
  const prev=old.get(s?.id);if(!prev||seen.has(s.id)||![5,10].includes(s.duration)||!['text','image'].includes(s.inputKind))throw Error('SHORTS_INVALID');seen.add(s.id);
  const model=HELI_MODELS.find(m=>m.id===s.model&&(m.inputKind||'image')===s.inputKind&&m.durations.includes(s.duration));if(!model)throw Error('SHORTS_INVALID');
  return {id:s.id,name:shortsStr(s.name,80,true),voice:shortsStr(s.voice,240),caption:shortsStr(s.caption,120),prompt:shortsStr(s.prompt,2000),inputKind:s.inputKind,model:model.id,duration:s.duration,runs:prev.runs??[]};
 });
 return {...p,name:shortsStr(input.name,100,true),title:shortsStr(input.title,120,true),description:shortsStr(input.description,1600),scenes,version:p.version+1,updatedAt:now};
}
export function shortsProjectLink(p,input,spec){
 if(!p||p.id!==input.projectId||p.version!==input.projectVersion)throw Error('SHORTS_STALE');
 const s=p.scenes.find(x=>x.id===input.sceneId),m=HELI_MODELS.find(x=>x.id===spec.model);
 if(!s||!m||s.duration!==spec.duration||s.model!==spec.model||s.prompt!==spec.prompt||s.inputKind!==(m.inputKind||'image')||spec.aspect_ratio!=='9:16'||(s.runs??[]).length>=SHORTS_MAX_RUNS)throw Error('SHORTS_INVALID');
 return {projectId:p.id,sceneId:s.id,projectVersion:p.version};
}
export function recordShortsRun(p,j){
 if(!p||p.id!==j.projectId||!REQUEST_ID.test(j.requestId??''))return p;
 const scene=p.scenes.find(s=>s.id===j.sceneId);if(!scene)return p;
 const runs=scene.runs??[],existing=runs.findIndex(r=>r.requestId===j.requestId);
 if(existing<0&&runs.length>=SHORTS_MAX_RUNS)return p;
 const r={requestId:j.requestId,model:j.model,duration:j.duration,status:j.status,providerId:j.providerId??null,cost:j.cost??null,delivery:j.delivery??null,telegramMessageId:j.telegramMessageId??null,updatedAt:j.updatedAt,sceneVersion:j.projectVersion};
 const next=existing<0?[...runs,r]:runs.map((x,i)=>i===existing?r:x);
 return {...p,scenes:p.scenes.map(s=>s.id===scene.id?{...s,runs:next}:s),updatedAt:j.updatedAt};
}

export const SOURCE_TTL=3600, RUN_TTL=172800, KEY_TTL=172800, MAX_VIDEO_BYTES=49000000;
export const VIDEO_CHUNK_BYTES=12*1024*1024;
const DIRECT_VIDEO_BYTES=25*1024*1024;
const num=v=>typeof v==='number'||typeof v==='string'&&v.trim()!==''?Number(v):NaN;
export const money=v=>Number.isFinite(num(v))&&num(v)>=0?num(v):null;
export function videoSpec(input,available){
 const model=HELI_MODELS.find(m=>m.id===input?.model);
 const prompt=typeof input?.prompt==='string'?input.prompt.trim():'';
 if(!model||!available.includes(model.id)||!model.durations.includes(input.duration)||!['9:16','16:9','1:1'].includes(input.aspect)||!prompt||prompt.length>3000||typeof input.audio!=='boolean'||input.audio&&!model.audio||!['',...model.resolutions].includes(input.resolution)||input.confirmed!==true||!REQUEST_ID.test(input.requestId??''))throw Error('VIDEO_INVALID');
 return {model:model.id,duration:input.duration,aspect_ratio:input.aspect,prompt,...(input.resolution?{resolution:input.resolution}:{}),...(model.audio?{generate_audio:input.audio}:{})};
}
export function providerJob(data,expected){
 if(!VIDEO_ID.test(data?.id??'')||(expected&&data.id!==expected)||!PROVIDER_STATES.includes(data?.status))throw Error('HELI_BAD_RESPONSE');
 return {providerId:data.id,status:data.status,cost:money(data.cost_rub),expiresAt:Number.isSafeInteger(data.expires_at)?data.expires_at*1000:null,code:data.status==='failed'?'HELI_FAILED':null};
}
export function publicVideo(j){
 if(!j)return null;
 const {requestId,model,status,providerId,duration,createdAt,updatedAt,cost,expiresAt,code,delivery}=j;
 return {requestId,model,status,projectId:j.projectId??null,sceneId:j.sceneId??null,telegramMessageId:j.telegramMessageId??null,providerId:providerId??null,duration,createdAt,updatedAt,cost:cost??null,expiresAt:expiresAt??null,code:code??null,delivery:delivery??null,quote:j.quote??null,clientCredits:status==='completed'&&toMinor(cost)!==null?videoCreditsForCost(toMinor(cost)):null};
}

export function createHeliVideoService({kv,cache,api,fetch,FormData,InputFile,tasks,EndpointError,economyPolicy,downloadSource,decodeBase64,encodeBase64}){
const BASE='https://getheli.ru/v1';
const BRIDGE='https://neuromagic.app.n8n.cloud/webhook/neuromagic-heli-bridge-v1';
const read=k=>kv.get(k,{consistent:true});
const keyId=id=>'private:heli-video:key:'+id, headId=id=>'heli-video:current:'+id, sourceId=id=>'heli-video:source:'+id, runId=(id,r)=>'heli-video:run:'+id+':'+r;
const error=(code,message)=>new EndpointError(message,{code});
const fail=(code,message)=>{throw error(code,message);};
const isBridge=k=>typeof k==='string'&&HELI_BRIDGE_KEY.test(k);
const keyValid=k=>typeof k==='string'&&(HELI_KEY.test(k)||isBridge(k));
async function owner(ctx){if(!authorizedAdmin(await read('private:config'),ctx))fail('ADMIN_DENIED','Видеотесты доступны только владельцу.');return ctx.initData.user.id;}
async function lock(id,fn){
 const k='heli-video:lock:'+id,token=String(Date.now())+':'+Math.random();
 if(!await cache.add(k,token,{ttl:240}))fail('VIDEO_BUSY','Операция уже выполняется. Обнови статус.');
 try{return await fn();}finally{try{if(await cache.get(k)===token)await cache.delete(k);}catch{}}
}
function bridgeBody(path,init){
 const method=init.method??'GET';
 if(method==='GET'&&path==='/key/status')return {action:'key_status'};
 if(method==='GET'&&path==='/models?kind=video')return {action:'catalog'};
 if(method==='POST'&&path==='/videos')return {action:'start',payload:JSON.parse(init.body)};
 const m=/^\/videos\/(video_[A-Za-z0-9_-]{1,150})(?:\/(cancel|content))?$/.exec(path);
 if(m&&method===(m[2]==='cancel'?'POST':'GET')){
  if(m[2]==='content'&&init.headers?.Range){
   const range=/^bytes=(\d+)-(\d+)$/.exec(init.headers.Range);
   if(!range)throw Error('HELI_VIDEO_CONTENT');
   const start=Number(range[1]),end=Number(range[2]);
   if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<start||end>=MAX_VIDEO_BYTES||end-start+1>VIDEO_CHUNK_BYTES)throw Error('HELI_VIDEO_CONTENT');
   return {action:'content_range',id:m[1],start,end};
  }
  return {action:m[2]||'status',id:m[1]};
 }
 throw Error('HELI_BAD_RESPONSE');
}
async function request(key,path,init={}){
 const bridged=isBridge(key),body=bridged?bridgeBody(path,init):null;
 try{
  if(bridged)return await fetch(BRIDGE,{method:'POST',headers:{'X-Neuromagic-Bridge':key,'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'error'});
  return await fetch(BASE+path,{...init,headers:{Authorization:'Bearer '+key,...init.headers}});
 }
 catch(e){
  const detail=String(e?.message??'')+' '+String(e?.name??'');
  const kind=/timeout|timed out|abort/i.test(detail)?'TIMEOUT':/certificate|tls|ssl/i.test(detail)?'TLS':/dns|enotfound|getaddrinfo/i.test(detail)?'DNS':/forbidden|blocked|not allowed|denied|allowlist/i.test(detail)?'BLOCKED':'';
  throw Error('HELI_NETWORK'+(kind?'_'+kind:''));
 }
}
async function json(key,path,init={}){
 const r=await request(key,path,init);
 if(!r.ok)throw Error('HELI_HTTP_'+r.status);
 try{return await r.json();}catch{throw Error('HELI_BAD_RESPONSE');}
}
const errCode=e=>/^HELI_(HTTP_[1-5][0-9]{2}|NETWORK(?:_TIMEOUT|_TLS|_DNS|_BLOCKED)?|BAD_RESPONSE|BAD_FILE|BAD_MODEL|VIDEO_SIZE|VIDEO_CONTENT)$/.test(e?.message??'')?e.message:'VIDEO_INTERNAL';
async function config(id){const c=await read(keyId(id));return keyValid(c?.key)?c:null;}
async function current(id){const rid=await read(headId(id));return REQUEST_ID.test(rid??'')?read(runId(id,rid)):null;}
const projectIndexKey=id=>'private:heli-video:project-index:'+id,projectKey=(id,pid)=>'private:heli-video:project:'+id+':'+pid;
async function projectIndex(id){const x=await read(projectIndexKey(id));return {selected:REQUEST_ID.test(x?.selected??'')?x.selected:null,items:Array.isArray(x?.items)?x.items.filter(p=>REQUEST_ID.test(p?.id??'')).slice(0,SHORTS_MAX_PROJECTS):[]};}
async function getProject(id,pid){return REQUEST_ID.test(pid??'')?read(projectKey(id,pid)):null;}
async function projectState(id,j){const i=await projectIndex(id);let selected=await getProject(id,i.selected);if(selected&&j?.projectId===selected.id)selected=recordShortsRun(selected,j);return {items:i.items,selected:selected??null,templates:SHORTS_TEMPLATES.map(({id,name})=>({id,name})),limit:SHORTS_MAX_PROJECTS};}
async function writeProject(id,p,idx){await kv.set(projectKey(id,p.id),p);if(idx){idx.items=idx.items.filter(x=>x.id!==p.id);idx.items.unshift({id:p.id,name:p.name,updatedAt:p.updatedAt});idx.selected=p.id;await kv.set(projectIndexKey(id),idx);}}
async function syncProjectRun(id,j){if(j.projectId){const p=await getProject(id,j.projectId);if(p){const next=recordShortsRun(p,j);if(next!==p)await writeProject(id,next);}}}
async function save(id,j,patch={}){const next={...j,...patch,updatedAt:Date.now()};await kv.set(runId(id,j.requestId),next,{ttl:RUN_TTL});try{await syncProjectRun(id,next);}catch{}return next;}
async function source(id){
 const [a,b]=await Promise.all([read(sourceId(id)),read('lab:source:'+id)]);
 return [a,b].filter(s=>s&&Number.isSafeInteger(s.messageId)&&typeof s.fileId==='string'&&['image/jpeg','image/png','image/webp'].includes(s.mime)&&Date.now()-s.at<SOURCE_TTL*1000).sort((x,y)=>y.at-x.at)[0]??null;
}
async function state(id){
 const [c,s,j,p]=await Promise.all([config(id),source(id),current(id),economyPolicy()]);
 const projects=await projectState(id,j);
 return {projects,connected:!!c,transport:c?(isBridge(c.key)?'bridge':'direct'):null,balance:c?.balance??null,balanceAt:c?.checkedAt??null,catalogAt:c?.catalogAt??null,models:HELI_MODELS.map(m=>({...m,rate:c?.rates?.[m.id]??null,available:c?.available?.includes(m.id)===true})),pricing:{multiplier:VIDEO_RETAIL_MULTIPLIER,creditRubMinor:VIDEO_CREDIT_RUB_MINOR,catalogFresh:!!c?.catalogAt&&Date.now()-c.catalogAt<VIDEO_CATALOG_TTL&&!!c.rates},styles:VIDEO_STYLES,preset:VIDEO_PRESET,source:s?{messageId:s.messageId,at:s.at}:null,job:publicVideo(j),paused:p.paused||p.cap===0};
}
async function verify(key){
 const status=await json(key,'/key/status');
 if(status?.object!=='key_status'||typeof status.key_id!=='string')throw Error('HELI_BAD_RESPONSE');
 return {key,keyId:status.key_id,balance:money(status.wallet_remaining_rub),available:[],rates:{},checkedAt:Date.now(),catalogAt:null};
}
async function verifyCatalog(key){
 const cat=await json(key,'/models?kind=video');
 if(!Array.isArray(cat?.data))throw Error('HELI_BAD_RESPONSE');
 const rates=normalizeVideoRates(cat.data);return {available:Object.keys(rates),rates};
}
async function enqueue(id,r,delay=0){
 try{await tasks.enqueue('pollGeneration',{heliVideo:{id,requestId:r}},{delay});}catch{}
}
async function requireConfig(id){const c=await config(id);if(!c)fail('VIDEO_KEY','Подключи ключ Heli.');return c;}
async function videoAdmin(input,ctx){
 const id=await owner(ctx),action=input?.action;
 if(action==='video_state')return state(id);
 return lock(id,async()=>{
  const j=await current(id);
  if(action==='video_project_create'){
   const idx=await projectIndex(id);let p;try{p=createShortsProject(input.projectId,input.template,input.duration);}catch{fail('SHORTS_INVALID','Проверь шаблон и длительность проекта.');}
   const existing=await getProject(id,p.id);if(existing){if(!idx.items.some(x=>x.id===p.id))await writeProject(id,existing,idx);else {idx.selected=p.id;await kv.set(projectIndexKey(id),idx);}return state(id);}
   if(idx.items.length>=SHORTS_MAX_PROJECTS)fail('SHORTS_LIMIT','Удали ненужный проект перед созданием нового.');
   await writeProject(id,p,idx);return state(id);
  }
  if(action==='video_project_select'||action==='video_project_save'||action==='video_project_delete'){
   const idx=await projectIndex(id),p=await getProject(id,input.projectId);if(!p||!idx.items.some(x=>x.id===p.id))fail('SHORTS_STALE','Проект не найден. Обнови данные.');
   if(action==='video_project_select'){idx.selected=p.id;await kv.set(projectIndexKey(id),idx);return state(id);}
   if(action==='video_project_save'){
    let next;try{next=editShortsProject(p,input);}catch(e){fail(e.message==='SHORTS_STALE'?'SHORTS_STALE':'SHORTS_INVALID','Проверь поля проекта или обнови его с сервера.');}
    await writeProject(id,next,idx);return state(id);
   }
   if(input.confirmed!==true||activeVideo(j)&&j.projectId===p.id)fail('SHORTS_INVALID','Сначала заверши активную сцену.');
   await kv.delete(projectKey(id,p.id));idx.items=idx.items.filter(x=>x.id!==p.id);if(idx.selected===p.id)idx.selected=idx.items[0]?.id??null;await kv.set(projectIndexKey(id),idx);return state(id);
  }
  if(action==='video_connect'){
   const key=typeof input.key==='string'?input.key.trim():'';
   if(!keyValid(key)||input.confirmed!==true)fail('VIDEO_KEY_FORMAT','Введи ключ Heli или отдельный секрет моста nmbridge-… и подтверди хранение на 48 часов.');
   let c;try{c=await verify(key);}catch(e){fail('KEY_'+errCode(e),'Проверка ключа Heli: '+errCode(e));}
   if(activeVideo(j)&&j.keyId!==c.keyId)fail('VIDEO_ACTIVE','Нельзя сменить ключ во время активной или неопределённой задачи.');
   const prev=await config(id);if(prev?.keyId===c.keyId&&isBridge(prev.key)===isBridge(c.key)){c.available=prev.available??[];c.rates=prev.rates??{};c.catalogAt=prev.catalogAt??null;}
   await kv.set(keyId(id),c,{ttl:KEY_TTL});return state(id);
  }
  if(action==='video_disconnect'){
   if(activeVideo(j))fail('VIDEO_ACTIVE','Сначала заверши или проверь текущую задачу.');
   await kv.delete(keyId(id));return state(id);
  }
  if(action==='video_balance'){
   const c=await requireConfig(id);
   try{const x=await json(c.key,'/key/status');if(x?.object!=='key_status'||x.key_id!==c.keyId)throw Error('HELI_BAD_RESPONSE');await kv.set(keyId(id),{...c,balance:money(x.wallet_remaining_rub),checkedAt:Date.now()},{ttl:KEY_TTL});}catch(e){fail(errCode(e),'Не удалось проверить баланс Heli: '+errCode(e));}
   return state(id);
  }
  if(action==='video_catalog'){
   const c=await requireConfig(id);
   try{const catalog=await verifyCatalog(c.key);await kv.set(keyId(id),{...c,...catalog,catalogAt:Date.now()},{ttl:KEY_TTL});}catch(e){fail('CATALOG_'+errCode(e),'Не удалось загрузить каталог Heli: '+errCode(e));}
   return state(id);
  }
  if(action==='video_source'){
   if(activeVideo(j))fail('VIDEO_ACTIVE','Сначала заверши текущий тест.');
   if(typeof input.body!=='string'||input.body.length>192*1024*4/3)fail('VIDEO_SOURCE','JPEG до 192 КБ. Для оригинала отправь фото с подписью /lab_photo.');
   let bytes;try{bytes=decodeBase64(input.body);}catch{fail('VIDEO_SOURCE','Некорректное изображение.');}
   if(memberPreviewMime(bytes,192*1024)!=='image/jpeg'||!imageDimensions(bytes,'image/jpeg'))fail('VIDEO_SOURCE','Некорректный JPEG.');
   const sent=await api.sendDocument({chat_id:id,document:new InputFile(bytes,'video-source.jpg',{type:'image/jpeg'}),disable_notification:true,caption:'Исходник теста Heli · генерация не запущена.'});
   const m=sent?.result||sent;if(!m?.document?.file_id||!Number.isSafeInteger(m.message_id))fail('VIDEO_SOURCE','Telegram не подтвердил загрузку.');
   await kv.set(sourceId(id),{messageId:m.message_id,fileId:m.document.file_id,mime:'image/jpeg',at:Date.now()},{ttl:SOURCE_TTL});
   return state(id);
  }
  const c=await requireConfig(id);
  if(action==='video_start'){
   let spec;try{spec=videoSpec(input,c.available);}catch{fail('VIDEO_INVALID','Проверь модель, длительность, промпт и подтверждение стоимости.');}
   const previous=await read(runId(id,input.requestId));if(previous)return state(id);
   if(activeVideo(j))fail('VIDEO_ACTIVE','Сначала заверши текущую задачу.');
   const p=await economyPolicy();if(p.paused||p.cap===0)fail('VIDEO_PAUSED','Студия на паузе.');
   let project={};if(input.projectId!=null||input.sceneId!=null){try{project=shortsProjectLink(await getProject(id,input.projectId),input,spec);}catch(e){fail(e.message==='SHORTS_STALE'?'SHORTS_STALE':'SHORTS_INVALID','Сохрани проект и заново выбери сцену.');}}
   const model=HELI_MODELS.find(m=>m.id===spec.model),s=model.inputKind==='text'?null:await source(id);if(model.inputKind!=='text'&&(!s||s.messageId!==input.sourceMessage))fail('VIDEO_SOURCE','Фото изменилось или истекло. Загрузи ещё раз.');
   const daily='heli-video:daily:'+id+':'+new Date(Date.now()+10800000).toISOString().slice(0,10),count=Number(await read(daily))||0;
   if(count>=6)fail('VIDEO_LIMIT','Лимит: 6 тестов в день.');
   if(!c.catalogAt||Date.now()-c.catalogAt>=VIDEO_CATALOG_TTL)fail('VIDEO_PRICE','Обнови список моделей и актуальные тарифы Heli.');
   let quote;try{quote=videoCreditQuote(spec,c.rates);}catch{fail('VIDEO_PRICE','Актуальная цена модели недоступна. Обнови каталог.');}
   if(c.balance!==null&&c.balance<quote.maxMinor/100)fail('VIDEO_BALANCE','Недостаточный остаток Heli по оценке. Обнови баланс.');
   await kv.set(daily,count+1,{ttl:172800});
   const now=Date.now(),r={requestId:input.requestId,keyId:c.keyId,model:spec.model,duration:spec.duration,spec,quote,...project,source:s,status:'local_queued',createdAt:now,updatedAt:now};
   await save(id,r);await kv.set(headId(id),r.requestId,{ttl:RUN_TTL});await enqueue(id,r.requestId);return state(id);
  }
  if(!j||input.requestId!==j.requestId)fail('VIDEO_STALE','Обнови текущую задачу.');
  if(action==='video_resume'){
   if(j.keyId!==c.keyId)fail('VIDEO_KEY','Нужен исходный ключ Heli.');
   if(j.status==='unknown'&&!j.providerId)fail('VIDEO_UNKNOWN','Найди ID задачи в кабинете Heli или подтверди отсутствие задачи.');
   if(j.status==='completed'&&j.delivery==='unknown')fail('VIDEO_DELIVERY_UNKNOWN','Проверь личный чат: отправка могла уже состояться.');
   if(j.status==='completed'&&j.delivery!=='sent'||activeVideo(j))await enqueue(id,j.requestId);
   return state(id);
  }
  if(action==='video_recover'){
   if(j.status!=='unknown'||j.providerId||!VIDEO_ID.test(input.providerId??'')||j.keyId!==c.keyId||input.confirmed!==true)fail('VIDEO_INVALID','Нужен ID неизвестной задачи.');
   let data;try{data=await json(c.key,'/videos/'+input.providerId);if(data.model!==j.model)throw Error('HELI_BAD_MODEL');data=providerJob(data,input.providerId);}catch(e){fail(errCode(e),'Heli не подтвердил задачу: '+errCode(e));}
   await save(id,j,data);await enqueue(id,j.requestId);return state(id);
  }
  if(action==='video_resolve'){
   if(j.status!=='unknown'||j.providerId||input.confirmed!==true)fail('VIDEO_INVALID','Операция недоступна.');
   await save(id,j,{status:'resolved',code:'MANUAL_RECONCILIATION'});return state(id);
  }
  if(action==='video_cancel'){
   if(!j.providerId||!['queued','in_progress'].includes(j.status)||j.keyId!==c.keyId||input.confirmed!==true)fail('VIDEO_INVALID','Задача не отменяется.');
   try{await save(id,j,providerJob(await json(c.key,'/videos/'+j.providerId+'/cancel',{method:'POST'}),j.providerId));}catch(e){fail(errCode(e),'Отмена не подтверждена. Обнови статус.');}
   return state(id);
  }
  fail('VIDEO_INVALID','Неизвестная операция.');
 });
}
async function contentBytes(r,limit=DIRECT_VIDEO_BYTES){
 if(!r.ok)throw Error('HELI_HTTP_'+r.status);
 if(!r.body)throw Error('HELI_VIDEO_CONTENT');
 const chunks=[];let total=0;
 for await(const part of r.body){if(!(part instanceof Uint8Array))throw Error('HELI_VIDEO_CONTENT');total+=part.length;if(total>limit)throw Error('HELI_VIDEO_SIZE');chunks.push(part);}
 const b=new Uint8Array(total);let offset=0;for(const p of chunks){b.set(p,offset);offset+=p.length;}
 return b;
}
function checkedMp4(bytes){
 if(bytes.length<12||String.fromCharCode(...bytes.subarray(4,8))!=='ftyp')throw Error('HELI_VIDEO_CONTENT');return bytes;
}
async function downloadVideo(key,id){
 const path='/videos/'+id+'/content';
 if(!isBridge(key))return checkedMp4(await contentBytes(await request(key,path)));
 // Each protected response stays below Telegram Serverless's 30 MB request limit.
 // Assemble the original MP4, verify every range and never submit a new generation.
 let video=null,total=null,start=0;
 while(total===null||start<total){
  const end=Math.min((total??MAX_VIDEO_BYTES)-1,start+VIDEO_CHUNK_BYTES-1);
  const r=await request(key,path,{headers:{Range:'bytes='+start+'-'+end}});
  if(!r.ok)throw Error('HELI_HTTP_'+r.status);
  if(r.status!==206)throw Error('HELI_VIDEO_CONTENT');
  const match=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(r.headers?.get?.('content-range')??'');
  if(!match)throw Error('HELI_VIDEO_CONTENT');
  const [first,last,size]=match.slice(1).map(Number);
  if(![first,last,size].every(Number.isSafeInteger)||size<12||first!==start||last!==Math.min(end,size-1)||last<first||total!==null&&size!==total)throw Error('HELI_VIDEO_CONTENT');
  if(size>MAX_VIDEO_BYTES)throw Error('HELI_VIDEO_SIZE');
  if(total===null){total=size;video=new Uint8Array(total);}
  const bytes=await contentBytes(r,last-first+1);
  if(bytes.length!==last-first+1)throw Error('HELI_VIDEO_CONTENT');
  video.set(bytes,first);start=last+1;
 }
 return checkedMp4(video);
}
async function deliver(id,j,c){
 if(j.delivery==='sent'||j.delivery==='unknown')return;
 if(j.delivery==='sending'){await save(id,j,{delivery:'unknown',code:'DELIVERY_UNKNOWN'});return;}
 let bytes;try{bytes=await downloadVideo(c.key,j.providerId);}catch(e){await save(id,j,{delivery:'failed',code:errCode(e)});return;}
 j=await save(id,j,{delivery:'sending'});
 try{
  const sent=await api.sendDocument({chat_id:id,document:new InputFile(bytes,'heli-'+j.providerId+'.mp4',{type:'video/mp4'}),caption:'🎬 '+(HELI_MODELS.find(m=>m.id===j.model)?.name||'Heli')+' · '+j.duration+' с\n'+(j.cost===null?'Стоимость в Heli':j.cost+' ₽')+'\n'+j.providerId});
  if(!Number.isSafeInteger((sent?.result||sent)?.message_id))throw Error('DELIVERY_UNKNOWN');
  await save(id,j,{delivery:'sent',code:null,telegramMessageId:(sent?.result||sent).message_id});
 }catch{await save(id,j,{delivery:'unknown',code:'DELIVERY_UNKNOWN'});}
}
async function runHeliVideo(x){
 if(!Number.isSafeInteger(x?.id)||x.id<=0||!REQUEST_ID.test(x.requestId??''))return;
 const id=x.id;if(!authorizedAdmin(await read('private:config'),{initData:{user:{id}}}))return;
 try{await lock(id,async()=>{
  let j=await read(runId(id,x.requestId));if(!j||j.requestId!==(await read(headId(id))))return;
  const c=await config(id);if(!c||j.keyId!==c.keyId)return;
  if(j.status==='uploading'){await save(id,j,{status:'failed',code:'UPLOAD_INTERRUPTED'});return;}
  if(j.status==='submitting'){await save(id,j,{status:'unknown',code:'SUBMISSION_UNKNOWN'});return;}
  if(j.status==='local_queued'){
   const p=await economyPolicy();if(p.paused||p.cap===0||Date.now()-j.createdAt>=SOURCE_TTL*1000){await save(id,j,{status:'failed',code:'START_EXPIRED_OR_PAUSED'});return;}
   let imageUrl;
   const mode=HELI_MODELS.find(m=>m.id===j.model)?.inputKind;
   if(mode!=='text'){
    j=await save(id,j,{status:'uploading'});
    try{
     const bytes=await downloadSource(api,j.source.fileId);
     if(memberPreviewMime(bytes,10*1024*1024)!==j.source.mime)throw Error('HELI_BAD_FILE');
     if(isBridge(c.key))imageUrl='data:'+j.source.mime+';base64,'+encodeBase64(bytes);
     else{
      const form=new FormData(),ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[j.source.mime];
      form.append('file',new InputFile(bytes,'source.'+ext,{type:j.source.mime}));
      const file=await json(c.key,'/files',{method:'POST',body:form});if(!FILE_ID.test(file?.id??''))throw Error('HELI_BAD_FILE');imageUrl=file.id;
     }
    }catch(e){await save(id,j,{status:'failed',code:errCode(e)});return;}
   }
   // Commit the paid POST claim before calling Heli. Never retry a submission.
   j=await save(id,j,{status:'submitting'});
   try{j=await save(id,j,providerJob(await json(c.key,'/videos',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...j.spec,...(imageUrl?{image_url:imageUrl}:{})})}))); }
   catch(e){const code=errCode(e);await save(id,j,{status:/^HELI_HTTP_(400|401|402|403|404|413|422|429)$/.test(code)?'failed':'unknown',code});return;}
  }else if(['queued','in_progress'].includes(j.status)&&VIDEO_ID.test(j.providerId??'')){
   try{j=await save(id,j,providerJob(await json(c.key,'/videos/'+j.providerId),j.providerId));}
   catch(e){await save(id,j,{code:errCode(e)});return;}
  }
  if(j.status==='completed')return deliver(id,j,c);
  if(['queued','in_progress'].includes(j.status)&&Date.now()-j.createdAt<30*60000)await enqueue(id,j.requestId,20);
 });}catch{}
}

return {videoAdmin,runHeliVideo};
}
