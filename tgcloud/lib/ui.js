import {api,kv,fetch,InputFile} from 'sdk';
import {renderScreenWith,renderHomeWith} from './uiModel.js';
import {adminIds} from './accountModel.js';
import {rememberNavigation} from './chatCleanup.js';
import {BRAND_BANNER_URL,BRAND_BANNER_KEY} from './homeModel.js';
export const screen=async(id,text,rows,mid)=>rememberNavigation(id,await renderScreenWith(api,id,text,rows,mid));
const ROOT='app:/Neuromagic/assets/';
const KEY='studio:disk-banner:v2';
const MAX=10*1024*1024;
const code=(stage,r)=>stage+'_'+(Number.isInteger(r?.status)?r.status:'UNKNOWN');
async function loadBytes(file){
 if(typeof file.arrayBuffer==='function'){
  const bytes=new Uint8Array(await file.arrayBuffer());
  if(bytes.length>MAX)throw Error('BANNER_TOO_LARGE');
  return bytes;
 }
 if(!file.body)throw Error('BANNER_EMPTY_RESPONSE');
 const chunks=[];let total=0;
 for await(const chunk of file.body){
  if(!(chunk instanceof Uint8Array))throw Error('BANNER_INVALID_STREAM');
  total+=chunk.length;
  if(total>MAX)throw Error('BANNER_TOO_LARGE');
  chunks.push(chunk);
 }
 const bytes=new Uint8Array(total);let offset=0;
 for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 return bytes;
}
async function diskBanner(){
 const saved=await kv.get(KEY).catch(()=>null);
 if(typeof saved?.fileId==='string'&&saved.fileId)return saved.fileId;
 const cfg=await kv.get('private:archive',{consistent:true});
 if(!cfg?.token)throw Error('BANNER_NO_DISK_TOKEN');
 const headers={Authorization:'OAuth '+cfg.token};
 let href;
 for(const name of ['banner.png','banner.jpg','banner.jpeg']){
  let r;
  try{r=await fetch('https://cloud-api.yandex.net/v1/disk/resources/download?path='+encodeURIComponent(ROOT+name),{headers});}
  catch{throw Error('BANNER_DISK_REQUEST_FAILED');}
  if(r.status===404)continue;
  if(!r.ok)throw Error(code('BANNER_DISK_HTTP',r));
  try{href=(await r.json())?.href;}catch{throw Error('BANNER_INVALID_DISK_RESPONSE');}
  if(typeof href!=='string'||!/^https:\/\/[a-z0-9.-]+\.yandex\.(?:net|ru)(?::443)?\//i.test(href))throw Error('BANNER_INVALID_DOWNLOAD_LINK');
  break;
 }
 if(!href)throw Error('BANNER_NOT_FOUND');
 let file;
 try{file=await fetch(href);}catch{throw Error('BANNER_DOWNLOAD_FAILED');}
 if(!file.ok)throw Error(code('BANNER_DOWNLOAD_HTTP',file));
 let bytes;
 try{bytes=await loadBytes(file);}catch(e){if(e?.message==='BANNER_TOO_LARGE')throw e;throw Error('BANNER_READ_FAILED');}
 if(bytes.length<8)throw Error('BANNER_EMPTY_OR_TRUNCATED');
 const png=[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v);
 const jpg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 if(!png&&!jpg)throw Error('BANNER_UNSUPPORTED_FORMAT');
 return new InputFile(bytes,png?'banner.png':'banner.jpg',{type:png?'image/png':'image/jpeg'});
}
async function brandBanner(){
 const saved=await kv.get(BRAND_BANNER_KEY).catch(()=>null);
 if(typeof saved?.fileId==='string'&&saved.fileId)return saved.fileId;
 let response;
 try{response=await fetch(BRAND_BANNER_URL);}catch{throw Error('BANNER_BRAND_REQUEST_FAILED');}
 if(!response.ok)throw Error(code('BANNER_BRAND_HTTP',response));
 const bytes=await loadBytes(response);
 if(bytes.length<8||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255)throw Error('BANNER_BRAND_INVALID_JPEG');
 return new InputFile(bytes,'neuromagic-welcome.jpg',{type:'image/jpeg'});
}
const safeCode=e=>/^BANNER_[A-Z0-9_]+$/.test(String(e?.message||''))?e.message:'BANNER_UNEXPECTED_ERROR';
async function owner(id){
 try{return adminIds(await kv.get('private:config')).includes(id);}catch{return false;}
}
export async function homeScreen(id,text,rows,mid){
 let photo,key=BRAND_BANNER_KEY;
 // The bundled branded artwork is primary. Retain the previous Disk banner as a safe fallback.
 try{photo=await brandBanner();}
 catch(e){
  key=KEY;
  try{photo=await diskBanner();}
  catch(fallback){
   const suffix=await owner(id)?'\n\n⚠ Баннер: '+safeCode(e)+' / '+safeCode(fallback):'';
   return screen(id,text+suffix,rows,mid);
  }
 }
 if(text.length>1024){
  const suffix=await owner(id)?'\n\n⚠ Баннер: BANNER_CAPTION_TOO_LONG':'';
  return screen(id,text+suffix,rows,mid);
 }
 const sent=await renderHomeWith(api,id,text,rows,mid,photo);
 const photos=sent?.photo||sent?.result?.photo;
 const fileId=photos?.[photos.length-1]?.file_id;
 if(fileId&&typeof photo!=='string')try{await kv.set(key,{fileId},{ttl:3600});}catch{}
 // A text response means Telegram rejected the photo and the renderer used its safe fallback.
 if(!fileId&&(sent?.text||sent?.result?.text)){
  if(typeof photo==='string')try{await kv.delete(key);}catch{}
  if(await owner(id))try{await api.sendMessage({chat_id:id,text:'⚠ Баннер: BANNER_TELEGRAM_PHOTO_FAILED'});}catch{}
 }
 return rememberNavigation(id,sent);
}
