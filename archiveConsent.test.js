import test from 'node:test';
import assert from 'node:assert/strict';
import {effectiveArchiveConsent,consentValid} from './tgcloud/lib/archiveModel.js';
test('archive defaults to on for administrator only, explicit opt out wins',()=>{
 assert.equal(consentValid(effectiveArchiveConsent(null,true)),true);
 assert.equal(effectiveArchiveConsent(null,false),null);
 assert.equal(effectiveArchiveConsent({enabled:false,version:1},true),null);
 assert.equal(effectiveArchiveConsent({enabled:false,version:1},false),null);
 const saved={enabled:true,version:1,epoch:'old'};
 assert.deepEqual(effectiveArchiveConsent(saved,true),saved);
 assert.deepEqual(effectiveArchiveConsent(saved,false),saved);
 assert.equal(effectiveArchiveConsent({enabled:true,version:999,epoch:'old'},true),null);
});
