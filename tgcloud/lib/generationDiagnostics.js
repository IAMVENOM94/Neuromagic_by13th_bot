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
 if(code==='STICKER_BACKGROUND_NOT_TRANSPARENT')return 'Стикер отклонён: фон не прозрачный или нет прозрачного поля вокруг рисунка. Непригодный файл не отправлен. Создай стикер заново.';
 if(code==='STICKER_PNG_UNVERIFIED')return 'Не удалось надёжно проверить прозрачность PNG. Файл не выдан как готовый стикер.';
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


// Bounded RFC1950/1951 decoder: the Serverless runtime does not need Node zlib
// or another deployed module. Only the exact expected PNG scanline size is allowed.
function inflateStickerPng(src,size){
 if(src.length<6||(src[0]&15)!==8||(src[0]>>4)>7||((src[0]*256+src[1])%31)!==0||(src[1]&32))throw Error('zlib');
 let bit=16,pos=0,final=0;const limit=(src.length-4)*8,out=new Uint8Array(size);
 function read(n){if(bit+n>limit)throw Error('bits');let v=0;for(let i=0;i<n;i++,bit++)v|=((src[bit>>3]>>(bit&7))&1)<<i;return v;}
 function tree(lengths){
  const count=new Uint16Array(16),next=new Uint16Array(16),maps=Array.from({length:16},()=>new Map());let left=1,code=0,max=0;
  for(const n of lengths){if(n<0||n>15)throw Error('tree');if(n){count[n]++;max=Math.max(max,n);}}
  for(let n=1;n<=15;n++){left=left*2-count[n];if(left<0)throw Error('tree');code=(code+count[n-1])*2;next[n]=code;}
  lengths.forEach((n,s)=>{if(n)maps[n].set(next[n]++,s);});
  return ()=>{let v=0;for(let n=1;n<=max;n++){v=v*2+read(1);const s=maps[n].get(v);if(s!==undefined)return s;}throw Error('symbol');};
 }
 const lb=[3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258],le=[0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
 const db=[1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577],de=[0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
 function put(v){if(pos>=size)throw Error('size');out[pos++]=v;}
 do{
  final=read(1);const type=read(2);
  if(type===0){bit=(bit+7)&~7;const n=read(16);if((n^65535)!==read(16))throw Error('stored');for(let i=0;i<n;i++)put(read(8));continue;}
  let lit,dist;
  if(type===1){lit=tree(Array.from({length:288},(_,i)=>i<144?8:i<256?9:i<280?7:8));dist=tree(Array(32).fill(5));}
  else if(type===2){
   const nl=read(5)+257,nd=read(5)+1,nc=read(4)+4,order=[16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15],cl=Array(19).fill(0);
   if(nl>286)throw Error('tree');for(let i=0;i<nc;i++)cl[order[i]]=read(3);
   const get=tree(cl),lengths=[];
   while(lengths.length<nl+nd){const s=get();if(s<=15)lengths.push(s);else{if(s===16&&!lengths.length)throw Error('repeat');const n=s===16?read(2)+3:s===17?read(3)+3:read(7)+11,v=s===16?lengths[lengths.length-1]:0;if(lengths.length+n>nl+nd)throw Error('repeat');for(let i=0;i<n;i++)lengths.push(v);}}
   if(!lengths[256])throw Error('end');lit=tree(lengths.slice(0,nl));dist=tree(lengths.slice(nl));
  }else throw Error('block');
  for(;;){const s=lit();if(s<256){put(s);continue;}if(s===256)break;if(s>285)throw Error('length');const n=lb[s-257]+read(le[s-257]),d=dist();if(d>29)throw Error('distance');const back=db[d]+read(de[d]);if(back>pos||pos+n>size)throw Error('distance');for(let i=0;i<n;i++)put(out[pos-back]);}
 }while(!final);
 if(pos!==size||Math.ceil(bit/8)!==src.length-4)throw Error('size');
 let a=1,b=0;for(const v of out){a=(a+v)%65521;b=(b+a)%65521;}
 const expected=new DataView(src.buffer,src.byteOffset,src.byteLength).getUint32(src.length-4);if((((b<<16)|a)>>>0)!==expected)throw Error('checksum');
 return out;
}
// Fail closed: verify actual decoded alpha, not merely an RGBA header.
// Require visible art and a predominantly fully transparent outer margin.
export function stickerPngTransparency(bytes){
 try{
  if(!(bytes instanceof Uint8Array)||bytes.length<45||bytes.length>20*1024*1024||[137,80,78,71,13,10,26,10].some((v,i)=>bytes[i]!==v))throw Error('png');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),parts=[];let width=0,height=0,channels=0,color=-1,alpha=null,total=0,end=false,palette=false;
  for(let p=8;p+12<=bytes.length;){
   const n=view.getUint32(p),kind=String.fromCharCode(...bytes.subarray(p+4,p+8)),s=p+8;if(n>bytes.length-s-4)throw Error('chunk');
   if(kind==='IHDR'){if(p!==8||n!==13)throw Error('header');width=view.getUint32(s);height=view.getUint32(s+4);color=bytes[s+9];if(width!==height||width<1||width>2048||bytes[s+8]!==8||bytes[s+10]||bytes[s+11]||bytes[s+12])throw Error('format');channels=({0:1,2:3,3:1,4:2,6:4})[color];if(!channels)throw Error('format');}
   else if(kind==='PLTE'){palette=n>0&&n<=768&&n%3===0?n/3:false;}
   else if(kind==='tRNS'){if(parts.length||n>256)throw Error('alpha');alpha=bytes.subarray(s,s+n);}
   else if(kind==='IDAT'){if(!channels)throw Error('header');parts.push(bytes.subarray(s,s+n));total+=n;}
   else if(kind==='IEND'){if(n!==0||s+4!==bytes.length)throw Error('end');end=true;break;}
   else if(kind==='acTL')throw Error('animation');
   p=s+n+4;
  }
  if(!end||!total||!channels||(color===3&&!palette))throw Error('png');
  if(color!==4&&color!==6&&!alpha)return 'STICKER_BACKGROUND_NOT_TRANSPARENT';
  if(alpha&&((color===0&&alpha.length!==2)||(color===2&&alpha.length!==6)||(color===3&&alpha.length>palette)||color===4||color===6))throw Error('alpha');
  const compressed=new Uint8Array(total);let at=0;for(const part of parts){compressed.set(part,at);at+=part.length;}
  const stride=width*channels,raw=inflateStickerPng(compressed,(stride+1)*height);
  let prev=new Uint8Array(stride),row=new Uint8Array(stride),clear=0,visible=0,border=0,borderClear=0;
  function paeth(a,b,c){const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;}
  for(let y=0;y<height;y++){
   const off=y*(stride+1),filter=raw[off];if(filter>4)throw Error('filter');
   for(let i=0;i<stride;i++){const a=i>=channels?row[i-channels]:0,b=prev[i],c=i>=channels?prev[i-channels]:0;row[i]=(raw[off+1+i]+(filter===0?0:filter===1?a:filter===2?b:filter===3?Math.floor((a+b)/2):paeth(a,b,c)))&255;}
   for(let x=0;x<width;x++){const i=x*channels;let v=255;
    if(color===6||color===4)v=row[i+channels-1];
    else if(color===3){if(row[i]>=palette)throw Error('palette');v=alpha[row[i]]??255;}
    else if(color===0)v=row[i]===alpha[0]*256+alpha[1]?0:255;
    else if(color===2)v=[0,1,2].every(k=>row[i+k]===alpha[k*2]*256+alpha[k*2+1])?0:255;
    if(v===0)clear++;else visible++;
    if(x===0||y===0||x===width-1||y===height-1){border++;if(v===0)borderClear++;}
   }
   [prev,row]=[row,prev];
  }
  return clear>=Math.ceil(width*height*0.01)&&visible>0&&borderClear>=Math.ceil(border*0.95)?'':'STICKER_BACKGROUND_NOT_TRANSPARENT';
 }catch{return 'STICKER_PNG_UNVERIFIED';}
}
