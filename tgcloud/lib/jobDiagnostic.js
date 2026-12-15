// Diagnostic only. No mutations, external calls or new generation.
const read=async fn=>{try{return {ok:true,value:await fn()};}catch{return {ok:false};}};
const show=(r,fn)=>r.ok?fn(r.value):'недоступно';
const safe=(v,pattern)=>typeof v==='string'&&pattern.test(v)?v:'нет';
export async function collectDiagnostic({cache,kv,account,busy},id,now=Date.now()){
 const lock=await read(()=>busy(id));
 const last=await read(()=>cache.get('lastjob:'+id));
 const mid=(lock.ok&&lock.value)||(last.ok&&last.value);
 const hasMid=typeof mid==='string'||Number.isSafeInteger(mid);
 const [j,a,rec,trace]=await Promise.all([
  read(()=>hasMid?cache.get('job:'+id+':'+mid):null),
  read(()=>account(id)),
  read(()=>hasMid?kv.get('response:'+id+':'+mid):null),
  read(()=>hasMid?kv.get('trace:'+id+':'+mid):null)
 ]);
 const t=trace.value;
 const age=j.ok&&Number.isFinite(j.value?.updated)?Math.max(0,Math.floor((now-j.value.updated)/1000)):null;
 const entry=a.ok&&Array.isArray(a.value?.jobs)?a.value.jobs.find(x=>x.mid===String(mid)):null;
 return [
  '🔧 Диагностика · v0.9.9',
  'ID задачи: '+(hasMid?safe(String(mid),/^[A-Za-z0-9_-]{1,100}$/):'нет'),
  'Этап: '+show(j,v=>v?.stage||'нет'),
  'Последнее обновление: '+(age===null?'нет данных':age+' сек. назад'),
  'Код: '+show(j,v=>safe(v?.code,/^[A-Z0-9_]{1,120}$/)),
  'Учёт: '+(a.ok?safe(entry?.status,/^[a-z_]{1,30}$/):'недоступно'),
  'Response ID сохранён: '+show(rec,v=>/^resp_[A-Za-z0-9_-]{1,200}$/.test(v?.responseId||'')?'да':'нет'),
  'Сеть: '+show(trace,v=>safe(v?.phase,/^(awaiting_headers|headers_received|response_saved|transport_failed)$/)),
  'HTTP: '+(Number.isInteger(t?.httpStatus)?t.httpStatus:'нет данных'),
  'Входной файл: '+(Number.isSafeInteger(t?.inputBytes)&&t.inputBytes>0?t.inputBytes+' байт':'нет данных'),
  'Размер JSON: '+(Number.isSafeInteger(t?.bodyBytes)&&t.bodyBytes>0?t.bodyBytes+' байт':'нет данных'),
  'Транспорт: '+safe(t?.transport,/^(json_string|json_bytes|vision_file)$/),
  'Client request ID: '+safe(t?.clientRequestId,/^nm-[A-Za-z0-9_-]{1,100}$/),
  'Request ID: '+safe(t?.requestId,/^req_[A-Za-z0-9_-]{1,200}$/),
  'Блокировка: '+show(lock,v=>v?'активна':'нет'),
  '',
  'Новый запрос не запускается. Отсутствие Response ID не доказывает, что OpenAI не принял запрос.'
 ].join('\n');
}
