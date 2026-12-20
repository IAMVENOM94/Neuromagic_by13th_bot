// Build n8n Code node scripts using the exact server-side model adapter and quote validation.
// This script never calls the provider or handles credentials.
import fs from 'node:fs';
const source=fs.readFileSync(new URL('../tgcloud/lib/videoStudio.js',import.meta.url),'utf8');
function section(start,end){
 const a=source.indexOf(start),b=source.indexOf(end,a+start.length);
 if(a<0||b<0)throw Error('Missing source section: '+start);
 return source.slice(a,b).replace(/^export /gm,'');
}
const shared=[
 section('export const HELI_MODELS','export function videoMediaSpec'),
 section('export function videoInputPayload','// Keep deprecated exports'),
 section('export const VIDEO_PRESET','// Only a confirmed terminal Heli result'),
 section('export const FILE_ID','export const PROVIDER_STATES'),
 section('export function videoSpec','export function providerJob')
].join('\n');
export const validateRoute=String.raw`
const b=$input.first().json.body;
let path='',method='GET',payload=null,valid=true,content=false,range=null,isStart=false,upload=false,maxMinor=null;
if(!b||typeof b!=='object'||Array.isArray(b))valid=false;
else if(b.action==='key_status')path='/key/status';
else if(b.action==='catalog')path='/models?kind=video';
else if(b.action==='start'){
 const p=b.payload;
 if(!p||typeof p!=='object'||Array.isArray(p)||typeof p.model!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$/.test(p.model)||p.model.includes('..')||
 !Number.isSafeInteger(p.duration)||p.duration<1||p.duration>120||JSON.stringify(p).length>14*1024*1024+4096||
 b.maxMinor!=null&&(!Number.isSafeInteger(b.maxMinor)||b.maxMinor<1||b.maxMinor>100000000))valid=false;
 else{path='/videos';method='POST';payload=p;isStart=true;maxMinor=b.maxMinor??null;}
}else if(b.action==='upload'){
 const p=b.payload,types=['image/jpeg','image/png','image/webp','video/mp4','audio/mp4','audio/mpeg','audio/mp3','audio/wav','audio/x-wav','audio/ogg'];
 if(!p||typeof p!=='object'||!types.includes(p.mime)||typeof p.data!=='string'||p.data.length<16||p.data.length>Math.ceil(10*1024*1024/3)*4||p.data.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(p.data))valid=false;
 else{path='/files';method='POST';payload={mime:p.mime,data:p.data};upload=true;}
}else if(['status','cancel','content','content_range'].includes(b.action)&&typeof b.id==='string'&&/^video_[A-Za-z0-9_-]{1,150}$/.test(b.id)){
 content=b.action==='content'||b.action==='content_range';path='/videos/'+b.id+(b.action==='cancel'?'/cancel':content?'/content':'');method=b.action==='cancel'?'POST':'GET';if(method==='POST')payload={};
 if(b.action==='content_range'){if(!Number.isSafeInteger(b.start)||!Number.isSafeInteger(b.end)||b.start<0||b.end<b.start||b.end>=49000000||b.end-b.start+1>12*1024*1024)valid=false;else range='bytes='+b.start+'-'+b.end;}
}else valid=false;
return [{json:{valid,path,method,payload,content,range,isStart,upload,maxMinor}}];
`;
export const validateStart=shared+String.raw`
const requested=$('Validate fixed Heli routes').first().json;
const response=$input.first().json;
try {
 if(response.statusCode!==200||!Array.isArray(response.body?.data))throw Error('VIDEO_CATALOG');
 const payload=validateBridgeVideoRequest(response.body.data,requested.payload,requested.maxMinor);
 return [{json:{valid:true,path:'/videos',method:'POST',payload}}];
}catch(e){return [{json:{valid:false,path:'',method:'GET',payload:null}}];}
`;
export const convertUpload=String.raw`
const {mime,data}=$input.first().json.payload;
const bytes=Buffer.from(data,'base64'),ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','video/mp4':'mp4','audio/mp4':'m4a','audio/mpeg':'mp3','audio/mp3':'mp3','audio/wav':'wav','audio/x-wav':'wav','audio/ogg':'ogg'}[mime];
const prefix=bytes.subarray(0,12),sig=prefix.toString('latin1');
const match=mime==='image/jpeg'?prefix[0]===255&&prefix[1]===216&&prefix[2]===255:mime==='image/png'?prefix.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):mime==='image/webp'?sig.startsWith('RIFF')&&sig.slice(8,12)==='WEBP':mime==='video/mp4'||mime==='audio/mp4'?sig.slice(4,8)==='ftyp':mime==='audio/mpeg'||mime==='audio/mp3'?sig.startsWith('ID3')||prefix[0]===255&&(prefix[1]&224)===224:mime==='audio/ogg'?sig.startsWith('OggS'):sig.startsWith('RIFF')&&sig.slice(8,12)==='WAVE';
if(!ext||bytes.length<12||bytes.length>10*1024*1024||!match) return [{json:{valid:false}}];
return [{json:{valid:true,path:'/files',method:'POST'},binary:{data:{data:bytes.toString('base64'),mimeType:mime,fileName:'source.'+ext,fileExtension:ext}}}];
`;
if(process.argv[2]==='--json') console.log(JSON.stringify({validateRoute,validateStart,convertUpload}));
