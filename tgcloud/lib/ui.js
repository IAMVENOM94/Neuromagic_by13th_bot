import {api,kv,InputFile} from 'sdk';
import {renderScreenWith,renderHomeWith,BRAND_BANNER_KEY,BRAND_BANNER_REVISION,bundledWelcomeBytes,cachedWelcomeId,welcomePhotoFileId} from './uiModel.js';
import {rememberNavigation} from './chatCleanup.js';
export const screen=async(id,text,rows,mid)=>rememberNavigation(id,await renderScreenWith(api,id,text,rows,mid));

const newBanner=()=>new InputFile(bundledWelcomeBytes(),'neuromagic-welcome.jpg',{type:'image/jpeg'});
const saveBanner=async sent=>{
 const fileId=welcomePhotoFileId(sent);
 if(!fileId)return false;
 await kv.set(BRAND_BANNER_KEY,{revision:BRAND_BANNER_REVISION,fileId},{ttl:3600});
 return true;
};

export async function homeScreen(id,text,rows,mid){
 if(text.length>1024)return screen(id,text,rows,mid);
 const cached=cachedWelcomeId(await kv.get(BRAND_BANNER_KEY).catch(()=>null));
 const sent=await renderHomeWith(api,id,text,rows,mid,cached||newBanner(),cached?async()=>{
  try{await kv.delete(BRAND_BANNER_KEY);}catch{}
  return newBanner();
 }:null);
 // Only photos accepted by Telegram using the current revision can populate this key.
 if(welcomePhotoFileId(sent))try{await saveBanner(sent);}catch{}
 return rememberNavigation(id,sent);
}

// Trusted CLI smoke check only: send the actual bundled banner to the configured owner,
// verify Telegram returned a file_id, warm only this revision's cache, delete the probe.
export async function probeWelcomeBanner(id){
 const legacyCached=!!(await kv.get('studio:disk-banner:v2').catch(()=>null))?.fileId;
 const previousBrandCached=!!(await kv.get('studio:brand-banner:v1').catch(()=>null))?.fileId;
 const sent=await api.sendPhoto({chat_id:id,photo:newBanner(),caption:'Проверка фирменного баннера',disable_notification:true});
 const mid=sent?.message_id??sent?.result?.message_id;
 try{
  if(!await saveBanner(sent))throw Error('BANNER_TELEGRAM_FILE_ID_MISSING');
  const cached=cachedWelcomeId(await kv.get(BRAND_BANNER_KEY,{consistent:true}));
  if(cached!==welcomePhotoFileId(sent))throw Error('BANNER_CACHE_UNVERIFIED');
  return {bannerReady:true,revision:BRAND_BANNER_REVISION.slice(0,12),cacheVerified:true,legacyCached,previousBrandCached};
 }finally{if(Number.isSafeInteger(mid)&&mid>0)try{await api.deleteMessage({chat_id:id,message_id:mid});}catch{}}
}
