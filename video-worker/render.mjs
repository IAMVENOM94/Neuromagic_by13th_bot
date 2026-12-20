import {spawn} from 'node:child_process';
import {mkdtemp,writeFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';

export const FORMATS=Object.freeze({'9:16':[720,1280],'16:9':[1280,720],'1:1':[720,720]});
const num=(n,min,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
export function validateTimeline(m){
 if(!m||!Object.hasOwn(FORMATS,m.aspect)||![720,1080].includes(m.resolution)||!['contain','cover'].includes(m.fit)||!Array.isArray(m.clips)||m.clips.length<1||m.clips.length>12||!Array.isArray(m.tracks)||m.tracks.length>12)throw Error('RENDER_INVALID');
 const clip=m.clips.map(x=>{
  if(typeof x?.file!=='string'||!num(x.start,0,120)||!num(x.end,0,120)||x.end-x.start<.25||typeof x.caption!=='string'||x.caption.length>240||!num(x.volume,0,1))throw Error('RENDER_INVALID');
  return {...x};
 });
 const duration=clip.reduce((n,x)=>n+x.end-x.start,0);if(duration>120.01)throw Error('RENDER_DURATION');
 const tracks=m.tracks.map(x=>{
  if(typeof x?.file!=='string'||!num(x.offset,0,duration-.05)||!num(x.volume,0,1)||typeof x.loop!=='boolean')throw Error('RENDER_INVALID');
  return {...x};
 });
 return {...m,clips:clip,tracks,duration};
}
function run(bin,args,timeout=180000){
 return new Promise((resolve,reject)=>{
  const child=spawn(bin,args,{stdio:['ignore','pipe','pipe']});let out='',err='',done=false;
  const timer=setTimeout(()=>{child.kill('SIGKILL');finish(Error('RENDER_TIMEOUT'));},timeout);
  const finish=(e,v)=>{if(done)return;done=true;clearTimeout(timer);e?reject(e):resolve(v);};
  child.stdout.on('data',x=>{if(out.length<100000)out+=x;});
  child.stderr.on('data',x=>{if(err.length<10000)err+=x;});
  child.on('error',()=>finish(Error('RENDER_TOOL')));
  child.on('exit',code=>code===0?finish(null,out):finish(Error('RENDER_FFMPEG')));
 });
}
export async function probe(file){
 const raw=await run('ffprobe',['-v','error','-show_entries','format=duration:stream=codec_type','-of','json','-protocol_whitelist','file,pipe',resolve(file)],30000);
 const obj=JSON.parse(raw),duration=Number(obj.format?.duration);
 if(!Number.isFinite(duration)||duration<=0)throw Error('RENDER_MEDIA');
 return {duration,video:obj.streams?.some(s=>s.codec_type==='video'),audio:obj.streams?.some(s=>s.codec_type==='audio')};
}
function escapeFilterPath(s){return s.replace(/\\/g,'\\\\').replace(/:/g,'\\:').replace(/'/g,"\\'");}
const ff=(args)=>run('ffmpeg',['-hide_banner','-loglevel','error','-nostdin','-y','-threads','2','-filter_threads','2','-filter_complex_threads','2',...args]);
const input=file=>['-protocol_whitelist','file,pipe','-i',resolve(file)];
export async function renderTimeline(manifest,output){
 const m=validateTimeline(manifest),out=resolve(output),work=await mkdtemp(join(tmpdir(),'nm-render-'));
 try{
  const [baseW,baseH]=FORMATS[m.aspect],w=Math.round(baseW*m.resolution/720),h=Math.round(baseH*m.resolution/720);
  const parts=[];
  for(const [i,c] of m.clips.entries()){
   const info=await probe(c.file);
   if(!info.video||c.end>info.duration+.1)throw Error('RENDER_CLIP_RANGE');
   const d=c.end-c.start,part=join(work,'clip-'+i+'.mp4'),caption=join(work,'caption-'+i+'.txt');
   const fit=m.fit==='cover'? 'scale='+w+':'+h+':force_original_aspect_ratio=increase,crop='+w+':'+h:'scale='+w+':'+h+':force_original_aspect_ratio=decrease,pad='+w+':'+h+':(ow-iw)/2:(oh-ih)/2';
   let vf=fit+',setsar=1,fps=30,format=yuv420p';
   if(c.caption.trim()){
    await writeFile(caption,c.caption.trim().replace(/[\r\n]+/g,' '),'utf8');
    vf+=",drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf:textfile='"+escapeFilterPath(caption)+"':expansion=none:fontsize="+Math.round(w*.045)+":fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=12:x=(w-tw)/2:y=h*0.85-th";
   }
   const args=['-ss',String(c.start),...input(c.file)];
   if(!info.audio)args.push('-f','lavfi','-i','anullsrc=r=48000:cl=stereo');
   args.push('-t',String(d),'-map','0:v:0','-map',info.audio?'0:a:0':'1:a:0','-vf',vf,'-af','aresample=48000,volume='+c.volume+',apad','-c:v','libx264','-preset','veryfast','-crf','22','-pix_fmt','yuv420p','-c:a','aac','-b:a','128k','-ac','2','-ar','48000',part);
   await ff(args);parts.push(part);
  }
  const list=join(work,'concat.txt');await writeFile(list,parts.map(p=>"file '"+p+"'").join('\n'));
  const stitched=join(work,'base.mp4');await ff(['-f','concat','-safe','0','-protocol_whitelist','file,pipe','-i',list,'-c','copy',stitched]);
  if(!m.tracks.length)await ff([...input(stitched),'-c','copy','-movflags','+faststart',out]);
  else{
   const args=[...input(stitched)],labels=['[0:a]'],filters=[];
   for(const [i,t] of m.tracks.entries()){
    if(!(await probe(t.file)).audio)throw Error('RENDER_AUDIO');
    if(t.loop)args.push('-stream_loop','-1');
    args.push(...input(t.file));
    const offset=Math.round(t.offset*1000),length=m.duration-t.offset,l='[a'+i+']';
    filters.push('['+(i+1)+':a]aresample=48000,aformat=channel_layouts=stereo,atrim=duration='+length+',volume='+t.volume+',adelay='+offset+'|'+offset+l);labels.push(l);
   }
   filters.push(labels.join('')+'amix=inputs='+labels.length+':duration=first:normalize=0,alimiter=limit=0.95[a]');
   await ff([...args,'-filter_complex',filters.join(';'),'-map','0:v','-map','[a]','-t',String(m.duration),'-c:v','copy','-c:a','aac','-b:a','192k','-movflags','+faststart',out]);
  }
  const result=await stat(out);if(result.size>49_000_000)throw Error('RENDER_SIZE');
  return {bytes:result.size,duration:m.duration,width:w,height:h};
 }finally{await rm(work,{recursive:true,force:true});}
}
