// Never persist provider messages, request bodies, photos, headers or keys.
const known=new Set(['moderation_blocked','content_policy_violation','safety_violation','content_filter','invalid_image','invalid_image_format','invalid_image_url','image_too_large','image_too_small','unsupported_image','insufficient_quota','rate_limit_exceeded','model_not_found','invalid_api_key','server_error','image_generation_user_error','image_generation_failed']);
const codes=['STREAM_API_ERROR','STREAM_EMPTY','STREAM_INVALID_CHUNK','STREAM_EVENT_TOO_LARGE','FILE_TOO_LARGE','FILE_EMPTY','FILE_ID_INVALID','FILE_STREAM_FAILED','FILE_TRANSFER_FAILED','FILE_TIMEOUT','CONFIG','INVALID_INPUT','INVALID_PNG','MISSING_RESPONSE_ID','ACCOUNT_BUSY','ECONOMY_BUSY','PAID_BALANCE_EMPTY','PAID_DEBIT_UNKNOWN','CLAIM_REJECTED','BODY_ENCODING','FILE_UPLOAD_ID','FILE_UPLOAD_METADATA'];
const stages=new Set(['CONFIG','DOWNLOAD','INPUT','PROMPT','FILE_UPLOAD','BUDGET','ACCOUNT','PAID_DEBIT','CLAIM','SUBMIT_PREPARE','SUBMIT','PARSE','SAVE_RESPONSE','CHECK_RESPONSE','POLL_FETCH','POLL_PARSE','POLL_CHECK','PNG_DECODE','PNG_DELIVERY','POLL_ENQUEUE']);
export function providerCode(data){
 const c=data?.error?.code||data?.error?.type||data?.incomplete_details?.reason||data?.code;
 return typeof c==='string'&&known.has(c)?c.toUpperCase():null;
}
export function imageResult(data){
 return Array.isArray(data?.output)?data.output.find(x=>x?.type==='image_generation_call'&&typeof x.result==='string'&&x.result.trim().length>0):undefined;
}
export function responseCode(data){
 const c=providerCode(data);if(c)return 'OPENAI_'+c;
 const output=Array.isArray(data?.output)?data.output:[];
 const messages=output.filter(x=>x?.type==='message').flatMap(x=>Array.isArray(x.content)?x.content:[]);
 if(messages.some(y=>y?.type==='refusal'))return 'OPENAI_REFUSAL';
 const calls=output.filter(x=>x?.type==='image_generation_call');
 for(const call of calls){const code=providerCode(call);if(code)return 'OPENAI_'+code;}
 const status=data?.status;
 if(status==='completed'){
  if(calls.some(x=>['failed','incomplete','cancelled'].includes(x.status)))return 'OPENAI_IMAGE_TOOL_FAILED';
  if(calls.length&&!imageResult(data))return 'OPENAI_IMAGE_RESULT_EMPTY';
  if(!imageResult(data)&&messages.some(x=>x?.type==='output_text'&&typeof x.text==='string'&&x.text.trim()))return 'OPENAI_TEXT_ONLY';
  if(!imageResult(data))return 'OPENAI_NO_IMAGE';
 }
 return 'OPENAI_'+(['completed','failed','cancelled','incomplete'].includes(status)?status.toUpperCase():'NO_IMAGE');
}
export function diagnosticCode(e,stage='CHECK_RESPONSE'){
 const phase=stages.has(stage)?stage:'CHECK_RESPONSE';
 const raw=typeof e?.message==='string'?e.message:'';
 if(codes.includes(raw)||/^(?:TG_)?HTTP_[1-5]\d\d(?:_[A-Z_]{1,60})?$/.test(raw))return phase+'_'+raw;
 const storeType=e?.type;
 if(['LIMIT_EXCEEDED','INVALID_REQUEST','NOT_A_NUMBER','RATE_LIMITED','UNAVAILABLE'].includes(storeType))return phase+'_STORE_'+storeType;
 const status=e?.status??e?.statusCode??e?.response?.status;
 const c=providerCode(e)||providerCode(e?.response?.data);
 if(Number.isInteger(status)&&status>=100&&status<=599)return phase+'_HTTP_'+status+(c?'_'+c:'');
 if(c)return phase+'_OPENAI_'+c;
 if(e?.name==='AbortError'||e?.name==='TimeoutError')return phase+'_TIMEOUT';
 if(phase==='SUBMIT'){
  const m=typeof e==='string'?e:raw;
  if(/(?:payload|body|message|request|frame).{0,80}(?:too large|too big|size limit|exceed|maximum)|(?:too large|too big).{0,80}(?:payload|body|message|request)/i.test(m))return 'SUBMIT_PAYLOAD_LIMIT';
  if(/timeout|timed out|deadline exceeded/i.test(m))return 'SUBMIT_TIMEOUT';
  if(/network|connection|socket|fetch failed|dns|econnreset|econnrefused|enotfound/i.test(m))return 'SUBMIT_NETWORK_ERROR';
  if(e?.name!=='TypeError')return 'SUBMIT_TRANSPORT_ERROR';
 }
 if(e?.name==='TypeError')return phase+'_TYPE_ERROR';
 return phase+'_ERROR';
}
export function errorHint(code){
 if(/MODERATION_BLOCKED|CONTENT_POLICY_VIOLATION|SAFETY_VIOLATION|CONTENT_FILTER|OPENAI_REFUSAL/.test(code))return 'Запрос отклонён проверкой безопасности. Обработка этого запроса остановлена.';
 if(code.startsWith('FILE_UPLOAD_'))return 'Не удалось подготовить изображение через OpenAI Files. Платная генерация ещё не отправлена; попытка возвращается при успешном учёте сбоя.';
 if(code==='SUBMIT_PAYLOAD_LIMIT')return 'Сервис отклонил размер передаваемых данных. Запрос мог не дойти до OpenAI; новый запуск автоматически не выполняется.';
 if(code==='SUBMIT_TRANSPORT_ERROR'||code==='SUBMIT_NETWORK_ERROR'||code==='SUBMIT_TYPE_ERROR'||code==='SUBMIT_ERROR')return 'Не удалось получить подтверждение отправки в OpenAI. Это ошибка транспорта, а не подтверждённый отказ модели. Повторный запуск автоматически не выполняется.';
 if(code==='SUBMIT_TIMEOUT')return 'Истекло ожидание подтверждения OpenAI. Результат отправки неизвестен; повторный запуск автоматически не выполняется.';
 if(code==='OPENAI_TEXT_ONLY')return 'Модель вернула текст вместо изображения. Причина отказа в формате ответа не подтверждена. Проверь описание задачи и правила обработки. Обратись в поддержку, если генерация списалась.';
 if(code==='OPENAI_IMAGE_TOOL_FAILED')return 'Инструмент генерации не завершил создание изображения. Обратись в поддержку для проверки попытки.';
 if(code==='OPENAI_IMAGE_RESULT_EMPTY'||code==='OPENAI_NO_IMAGE'||code==='OPENAI_COMPLETED')return 'OpenAI завершил запрос без готового изображения. Точная причина пока не подтверждена. Обратись в поддержку для проверки попытки.';
 if(/INSUFFICIENT_QUOTA|HTTP_402/.test(code))return 'Проверь доступный бюджет API.';
 if(/HTTP_401|INVALID_API_KEY|HTTP_403/.test(code))return 'Проверь доступ и настройки API.';
 if(/HTTP_429|RATE_LIMIT_EXCEEDED/.test(code))return 'API временно ограничил запросы.';
 if(/HTTP_5\d\d|TIMEOUT/.test(code))return 'Временная ошибка сервиса или сети.';
 if(/INVALID_IMAGE|INVALID_INPUT|IMAGE_TOO_LARGE|IMAGE_TOO_SMALL|UNSUPPORTED_IMAGE/.test(code))return 'Не удалось обработать входное изображение.';
 if(code==='DOWNLOAD_FILE_ID_INVALID'||code==='DOWNLOAD_TG_HTTP_400')return 'Telegram отклонил идентификатор файла. Отправь обычное фото заново, не пересылая старое сообщение.';
 if(code==='DOWNLOAD_FILE_TOO_LARGE')return 'Исходный файл превышает лимит 10 МБ.';
 if(code.startsWith('DOWNLOAD_'))return 'Не удалось загрузить исходный файл из Telegram.';
 if(code==='BUDGET_DUPLICATE')return 'Задача уже зарегистрирована в журнале бюджета. Повторный запрос OpenAI не отправлен. Проверь остаток /wallet.';
 if(code==='BUDGET_ECONOMY_BUSY')return 'Сервис учёта занят. Запрос не отправлен в OpenAI. Попытка возвращается при успешном учёте. Проверь /wallet; новый запуск — вручную.';
 if(code.startsWith('BUDGET_')||code.startsWith('ACCOUNT_')||code.startsWith('CLAIM_')||code.startsWith('PAID_DEBIT_'))return 'Не удалось подтвердить внутренний учёт генерации.';
 if(code.startsWith('PNG_'))return 'Не удалось подготовить или отправить готовый PNG.';
 return 'Точная причина пока не подтверждена. Передай код администратору.';
}

