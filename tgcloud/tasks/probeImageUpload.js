import {fetch,kv,FormData,InputFile} from 'sdk';
import {diagnosticCode} from '../lib/generationDiagnostics.js';
import {uploadVisionFile,deleteVisionFile} from '../lib/visionFile.js';
import {prepareBackground,makePayload} from '../lib/backgroundTransport.js';
// A real, valid synthetic PNG with no personal data. Uncompressed DEFLATE
// produces a file comparable to the failing 2.6 MB photo.
function syntheticPng(){
 const W=1000,H=900,raw=new Uint8Array((W*3+1)*H);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){let i=y*(W*3+1)+1+x*3;raw[i]=x%256;raw[i+1]=y%256;raw[i+2]=(x+y)%256;}
 const blocks=Math.ceil(raw.length/65535),z=new Uint8Array(2+raw.length+5*blocks+4);z[0]=0x78;z[1]=0x01;
 let o=2,a=1,b=0;
 for(let pos=0;pos<raw.length;){const n=Math.min(65535,raw.length-pos);z[o++]=pos+n===raw.length?1:0;z[o++]=n&255;z[o++]=n>>>8;z[o++]=(~n)&255;z[o++]=((~n)>>>8)&255;z.set(raw.subarray(pos,pos+n),o);o+=n;pos+=n;}
 for(const v of raw){a=(a+v)%65521;b=(b+a)%65521;}
 new DataView(z.buffer).setUint32(o,(b<<16)|a);
 const table=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;table[n]=c>>>0;}
 function chunk(name,data){const arr=new Uint8Array(12+data.length),dv=new DataView(arr.buffer);dv.setUint32(0,data.length);for(let i=0;i<4;i++)arr[4+i]=name.charCodeAt(i);arr.set(data,8);let crc=0xffffffff;for(let i=4;i<8+data.length;i++)crc=table[(crc^arr[i])&255]^(crc>>>8);dv.setUint32(8+data.length,(crc^0xffffffff)>>>0);return arr;}
 const hdr=new Uint8Array(13),dv=new DataView(hdr.buffer);dv.setUint32(0,W);dv.setUint32(4,H);hdr[8]=8;hdr[9]=2;
 const parts=[Uint8Array.of(137,80,78,71,13,10,26,10),chunk('IHDR',hdr),chunk('IDAT',z),chunk('IEND',new Uint8Array(0))],png=new Uint8Array(parts.reduce((n,x)=>n+x.length,0));let p=0;for(const x of parts){png.set(x,p);p+=x.length;}return png;
}
export default async function(){
 const cfg=await kv.get('private:config',{consistent:true});
 if(!cfg?.openaiKey)return {configured:false,paidGeneration:false};
 const bytes=syntheticPng();
 let fileId;
 try{
  fileId=await uploadVisionFile({fetch,FormData,InputFile},cfg.openaiKey,bytes,'image/png');
  const prepared=prepareBackground(makePayload({imageModel:cfg.model||'gpt-image-2.6-sunburst',size:'1008x1792',prompt:'Synthetic transport probe only',fileId}));
  const deleted=await deleteVisionFile(fetch,cfg.openaiKey,fileId);
  return {visionUploadReady:true,bytes:bytes.length,smallRequest:prepared.bodyBytes<20000,requestBytes:prepared.bodyBytes,deleted,paidGeneration:false};
 }catch(e){return {visionUploadReady:false,code:diagnosticCode(e,'FILE_UPLOAD'),bytes:bytes.length,paidGeneration:false};}
}