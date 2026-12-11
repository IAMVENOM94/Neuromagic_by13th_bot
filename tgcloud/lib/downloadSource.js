export const MAX_INPUT_BYTES=10*1024*1024;
function checked(bytes){
 if(!(bytes instanceof Uint8Array)||!bytes.length)throw Error('FILE_EMPTY');
 if(bytes.length>MAX_INPUT_BYTES)throw Error('FILE_TOO_LARGE');
 return bytes;
}
export function fileError(e){
 const raw=typeof e?.message==='string'?e.message:'';
 const desc=typeof e?.description==='string'?e.description:raw;
 const n=e?.code??e?.status??e?.statusCode;
 if(['FILE_TOO_LARGE','FILE_EMPTY','FILE_ID_INVALID','FILE_STREAM_FAILED'].includes(raw))return raw;
 if(/file is too big|file too large/i.test(desc))return 'FILE_TOO_LARGE';
 if(/wrong file identifier|invalid file.id|file_id_invalid|file reference expired|file not found/i.test(desc))return 'FILE_ID_INVALID';
 if(Number.isInteger(n)&&n>=400&&n<=599)return 'TG_HTTP_'+n;
 if(e?.name==='TimeoutError'||e?.name==='AbortError')return 'FILE_TIMEOUT';
 return 'FILE_TRANSFER_FAILED';
}
const permanent=c=>['FILE_TOO_LARGE','FILE_ID_INVALID','TG_HTTP_400','TG_HTTP_401','TG_HTTP_403','TG_HTTP_404','TG_HTTP_429'].includes(c);
export async function downloadSource(api,fileId,onFallback=async()=>{}){
 if(typeof fileId!=='string'||!fileId.length||fileId.length>1024)throw Error('FILE_ID_INVALID');
 let primary;
 try{return checked(await api.getFileContent(fileId));}
 catch(e){primary=fileError(e);if(permanent(primary))throw Error(primary);}
 // Read-only retry of the same Telegram file, never another generation.
 await onFallback(primary);
 try{
  const result=await api.getFileStream(fileId);
  if(Number.isFinite(result?.file?.file_size)&&result.file.file_size>MAX_INPUT_BYTES)throw Error('FILE_TOO_LARGE');
  if(!result?.body)throw Error('FILE_STREAM_FAILED');
  const chunks=[];let total=0;
  for await(const chunk of result.body){
   if(!(chunk instanceof Uint8Array))throw Error('FILE_STREAM_FAILED');
   total+=chunk.length;
   if(total>MAX_INPUT_BYTES)throw Error('FILE_TOO_LARGE');
   chunks.push(chunk);
  }
  const bytes=new Uint8Array(total);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  return checked(bytes);
 }catch(e){throw Error(fileError(e));}
}
