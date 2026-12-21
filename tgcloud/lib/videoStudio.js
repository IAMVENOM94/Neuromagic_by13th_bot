import {authorizedAdmin,memberPreviewMime} from './nativeAdminModel.js';
import {imageDimensions} from './photoFlow.js';
import {VIDEO_HOLD_SQL,VIDEO_SETTLE_SQL,videoWalletKeys,EVENT_SQL,BALANCE_SQL} from './walletSql.js';

// Owner-only video studio. Provider boundary and project state remain separate from photo/admin code.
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
 {id:'google/gemini-omni-flash/v1.2/text-to-video',name:'Gemini Omni Flash',inputKind:'text',durations:[5,10],resolutions:[],audio:true,min:3.81,max:3.81},
 {id:'pixverse/v6/transition',name:'PixVerse V6 Transition',inputKind:'keyframes',durations:[5],resolutions:['720p'],audio:false,directOnly:true},
 {id:'kling-video/o3/pro/video-to-video/edit',name:'Kling O3 Edit Pro',inputKind:'video',durations:[5,10],resolutions:[],audio:false,directOnly:true},
 {id:'kling-video/v2.6/pro/motion-control',name:'Kling Motion Control 2.6 Pro',inputKind:'motion',durations:[5,10],resolutions:[],audio:false,directOnly:true},
 {id:'latentsync',name:'LatentSync · Lip Sync',inputKind:'lipsync',durations:[5,10],resolutions:[],audio:false,directOnly:true,promptOptional:true}
]);
export const VIDEO_MODES=Object.freeze({
 text:[],image:['first'],reference:['first'],keyframes:['first','last'],video:['video'],motion:['first','video'],lipsync:['video','audio'],avatar:['first','audio'],utility:['video'],soundtrack:['video','audio']
});
export const videoMode=m=>m?.inputKind||'image';
export const videoSlots=m=>VIDEO_MODES[videoMode(m)]??[];
export function videoMediaSpec(m,slot,now=Date.now()){
 if(!['first','last','video','audio'].includes(slot)||!Number.isSafeInteger(m?.message_id)||m.chat?.type!=='private'||m.from?.id!==m.chat?.id)return null;
 let f,mime,duration=null;
 if(slot==='first'||slot==='last'){
  f=m.photo?.at(-1)??m.document;mime=m.photo?.length?'image/jpeg':f?.mime_type;
  if(!['image/jpeg','image/png','image/webp'].includes(mime))return null;
 }else if(slot==='video'){
  f=m.video;mime=f?.mime_type??'video/mp4';duration=f?.duration;
  if(mime!=='video/mp4'||!Number.isSafeInteger(duration)||duration<1||duration>60)return null;
 }else{
  f=m.audio??m.voice;mime=f?.mime_type??(m.voice?'audio/ogg':'audio/mpeg');duration=f?.duration;
  if(!['audio/mpeg','audio/mp3','audio/wav','audio/x-wav','audio/ogg','audio/mp4'].includes(mime)||!Number.isSafeInteger(duration)||duration<1||duration>60)return null;
 }
 if(typeof f?.file_id!=='string'||!f.file_id||f.file_id.length>1024||!Number.isSafeInteger(f.file_size)||f.file_size<=0||f.file_size>10*1024*1024)return null;
 return {messageId:m.message_id,fileId:f.file_id,mime,duration,at:now};
}
function mediaBytesMatch(bytes,mime){
 if(!(bytes instanceof Uint8Array)||bytes.length<12||bytes.length>10*1024*1024)return false;
 const prefix=String.fromCharCode(...bytes.subarray(0,12));
 if(mime.startsWith('image/'))return memberPreviewMime(bytes,10*1024*1024)===mime;
 if(mime==='video/mp4'||mime==='audio/mp4')return prefix.slice(4,8)==='ftyp';
 if(mime==='audio/mpeg'||mime==='audio/mp3')return prefix.startsWith('ID3')||bytes[0]===255&&(bytes[1]&224)===224;
 if(mime==='audio/ogg')return prefix.startsWith('OggS');
 if(mime==='audio/wav'||mime==='audio/x-wav')return prefix.startsWith('RIFF')&&prefix.slice(8)==='WAVE';
 return false;
}
export function videoInputPayload(model,uploaded){
 const slots=videoSlots(model);
 if(slots.some(k=>typeof uploaded[k]!=='string'||!uploaded[k]))throw Error('VIDEO_SOURCE');
 if(videoMode(model)==='text')return {};
 if(videoMode(model)==='image')return {image_url:uploaded.first};
 if(videoMode(model)==='reference')return {reference_image_urls:[uploaded.first]};
 if(videoMode(model)==='avatar')return {image_url:uploaded.first,audio_url:uploaded.audio};
 if(videoMode(model)==='utility')return {video_url:uploaded.video};
 if(videoMode(model)==='soundtrack')return {video_url:uploaded.video,audio_url:uploaded.audio};
 if(videoMode(model)==='keyframes')return model.id==='pixverse/v6/transition'?{first_image_url:uploaded.first,end_image_url:uploaded.last}:{frame_images:[{file_id:uploaded.first,frame_type:'first_frame'},{file_id:uploaded.last,frame_type:'last_frame'}]};
 if(videoMode(model)==='motion')return {image_url:uploaded.first,video_url:uploaded.video};
 if(videoMode(model)==='video')return {video_url:uploaded.video};
 if(videoMode(model)==='lipsync')return {video_url:uploaded.video,audio_url:uploaded.audio};
 throw Error('VIDEO_INVALID');
}
// Keep deprecated exports empty so old internal callers do not inject prompts.
export const AUDIO_MODELS=Object.freeze([
 {id:'elevenlabs/tts/eleven-v4',name:'ElevenLabs Eleven v4',kind:'speech',voices:['Sarah','Roger','George','Adam','Bella','Daniel','Lily','Matilda']},
 {id:'elevenlabs/tts/turbo-v2.5',name:'ElevenLabs Turbo 2.5',kind:'speech',voices:['Sarah','Roger','George','Adam','Bella','Daniel','Lily','Matilda']},
 {id:'fish-audio/s2.1-pro',name:'Fish Audio S2.1 Pro',kind:'speech',customVoice:true},
 {id:'minimax-music/v2',name:'MiniMax Music',kind:'music',durations:[15,30,60]},
 {id:'elevenlabs/sound-effects/v3',name:'ElevenLabs Sound Effects',kind:'sfx',durations:[3,5,10,20]}
]);
export const VOICE_ID=/^vh_[A-Za-z0-9_-]{1,150}$/;
export const AUDIO_JOB_ID=/^job_[A-Za-z0-9_-]{1,150}$/;
export function normalizeAudioRates(catalog){
 const out={};
 for(const m of AUDIO_MODELS){
  const found=catalog.find(x=>x?.id===m.id&&x.kind===m.kind&&x.supports_universal_jobs===true),p=found?.pricing;
  if(p?.currency!=='RUB')continue;
  const unit=m.kind==='speech'?'per_1k_chars':m.kind==='music'&&p.per_generation!=null?'per_generation':'per_second';
  const rate=toMinor(p[unit]);if(rate===null||rate<=0)continue;
  out[m.id]={unit,rate};
 }
 return out;
}
export function audioSpec(input,rates,voices=[]){
 const m=AUDIO_MODELS.find(m=>m.id===input?.model),rate=m&&rates?.[m.id],text=typeof input?.text==='string'?input.text.trim():'';
 if(!m||!rate||!text||text.length>2000||!REQUEST_ID.test(input.requestId??'')||input.confirmed!==true)throw Error('AUDIO_INVALID');
 let data,units,duration=null;
 if(m.kind==='speech'){
  if(m.customVoice?(!VOICE_ID.test(input.voice??'')||!voices.some(v=>v.id===input.voice)||input.consent!==true):!m.voices.includes(input.voice))throw Error('AUDIO_VOICE');
  data={text,voice:input.voice,response_format:'mp3'};units=text.length/1000;
 }else{
  if(!m.durations.includes(input.duration))throw Error('AUDIO_INVALID');
  duration=input.duration;data={prompt:text,duration};units=rate.unit==='per_generation'?1:duration;
 }
 const maxMinor=Math.ceil(rate.rate*units);if(!Number.isSafeInteger(maxMinor)||maxMinor<1||maxMinor>VIDEO_COST_LIMIT_MINOR)throw Error('AUDIO_PRICE');
 const reserveCredits=videoCreditsForCost(maxMinor);
 return {model:m.id,kind:m.kind,duration,spec:{model:m.id,input:data},quote:{minMinor:maxMinor,maxMinor,reserveCredits,minCredits:reserveCredits,multiplier:VIDEO_RETAIL_MULTIPLIER,creditRubMinor:VIDEO_CREDIT_RUB_MINOR}};
}
export function audioProviderJob(data,expected){
 if(!AUDIO_JOB_ID.test(data?.id??'')||(expected&&data.id!==expected)||!PROVIDER_STATES.includes(data?.status))throw Error('HELI_BAD_RESPONSE');
 return {providerId:data.id,status:data.status,cost:money(data.cost_rub),code:data.status==='failed'?'HELI_FAILED':null};
}
export function rendererConfig(input){
 const url=typeof input?.url==='string'?input.url.trim().replace(/\/$/,''):'',token=input?.token;
 if(!/^https:\/\/[a-z0-9](?:[a-z0-9.-]{0,180}[a-z0-9])?\.[a-z]{2,24}(?::443)?$/i.test(url)||/\.(?:localhost|local|internal|test|invalid)$/i.test(url)||!/^[-_A-Za-z0-9]{32,160}$/.test(token??''))throw Error('RENDER_CONFIG');
 return {url,token};
}
export function renderSpec(input,jobs){
 if(input?.confirmed!==true||!REQUEST_ID.test(input.requestId??'')||!['9:16','16:9','1:1'].includes(input.aspect)||![720,1080].includes(input.resolution)||!['contain','cover'].includes(input.fit)||!Array.isArray(input.clips)||input.clips.length<1||input.clips.length>12||!Array.isArray(input.tracks)||input.tracks.length>12)throw Error('RENDER_INVALID');
 const num=(n,a,b)=>typeof n==='number'&&Number.isFinite(n)&&n>=a&&n<=b;
 function asset(x,audio){
  const job=jobs.find(j=>j.requestId===x?.requestId&&j.status==='completed'&&j.delivery==='sent'&&typeof j.assetFileId==='string'&&j.assetFileId.length<=1024&&(audio?j.mediaType==='audio':j.mediaType!=='audio'));
  if(!job)throw Error('RENDER_ASSET');
  return job.assetFileId;
 }
 const clips=input.clips.map(x=>{
  if(!num(x.start,0,120)||!num(x.end,0,120)||x.end-x.start<.25||typeof x.caption!=='string'||x.caption.length>240||!num(x.volume,0,1))throw Error('RENDER_INVALID');
  return {fileId:asset(x,false),start:x.start,end:x.end,caption:x.caption,volume:x.volume};
 });
 const duration=clips.reduce((n,x)=>n+x.end-x.start,0);if(duration>120.01)throw Error('RENDER_INVALID');
 const tracks=input.tracks.map(x=>{
  if(!num(x.offset,0,duration-.05)||!num(x.volume,0,1)||typeof x.loop!=='boolean')throw Error('RENDER_INVALID');
  return {fileId:asset(x,true),offset:x.offset,volume:x.volume,loop:x.loop};
 });
 return {id:input.requestId,aspect:input.aspect,resolution:input.resolution,fit:input.fit,clips,tracks};
}
export const VIDEO_PRESET='';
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
export function normalizeVideoRates(catalog,models=HELI_MODELS){
 if(!Array.isArray(catalog))throw Error('VIDEO_PRICE');
 const rates={};
 for(const m of models){
  const p=catalog.find(x=>x?.id===m.id)?.pricing;
  if(p?.currency!=='RUB'||p.per_compute_second!=null||p.per_compute_second_max!=null||p.per_computational_second!=null||/compute/i.test(String(p.unit??p.billing_unit??'')))continue;
  const unit=p.per_second!=null?'second':p.per_minute!=null?'minute':p.per_generation!=null?'generation':null;
  if(!unit)continue;
  const field='per_'+unit,min=toMinor(p[field]),max=toMinor(p[field+'_max']??p[field]);
  const imageCount=videoSlots(m).filter(k=>k==='first'||k==='last').length;
   const singleImage=p.per_input_image==null?0:toMinor(p.per_input_image);
   const image=singleImage===null?null:singleImage*imageCount;
  if(min===null||max===null||max<min||max<=0||image===null)continue;
  const resolutions={};
  if(unit==='second'&&p.per_second_by_resolution&&typeof p.per_second_by_resolution==='object')for(const res of m.resolutions){
   const amount=toMinor(p.per_second_by_resolution[res]);if(amount!==null&&amount<=max)resolutions[res]=amount;
  }
  rates[m.id]={min,max,image,resolutions,...(unit==='second'?{}:{unit})};
 }
 return rates;
}
// Live Heli catalog: no guessing a price or a duration for unknown models.
// Unsupported entries remain visible with a reason; the browser cannot unlock them.
const MODEL_SLUG=/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$/;
const listOf=(...values)=>values.find(Array.isArray)??[];
const uniq=(values,valid,convert=x=>x)=>[...new Set(values.map(convert).filter(valid))];
const ratio=x=>typeof x==='string'&&/^[1-9][0-9]?:[1-9][0-9]?$/.test(x);
// Public Heli model cards (20 Dec 2026) explicitly document text prompts on these root slugs.
const rootTextModels=Object.freeze({
 'bytedance/seedance-2.6':{durations:Array.from({length:27},(_,i)=>i+4),resolutions:['720p','1080p','4k'],aspects:['16:9','4:3','1:1','3:4','9:16','21:9'],audio:true},
 'black-forest-labs/flux-3-1-video':{durations:Array.from({length:16},(_,i)=>i+5),resolutions:['720p','1080p','2k','4k'],aspects:['21:9','16:9','4:3','1:1','3:4','9:16','2:1','9:21'],audio:true},
 'google/veo-3.1':{durations:[4,6,8],resolutions:['720p','1080p','4k'],aspects:['16:9','9:16'],audio:true},
 'google/veo-3.1-fast':{durations:[4,6,8],resolutions:['720p','1080p','4k'],aspects:['16:9','9:16'],audio:true},
 'runway/gen-4.5':{durations:[2,3,4,5,6,7,8,9,10],resolutions:['720p'],aspects:['16:9','9:16'],audio:false}
});
const utilityIds=new Set(['workflow-utilities/auto-subtitle']);
export function normalizeVideoCatalog(rows){
 if(!Array.isArray(rows)||rows.length>1500)throw Error('HELI_BAD_RESPONSE');
 const result=[],seen=new Set();
 for(const row of rows){
  const id=row?.id,legacy=HELI_MODELS.find(m=>m.id===id);
  if(typeof id!=='string'||!MODEL_SLUG.test(id)||id.includes('..')||id==='constructor'||id==='prototype'||seen.has(id)||row.kind&&row.kind!=='video'||!row.kind&&!legacy)continue;
  seen.add(id);
  const v=row.video&&typeof row.video==='object'?row.video:{},documented=Object.hasOwn(rootTextModels,id)?rootTextModels[id]:null,category=typeof row.category==='string'?row.category.slice(0,80):'';
  const label=typeof row.name==='string'?row.name:typeof row.display_name==='string'?row.display_name:legacy?.name??id;
  let mode=legacy?videoMode(legacy):null;
  const isUtility=utilityIds.has(id),isSoundtrack=id==='ffmpeg-api/merge-audio-video';
  if(!mode){
   if(isUtility)mode='utility';
   else if(isSoundtrack)mode='soundtrack';
   else if(id.includes('lipsync')||id.includes('lip-sync')&&!id.includes('image-to-video'))mode='lipsync';
   else if(/omnihuman|ai-avatar/.test(id))mode='avatar';
   else if(/motion-control/.test(id))mode='motion';
   else if(/first-last-frame-to-video|\/transition$/.test(id))mode='keyframes';
   else if(/\/reference-to-video$/.test(id)||category==='reference-to-video')mode='reference';
   else if(/\/text-to-video$/.test(id)||category==='text-to-video'||v.mode==='text-to-video'||v.supports_text_to_video===true||documented)mode='text';
   else if(/\/image-to-video$/.test(id)||category==='image-to-video'||v.mode==='image-to-video'||v.supports_image_to_video===true)mode='image';
   else if(/\/video-to-video(?:\/edit)?$|\/edit-video$|\/continue-video$|\/extend-video$/.test(id))mode='video';
  }
  // Utility schemas and cost units differ: do not treat these as generic AI transforms.
  if(/^(ffmpeg-api|workflow-utilities)\//.test(id)&&!isUtility&&!isSoundtrack)mode=null;
  const durations=uniq(listOf(v.durations,v.duration_options,v.duration_seconds,v.allowed_durations,v.supported_durations,v.seconds,v.duration),x=>Number.isSafeInteger(x)&&x>=1&&x<=120,x=>typeof x==='number'||typeof x==='string'&&/^\d+$/.test(x)?Number(x):NaN);
  const resolutions=uniq(listOf(v.resolutions,v.resolution_options,v.allowed_resolutions,v.supported_resolutions,v.resolution),x=>typeof x==='string'&&/^(?:[1-9]\d{2,3}p|[1248]k)$/i.test(x));
  const aspects=uniq(listOf(v.aspect_ratios,v.aspect_ratio_options,v.allowed_aspect_ratios,v.supported_aspect_ratios,v.aspect_ratio),ratio);
  // Source-duration operations use measured Telegram duration, not a guessed output size.
  const sourceDuration=isUtility||isSoundtrack;
  const model={...legacy,id,name:label.trim().slice(0,100)||id,provider:typeof row.provider==='string'?row.provider.slice(0,60):id.split('/')[0],category,inputKind:mode??'catalog',durations:sourceDuration?Array.from({length:60},(_,i)=>i+1):durations.length?durations:legacy?.durations??documented?.durations??[],resolutions:sourceDuration?[]:resolutions.length?resolutions:legacy?.resolutions??documented?.resolutions??[],aspects:sourceDuration?['9:16','16:9','1:1']:aspects.length?aspects:legacy?['9:16','16:9','1:1']:documented?.aspects??[],audio:sourceDuration?false:typeof v.generate_audio==='boolean'?v.generate_audio:typeof v.supports_audio==='boolean'?v.supports_audio:typeof v.audio==='boolean'?v.audio:legacy?.audio??documented?.audio??false,directOnly:legacy?.directOnly??!legacy,promptOptional:legacy?.promptOptional??(sourceDuration||mode==='avatar'||mode==='lipsync'),sourceDuration,requireResolution:!legacy&&!sourceDuration&&!!(resolutions.length||documented?.resolutions.length)};
  const rates=normalizeVideoRates([row],[model]),rate=Object.hasOwn(rates,id)?rates[id]:null;
  const endpointOK=!row.endpoint||typeof row.endpoint==='string'&&/^(?:POST )?(?:(?:https:\/\/getheli\.ru)?\/v1\/)?videos\/?$/.test(row.endpoint);
  const reason=!mode?'Требуется отдельная схема входных параметров':!endpointOK?'Другой эндпоинт':!model.durations.length||!model.aspects.length?'Нет подтверждённых длительностей или форматов':!rate?'Нет проверяемой верхней оценки цены':null;
  result.push({...model,rate,available:!reason,reason,slots:videoSlots(model)});
 }
 // Preserve historical paths only as inactive when absent from the returned catalog.
 for(const m of HELI_MODELS)if(!seen.has(m.id))result.push({...m,rate:null,available:false,reason:'Не найдено в актуальном каталоге',slots:videoSlots(m)});
 return result;
}
// Both the Mini App/server and the authenticated n8n bridge use this same capability check.
// The catalog has no reliable cost unit for FFmpeg/utility tools, so these still need individual adapters.
export const BRIDGE_VIDEO_PROTOCOL=2;
export function bridgeModelAllowed(model,protocol){
 if(!model?.available)return false;
 if(protocol===BRIDGE_VIDEO_PROTOCOL)return ['text','image','reference','keyframes','video','motion','lipsync','avatar'].includes(videoMode(model));
 return HELI_MODELS.some(m=>m.id===model.id&&!m.directOnly);
}
export function validateBridgeVideoRequest(rows,p,expectedMaxMinor){
 if(!p||typeof p!=='object'||Array.isArray(p))throw Error('VIDEO_INVALID');
 const models=normalizeVideoCatalog(rows),m=models.find(m=>m.id===p.model);
 const legacy=expectedMaxMinor==null;
 if(!bridgeModelAllowed(m,legacy?1:BRIDGE_VIDEO_PROTOCOL))throw Error('VIDEO_TRANSPORT');
 if(p.prompt!==undefined&&typeof p.prompt!=='string'||p.generate_audio!==undefined&&typeof p.generate_audio!=='boolean')throw Error('VIDEO_INVALID');
 const spec=videoSpec({model:p.model,duration:p.duration,aspect:p.aspect_ratio,resolution:p.resolution??'',audio:p.generate_audio??false,prompt:p.prompt??'',confirmed:true,requestId:'00000000000000000000000000000000'},[m.id],models);
 const q=videoCreditQuote(spec,{[m.id]:m.rate},models);
 if(!legacy&&(!Number.isSafeInteger(expectedMaxMinor)||expectedMaxMinor<q.maxMinor))throw Error('VIDEO_PRICE_CHANGED');
 const uploaded={};
 const isFile=x=>typeof x==='string'&&FILE_ID.test(x),oldImage=x=>bridgeModelAllowed(m,1)&&typeof x==='string'&&x.length<=14*1024*1024&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(x);
 const one=(slot,value)=>{if(!isFile(value)&&!(slot==='first'&&videoMode(m)==='image'&&oldImage(value)))throw Error('VIDEO_SOURCE');uploaded[slot]=value;};
 const mode=videoMode(m);
 if(mode==='image'||mode==='avatar'||mode==='motion')one('first',p.image_url);
 if(mode==='reference'){if(!Array.isArray(p.reference_image_urls)||p.reference_image_urls.length!==1)throw Error('VIDEO_SOURCE');one('first',p.reference_image_urls[0]);}
 if(mode==='keyframes'){
  if(m.id==='pixverse/v6/transition'){one('first',p.first_image_url);one('last',p.end_image_url);}
  else{if(!Array.isArray(p.frame_images)||p.frame_images.length!==2)throw Error('VIDEO_SOURCE');
   for(const [i,t] of ['first_frame','last_frame'].entries()){const f=p.frame_images[i];if(f?.frame_type!==t||Object.keys(f).length!==2)throw Error('VIDEO_SOURCE');one(i?'last':'first',f.file_id);}
  }
 }
 if(['video','motion','lipsync'].includes(mode))one('video',p.video_url);
 if(['avatar','lipsync'].includes(mode))one('audio',p.audio_url);
 const result={...spec,...videoInputPayload(m,uploaded)};
 if(Object.keys(p).some(k=>!Object.hasOwn(result,k)))throw Error('VIDEO_INVALID');
 return result;
}
export function videoCreditQuote(spec,rates,models=HELI_MODELS){
 const m=models.find(x=>x.id===spec?.model),r=m&&rates&&Object.hasOwn(rates,m.id)?rates[m.id]:null;
 if(!r||!m.durations.includes(spec.duration)||!['',...m.resolutions].includes(spec.resolution??'')||!Number.isSafeInteger(r.min)||!Number.isSafeInteger(r.max)||!Number.isSafeInteger(r.image)||r.min<0||r.max<r.min||r.max<=0||r.image<0)throw Error('VIDEO_PRICE');
 const selected=r.resolutions?.[spec.resolution];
 const minRate=Number.isSafeInteger(selected)&&selected>=0&&selected<=r.max?selected:r.min;
 const units=r.unit==='generation'?1:r.unit==='minute'?Math.ceil(spec.duration/60):spec.duration;
 const minMinor=Math.ceil(minRate*units)+r.image,maxMinor=Math.ceil(r.max*units)+r.image;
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
export const VIDEO_STYLES=Object.freeze([]);
export const HELI_KEY=/^sk-heli-[A-Za-z0-9._-]{8,240}$/;
export const HELI_BRIDGE_KEY=/^nmbridge-[A-Za-z0-9_-]{32,120}$/;
export const VIDEO_ID=/^video_[A-Za-z0-9_-]{1,150}$/;
export const FILE_ID=/^file_[A-Za-z0-9_-]{1,150}$/;
export const REQUEST_ID=/^[a-f0-9]{32}$/;
export const PROVIDER_STATES=['queued','in_progress','completed','failed','expired','cancelled'];
export const CLOSED=['completed','failed','expired','cancelled','resolved'];
export const activeVideo=j=>!!j&&(!CLOSED.includes(j.status)||(j.billingMode==='wallet'&&j.walletSettled!==true));
export async function videoWalletReserve(db,uid,requestId,credits){
 if(!db||!Number.isSafeInteger(credits)||credits<1||credits>10000)throw Error('VIDEO_WALLET');
 const k=videoWalletKeys(uid,requestId),params={':hold':k.hold,':uid':uid,':credits':credits,':job':k.job,':now':Date.now()};
 await db.run(VIDEO_HOLD_SQL,params);
 const h=await db.get(EVENT_SQL,{':id':k.hold}),settled=await db.get(EVENT_SQL,{':id':k.settle});
 if(settled)throw Error('VIDEO_WALLET_SETTLED');
 if(!h)return false;
 if(h.user_id!==uid||h.kind!=='video_reserve'||h.delta!==-credits||h.reference!==k.job)throw Error('VIDEO_WALLET');
 return true;
}
export async function videoWalletFinalize(db,uid,j){
 if(!db)throw Error('VIDEO_WALLET');
 const k=videoWalletKeys(uid,j.requestId),h=await db.get(EVENT_SQL,{':id':k.hold});
 if(!h){
  // No paid POST can have occurred without a confirmed hold.
  if(j.status==='failed'&&j.walletHeld!==true)return {chargedCredits:0,refundCredits:0,noHold:true};
  throw Error('VIDEO_WALLET');
 }
 if(h.user_id!==uid||h.kind!=='video_reserve'||h.reference!==k.job||h.delta!==-j.quote.reserveCredits)throw Error('VIDEO_WALLET');
 const settlement=videoCreditSettlement(-h.delta,j.status==='resolved'?'failed':j.status,j.cost);
 if(!settlement)return null;
 await db.run(VIDEO_SETTLE_SQL,{':settle':k.settle,':hold':k.hold,':uid':uid,':charged':settlement.chargedCredits,':job':k.job,':now':Date.now()});
 const e=await db.get(EVENT_SQL,{':id':k.settle});
 if(e?.user_id!==uid||e.kind!=='video_settlement'||e.reference!==k.job||e.delta!==settlement.refundCredits)throw Error('VIDEO_WALLET');
 return settlement;
}
// A Shorts project is a private storyboard. Generated files stay in the owner's chat.
export const SHORTS_TEMPLATES=Object.freeze([{id:'custom',name:'Пустой проект'}]);
export const SHORTS_MAX_SCENES=12;
const SHORTS_MAX_PROJECTS=12,SHORTS_MAX_RUNS=12;
const DEFAULT_TEXT_MODEL='minimax/h3-max-turbo/text-to-video';
const shortsStr=(v,max,required=false)=>{if(typeof v!=='string'||v.length>max||required&&!v.trim())throw Error('SHORTS_INVALID');return v.trim();};
export function createShortsProject(id,template='custom',duration=15,now=Date.now()){
 if(!REQUEST_ID.test(id??'')||template!=='custom'||![15,30,60].includes(duration))throw Error('SHORTS_INVALID');
 const count=duration===60?6:3,sec=duration/count;
 return {id,template:'custom',name:'Новый проект',title:'Новый ролик',description:'',aspect:'9:16',version:1,createdAt:now,updatedAt:now,scenes:Array.from({length:count},(_,i)=>({id:'s'+(i+1),name:'Сцена '+(i+1),voice:'',caption:'',prompt:'',inputKind:'text',model:DEFAULT_TEXT_MODEL,duration:sec,runs:[]})),archivedScenes:[]};
}
export function editShortsProject(p,input,now=Date.now(),models=HELI_MODELS){
 if(!p||input?.version!==p.version||!Array.isArray(input.scenes))throw Error('SHORTS_STALE');
 if(input.scenes.length<1||input.scenes.length>SHORTS_MAX_SCENES)throw Error('SHORTS_INVALID');
 const old=new Map(p.scenes.map(s=>[s.id,s])),archive=p.archivedScenes??[],retired=new Set(archive.map(s=>s.id)),seen=new Set();
 const scenes=input.scenes.map(s=>{
  const prev=old.get(s?.id);
  if(!s||typeof s.id!=='string'||(!prev&&!/^s_[a-f0-9]{16}$/.test(s.id))||retired.has(s.id)||seen.has(s.id))throw Error('SHORTS_INVALID');
  seen.add(s.id);
  const model=models.find(m=>m.id===s.model&&(m.inputKind||'image')===s.inputKind&&m.durations.includes(s.duration)&&(!m.aspects||m.aspects.includes('9:16'))&&!m.sourceDuration);if(!model)throw Error('SHORTS_INVALID');
  return {id:s.id,name:shortsStr(s.name,80,true),voice:shortsStr(s.voice,240),caption:shortsStr(s.caption,120),prompt:shortsStr(s.prompt,2000),inputKind:s.inputKind,model:model.id,duration:s.duration,runs:prev?.runs??[]};
 });
 if(scenes.reduce((n,s)=>n+s.duration,0)>120)throw Error('SHORTS_INVALID');
 // Never discard previous generated clips or their accounting history.
 const archivedScenes=[...archive,...p.scenes.filter(s=>!seen.has(s.id)&&s.runs?.length)];
 if(archivedScenes.length>48)throw Error('SHORTS_INVALID');
 return {...p,name:shortsStr(input.name,100,true),title:shortsStr(input.title,120,true),description:shortsStr(input.description,1600),scenes,archivedScenes,version:p.version+1,updatedAt:now};
}
export function shortsProjectLink(p,input,spec,models=HELI_MODELS){
 if(!p||p.id!==input.projectId||p.version!==input.projectVersion)throw Error('SHORTS_STALE');
 const s=p.scenes.find(x=>x.id===input.sceneId),m=models.find(x=>x.id===spec.model);
 if(!s||!m||s.duration!==spec.duration||s.model!==spec.model||s.prompt!==(spec.prompt??'')||s.inputKind!==(m.inputKind||'image')||spec.aspect_ratio!=='9:16'||(s.runs??[]).length>=SHORTS_MAX_RUNS)throw Error('SHORTS_INVALID');
 return {projectId:p.id,sceneId:s.id,projectVersion:p.version};
}
export function recordShortsRun(p,j){
 if(!p||p.id!==j.projectId||!REQUEST_ID.test(j.requestId??''))return p;
 const scene=[...p.scenes,...(p.archivedScenes??[])].find(s=>s.id===j.sceneId);if(!scene)return p;
 const runs=scene.runs??[],existing=runs.findIndex(r=>r.requestId===j.requestId);
 if(existing<0&&runs.length>=SHORTS_MAX_RUNS)return p;
 const r={requestId:j.requestId,model:j.model,duration:j.duration,status:j.status,providerId:j.providerId??null,cost:j.cost??null,delivery:j.delivery??null,telegramMessageId:j.telegramMessageId??null,updatedAt:j.updatedAt,sceneVersion:j.projectVersion,mediaType:j.mediaType??'video',walletSettlement:j.walletSettlement??null};
 const next=existing<0?[...runs,r]:runs.map((x,i)=>i===existing?r:x);
 return {...p,scenes:p.scenes.map(s=>s.id===scene.id?{...s,runs:next}:s),archivedScenes:(p.archivedScenes??[]).map(s=>s.id===scene.id?{...s,runs:next}:s),updatedAt:j.updatedAt};
}

export const SOURCE_TTL=3600, RUN_TTL=172800, KEY_TTL=172800, MAX_VIDEO_BYTES=49000000;
export const VIDEO_ACTIVE_LIMIT=2;
export const VIDEO_CHUNK_BYTES=12*1024*1024;
const DIRECT_VIDEO_BYTES=25*1024*1024;
const num=v=>typeof v==='number'||typeof v==='string'&&v.trim()!==''?Number(v):NaN;
export const money=v=>Number.isFinite(num(v))&&num(v)>=0?num(v):null;
export function videoSpec(input,available,models=HELI_MODELS){
 const model=models.find(m=>m.id===input?.model);
 const prompt=typeof input?.prompt==='string'?input.prompt.trim():'';
 if(!model||!available.includes(model.id)||!model.durations.includes(input.duration)||!(model.aspects??['9:16','16:9','1:1']).includes(input.aspect)||(!prompt&&!model.promptOptional)||prompt.length>3000||typeof input.audio!=='boolean'||input.audio&&!model.audio||!['',...model.resolutions].includes(input.resolution)||model.requireResolution&&!model.resolutions.includes(input.resolution)||input.confirmed!==true||!REQUEST_ID.test(input.requestId??''))throw Error('VIDEO_INVALID');
 return {model:model.id,duration:input.duration,aspect_ratio:input.aspect,...(prompt?{prompt}:{}),...(input.resolution?{resolution:input.resolution}:{}),...(model.audio?{generate_audio:input.audio}:{})};
}
export function providerJob(data,expected){
 if(!VIDEO_ID.test(data?.id??'')||(expected&&data.id!==expected)||!PROVIDER_STATES.includes(data?.status))throw Error('HELI_BAD_RESPONSE');
 return {providerId:data.id,status:data.status,cost:money(data.cost_rub),expiresAt:Number.isSafeInteger(data.expires_at)?data.expires_at*1000:null,code:data.status==='failed'?'HELI_FAILED':null};
}
// Presentation only: canonical Heli IDs, pricing and validated input schemas never change.
// Technical variants (LoRA, 22B, Distilled, 4K, Fast, Pro) stay visible and distinct.
const VIDEO_BRANDS=Object.freeze({
 'bytedance':'','black-forest-labs':'','blackforestlabs':'','alibaba':'','x-ai':'','xai':'','google':'','meta':'',
 'minimax':'MiniMax','kling-video':'Kling','kling':'Kling','runway':'Runway','tbc':'TBC','heygen':'HeyGen',
 'sync-lipsync':'Sync LipSync','bytedance-upscaler':'ByteDance','veo3.1':'Veo 3.1','veo3':'Veo 3',
 'ffmpeg-api':'FFmpeg','workflow-utilities':'Видеоредактор','latentsync':'LatentSync','seedvr':'SeedVR',
 'sand-ai':'Sand AI','mmaudio-v2':'MMAudio V2','veed':'VEED','pixverse':'PixVerse','wan':'Wan',
 'ltx-2.3':'LTX 2.3','ltx-2.3-22b':'LTX 2.3 22B','ltx-2.3-quality':'LTX 2.3 Quality',
 'ltx-video':'LTX Video','ltx-video-13b-distilled':'LTX Video 13B Distilled',
 'ltxv-13b-098-distilled':'LTXV 13B 0.9.8 Distilled','bria':'BRIA','depth-anything-video':'Depth Anything Video',
 'birefnet':'BiRefNet','rife':'RIFE','wan-25-preview':'Wan 2.5 Preview','luma':'Luma',
 'mirelo-ai':'Mirelo AI','descript':'Descript','film':'FILM','elevenlabs':'ElevenLabs','openimaginglab':'OpenImagingLab',
 'longcat-video':'LongCat Video','vidu':'Vidu','sam2':'SAM 2','ben':'BEN','video-upscaler':'Video Upscaler',
 'live-portrait':'LivePortrait','sonilo':'Sonilo','pixelcut':'Pixelcut','dwpose':'DWPose','ovi':'Ovi',
 'framepack':'FramePack','mureka':'Mureka','cassetteai':'CassetteAI','vast':'VAST'
});
const VIDEO_WORDS=Object.freeze({
 'flux':'FLUX','seedance':'Seedance','omnihuman':'OmniHuman','dreamactor':'DreamActor','happywan':'HappyWan',
 'happyhorse':'HappyHorse','hailuo':'Hailuo','ltx':'LTX','lora':'LoRA','hdr':'HDR','exr':'EXR','us':'US',
 'sfx2.0':'SFX 2.0','flashvsr':'FlashVSR','vibemv':'VibeMV','video-01':'Video 01','ai':'AI',
 'q2':'Q2','q3':'Q3','f1':'F1','o1':'O1','o3':'O3','avatar3':'Avatar 3','avatar4':'Avatar 4','avatar5':'Avatar 5',
 '5b':'5B','14b':'14B','22b':'22B','4k':'4K','2k':'2K','ray':'Ray'
});
const VIDEO_OPERATIONS=Object.freeze({
 'image-to-video':'из фото','text-to-video':'из текста','reference-to-video':'по референсу',
 'reference-video-to-video':'по видеореференсу','video-to-video':'из видео','video-to-video/edit':'редактирование видео',
 'video-to-video/reference':'по видеореференсу','video-to-video-music':'музыка к видео',
 'video-to-video-sound-effects':'звуковые эффекты к видео','first-last-frame-to-video':'первый и последний кадр',
 'keyframes-to-video':'ключевые кадры','transition':'переход между кадрами','audio-to-video':'из аудио',
 'edit-video':'редактирование видео','edit':'редактирование','continue-video':'продолжение видео',
 'extend-video':'продление видео','extend':'продление','video-extension':'продление видео','retake-video':'пересъёмка видео',
 'draft-to-video':'из черновика','draft-enhance':'улучшение черновика','motion-control':'перенос движения',
 'camera-controls':'управление камерой','lip-sync/image-to-video':'из фото с синхронизацией губ','lipsync':'синхронизация губ',
 'lip-sync':'синхронизация губ','ai-avatar':'говорящий аватар','digital-twin':'цифровой двойник',
 'subject-reference':'референс персонажа','ingredient':'референсы элементов','flf2v':'первый и последний кадр',
 'multiconditioning':'комбинированные референсы','insert-video':'вставка в видео','reframe':'перекадрирование',
 'upscale/video':'улучшение разрешения видео','upscale':'улучшение разрешения','increase-resolution':'улучшение разрешения',
 'video/background-removal':'удаление фона','background-removal':'удаление фона','green-screen-despill':'удаление зелёного оттенка',
 'erase/mask':'удаление по маске','erase/prompt':'удаление по описанию','erase/keypoints':'удаление по точкам',
 'render-to-real':'фотореализм из рендера','inpaint':'восстановление области','outpaint':'расширение кадра','clean-plate':'очистка фона',
 'colorization':'раскрашивание','day-to-night':'день в ночь','deblur':'устранение размытия','decompression':'устранение артефактов сжатия',
 'water-simulation':'симуляция воды','cross-eyed':'эффект косоглазия','instant-shave':'удаление бороды',
 'merge-videos':'объединение видео','merge-audio-video':'наложение аудио на видео','compose':'монтаж видео',
 'images-to-video':'видео из изображений','trim-video':'обрезка видео','scale-video':'масштабирование видео',
 'auto-subtitle':'автоматические субтитры','blend-video':'смешивание видео','reverse-video':'видео в обратном направлении',
 'video-translation':'перевод видео','translate':'перевод','dubbing':'дубляж','filler-word-removal':'удаление слов-паразитов',
 'video-agent':'видеоагент','looping-video':'зацикливание видео','effects':'видеоэффекты','swap':'замена в кадре',
 'api/generate/lyrics-video':'видео с текстом песни','video-sound-effects-generator':'звуковые эффекты к видео'
});
const VIDEO_MODE_NAMES=Object.freeze({image:'из фото',text:'из текста',reference:'по референсу',keyframes:'первый и последний кадр',video:'из видео',motion:'перенос движения',lipsync:'синхронизация губ',avatar:'говорящий аватар',soundtrack:'наложение аудио',utility:'обработка видео'});
function readableVideoWords(value){
 return value.split(/[-_:]+/).filter(Boolean).map(word=>Object.hasOwn(VIDEO_WORDS,word)?VIDEO_WORDS[word]:/^\d+p$/.test(word)?word:/^v\d/.test(word)?'V'+word.slice(1):word.charAt(0).toUpperCase()+word.slice(1)).join(' ');
}
export function videoModelDisplayName(id,inputKind){
 if(id==='local/ffmpeg'||id==='ffmpeg')return 'Монтаж FFmpeg';
 if(typeof id!=='string'||!MODEL_SLUG.test(id))return 'Неизвестная модель';
 const legacy=HELI_MODELS.find(m=>m.id===id);
 if(legacy){const mode=VIDEO_MODE_NAMES[videoMode(legacy)],name=id.startsWith('google/gemini-omni-flash/v1.2/')?'Gemini Omni Flash V1.2':legacy.name;return name+(mode?' — '+mode:'');}
 const parts=id.split('/'),root=parts.shift();
 let base=Object.hasOwn(VIDEO_BRANDS,root)?VIDEO_BRANDS[root]:readableVideoWords(root);
 const qualifiers=[],operations=[];
 // Prefer compound operations before their individual path components.
 for(let i=0;i<parts.length;i++){
  const triple=parts.slice(i,i+3).join('/'),pair=parts.slice(i,i+2).join('/');
  const key=[triple,pair,parts[i]].find(value=>Object.hasOwn(VIDEO_OPERATIONS,value));
  if(key){operations.push(VIDEO_OPERATIONS[key]);i+=key.split('/').length-1;continue;}
  let part=parts[i];
  for(const [suffix,op] of [['-subject-reference','референс персонажа'],['-upscale','улучшение разрешения']]){
   if(part.endsWith(suffix)){part=part.slice(0,-suffix.length);operations.push(op);break;}
  }
  if(root==='kling-video'||root==='kling')part=part.replace(/^v(\d+)/,'$1').replace(/^3(?=$|-)/,'3.0');
  if(root==='minimax'&&/^h3(?:-|$)/.test(part))part='hailuo-'+part;
  if(root==='minimax'&&/^hailuo[-]/.test(part))base='';
  if(part==='heygen-video')part='video';
  if(part==='heygen-video-1')part='video-1';
  if(part==='flux-3-1-video')part='flux-3.1-video';
  if(root==='bria'&&part==='bria_video_eraser')part='eraser';
  if(root==='alibaba'&&part==='happy-wan')part='happywan';
  if(root==='alibaba'&&part==='happy-horse')part='happyhorse';
  if(part==='video'&&['bria','sam2','ben','rife','film','birefnet','dwpose'].includes(root)){if(root==='bria')qualifiers.push('Video');continue;}
  qualifiers.push(readableVideoWords(part));
 }
 const title=[base,...qualifiers].filter(Boolean).join(' ');
 const mode=operations.join(', ')||(Object.hasOwn(VIDEO_MODE_NAMES,inputKind)?VIDEO_MODE_NAMES[inputKind]:'');
 return (title||'Видеомодель')+(mode?' — '+mode:'');
}
function displayVideoModel(m){return {...m,name:videoModelDisplayName(m.id,m.inputKind??'image')};}

export function publicVideo(j){
 if(!j)return null;
 const {requestId,model,status,providerId,duration,createdAt,updatedAt,cost,expiresAt,code,delivery}=j;
 return {requestId,model,modelName:j.mediaType==='render'?'Монтаж FFmpeg':AUDIO_MODELS.find(m=>m.id===model)?.name??videoModelDisplayName(model,j.modelConfig?.inputKind),status,mediaType:j.mediaType??'video',audioKind:j.audioKind??null,assetReady:!!j.assetFileId&&j.delivery==='sent',projectId:j.projectId??null,sceneId:j.sceneId??null,telegramMessageId:j.telegramMessageId??null,providerId:providerId??null,duration,createdAt,updatedAt,cost:cost??null,expiresAt:expiresAt??null,code:code??null,delivery:delivery??null,billingMode:j.billingMode??'estimate',walletHeld:j.walletHeld===true,walletSettled:j.walletSettled===true,walletSettlement:j.walletSettlement??null,walletError:j.walletError??null,quote:j.quote??null,clientCredits:status==='completed'&&toMinor(cost)!==null?videoCreditsForCost(toMinor(cost)):null};
}

export function createHeliVideoService({kv,cache,api,fetch,FormData,InputFile,tasks,EndpointError,economyPolicy,downloadSource,decodeBase64,encodeBase64,db}){
const BASE='https://getheli.ru/v1';
const BRIDGE='https://neuromagic.app.n8n.cloud/webhook/neuromagic-heli-bridge-v1';
const read=k=>kv.get(k,{consistent:true});
const keyId=id=>'private:heli-video:key:'+id, headId=id=>'heli-video:current:'+id, sourceId=id=>'heli-video:source:'+id, mediaId=(id,slot)=>'heli-video:media:'+id+':'+slot, runId=(id,r)=>'heli-video:run:'+id+':'+r;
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
 if(method==='POST'&&path==='/videos')return {action:'start',payload:JSON.parse(init.body),maxMinor:init.bridgeMaxMinor};
 if(method==='POST'&&path==='/files'&&typeof init.body==='string')return {action:'upload',payload:JSON.parse(init.body)};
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
const jobIndexId=id=>'private:heli-video:job-index:'+id;
async function jobList(id){
 const raw=await read(jobIndexId(id)),head=await read(headId(id));
 const ids=[...new Set([head,...(Array.isArray(raw)?raw:[])])].filter(r=>REQUEST_ID.test(r??'')).slice(0,40);
 return (await Promise.all(ids.map(r=>read(runId(id,r))))).filter(Boolean);
}
async function current(id){const rid=await read(headId(id));const j=REQUEST_ID.test(rid??'')?await read(runId(id,rid)):null;return j??(await jobList(id))[0]??null;}
async function rememberJob(id,j){
 const list=await jobList(id),ids=[j.requestId,...list.filter(x=>x.requestId!==j.requestId).map(x=>x.requestId)].slice(0,40);
 await kv.set(jobIndexId(id),ids);await kv.set(headId(id),j.requestId);
}
function availableSlot(jobs,parallel){
 const active=jobs.filter(activeVideo);
 return active.length<(parallel?VIDEO_ACTIVE_LIMIT:1)&&!active.some(x=>x.status==='unknown'||CLOSED.includes(x.status));
}
const projectIndexKey=id=>'private:heli-video:project-index:'+id,projectKey=(id,pid)=>'private:heli-video:project:'+id+':'+pid;
async function projectIndex(id){const x=await read(projectIndexKey(id));return {selected:REQUEST_ID.test(x?.selected??'')?x.selected:null,items:Array.isArray(x?.items)?x.items.filter(p=>REQUEST_ID.test(p?.id??'')).slice(0,SHORTS_MAX_PROJECTS):[]};}
async function getProject(id,pid){return REQUEST_ID.test(pid??'')?read(projectKey(id,pid)):null;}
async function projectState(id,j){const i=await projectIndex(id);let selected=await getProject(id,i.selected);if(selected&&j?.projectId===selected.id)selected=recordShortsRun(selected,j);return {items:i.items,selected:selected??null,templates:SHORTS_TEMPLATES.map(({id,name})=>({id,name})),limit:SHORTS_MAX_PROJECTS};}
async function writeProject(id,p,idx){await kv.set(projectKey(id,p.id),p);if(idx){idx.items=idx.items.filter(x=>x.id!==p.id);idx.items.unshift({id:p.id,name:p.name,updatedAt:p.updatedAt});idx.selected=p.id;await kv.set(projectIndexKey(id),idx);}}
async function syncProjectRun(id,j){if(j.projectId){const p=await getProject(id,j.projectId);if(p){const next=recordShortsRun(p,j);if(next!==p)await writeProject(id,next);}}}
async function persist(id,j){if(j.billingMode==='wallet'&&!j.walletSettled)await kv.set(runId(id,j.requestId),j);else await kv.set(runId(id,j.requestId),j,{ttl:j.status==='completed'&&j.delivery==='sent'?2592000:RUN_TTL});}
async function save(id,j,patch={}){
 let next={...j,...patch,updatedAt:Date.now()};
 // Persist the provider outcome before closing the ledger. A failed DB write
 // cannot cause a second paid POST; resume only reconciles the same hold.
 await persist(id,next);
 if(next.billingMode==='wallet'&&!next.walletSettled&&CLOSED.includes(next.status)){
  try{
   const settlement=await videoWalletFinalize(db,id,next);
   if(settlement){next={...next,walletSettled:true,walletSettlement:settlement,walletError:null};await persist(id,next);}
   else{next={...next,walletError:'VIDEO_WALLET_COST_UNKNOWN'};await persist(id,next);}
  }catch{next={...next,walletError:'VIDEO_WALLET_PENDING'};await persist(id,next);}
 }
 try{await syncProjectRun(id,next);}catch{}
 return next;
}
async function source(id){
 const [a,b]=await Promise.all([read(sourceId(id)),read('lab:source:'+id)]);
 return [a,b].filter(s=>s&&Number.isSafeInteger(s.messageId)&&typeof s.fileId==='string'&&['image/jpeg','image/png','image/webp'].includes(s.mime)&&Date.now()-s.at<SOURCE_TTL*1000).sort((x,y)=>y.at-x.at)[0]??null;
}
async function media(id){
 const values=await Promise.all([source(id),read(mediaId(id,'last')),read(mediaId(id,'video')),read(mediaId(id,'audio'))]);
 return Object.fromEntries(['first','last','video','audio'].map((slot,i)=>[slot,values[i]&&Date.now()-values[i].at<SOURCE_TTL*1000?values[i]:null]));
}
async function receiveVideoMedia(m){
 const id=m.chat?.id;if(!authorizedAdmin(await read('private:config'),{initData:{user:m.from}})){return true;}
 const slot={'/video_first':'first','/video_last':'last','/video_reference':'video','/video_audio':'audio'}[m.caption?.trim()];
 if(!slot)return false;
 const value=videoMediaSpec(m,slot);
 if(!value){await api.sendMessage({chat_id:id,text:'Некорректный исходник. Фото JPG/PNG/WebP, видео MP4 или аудио, до 10 МБ; видео и аудио отправляй как медиа, не документ.'});return true;}
 await kv.set(slot==='first'?sourceId(id):mediaId(id,slot),value,{ttl:SOURCE_TTL});
 await api.sendMessage({chat_id:id,text:'Исходник для закрытой видеостудии принят на 1 час. Открой /admin_web → Видео и обнови исходники.'});return true;
}
const voiceKey=id=>'private:heli-video:voices:'+id;
async function voices(id){const v=await read(voiceKey(id));return Array.isArray(v)?v.filter(x=>VOICE_ID.test(x.id??'')).slice(0,20):[];}
const providerPath=j=>j.mediaType==='audio'?'/jobs/'+j.providerId:'/videos/'+j.providerId;
const parseJob=(j,data,expected)=>j.mediaType==='audio'?audioProviderJob(data,expected):providerJob(data,expected);
const renderKey=id=>'private:heli-video:renderer:'+id;
async function configuredRenderer(id){try{return rendererConfig(await read(renderKey(id)));}catch{return null;}}
async function renderRequest(c,id,path,init={}){
 return fetch(c.url+path,{...init,headers:{Authorization:'Bearer '+c.token,'X-Owner-Id':String(id),...(init.headers??{})},redirect:'error'});
}
async function renderJson(c,id,path,init){
 const r=await renderRequest(c,id,path,init);if(!r.ok)throw Error('RENDER_HTTP_'+r.status);return r.json();
}
function renderOutcome(data,expected){
 if(data?.id!==expected||!['queued','in_progress','completed','failed'].includes(data.status))throw Error('RENDER_RESPONSE');
 return {providerId:expected,status:data.status,code:typeof data.code==='string'&&/^RENDER_[A-Z_]{1,60}$/.test(data.code)?data.code:null};
}
const catalogChunk=(id,rev,i)=>'heli-video:catalog:'+id+':'+rev+':'+i;
async function saveCatalog(id,models,revision){
 const chunks=[];let current=[],size=0;
 for(const model of models){
  const n=JSON.stringify(model).length+2;
  if(current.length&&size+n>14000){chunks.push(current);current=[];size=0;}
  current.push(model);size+=n;
 }
 if(current.length)chunks.push(current);
 if(chunks.length>90)throw Error('HELI_BAD_RESPONSE');
 for(let i=0;i<chunks.length;i++)await kv.set(catalogChunk(id,revision,i),chunks[i],{ttl:KEY_TTL});
 return {revision,chunks:chunks.length};
}
async function liveModels(id,c){
 if(c?.catalogRef&&Number.isSafeInteger(c.catalogRef.revision)&&Number.isSafeInteger(c.catalogRef.chunks)&&c.catalogRef.chunks>0&&c.catalogRef.chunks<=90){
  const chunks=await Promise.all(Array.from({length:c.catalogRef.chunks},(_,i)=>read(catalogChunk(id,c.catalogRef.revision,i))));
  if(chunks.every(Array.isArray))return chunks.flat().map(m=>({...m,available:m.available&&(!isBridge(c.key)||bridgeModelAllowed(m,c.bridgeProtocol)),reason:m.reason??(isBridge(c.key)&&!bridgeModelAllowed(m,c.bridgeProtocol)?(c.bridgeProtocol===BRIDGE_VIDEO_PROTOCOL?'Требуется отдельный адаптер и проверка тарифа':'Обнови шлюз Heli и каталог'):null)}));
  return HELI_MODELS.map(m=>({...m,rate:null,available:false,reason:'Обнови каталог',slots:videoSlots(m)}));
 }
 return HELI_MODELS.map(m=>({...m,slots:videoSlots(m),rate:c?.rates?.[m.id]??null,available:c?.available?.includes(m.id)===true&&!(isBridge(c?.key)&&m.directOnly)}));
}
async function state(id){
 const [c,s,j,p]=await Promise.all([config(id),source(id),current(id),economyPolicy()]);
 const projects=await projectState(id,j),inputs=await media(id),models=await liveModels(id,c);
 let walletBalance=null;try{const w=db&&await db.get(BALANCE_SQL,{':uid':id});if(Number.isSafeInteger(w?.balance)&&w.balance>=0)walletBalance=w.balance;}catch{}
 return {projects,walletBalance,rendererConnected:!!await configuredRenderer(id),voices:(await voices(id)).filter(v=>v.keyId===c?.keyId).map(({id,name,createdAt})=>({id,name,createdAt})),audioModels:AUDIO_MODELS.map(m=>({...m,rate:c?.audioRates?.[m.id]??null,available:!isBridge(c?.key)&&!!c?.audioRates?.[m.id]})),audioCatalogFresh:!!c?.audioAt&&Date.now()-c.audioAt<VIDEO_CATALOG_TTL,jobs:(await jobList(id)).map(publicVideo),activeLimit:VIDEO_ACTIVE_LIMIT,connected:!!c,transport:c?(isBridge(c.key)?'bridge':'direct'):null,balance:c?.balance??null,balanceAt:c?.checkedAt??null,catalogAt:c?.catalogAt??null,models:models.map(displayVideoModel),bridgeProtocol:c?.bridgeProtocol??1,pricing:{multiplier:VIDEO_RETAIL_MULTIPLIER,creditRubMinor:VIDEO_CREDIT_RUB_MINOR,catalogFresh:!!c?.catalogAt&&Date.now()-c.catalogAt<VIDEO_CATALOG_TTL&&!!c.rates},styles:[],preset:'',source:s?{messageId:s.messageId,at:s.at}:null,sources:Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v?{messageId:v.messageId,at:v.at,duration:v.duration??null}:null])),job:publicVideo(j),paused:p.paused||p.cap===0};
}
async function verify(key){
 const status=await json(key,'/key/status');
 if(status?.object!=='key_status'||typeof status.key_id!=='string')throw Error('HELI_BAD_RESPONSE');
 return {key,keyId:status.key_id,balance:money(status.wallet_remaining_rub),available:[],rates:{},checkedAt:Date.now(),catalogAt:null};
}
async function verifyCatalog(id,key){
 const cat=await json(key,'/models?kind=video');
 if(!Array.isArray(cat?.data))throw Error('HELI_BAD_RESPONSE');
 const models=normalizeVideoCatalog(cat.data),bridgeProtocol=isBridge(key)&&cat.bridge_video_protocol===BRIDGE_VIDEO_PROTOCOL?BRIDGE_VIDEO_PROTOCOL:1,revision=Date.now(),catalogRef=await saveCatalog(id,models,revision);
 const known=models.filter(m=>HELI_MODELS.some(x=>x.id===m.id)&&m.available),rates=Object.fromEntries(known.map(m=>[m.id,m.rate]));return {catalogRef,bridgeProtocol,available:known.map(m=>m.id),rates};
}
async function enqueue(id,r,delay=0){
 try{await tasks.enqueue('pollGeneration',{heliVideo:{id,requestId:r}},{delay});}catch{}
}
async function requireConfig(id){const c=await config(id);if(!c)fail('VIDEO_KEY','Подключи ключ Heli.');return c;}
async function videoAdmin(input,ctx){
 const id=await owner(ctx),action=input?.action;
 if(action==='video_state')return state(id);
 return lock(id,async()=>{
  const j=await current(id),jobs=await jobList(id);
  if(action==='video_job_select'){
   if(!jobs.some(x=>x.requestId===input.requestId))fail('VIDEO_STALE','Задача не найдена.');
   await kv.set(headId(id),input.requestId);return state(id);
  }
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
    let next;try{next=editShortsProject(p,input,Date.now(),await liveModels(id,await config(id)));}catch(e){fail(e.message==='SHORTS_STALE'?'SHORTS_STALE':'SHORTS_INVALID','Проверь поля проекта или обнови его с сервера.');}
    await writeProject(id,next,idx);return state(id);
   }
   if(input.confirmed!==true||jobs.some(x=>activeVideo(x)&&x.projectId===p.id))fail('SHORTS_INVALID','Сначала заверши активную сцену.');
   await kv.delete(projectKey(id,p.id));idx.items=idx.items.filter(x=>x.id!==p.id);if(idx.selected===p.id)idx.selected=idx.items[0]?.id??null;await kv.set(projectIndexKey(id),idx);return state(id);
  }
  if(action==='video_connect'){
   const key=typeof input.key==='string'?input.key.trim():'';
   if(!keyValid(key)||input.confirmed!==true)fail('VIDEO_KEY_FORMAT','Введи ключ Heli или отдельный секрет моста nmbridge-… и подтверди хранение на 48 часов.');
   let c;try{c=await verify(key);}catch(e){fail('KEY_'+errCode(e),'Проверка ключа Heli: '+errCode(e));}
   if(jobs.some(x=>activeVideo(x)&&x.keyId!==c.keyId))fail('VIDEO_ACTIVE','Нельзя сменить ключ во время активной или неопределённой задачи.');
   const prev=await config(id);if(prev?.keyId===c.keyId&&isBridge(prev.key)===isBridge(c.key)){c.available=prev.available??[];c.rates=prev.rates??{};c.catalogAt=prev.catalogAt??null;c.catalogRef=prev.catalogRef??null;c.bridgeProtocol=prev.bridgeProtocol??1;c.audioRates=prev.audioRates??{};c.audioAt=prev.audioAt??null;}
   await kv.set(keyId(id),c,{ttl:KEY_TTL});return state(id);
  }
  if(action==='video_disconnect'){
   if(jobs.some(activeVideo))fail('VIDEO_ACTIVE','Сначала заверши или проверь активные задачи.');
   await kv.delete(keyId(id));return state(id);
  }
  if(action==='video_balance'){
   const c=await requireConfig(id);
   try{const x=await json(c.key,'/key/status');if(x?.object!=='key_status'||x.key_id!==c.keyId)throw Error('HELI_BAD_RESPONSE');await kv.set(keyId(id),{...c,balance:money(x.wallet_remaining_rub),checkedAt:Date.now()},{ttl:KEY_TTL});}catch(e){fail(errCode(e),'Не удалось проверить баланс Heli: '+errCode(e));}
   return state(id);
  }
  if(action==='video_catalog'){
   const c=await requireConfig(id);
   try{const catalog=await verifyCatalog(id,c.key);await kv.set(keyId(id),{...c,...catalog,catalogAt:Date.now()},{ttl:KEY_TTL});}catch(e){fail('CATALOG_'+errCode(e),'Не удалось загрузить каталог Heli: '+errCode(e));}
   return state(id);
  }
  if(action==='video_source'){
   if(typeof input.body!=='string'||input.body.length>192*1024*4/3)fail('VIDEO_SOURCE','JPEG до 192 КБ. Для оригинала отправь фото с подписью /lab_photo.');
   let bytes;try{bytes=decodeBase64(input.body);}catch{fail('VIDEO_SOURCE','Некорректное изображение.');}
   if(memberPreviewMime(bytes,192*1024)!=='image/jpeg'||!imageDimensions(bytes,'image/jpeg'))fail('VIDEO_SOURCE','Некорректный JPEG.');
   const sent=await api.sendDocument({chat_id:id,document:new InputFile(bytes,'video-source.jpg',{type:'image/jpeg'}),disable_notification:true,caption:'Исходник теста Heli · генерация не запущена.'});
   const m=sent?.result||sent;if(!m?.document?.file_id||!Number.isSafeInteger(m.message_id))fail('VIDEO_SOURCE','Telegram не подтвердил загрузку.');
   await kv.set(sourceId(id),{messageId:m.message_id,fileId:m.document.file_id,mime:'image/jpeg',at:Date.now()},{ttl:SOURCE_TTL});
   return state(id);
  }
  if(action==='video_renderer_connect'){
   if(input.confirmed!==true||jobs.some(x=>x.mediaType==='render'&&activeVideo(x)))fail('RENDER_CONFIG','Заверши активный монтаж и подтверди подключение.');
   let cfg;try{cfg=rendererConfig(input);const r=await renderJson(cfg,id,'/health');if(r?.ok!==true)throw Error('RENDER_CONFIG');}catch{fail('RENDER_CONFIG','Не удалось подтвердить адрес, токен или доступ рендера.');}
   await kv.set(renderKey(id),cfg,{ttl:KEY_TTL});return state(id);
  }
  if(action==='video_renderer_disconnect'){
   if(jobs.some(x=>x.mediaType==='render'&&activeVideo(x))||input.confirmed!==true)fail('RENDER_CONFIG','Сначала заверши монтаж.');
   await kv.delete(renderKey(id));return state(id);
  }
  if(action==='video_render_start'){
   if(!await configuredRenderer(id))fail('RENDER_CONFIG','Подключи FFmpeg-сервер.');
   if(!REQUEST_ID.test(input.requestId??''))fail('RENDER_INVALID','Неверный ID.');
   if(await read(runId(id,input.requestId)))return state(id);
   if(!availableSlot(jobs,true))fail('VIDEO_ACTIVE','Лимит активных тестов.');
   let spec;try{spec=renderSpec(input,jobs);}catch(e){fail(e.message,'Выбери доставленные клипы, обрезку и аудиодорожки.');}
   const policy=await economyPolicy();if(policy.paused||policy.cap===0)fail('VIDEO_PAUSED','Студия на паузе.');
   const now=Date.now(),r={requestId:input.requestId,model:'ffmpeg',mediaType:'render',spec,duration:spec.clips.reduce((n,x)=>n+x.end-x.start,0),status:'local_queued',billingMode:'estimate',createdAt:now,updatedAt:now};
   await save(id,r);await rememberJob(id,r);await enqueue(id,r.requestId);return state(id);
  }
  if(action==='video_resume'&&j?.mediaType==='render'&&input.requestId===j.requestId){if(!await configuredRenderer(id))fail('RENDER_CONFIG','Подключи сервер.');if(activeVideo(j)||j.status==='completed'&&!['sent','unknown'].includes(j.delivery))await enqueue(id,j.requestId);return state(id);}
  if(action==='video_resume'&&j?.billingMode==='wallet'&&!j.walletSettled&&CLOSED.includes(j.status)&&input.requestId===j.requestId){await enqueue(id,j.requestId);return state(id);}
  const c=await requireConfig(id);
  if(action==='video_audio_catalog'){
   if(isBridge(c.key))fail('VIDEO_TRANSPORT','Аудиостудия пока требует прямого ключа Heli.');
   try{const cat=await json(c.key,'/models');if(!Array.isArray(cat?.data))throw Error('HELI_BAD_RESPONSE');await kv.set(keyId(id),{...c,audioRates:normalizeAudioRates(cat.data),audioAt:Date.now()},{ttl:KEY_TTL});}catch(e){fail(errCode(e),'Не удалось загрузить аудиокаталог.');}
   return state(id);
  }
  if(action==='video_voice_create'){
   if(isBridge(c.key))fail('VIDEO_TRANSPORT','Голосовые профили требуют прямого ключа Heli.');
   const name=typeof input.name==='string'?input.name.trim():'',request=input.requestId,source=(await media(id)).audio,list=await voices(id);
   if(!name||name.length>80||input.consent!==true||input.confirmed!==true||!REQUEST_ID.test(request??'')||!source||source.messageId!==input.sourceMessage||source.duration<10||source.duration>30||list.length>=20)fail('AUDIO_VOICE','Нужен образец 10–30 секунд и подтверждение прав на голос.');
   const marker='private:heli-video:voice-request:'+id+':'+request;
   const old=await read(marker);if(old?.done)return state(id);if(old)fail('AUDIO_VOICE_UNKNOWN','Создание профиля уже отправлено; проверь кабинет Heli.');
   let bytes;try{bytes=await downloadSource(api,source.fileId);if(!mediaBytesMatch(bytes,source.mime))throw Error('HELI_BAD_FILE');}catch{fail('VIDEO_SOURCE','Не удалось подтвердить аудиофайл.');}
   const form=new FormData(),ext={'audio/mpeg':'mp3','audio/mp3':'mp3','audio/wav':'wav','audio/x-wav':'wav','audio/ogg':'ogg','audio/mp4':'m4a'}[source.mime];
   form.append('name',name);form.append('language','ru');form.append('consent_confirmed','true');form.append('file',new InputFile(bytes,'voice.'+ext,{type:source.mime}));
   await kv.set(marker,{started:Date.now()},{ttl:RUN_TTL});
   let v;try{v=await json(c.key,'/audio/voices',{method:'POST',body:form});if(!VOICE_ID.test(v?.id??''))throw Error('HELI_BAD_RESPONSE');}catch(e){fail('AUDIO_VOICE_UNKNOWN','Профиль не подтверждён: проверь кабинет Heli, не повторяй запрос.');}
   await kv.set(voiceKey(id),[...list,{id:v.id,name,keyId:c.keyId,createdAt:Date.now()}]);await kv.set(marker,{done:true},{ttl:RUN_TTL});return state(id);
  }
  if(action==='video_voice_delete'){
   const list=await voices(id),v=list.find(v=>v.id===input.voiceId&&v.keyId===c.keyId);
   if(isBridge(c.key)||!v||input.confirmed!==true||jobs.some(x=>activeVideo(x)&&x.spec?.input?.voice===v.id))fail('AUDIO_VOICE','Удаление недоступно.');
   try{const r=await request(c.key,'/audio/voices/'+v.id,{method:'DELETE'});if(!r.ok)throw Error('HELI_HTTP_'+r.status);}catch(e){fail(errCode(e),'Удаление не подтверждено.');}
   await kv.set(voiceKey(id),list.filter(x=>x.id!==v.id));return state(id);
  }
  if(action==='video_audio_start'){
   if(isBridge(c.key))fail('VIDEO_TRANSPORT','Аудиостудия пока требует прямого ключа Heli.');
   if(!REQUEST_ID.test(input.requestId??''))fail('AUDIO_INVALID','Неверный ID запроса.');
   if(await read(runId(id,input.requestId)))return state(id);
   if(!availableSlot(jobs,input.parallel===true))fail('VIDEO_ACTIVE','Лимит активных тестов или незавершённая сверка.');
   const p=await economyPolicy();if(p.paused||p.cap===0)fail('VIDEO_PAUSED','Студия на паузе.');
   if(!c.audioAt||Date.now()-c.audioAt>=VIDEO_CATALOG_TTL)fail('AUDIO_PRICE','Обнови аудиокаталог.');
   let plan;try{plan=audioSpec(input,c.audioRates,(await voices(id)).filter(v=>v.keyId===c.keyId));}catch(e){fail(e.message,'Проверь модель, голос, текст и цену.');}
   const q=plan.quote,billingMode=input.billingMode??'estimate';
   if(!['estimate','wallet'].includes(billingMode)||input.expectedMaxMinor!==q.maxMinor||input.expectedCredits!==q.reserveCredits)fail('VIDEO_PRICE_CHANGED','Подтверди актуальную цену.');
   if(billingMode==='wallet'&&(!db||q.reserveCredits>10000))fail('VIDEO_WALLET','Кошелёк теста недоступен.');
   if(c.balance!==null&&c.balance<q.maxMinor/100)fail('VIDEO_BALANCE','Недостаточный остаток Heli по оценке.');
   let project={};
   if(input.projectId){const projectValue=await getProject(id,input.projectId);if(!projectValue||input.projectVersion!==projectValue.version||input.sceneId&&!projectValue.scenes.some(x=>x.id===input.sceneId))fail('SHORTS_STALE','Сохрани проект.');project={projectId:projectValue.id,sceneId:input.sceneId??null,projectVersion:projectValue.version};}
   const daily='heli-video:daily:'+id+':'+new Date(Date.now()+10800000).toISOString().slice(0,10),count=Number(await read(daily))||0;
   if(count>=6)fail('VIDEO_LIMIT','Лимит: 6 тестов в день.');
   await kv.set(daily,count+1,{ttl:172800});
   const now=Date.now(),r={requestId:input.requestId,keyId:c.keyId,model:plan.model,mediaType:'audio',audioKind:plan.kind,duration:plan.duration,spec:plan.spec,quote:q,billingMode,...project,status:'local_queued',createdAt:now,updatedAt:now};
   await save(id,r);await rememberJob(id,r);await enqueue(id,r.requestId);return state(id);
  }
  if(action==='video_start'){
   const models=await liveModels(id,c);let spec;try{spec=videoSpec(input,models.filter(m=>m.available).map(m=>m.id),models);}catch{fail('VIDEO_INVALID','Проверь модель, длительность, промпт и подтверждение стоимости.');}
   const previous=await read(runId(id,input.requestId));if(previous)return state(id);
   if(!availableSlot(jobs,input.parallel===true))fail('VIDEO_ACTIVE','Лимит активных тестов или незавершённая сверка.');
   const p=await economyPolicy();if(p.paused||p.cap===0)fail('VIDEO_PAUSED','Студия на паузе.');
   let project={};if(input.projectId!=null||input.sceneId!=null){try{project=shortsProjectLink(await getProject(id,input.projectId),input,spec,models);}catch(e){fail(e.message==='SHORTS_STALE'?'SHORTS_STALE':'SHORTS_INVALID','Сохрани проект и заново выбери сцену.');}}
   const model=models.find(m=>m.id===spec.model),mode=videoMode(model),slots=videoSlots(model),all=await media(id),sources={};
   if(isBridge(c.key)&&!bridgeModelAllowed(model,c.bridgeProtocol))fail('VIDEO_TRANSPORT','Этот инструмент требует прямого подключения Heli.');
   for(const slot of slots){
    const value=all[slot],expected=input.sourceMessages?.[slot]??(slot==='first'?input.sourceMessage:null);
    if(!value||value.messageId!==expected)fail('VIDEO_SOURCE','Не хватает исходника или он изменился. Обнови исходники.');
    sources[slot]=value;
   }
   if(sources.video&&sources.video.duration!==spec.duration||sources.audio&&sources.audio.duration!==spec.duration)fail('VIDEO_SOURCE_DURATION','Длительность исходных видео и аудио должна совпадать с выбранной длительностью теста.');
   const s=sources.first??null;
   const daily='heli-video:daily:'+id+':'+new Date(Date.now()+10800000).toISOString().slice(0,10),count=Number(await read(daily))||0;
   if(count>=6)fail('VIDEO_LIMIT','Лимит: 6 тестов в день.');
   if(!c.catalogAt||Date.now()-c.catalogAt>=VIDEO_CATALOG_TTL)fail('VIDEO_PRICE','Обнови список моделей и актуальные тарифы Heli.');
   let quote;try{quote=videoCreditQuote(spec,{[model.id]:model.rate},models);}catch{fail('VIDEO_PRICE','Актуальная цена модели недоступна. Обнови каталог.');}
   if(input.billingMode!=null&&!['estimate','wallet'].includes(input.billingMode))fail('VIDEO_INVALID','Некорректный режим расчёта.');
   const billingMode=input.billingMode??'estimate';
   if((model.directOnly||c.bridgeProtocol===BRIDGE_VIDEO_PROTOCOL||billingMode==='wallet'||input.expectedMaxMinor!=null)&&(input.expectedMaxMinor!==quote.maxMinor||input.expectedCredits!==quote.reserveCredits))fail('VIDEO_PRICE_CHANGED','Цена изменилась. Подтверди актуальную стоимость.');
   if(billingMode==='wallet'&&(!db||quote.reserveCredits<1||quote.reserveCredits>10000))fail('VIDEO_WALLET','Кошелёк теста недоступен.');
   if(c.balance!==null&&c.balance<quote.maxMinor/100)fail('VIDEO_BALANCE','Недостаточный остаток Heli по оценке. Обнови баланс.');
   await kv.set(daily,count+1,{ttl:172800});
   const now=Date.now(),r={requestId:input.requestId,keyId:c.keyId,model:spec.model,modelConfig:model,bridgeProtocol:c.bridgeProtocol??1,duration:spec.duration,spec,quote,billingMode,...project,source:s,sources,status:'local_queued',createdAt:now,updatedAt:now};
   await save(id,r);await rememberJob(id,r);await enqueue(id,r.requestId);return state(id);
  }
  if(!j||input.requestId!==j.requestId)fail('VIDEO_STALE','Обнови текущую задачу.');
  if(action==='video_resume'){
   if(j.keyId!==c.keyId)fail('VIDEO_KEY','Нужен исходный ключ Heli.');
   if(j.status==='unknown'&&!j.providerId)fail('VIDEO_UNKNOWN','Найди ID задачи в кабинете Heli или подтверди отсутствие задачи.');
   if(j.billingMode==='wallet'&&!j.walletSettled&&CLOSED.includes(j.status)){await save(id,j);return state(id);}
   if(j.status==='completed'&&j.delivery==='unknown')fail('VIDEO_DELIVERY_UNKNOWN','Проверь личный чат: отправка могла уже состояться.');
   if(j.status==='completed'&&j.delivery!=='sent'||activeVideo(j))await enqueue(id,j.requestId);
   return state(id);
  }
  if(action==='video_recover'){
   if(j.status!=='unknown'||j.providerId||!(j.mediaType==='audio'?AUDIO_JOB_ID:VIDEO_ID).test(input.providerId??'')||j.keyId!==c.keyId||input.confirmed!==true)fail('VIDEO_INVALID','Нужен ID неизвестной задачи.');
   let data;try{data=await json(c.key,providerPath({...j,providerId:input.providerId}));if(data.model!==j.model)throw Error('HELI_BAD_MODEL');data=parseJob(j,data,input.providerId);}catch(e){fail(errCode(e),'Heli не подтвердил задачу: '+errCode(e));}
   await save(id,j,data);await enqueue(id,j.requestId);return state(id);
  }
  if(action==='video_resolve'){
   if(j.status!=='unknown'||j.providerId||input.confirmed!==true)fail('VIDEO_INVALID','Операция недоступна.');
   await save(id,j,{status:'resolved',code:'MANUAL_RECONCILIATION'});return state(id);
  }
  if(action==='video_cancel'){
   if(!j.providerId||!['queued','in_progress'].includes(j.status)||j.keyId!==c.keyId||input.confirmed!==true)fail('VIDEO_INVALID','Задача не отменяется.');
   try{await save(id,j,parseJob(j,await json(c.key,providerPath(j)+'/cancel',{method:'POST'}),j.providerId));}catch(e){fail(errCode(e),'Отмена не подтверждена. Обнови статус.');}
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
async function downloadRenderer(c,id,rid){
 let video=null,total=null,start=0;
 while(total===null||start<total){
  const end=Math.min((total??MAX_VIDEO_BYTES)-1,start+VIDEO_CHUNK_BYTES-1);
  const r=await renderRequest(c,id,'/jobs/'+rid+'/content',{headers:{Range:'bytes='+start+'-'+end}});
  if(r.status!==206)throw Error('HELI_VIDEO_CONTENT');
  const match=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(r.headers?.get?.('content-range')??'');
  if(!match)throw Error('HELI_VIDEO_CONTENT');
  const [first,last,size]=match.slice(1).map(Number);
  if(![first,last,size].every(Number.isSafeInteger)||size<12||size>MAX_VIDEO_BYTES||first!==start||last!==Math.min(end,size-1)||last<first||total!==null&&size!==total)throw Error('HELI_VIDEO_CONTENT');
  if(total===null){total=size;video=new Uint8Array(total);}
  const bytes=await contentBytes(r,last-first+1);if(bytes.length!==last-first+1)throw Error('HELI_VIDEO_CONTENT');video.set(bytes,first);start=last+1;
 }
 return checkedMp4(video);
}
function audioFormat(bytes){
 for(const [mime,ext] of [['audio/mpeg','mp3'],['audio/wav','wav'],['audio/ogg','ogg'],['audio/mp4','m4a']])if(mediaBytesMatch(bytes,mime))return {mime,ext};
 throw Error('HELI_VIDEO_CONTENT');
}
async function deliver(id,j,c){
 if(j.delivery==='sent'||j.delivery==='unknown')return;
 if(j.delivery==='sending'){await save(id,j,{delivery:'unknown',code:'DELIVERY_UNKNOWN'});return;}
 let bytes,mime='video/mp4',ext='mp4';try{if(j.mediaType==='audio'){bytes=await contentBytes(await request(c.key,providerPath(j)+'/files/0'),10*1024*1024);({mime,ext}=audioFormat(bytes));}else if(j.mediaType==='render')bytes=await downloadRenderer(c,id,j.requestId);else bytes=await downloadVideo(c.key,j.providerId);}catch(e){await save(id,j,{delivery:'failed',code:errCode(e)});return;}
 j=await save(id,j,{delivery:'sending'});
 try{
  const sent=await api.sendDocument({chat_id:id,document:new InputFile(bytes,'heli-'+j.providerId+'.'+ext,{type:mime}),caption:(j.mediaType==='audio'?'🎧 ':'🎬 ')+([...HELI_MODELS,...AUDIO_MODELS].find(m=>m.id===j.model)?.name||(j.mediaType==='render'?'Монтаж FFmpeg':'Heli'))+(j.duration?' · '+j.duration+' с':'')+'\n'+(j.mediaType==='render'?'Серверный монтаж':j.cost==null?'Стоимость в Heli':j.cost+' ₽')+'\n'+j.providerId});
  if(!Number.isSafeInteger((sent?.result||sent)?.message_id))throw Error('DELIVERY_UNKNOWN');
  await save(id,j,{delivery:'sent',code:null,telegramMessageId:(sent?.result||sent).message_id,assetFileId:(sent?.result||sent).document?.file_id??null,assetMime:mime});
 }catch{await save(id,j,{delivery:'unknown',code:'DELIVERY_UNKNOWN'});}
}
async function runRenderer(id,j){
 const c=await configuredRenderer(id);if(!c){await save(id,j,{code:'RENDER_CONFIG'});return;}
 if(j.status==='local_queued'){
  const p=await economyPolicy();if(p.paused||p.cap===0){await save(id,j,{status:'failed',code:'START_EXPIRED_OR_PAUSED'});return;}
  j=await save(id,j,{status:'submitting',providerId:j.requestId});
  try{j=await save(id,j,renderOutcome(await renderJson(c,id,'/jobs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(j.spec)}),j.requestId));}
  catch(e){const code=e?.message??'';await save(id,j,{status:/^RENDER_HTTP_(400|403|429)$/.test(code)?'failed':'unknown',code:/^RENDER_HTTP_(400|403|429)$/.test(code)?code:'RENDER_UNKNOWN'});return;}
 }else if(['submitting','queued','in_progress','unknown'].includes(j.status)){
  try{j=await save(id,j,renderOutcome(await renderJson(c,id,'/jobs/'+j.requestId),j.requestId));}
  catch(e){await save(id,j,{...(e?.message==='RENDER_HTTP_404'?{status:'failed',code:'RENDER_NOT_FOUND'}:{code:'RENDER_UNKNOWN'})});return;}
 }
 if(j.status==='completed')return deliver(id,j,c);
 if(['queued','in_progress'].includes(j.status)&&Date.now()-j.createdAt<30*60000)await enqueue(id,j.requestId,15);
}
async function runHeliVideo(x){
 if(!Number.isSafeInteger(x?.id)||x.id<=0||!REQUEST_ID.test(x.requestId??''))return;
 const id=x.id;if(!authorizedAdmin(await read('private:config'),{initData:{user:{id}}}))return;
 try{await lock(id,async()=>{
  let j=await read(runId(id,x.requestId));if(!j)return;
  if(j.mediaType==='render')return runRenderer(id,j);
  const c=await config(id);
  if(j.billingMode==='wallet'&&!j.walletSettled&&CLOSED.includes(j.status)){
   if(j.status==='completed'&&j.cost==null&&c&&j.keyId===c.keyId&&j.providerId){
    try{const updated=parseJob(j,await json(c.key,providerPath(j)),j.providerId);if(updated.status==='completed')j=await save(id,j,updated);}catch{}
   }
   j=await save(id,j);if(j.status!=='completed')return;
  }
  if(!c||j.keyId!==c.keyId)return;
  if(j.status==='uploading'){await save(id,j,{status:'failed',code:'UPLOAD_INTERRUPTED'});return;}
  if(j.status==='submitting'){await save(id,j,{status:'unknown',code:'SUBMISSION_UNKNOWN'});return;}
  if(j.status==='local_queued'){
   const p=await economyPolicy();if(p.paused||p.cap===0||Date.now()-j.createdAt>=SOURCE_TTL*1000){await save(id,j,{status:'failed',code:'START_EXPIRED_OR_PAUSED'});return;}
   if(j.billingMode==='wallet'){
    try{
     if(!await videoWalletReserve(db,id,j.requestId,j.quote.reserveCredits)){await save(id,j,{status:'failed',code:'VIDEO_WALLET_EMPTY'});return;}
     j=await save(id,j,{walletHeld:true});
    }catch{await save(id,j,{code:'VIDEO_WALLET_PENDING'});return;}
   }
   let mediaPayload={};
   const model=j.modelConfig??HELI_MODELS.find(m=>m.id===j.model),slots=j.mediaType==='audio'?[]:videoSlots(model);
   if(slots.length){
    j=await save(id,j,{status:'uploading'});
    try{
     const uploaded={};
     for(const slot of slots){
      const source=j.sources?.[slot]??(slot==='first'?j.source:null);
      if(!source)throw Error('HELI_BAD_FILE');
      const bytes=await downloadSource(api,source.fileId);
      if(!mediaBytesMatch(bytes,source.mime))throw Error('HELI_BAD_FILE');
      if(isBridge(c.key)&&j.bridgeProtocol===BRIDGE_VIDEO_PROTOCOL){
       const file=await json(c.key,'/files',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mime:source.mime,data:encodeBase64(bytes)})});if(!FILE_ID.test(file?.id??''))throw Error('HELI_BAD_FILE');uploaded[slot]=file.id;
      }else if(isBridge(c.key)){
       if(slot!=='first')throw Error('HELI_BAD_FILE');
       uploaded[slot]='data:'+source.mime+';base64,'+encodeBase64(bytes);
      }else{
       const form=new FormData(),ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','video/mp4':'mp4','audio/mp4':'m4a','audio/mpeg':'mp3','audio/mp3':'mp3','audio/wav':'wav','audio/x-wav':'wav','audio/ogg':'ogg'}[source.mime];
       form.append('file',new InputFile(bytes,slot+'.'+ext,{type:source.mime}));
       const file=await json(c.key,'/files',{method:'POST',body:form});if(!FILE_ID.test(file?.id??''))throw Error('HELI_BAD_FILE');uploaded[slot]=file.id;
      }
     }
     mediaPayload=videoInputPayload(model,uploaded);
    }catch(e){await save(id,j,{status:'failed',code:errCode(e)});return;}
   }
   // Commit the paid POST claim before calling Heli. Never retry a submission.
   const policy=await economyPolicy();
   if(policy.paused||policy.cap===0){await save(id,j,{status:'failed',code:'START_EXPIRED_OR_PAUSED'});return;}
   j=await save(id,j,{status:'submitting'});
   const providerSpec=model?.sourceDuration?{model:j.spec.model,duration:j.spec.duration}:j.spec;
   try{j=await save(id,j,parseJob(j,await json(c.key,j.mediaType==='audio'?'/jobs':'/videos',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...providerSpec,...mediaPayload}),...(isBridge(c.key)?{bridgeMaxMinor:j.quote?.maxMinor}:{})}))); }
   catch(e){const code=errCode(e);await save(id,j,{status:/^HELI_HTTP_(400|401|402|403|404|413|422|429)$/.test(code)?'failed':'unknown',code});return;}
  }else if(['queued','in_progress'].includes(j.status)&&(j.mediaType==='audio'?AUDIO_JOB_ID:VIDEO_ID).test(j.providerId??'')){
   try{j=await save(id,j,parseJob(j,await json(c.key,providerPath(j)),j.providerId));}
   catch(e){await save(id,j,{code:errCode(e)});return;}
  }
  if(j.status==='completed')return deliver(id,j,c);
  if(['queued','in_progress'].includes(j.status)&&Date.now()-j.createdAt<30*60000)await enqueue(id,j.requestId,20);
 });}catch(e){if(e?.parameters?.code==='VIDEO_BUSY')await enqueue(id,x.requestId,15);}
}

return {videoAdmin,runHeliVideo,receiveVideoMedia};
}
