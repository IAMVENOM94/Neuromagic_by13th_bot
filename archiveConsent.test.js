import test from 'node:test';
import assert from 'node:assert/strict';
import {effectiveArchiveConsent,consentValid} from './tgcloud/lib/archiveModel.js';
test('archive defaults on for administrator and notified members, explicit opt out wins',()=>{
 assert.equal(consentValid(effectiveArchiveConsent(null,true)),true);
 assert.equal(effectiveArchiveConsent(null,false),null);
 assert.equal(consentValid(effectiveArchiveConsent(null,false,true)),true);
 assert.equal(effectiveArchiveConsent(null,false,true).epoch,'member-auto-v1');
 assert.equal(effectiveArchiveConsent({enabled:false,version:1},false,true),null);
 assert.equal(effectiveArchiveConsent({enabled:false,version:1},true),null);
 assert.equal(effectiveArchiveConsent({enabled:false,version:1},false),null);
 const saved={enabled:true,version:1,epoch:'old'};
 assert.deepEqual(effectiveArchiveConsent(saved,true),saved);
 assert.deepEqual(effectiveArchiveConsent(saved,false),saved);
 assert.equal(effectiveArchiveConsent({enabled:true,version:999,epoch:'old'},true),null);
});
