import test from 'node:test';
import assert from 'node:assert/strict';
import {diagnosticCode,providerCode,responseCode,errorHint} from './tgcloud/lib/generationDiagnostics.js';
test('stage diagnostics redact arbitrary provider error text and preserve known categories',()=>{
 assert.equal(diagnosticCode(new Error('SECRET example'),'DOWNLOAD'),'DOWNLOAD_ERROR');
 assert.equal(diagnosticCode(new Error('HTTP_400_MODERATION_BLOCKED'),'SUBMIT'),'SUBMIT_HTTP_400_MODERATION_BLOCKED');
 assert.equal(diagnosticCode({status:429,error:{code:'insufficient_quota',message:'secret'}},'SUBMIT'),'SUBMIT_HTTP_429_INSUFFICIENT_QUOTA');
 assert.equal(providerCode({error:{code:'not_whitelisted',message:'secret'}}),null);
 assert.equal(responseCode({status:'incomplete',incomplete_details:{reason:'content_filter'}}),'OPENAI_CONTENT_FILTER');
 assert.equal(responseCode({status:'completed',output:[{type:'message',content:[{type:'refusal',refusal:'private'}]}]}),'OPENAI_REFUSAL');
 assert.match(errorHint('OPENAI_REFUSAL'),/безопасности/);
 assert.equal(diagnosticCode(new TypeError('private'),'PROMPT'),'PROMPT_TYPE_ERROR');
});

import {imageResult} from './tgcloud/lib/generationDiagnostics.js';
test('completed without an image is diagnosed without exposing private output or assuming moderation',()=>{
 const text={status:'completed',output:[{type:'message',content:[{type:'output_text',text:'PRIVATE RESPONSE'}]}]};
 assert.equal(responseCode(text),'OPENAI_TEXT_ONLY');
 assert.equal(imageResult(text),undefined);
 assert.doesNotMatch(errorHint(responseCode(text)),/PRIVATE RESPONSE/);
 assert.equal(responseCode({status:'completed',output:[]}),'OPENAI_NO_IMAGE');
 assert.equal(responseCode({status:'completed',output:[null,{type:'image_generation_call',status:'completed',result:'   '}]}),'OPENAI_IMAGE_RESULT_EMPTY');
 assert.equal(responseCode({status:'completed',output:[{type:'image_generation_call',status:'failed'}]}),'OPENAI_IMAGE_TOOL_FAILED');
 assert.equal(responseCode({status:'completed',output:[{type:'image_generation_call',error:{code:'content_filter'}}]}),'OPENAI_CONTENT_FILTER');
 assert.equal(imageResult({status:'completed',output:[null,{type:'image_generation_call',result:'aGVsbG8='}]}).result,'aGVsbG8=');
 assert.equal(imageResult({output:{}}),undefined);
 assert.match(errorHint('OPENAI_NO_IMAGE'),/без готового изображения/);
});

test('submit diagnostics distinguish known transport errors without exposing sensitive text',()=>{
 for(const [e,code] of [[Error('request body too large private'), 'SUBMIT_PAYLOAD_LIMIT'],[Error('socket disconnected SECRET'),'SUBMIT_NETWORK_ERROR'],[Error('deadline exceeded'),'SUBMIT_TIMEOUT'],[Error('PRIVATE'),'SUBMIT_TRANSPORT_ERROR']])assert.equal(diagnosticCode(e,'SUBMIT'),code);
 assert.match(errorHint('SUBMIT_TRANSPORT_ERROR'),/подтверждение отправки/);
 assert.doesNotMatch(errorHint('SUBMIT_NETWORK_ERROR'),/SECRET/);
});

test('file preparation errors are separated from ambiguous paid submission',()=>{
 assert.equal(diagnosticCode(Error('HTTP_403'),'FILE_UPLOAD'),'FILE_UPLOAD_HTTP_403');
 assert.equal(diagnosticCode(Error('FILE_UPLOAD_METADATA'),'FILE_UPLOAD'),'FILE_UPLOAD_FILE_UPLOAD_METADATA');
 assert.match(errorHint('FILE_UPLOAD_HTTP_403'),/Платная генерация ещё не отправлена/);
});
