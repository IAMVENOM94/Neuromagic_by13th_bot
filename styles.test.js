import test from 'node:test';
import assert from 'node:assert/strict';
import {styles,size,buildPrompt,styleKeyboard} from './tgcloud/lib/styles.js';
import {decodeBase64} from './tgcloud/lib/base64.js';
test('all 8 styles, exact 9:16, face rule',()=>{assert.equal(Object.keys(styles).length,8);const [w,h]=size.split('x').map(Number);assert.equal(w*16,h*9);assert.equal(w%16,0);assert.equal(h%16,0);for(const s of Object.keys(styles))assert.match(buildPrompt(s,'wolf'),/preserve the original person/);assert.throws(()=>buildPrompt('__proto__'));});
test('callback lengths',()=>{for(const r of styleKeyboard(123456789).inline_keyboard)assert.ok(r[0].callback_data.length<=64);});
test('base64 binary conversion',()=>{for(let n=0;n<100;n++){const b=Buffer.from(Array.from({length:n},(_,i)=>(i*31+n)%256));assert.deepEqual(Buffer.from(decodeBase64(b.toString('base64'))),b);}assert.throws(()=>decodeBase64('bad!'));});

import { encodeBase64 } from './tgcloud/lib/base64.js';
test('base64 encoder matches Node for arbitrary byte lengths',()=>{for(let n=0;n<100;n++){const b=Buffer.from(Array.from({length:n},(_,i)=>(i*31+n)%256));assert.equal(encodeBase64(b),b.toString('base64'));assert.deepEqual(Buffer.from(decodeBase64(encodeBase64(b))),b);}});
