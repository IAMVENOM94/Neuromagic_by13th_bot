import test from 'node:test';
import assert from 'node:assert/strict';
import {renderScreenWith,styleInfo,memberRows,STYLE_INFO} from './tgcloud/lib/uiModel.js';
import {publicAction,publicRows} from './tgcloud/lib/catalogModel.js';
import {styles} from './tgcloud/lib/styles.js';
test('all actual collections have safe public detail screens',()=>{
 assert.deepEqual(Object.keys(STYLE_INFO).sort(),Object.keys(styles).sort());
 for(const key of Object.keys(styles)){assert.ok(styleInfo(key));assert.equal(publicAction('style_info:'+key),true);}
 for(const key of ['constructor','__proto__','bad']){assert.equal(styleInfo(key),null);assert.equal(publicAction('style_info:'+key),false);}
 assert.ok(publicRows().flat().every(b=>publicAction(b.callback_data)));
 assert.equal(memberRows(false).flat().some(b=>b.callback_data==='admin'),false);
 assert.equal(memberRows(true).flat().some(b=>b.callback_data==='admin'),true);
 assert.equal(publicAction('create'),false);
});
test('navigation edits current screen, falls back on stale messages and does not duplicate unchanged screen',async()=>{
 const log=[];const rows=[[{text:'Home',callback_data:'public_menu'}]];
 const api={editMessageText:async p=>{log.push(['edit',p]);},sendMessage:async p=>{log.push(['send',p]);}};
 await renderScreenWith(api,123,'hello',rows,42);
 assert.equal(log.length,1);assert.equal(log[0][0],'edit');assert.equal(log[0][1].message_id,42);
 api.editMessageText=async()=>{throw Error('message is not modified');};
 await renderScreenWith(api,123,'hello',rows,42);assert.equal(log.length,1);
 api.editMessageText=async()=>{throw Error('message not found');};
 await renderScreenWith(api,123,'hello',rows,42);assert.equal(log[1][0],'send');assert.equal(log[1][1].chat_id,123);
 await renderScreenWith(api,123,'hello',rows);assert.equal(log[2][0],'send');assert.equal(log[2][1].message_id,undefined);
});
