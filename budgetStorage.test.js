import test from 'node:test';
import assert from 'node:assert/strict';
import {LEDGER_TTL,storageSafe,reserveGlobal,settleGlobal,summarize} from './tgcloud/lib/economyModel.js';
import {diagnosticCode} from './tgcloud/lib/generationDiagnostics.js';
test('budget ledger satisfies serverless TTL and storage constraints',()=>{
 assert.ok(LEDGER_TTL>0&&LEDGER_TTL<=2592000);
 const r=reserveGlobal(null,{cap:2,budgetCents:40,reserveCents:20},'u:1',Date.now());
 assert.ok(r.ok);
 const settled=settleGlobal(r.ledger,r.day,'u:1',{status:'completed',usage:{total_tokens:10}});
 const stored=storageSafe(settled.ledger);
 assert.ok(!JSON.stringify(stored).includes('null'));
 assert.equal(summarize(stored,r.day).completed,1);
 assert.equal(summarize(stored,r.day).baseTokens,10);
 assert.equal(summarize(stored,r.day).imageReported,0);
 assert.equal(diagnosticCode({type:'LIMIT_EXCEEDED',message:'private'},'BUDGET'),'BUDGET_STORE_LIMIT_EXCEEDED');
});
