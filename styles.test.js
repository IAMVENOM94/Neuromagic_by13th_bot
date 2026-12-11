import test from 'node:test';
import assert from 'node:assert/strict';
import {styles,size,buildPrompt,styleKeyboard} from './tgcloud/lib/styles.js';
import {decodeBase64} from './tgcloud/lib/base64.js';
test('all 8 styles, exact 9:16, face rule',()=>{assert.equal(Object.keys(styles).length,8);const [w,h]=size.split('x').map(Number);assert.equal(w*16,h*9);assert.equal(w%16,0);assert.equal(h%16,0);for(const s of Object.keys(styles))assert.match(buildPrompt(s,'wolf'),/preserve the original person/);assert.throws(()=>buildPrompt('__proto__'));});
test('callback lengths',()=>{for(const r of styleKeyboard(123456789).inline_keyboard)assert.ok(r[0].callback_data.length<=64);});
test('base64 binary conversion',()=>{for(let n=0;n<100;n++){const b=Buffer.from(Array.from({length:n},(_,i)=>(i*31+n)%256));assert.deepEqual(Buffer.from(decodeBase64(b.toString('base64'))),b);}assert.throws(()=>decodeBase64('bad!'));});

import { encodeBase64 } from './tgcloud/lib/base64.js';
test('base64 encoder matches Node for arbitrary byte lengths',()=>{for(let n=0;n<100;n++){const b=Buffer.from(Array.from({length:n},(_,i)=>(i*31+n)%256));assert.equal(encodeBase64(b),b.toString('base64'));assert.deepEqual(Buffer.from(decodeBase64(encodeBase64(b))),b);}});

import {presetList,getPreset,presetKeyboard,detailsLabel} from './tgcloud/lib/styles.js';
test('guided styles have distinct presets and bounded callback IDs',()=>{
 for(const id of Object.keys(styles)){
  if(id==='custom'){assert.equal(presetList(id).length,0);continue;}
  const ps=presetList(id);assert.ok(ps.length>=4);assert.equal(new Set(ps.map(p=>p[0])).size,ps.length);
  assert.ok(getPreset(id,'auto'));
  for(const row of presetKeyboard(id,'r1234567890123456789').inline_keyboard)
   for(const btn of row)assert.ok(Buffer.byteLength(btn.callback_data)<=64);
  for(const p of ps)assert.ok(buildPrompt(id,'',p[0]).includes(p[2]));
 }
 assert.equal(presetList('magic').length,presetList('art1').length);
 assert.equal(getPreset('fairy','__proto__'),undefined);
});
test('fairy transformation is explicit while identity remains protected',()=>{
 const p=buildPrompt('fairy','keep my dress','snowqueen');
 assert.match(p,/Full cinematic character transformation/);
 assert.match(p,/Ice-magic queen/);
 assert.match(p,/keep my dress/);
 assert.match(p,/preserve the original person/);
 assert.match(p,/explicitly requested preservation/);
 assert.match(buildPrompt('fairy'),/Choose a fully realized/);
 assert.match(buildPrompt('magic','','wolf'),/dark wolf spirit/);
 assert.match(detailsLabel({style:'fairy',preset:'elsa',details:'без короны'}),/Эльза — без короны/);
});

import {intensities,normalizeIntensity,normalizeDetails,addDetail,intensityKeyboard,normalizeDraft,MAX_DETAILS} from './tgcloud/lib/styles.js';
test('legacy recipes migrate without losing text and default to medium',()=>{
 assert.deepEqual(normalizeDraft({details:'без короны'}),{details:['без короны'],intensity:'medium'});
 assert.equal(normalizeIntensity('__proto__'),'medium');
});
test('refinements accumulate in order, ignore empties and stop at limit',()=>{
 let d=addDetail('без короны','грудь не увеличивать');
 d=addDetail(d,'сохранить цвет волос');
 assert.deepEqual(d,['без короны','грудь не увеличивать','сохранить цвет волос']);
 assert.deepEqual(addDetail(d,'  '),d);
 for(let i=0;i<20;i++)d=addDetail(d,'detail '+i);
 assert.equal(d.length,MAX_DETAILS);
 assert.equal(normalizeDetails('x'.repeat(600))[0].length,500);
});
test('all intensity choices preserve face, body and hair rules',()=>{
 for(const level of Object.keys(intensities)){
  const p=buildPrompt('fairy',['без короны','грудь не увеличивать'],'elsa',level);
  assert.ok(p.includes(intensities[level].prompt));
  assert.match(p,/IDENTITY LOCK/);assert.match(p,/BODY LOCK/);assert.match(p,/HAIR LOCK/);
  assert.match(p,/Do not enlarge breasts/);assert.match(p,/retain original hair color/);
  assert.ok(p.indexOf('без короны')<p.indexOf('грудь не увеличивать'));
 }
 assert.equal(new Set(Object.keys(intensities).map(x=>buildPrompt('magic','','wolf',x))).size,3);
 for(const row of intensityKeyboard('r1234567890123456789').inline_keyboard)
  for(const btn of row)assert.ok(Buffer.byteLength(btn.callback_data)<=64);
});

test('legacy long clarification is preserved across migration and fits Telegram summary limit',()=>{
 const old='a'.repeat(500)+'b'.repeat(500);
 assert.equal(normalizeDetails(old).join(''),old);
 assert.ok(MAX_DETAILS*500+500<=4096);
});
