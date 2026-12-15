import {fetch,kv,cache} from 'sdk';
import {prepareBackground} from '../lib/backgroundTransport.js';
import {diagnosticCode} from '../lib/generationDiagnostics.js';
import {adminIds} from '../lib/accountModel.js';
// Synthetic request to our own read-only endpoint, without auth. No photos,
// no OpenAI request, no changes to any user account.
export default async function(){
 const prepared=prepareBackground({probe:'A'.repeat(3600000),label:'Проверка ✨'});
 if(prepared.transport!=='json_bytes'||!(prepared.body instanceof Uint8Array))throw Error('PROBE_ENCODING');
 let result;
 try{
  const r=await fetch('https://app9066784995.tgcloud.ai/api/adminDashboard',{method:'POST',headers:{'Content-Type':'application/json'},body:prepared.body});
  result={httpStatus:r.status};
 }catch(e){result={code:diagnosticCode(e,'SUBMIT')};}
 const admins=adminIds(await kv.get('private:config',{consistent:true}));
 const last=[];
 for(const id of admins){
  const mid=(await cache.get('busy:'+id))||(await cache.get('lastjob:'+id));if(!mid)continue;
  const j=await cache.get('job:'+id+':'+mid),t=await kv.get('trace:'+id+':'+mid,{consistent:true});
  last.push({code:typeof j?.code==='string'&&/^[A-Z0-9_]{1,120}$/.test(j.code)?j.code:null,phase:['awaiting_headers','headers_received','response_saved','transport_failed'].includes(t?.phase)?t.phase:null,httpStatus:Number.isInteger(t?.httpStatus)?t.httpStatus:null,bodyBytes:Number.isSafeInteger(t?.bodyBytes)?t.bodyBytes:null});
 }
 return {transport:prepared.transport,bodyBytes:prepared.bodyBytes,syntheticProbe:result,adminLast:last,paidRequest:false};
}
