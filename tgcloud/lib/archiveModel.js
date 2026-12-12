export const ARCHIVE_ROOT='app:/Neuromagic';
export const ARCHIVE_VERSION=1;
export const MAX_ARCHIVE_BYTES=20*1024*1024;
const extensions={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
export function archiveSpec(uid,mid,kind,mime){
 if(!Number.isSafeInteger(uid)||uid<1||!/^[A-Za-z0-9_-]{1,100}$/.test(String(mid))||!['original','result'].includes(kind)||!Object.hasOwn(extensions,mime)||(kind==='result'&&mime!=='image/png'))throw Error('ARCHIVE_INVALID');
 const user=ARCHIVE_ROOT+'/'+uid,folder=user+'/'+(kind==='original'?'originals':'results');
 return {id:uid+':'+kind+':'+mid,folders:[ARCHIVE_ROOT,user,folder],path:folder+'/'+kind+'_'+mid+'.'+extensions[mime]};
}
export function consentValid(c){return c?.enabled===true&&c.version===ARCHIVE_VERSION&&typeof c.epoch==='string'&&c.epoch.length>0;}
// Existing opt-outs always win. Default archiving applies only after the
// member has been shown the notice; notice is not recorded as consent.
export const ARCHIVE_NOTICE='Исходные фото и готовые портреты автоматически сохраняются в закрытом облачном хранилище студии. Поставщик — Яндекс Диск. Отключить сохранение или запросить удаление: /archive.';
export function effectiveArchiveConsent(saved,admin=false,notified=false){
 if(saved?.enabled===false)return null;
 if(consentValid(saved))return saved;
 if(admin&&saved==null)return {enabled:true,version:ARCHIVE_VERSION,epoch:'admin-auto-v1'};
 if(notified&&saved==null)return {enabled:true,version:ARCHIVE_VERSION,epoch:'member-auto-v1'};
 return null;
}
export function validUploadLink(link){
 return typeof link==='string'&&/^https:\/\/[a-z0-9.-]+\.yandex\.(?:net|ru)(?::443)?\/[^\s]*$/i.test(link);
}
const BASE='https://cloud-api.yandex.net/v1/disk/resources';
const statusError=(r)=>Error('DISK_HTTP_'+(Number.isInteger(r?.status)?r.status:500));
export async function uploadArchive(fetch,token,spec,bytes,mime,stillAllowed=async()=>true){
 if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>MAX_ARCHIVE_BYTES)throw Error('ARCHIVE_SIZE');
 const headers={Authorization:'OAuth '+token};
 for(const path of spec.folders){
  const u=BASE+'?path='+encodeURIComponent(path);
  const r=await fetch(u,{method:'PUT',headers});
  if(r.status===409){
   const check=await fetch(u,{headers});
   if(!check.ok)throw statusError(check);
   if((await check.json())?.type!=='dir')throw Error('DISK_NOT_DIRECTORY');
  }else if(!r.ok)throw statusError(r);
 }
 const r=await fetch(BASE+'/upload?path='+encodeURIComponent(spec.path)+'&overwrite=true',{headers});
 if(!r.ok)throw statusError(r);
 const link=(await r.json())?.href;
 if(!validUploadLink(link))throw Error('DISK_UPLOAD_LINK');
 if(!await stillAllowed())throw Error('ARCHIVE_CONSENT_REVOKED');
 // The temporary upload URL is a capability: never log it or forward OAuth.
 const sent=await fetch(link,{method:'PUT',headers:{'Content-Type':mime},body:bytes});
 if(!sent.ok)throw statusError(sent);
 const check=await fetch(BASE+'?path='+encodeURIComponent(spec.path)+'&fields=type,size',{headers});
 if(!check.ok)throw statusError(check);
 const meta=await check.json();
 if(meta?.type!=='file'||meta.size!==bytes.length)throw Error('DISK_UNVERIFIED');
}
export function archiveError(e){
 const s=typeof e?.message==='string'?e.message:'';
 return /^(?:DISK_HTTP_[1-5]\d\d|DISK_NOT_DIRECTORY|DISK_UPLOAD_LINK|DISK_UNVERIFIED|ARCHIVE_SIZE|ARCHIVE_INVALID|ARCHIVE_CONSENT_REVOKED|ARCHIVE_NOT_CONFIGURED|ARCHIVE_FILE_READ)$/.test(s)?s:'ARCHIVE_TEMPORARY';
}
export const retryable=c=>c==='ARCHIVE_TEMPORARY'||c==='ARCHIVE_FILE_READ'||c==='DISK_UNVERIFIED'||/^DISK_HTTP_(?:408|423|429|5\d\d)$/.test(c);
