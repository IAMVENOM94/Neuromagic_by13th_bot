import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {collectDiagnostic} from './tgcloud/lib/jobDiagnostic.js';
test('message handler imports storage for diagnostic',()=>{
 const src=readFileSync(new URL('./tgcloud/handlers/message.js',import.meta.url),'utf8');
 assert.match(src,/import\s*\{[^}]*\bkv\b[^}]*\}\s*from 'sdk'/);
});
test('old submission without response ID gets useful report',async()=>{
 const deps={cache:{get:async k=>k.startsWith('job:')?{stage:'Отправка запроса OpenAI',updated:1000}:'42'},kv:{get:async()=>null},account:async()=>({jobs:[{mid:'42',status:'submitted'}]}),busy:async()=>'42'};
 const s=await collectDiagnostic(deps,123,463000);
 assert.match(s,/462 сек/);assert.match(s,/Учёт: submitted/);assert.match(s,/Response ID сохранён: нет/);
 assert.match(s,/Новый запрос не запускается/);
});
test('partial diagnostic survives failed storage read without leaking exception',async()=>{
 const deps={cache:{get:async k=>k.startsWith('job:')?{stage:'Ошибка',updated:1000,code:'SUBMIT_ERROR'}:'42'},kv:{get:async()=>{throw Error('SECRET');}},account:async()=>{throw Error('SECRET');},busy:async()=>null};
 const s=await collectDiagnostic(deps,123,1000);
 assert.match(s,/Код: SUBMIT_ERROR/);assert.match(s,/Response ID сохранён: недоступно/);assert.doesNotMatch(s,/SECRET/);
});
