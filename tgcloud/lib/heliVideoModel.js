export const HELI_MODELS=Object.freeze([
 {id:'minimax/h3-max-turbo/image-to-video',name:'Hailuo H3 Max Turbo',durations:[5,10],resolutions:[],audio:false,min:3.5,max:3.5},
 {id:'kling-video/v2.5-turbo/pro/image-to-video',name:'Kling 2.5 Turbo Pro',durations:[5,10],resolutions:[],audio:false,min:10,max:10},
 {id:'kling-video/v3/pro/image-to-video',name:'Kling 3.0 Pro',durations:[5,10],resolutions:[],audio:true,min:19.5,max:20},
 {id:'bytedance/seedance-2.0-fast',name:'Seedance 2.0 Fast',durations:[5,10,15],resolutions:['480p','720p'],audio:true,min:8,max:17},
 {id:'bytedance/seedance-2.5-flash',name:'Seedance 2.5 Flash',durations:[5,10,15],resolutions:['480p','720p'],audio:true,min:9.5,max:21.5}
]);
export const VIDEO_PRESET='Cinematic dark fantasy, one continuous shot. Slow camera push in. Preserve exact identity, expression, facial features, anatomy, outfit and hands. The glowing owl spreads its wings gently; golden sparks drift. The black raven turns its head as violet magic flows around its feathers. Fabric moves gently, mist drifts through the moonlit forest. Natural movement, no cuts, no face morphing, no extra limbs, no flicker.';
export const HELI_KEY=/^sk-heli-[A-Za-z0-9._-]{8,240}$/;
export const VIDEO_ID=/^video_[A-Za-z0-9_-]{1,150}$/;
export const FILE_ID=/^file_[A-Za-z0-9_-]{1,150}$/;
export const REQUEST_ID=/^[a-f0-9]{32}$/;
export const PROVIDER_STATES=['queued','in_progress','completed','failed','expired','cancelled'];
export const CLOSED=['completed','failed','expired','cancelled','resolved'];
export const activeVideo=j=>!!j&&!CLOSED.includes(j.status);
export const SOURCE_TTL=3600, RUN_TTL=172800, KEY_TTL=172800, MAX_VIDEO_BYTES=25*1024*1024;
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
 return {requestId,model,status,providerId:providerId??null,duration,createdAt,updatedAt,cost:cost??null,expiresAt:expiresAt??null,code:code??null,delivery:delivery??null};
}
