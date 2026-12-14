import {api,kv,fetch,InputFile} from 'sdk';
import {renderScreenWith,renderHomeWith} from './uiModel.js';
export const screen=(id,text,rows,mid)=>renderScreenWith(api,id,text,rows,mid);
const PATH='app:/Neuromagic/assets/banner.png';
const KEY='studio:disk-banner:v1';
async function diskBanner(){
 const saved=await kv.get(KEY);
 if(saved?.fileId)return saved.fileId;
 const cfg=await kv.get('private:archive',{consistent:true});
 if(!cfg?.token)return null;
 const r=await fetch('https://cloud-api.yandex.net/v1/disk/resources/download?path='+encodeURIComponent(PATH),{headers:{Authorization:'OAuth '+cfg.token}});
 if(!r.ok)return null;
 const href=(await r.json())?.href;
 if(typeof href!=='string'||!/^https:\/\/[a-z0-9.-]+\.yandex\.(?:net|ru)(?::443)?\//i.test(href))return null;
 const file=await fetch(href);
 if(!file.ok)return null;
 const bytes=new Uint8Array(await file.arrayBuffer());
 if(bytes.length<8||bytes.length>10*1024*1024||bytes[0]!==137||bytes[1]!==80||bytes[2]!==78||bytes[3]!==71)return null;
 return new InputFile(bytes,'banner.png',{type:'image/png'});
}
export async function homeScreen(id,text,rows,mid){
 const photo=await diskBanner().catch(()=>null);
 const sent=await renderHomeWith(api,id,text,rows,mid,photo);
 const photos=sent?.photo||sent?.result?.photo;
 const fileId=photos?.[photos.length-1]?.file_id;
 if(fileId&&typeof photo!=='string')try{await kv.set(KEY,{fileId},{ttl:3600});}catch{}
 return sent;
}