// Only explicit terminal provider evidence qualifies. Network errors, generic
// failure codes, policy refusals and ambiguous delivery are never sufficient.
export function confirmedTechnicalFailure(data){
 if(!/^resp_[A-Za-z0-9_-]{1,200}$/.test(data?.id||'')||!['failed','completed'].includes(data?.status))return '';
 const output=Array.isArray(data.output)?data.output:[];
 const calls=output.filter(x=>x?.type==='image_generation_call');
 const content=output.filter(x=>x?.type==='message').flatMap(x=>Array.isArray(x.content)?x.content:[]);
 if(imageResult(data)||content.some(x=>x?.type==='refusal'))return '';
 const errors=[data,...calls].map(x=>x?.error?.code||x?.error?.type||x?.incomplete_details?.reason||x?.code).filter(Boolean);
 const technical=new Set(['server_error','image_generation_failed']);
 if(!errors.length||errors.some(x=>!technical.has(x)))return '';
 if(data.status!=='failed'&&!calls.some(x=>x.status==='failed'&&technical.has(x.error?.code||x.error?.type||x.code)))return '';
 return 'OPENAI_CONFIRMED_TECHNICAL_FAILURE';
}
export function confirmedInvalidPng(data,bytes){
 if(data?.status!=='completed'||!/^resp_[A-Za-z0-9_-]{1,200}$/.test(data?.id||'')||!imageResult(data))return '';
 const content=(data.output||[]).filter(x=>x?.type==='message').flatMap(x=>Array.isArray(x.content)?x.content:[]);
 if(content.some(x=>x?.type==='refusal')||data.error||data.incomplete_details)return '';
 const b64=imageResult(data).result;
 if(typeof b64==='string'&&(b64.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(b64)))return 'PNG_INVALID_ENCODING';
 const signature=[137,80,78,71,13,10,26,10];
 if(bytes instanceof Uint8Array&&(bytes.length<8||signature.some((v,i)=>bytes[i]!==v)))return 'PNG_INVALID_SIGNATURE';
 return '';
}
