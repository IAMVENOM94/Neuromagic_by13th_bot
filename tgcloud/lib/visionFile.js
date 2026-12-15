import {providerCode} from './generationDiagnostics.js';
// Keep small requests on the known-good inline route. Larger images go to
// the tested OpenAI Files API, not a large JSON body or a public image URL.
export const FILE_UPLOAD_THRESHOLD=350*1024;
export const FILE_EXPIRY_SECONDS=3600;
export const validVisionFileId=id=>typeof id==='string'&&/^file-[A-Za-z0-9_-]{1,200}$/.test(id);
export function useVisionFile(bytes){return Number.isSafeInteger(bytes)&&bytes>=FILE_UPLOAD_THRESHOLD;}
export function terminalResponse(data){return ['completed','failed','cancelled','incomplete'].includes(data?.status);}
export async function deleteVisionFile(fetch,key,id){
 if(!validVisionFileId(id))return false;
 try{const r=await fetch('https://api.openai.com/v1/files/'+encodeURIComponent(id),{method:'DELETE',headers:{Authorization:'Bearer '+key}});return r.ok||r.status===404;}catch{return false;}
}
export async function uploadVisionFile({fetch,FormData,InputFile},key,bytes,mime){
 const extensions={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
 if(!(bytes instanceof Uint8Array)||!bytes.length||!Object.hasOwn(extensions,mime))throw Error('INVALID_INPUT');
 const form=new FormData();
 form.append('purpose','vision');
 form.append('expires_after[anchor]','created_at');
 form.append('expires_after[seconds]',String(FILE_EXPIRY_SECONDS));
 form.append('file',new InputFile(bytes,'source.'+extensions[mime],{type:mime}));
 const r=await fetch('https://api.openai.com/v1/files',{method:'POST',headers:{Authorization:'Bearer '+key},body:form});
 let data;try{data=await r.json();}catch{}
 if(!r.ok){const code=providerCode(data);const status=Number.isInteger(r.status)&&r.status>=100&&r.status<=599?r.status:500;throw Error('HTTP_'+status+(code?'_'+code:''));}
 if(!validVisionFileId(data?.id))throw Error('FILE_UPLOAD_ID');
 if(data.bytes!==bytes.length||!Number.isSafeInteger(data.expires_at)||data.expires_at<=Math.floor(Date.now()/1000)||data.expires_at>Math.floor(Date.now()/1000)+FILE_EXPIRY_SECONDS+120){
  await deleteVisionFile(fetch,key,data.id);
  throw Error('FILE_UPLOAD_METADATA');
 }
 return data.id;
}
