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

// Owner's own job only; the caller checks the existing admin role. No new
// generation or storage of provider prompt text. Retrieve the existing response.
export async function collectEditDiagnostic({cache,kv,fetch},id){
 const mid=await cache.get('busy:'+id)||await cache.get('lastjob:'+id);
 if(!/^[A-Za-z0-9_-]{1,100}$/.test(String(mid||'')))return ['Нет последней задачи.'];
 const [trace,rec,saved]=await Promise.all([kv.get('trace:'+id+':'+mid),kv.get('response:'+id+':'+mid),kv.get('recipe:'+id+':'+mid)]);
 const recipe=saved||rec?.recipe;
 if(trace?.directEdit===true){
  const input=Array.isArray(recipe?.details)?recipe.details.join('\n'):'';
  const lines=['🔧 Доработка · '+mid,'API: /v1/images/edits (прямое редактирование)','Модель: '+safe(trace.imageModel,/^[A-Za-z0-9._-]{1,100}$/),'Статус: '+(trace.directStatus||trace.phase||'неизвестен'),'HTTP: '+(Number.isInteger(trace.httpStatus)?trace.httpStatus:'нет данных'),'Request ID: '+safe(trace.requestId,/^req_[A-Za-z0-9_-]{1,200}$/),'Промежуточная текстовая модель не используется.'];
  return [lines.join('\n'),...(input?['Текст отправленного рецепта:\n'+input.slice(0,3500)]:[])];
 }
 // Read only the caller's last job, never accept an arbitrary response ID.
 if(!recipe||(!recipe.refinement&&!String(mid).startsWith('edit')&&!(Array.isArray(recipe.details)&&recipe.details.length)))return ['Последняя задача не содержит уточнений либо рецепт недоступен.'];
 const input=Array.isArray(recipe.details)?recipe.details.join('\n'):String(recipe.details||'');
 const responseId=rec?.responseId||trace?.responseId;
 const parts=['🔧 Доработка · '+mid+'\nИсходные уточнения из сохранённого рецепта:\n'+input.slice(0,3500)];
 if(!/^resp_[A-Za-z0-9_-]{1,200}$/.test(responseId||''))return [...parts,'ID ответа не сохранился. Для старых завершённых задач запрос генератора восстановить нельзя.'];
 const cfg=await kv.get('private:config');
 if(!cfg?.openaiKey)return [...parts,'Доступ к API не настроен.'];
 let data;
 try{
  const r=await fetch('https://api.openai.com/v1/responses/'+encodeURIComponent(responseId),{headers:{Authorization:'Bearer '+cfg.openaiKey}});
  if(!r.ok)return [...parts,'Не удалось прочитать ответ OpenAI: HTTP '+r.status];
  data=await r.json();
 }catch{return [...parts,'Не удалось прочитать ответ OpenAI.'];
 }
 const call=Array.isArray(data?.output)?data.output.find(x=>x?.type==='image_generation_call'):null;
 const revised=typeof call?.revised_prompt==='string'?call.revised_prompt:'';
 parts.push('API: /v1/responses\nOpenAI · '+(typeof data?.status==='string'?data.status:'статус неизвестен')+'\nМодель: '+(typeof data?.model==='string'?data.model:'не указана')+'\nПереписанный запрос генератора:\n'+(revised?revised.slice(0,3500):'Поле revised_prompt отсутствует.'));
 if(revised.length>3500)parts.push('Показаны первые 3500 символов revised_prompt.');
 return parts;
}
