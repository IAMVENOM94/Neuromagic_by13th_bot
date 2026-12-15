import test from 'node:test';
import assert from 'node:assert/strict';
import {pollRecoveryAllowed,shouldRetryRead,recoverStalePoll} from './tgcloud/lib/pollRecovery.js';
test('only existing provider responses are recoverable; no POST or ambiguous delivery retry',()=>{
 const rec={responseId:'resp_x',started:1000,style:'magic'};
 assert.ok(pollRecoveryAllowed(rec));assert.ok(!pollRecoveryAllowed({...rec,terminal:true}));
 assert.ok(!pollRecoveryAllowed({started:1000}));
 assert.ok(shouldRetryRead('POLL_FETCH',1000,2000));
 assert.ok(!shouldRetryRead('POLL_CHECK',1000,2000));
 assert.ok(!shouldRetryRead('POLL_FETCH',1000,2000,'POLL_FETCH_HTTP_401'));
 assert.ok(shouldRetryRead('POLL_FETCH',1000,2000,'POLL_FETCH_HTTP_429_RATE_LIMIT_EXCEEDED'));
 assert.ok(!shouldRetryRead('POLL_FETCH',1000,550000));
 assert.ok(recoverStalePoll({stage:'OpenAI: генерация выполняется',updated:1000},rec,100000));
 assert.ok(!recoverStalePoll({stage:'Отправка PNG в Telegram',updated:1000},rec,100000));
 assert.ok(!recoverStalePoll({stage:'Отправка запроса OpenAI',updated:1000},null,100000));
});
