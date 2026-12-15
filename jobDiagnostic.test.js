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

test('diagnostic exposes only safe transport size and phase',async()=>{
 const deps={cache:{get:async k=>k.startsWith('job:')?{stage:'Ошибка',updated:1000,code:'SUBMIT_TRANSPORT_ERROR'}:'42'},kv:{get:async k=>k.startsWith('trace:')?{phase:'transport_failed',inputBytes:2600000,bodyBytes:3470000,transport:'json_bytes',secret:'PRIVATE'}:null},account:async()=>({jobs:[]}),busy:async()=>null};
 const s=await collectDiagnostic(deps,123,1000);
 assert.match(s,/transport_failed/);assert.match(s,/3470000 байт/);assert.match(s,/json_bytes/);assert.doesNotMatch(s,/PRIVATE/);
});

import {collectEditDiagnostic} from './tgcloud/lib/jobDiagnostic.js';
test('refinement diagnostic reads existing own response and reveals no API key',async()=>{
 const calls=[];
 const deps={cache:{get:async k=>k==='lastjob:123'?'edit42':null},kv:{get:async k=>({'recipe:123:edit42':{style:'custom',refinement:true,details:['Журнальная ретушь','Усиль макияж']},'trace:123:edit42':{responseId:'resp_42'},'private:config':{openaiKey:'SECRET'}}[k])},fetch:async (url,options)=>{calls.push({url,method:options.method||'GET'});return {ok:true,json:async()=>({status:'completed',model:'gpt-test',output:[{type:'image_generation_call',revised_prompt:'Retouch both faces',result:'PRIVATE_IMAGE'}]})}}};
 const result=(await collectEditDiagnostic(deps,123)).join('\n');
 assert.match(result,/Журнальная ретушь/);assert.match(result,/Усиль макияж/);assert.match(result,/Retouch both faces/);assert.doesNotMatch(result,/SECRET|PRIVATE_IMAGE/);
 assert.deepEqual(calls,[{url:'https://api.openai.com/v1/responses/resp_42',method:'GET'}]);
});
test('old completed refinement without response id never starts another request',async()=>{
 const deps={cache:{get:async()=> 'edit42'},kv:{get:async k=>k.startsWith('recipe:')?{style:'custom',details:['Ретушь']}:null},fetch:async()=>{throw Error('must not fetch')}};
 assert.match((await collectEditDiagnostic(deps,123)).join('\n'),/ID ответа не сохранился/);
});

test('direct edit diagnostic reports actual endpoint without fetching a Responses ID',async()=>{
 const deps={cache:{get:async()=> 'edit42'},kv:{get:async k=>k.startsWith('trace:')?{directEdit:true,imageModel:'gpt-image-2.6-sunburst',directStatus:'completed',httpStatus:200,requestId:'req_42'}:k.startsWith('recipe:')?{details:['Журнальная ретушь','Усиль макияж']}:null},fetch:async()=>{throw Error('must not fetch')}};
 const result=(await collectEditDiagnostic(deps,123)).join('\n');
 assert.match(result,/\/v1\/images\/edits/);assert.match(result,/gpt-image-2.6-sunburst/);assert.match(result,/completed/);assert.match(result,/Журнальная ретушь/);
});
