import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {renderTimeline,validateTimeline,probe} from './render.mjs';
test('renderer validates ranges, tracks and formats',()=>{
 const m={aspect:'9:16',resolution:720,fit:'contain',clips:[{file:'x.mp4',start:0,end:1,caption:'text',volume:1}],tracks:[]};
 assert.equal(validateTimeline(m).duration,1);
 assert.throws(()=>validateTimeline({...m,clips:[{...m.clips[0],end:-1}]}));
 assert.throws(()=>validateTimeline({...m,tracks:[{file:'x.mp3',offset:2,volume:1,loop:false}]}));
});
test('FFmpeg assembles mixed silent/audio clip with subtitles and track', {skip:spawnSync('ffmpeg',['-version']).status!==0},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'nm-test-'));
 try {
  const a=join(dir,'a.mp4'),b=join(dir,'b.mp4'),sound=join(dir,'tone.wav'),out=join(dir,'out.mp4');
  const make=args=>{const r=spawnSync('ffmpeg',['-v','error','-y',...args]);assert.equal(r.status,0,r.stderr?.toString());};
  make(['-f','lavfi','-i','color=c=red:s=320x240:d=1','-c:v','libx264','-pix_fmt','yuv420p',a]);
  make(['-f','lavfi','-i','color=c=blue:s=240x320:d=1','-f','lavfi','-i','sine=frequency=440:duration=1','-c:v','libx264','-c:a','aac','-shortest',b]);
  make(['-f','lavfi','-i','sine=frequency=550:duration=1',sound]);
  const r=await renderTimeline({aspect:'9:16',resolution:720,fit:'contain',clips:[{file:a,start:0,end:.65,caption:'Сцена 1',volume:1},{file:b,start:0,end:.65,caption:'Сцена 2',volume:.3}],tracks:[{file:sound,offset:.1,volume:.4,loop:true}]},out);
  assert.equal(r.width,720);assert.equal(r.height,1280);assert.ok((await stat(out)).size>1000);
  const p=await probe(out);assert.ok(p.video&&p.audio);assert.ok(Math.abs(p.duration-1.3)<.15);
 }finally{await rm(dir,{recursive:true,force:true});}
});
