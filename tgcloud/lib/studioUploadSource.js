import {studioSessionId,studioChunkInfo,STUDIO_UPLOAD_MAX,STUDIO_CHUNK_READ,memberPreviewMime} from './nativeAdminModel.js';
import {decodeBase64} from './base64.js';
// Only called by the private generation task with a server-issued pointer.
// The exact child ID binds the pointer to its original Mini App session/slot.
export async function readStudioBatchSource(db,id,mid,mime,source){
 if(!Number.isSafeInteger(id)||id<1||!studioSessionId(source?.session)||!Number.isInteger(source.slot)||source.slot<0||source.slot>=5||mid!=='batch_'+source.session+'-p'+(source.slot+1)||!Number.isSafeInteger(source.bytes)||source.bytes<12||source.bytes>STUDIO_UPLOAD_MAX||!['image/jpeg','image/png','image/webp'].includes(mime))throw Error('STUDIO_SOURCE_INVALID');
 const bytes=new Uint8Array(source.bytes),params={':uid':id,':session':source.session,':slot':source.slot};
 let offset=0;
 while(offset<bytes.length){
  const rows=await db.all(STUDIO_CHUNK_READ,{...params,':offset':offset});
  if(!Array.isArray(rows)||!rows.length||rows.length>4)throw Error('STUDIO_SOURCE_INCOMPLETE');
  for(const row of rows){
   if(row.offset!==offset||offset>=bytes.length)throw Error('STUDIO_SOURCE_INCOMPLETE');
   const expected=studioChunkInfo({kind:'upload',bytes:source.bytes},offset,row.body),part=decodeBase64(row.body);
   if(part.length!==expected)throw Error('STUDIO_SOURCE_INCOMPLETE');
   bytes.set(part,offset);offset+=part.length;
  }
 }
 if(memberPreviewMime(bytes,STUDIO_UPLOAD_MAX)!==mime)throw Error('STUDIO_SOURCE_INVALID');
 return bytes;
}
