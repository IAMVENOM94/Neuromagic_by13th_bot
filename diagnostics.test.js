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
