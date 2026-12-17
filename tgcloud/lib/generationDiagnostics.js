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
export function stickerPngTransparency(bytes,decodeForRepair=false){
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
  if(decodeForRepair&&(width>1536||![2,6].includes(color)||alpha))return null;
  if(!decodeForRepair&&color!==4&&color!==6&&!alpha)return 'STICKER_BACKGROUND_NOT_TRANSPARENT';
  if(alpha&&((color===0&&alpha.length!==2)||(color===2&&alpha.length!==6)||(color===3&&alpha.length>palette)||color===4||color===6))throw Error('alpha');
  const compressed=new Uint8Array(total);let at=0;for(const part of parts){compressed.set(part,at);at+=part.length;}
  const stride=width*channels,raw=inflateStickerPng(compressed,(stride+1)*height);
  const rgba=decodeForRepair?new Uint8Array(width*height*4):null;
  let prev=new Uint8Array(stride),row=new Uint8Array(stride),clear=0,visible=0,border=0,borderClear=0;
  function paeth(a,b,c){const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;}
  for(let y=0;y<height;y++){
   const off=y*(stride+1),filter=raw[off];if(filter>4)throw Error('filter');
   for(let i=0;i<stride;i++){const a=i>=channels?row[i-channels]:0,b=prev[i],c=i>=channels?prev[i-channels]:0;row[i]=(raw[off+1+i]+(filter===0?0:filter===1?a:filter===2?b:filter===3?Math.floor((a+b)/2):paeth(a,b,c)))&255;}
   for(let x=0;x<width;x++){const i=x*channels;let v=255;
    if(color===6||color===4)v=row[i+channels-1];
    else if(color===3){if(row[i]>=palette)throw Error('palette');v=alpha[row[i]]??255;}
    else if(color===0)v=row[i]===alpha[0]*256+alpha[1]?0:255;
    else if(color===2&&alpha)v=[0,1,2].every(k=>row[i+k]===alpha[k*2]*256+alpha[k*2+1])?0:255;
    if(rgba){const p=(y*width+x)*4;rgba[p]=row[i];rgba[p+1]=row[i+1];rgba[p+2]=row[i+2];rgba[p+3]=v;}
    if(v===0)clear++;else visible++;
    if(x===0||y===0||x===width-1||y===height-1){border++;if(v===0)borderClear++;}
   }
   [prev,row]=[row,prev];
  }
  if(rgba)return {width,height,rgba};
  return clear>=Math.ceil(width*height*0.01)&&visible>0&&borderClear>=Math.ceil(border*0.95)?'':'STICKER_BACKGROUND_NOT_TRANSPARENT';
 }catch{return decodeForRepair?null:'STICKER_PNG_UNVERIFIED';}
}


// Repair only a uniform exterior connected to the canvas edge. Never erase
// isolated matching colors inside the design. Rebuild a narrow white outline
// when white-on-white made the original outline indistinguishable.
function encodeStickerRgba(width,height,rgba){
 const stride=width*4,raw=new Uint8Array((stride+1)*height);
 for(let y=0;y<height;y++)raw.set(rgba.subarray(y*stride,(y+1)*stride),y*(stride+1)+1);
 const z=new Uint8Array(2+raw.length+5*Math.ceil(raw.length/65535)+4);z[0]=0x78;z[1]=0x01;
 let p=2,a=1,b=0;for(let i=0;i<raw.length;){const n=Math.min(65535,raw.length-i),last=i+n===raw.length;z[p++]=last?1:0;z[p++]=n&255;z[p++]=n>>8;z[p++]=(~n)&255;z[p++]=((~n)>>8)&255;z.set(raw.subarray(i,i+n),p);p+=n;i+=n;}
 for(const v of raw){a=(a+v)%65521;b=(b+a)%65521;}
 new DataView(z.buffer).setUint32(p,((b<<16)|a)>>>0);
 const table=Uint32Array.from({length:256},(_,i)=>{let v=i;for(let j=0;j<8;j++)v=(v>>>1)^((v&1)?0xedb88320:0);return v>>>0;});
 const chunk=(type,data)=>{const out=new Uint8Array(data.length+12),view=new DataView(out.buffer);view.setUint32(0,data.length);for(let i=0;i<4;i++)out[i+4]=type.charCodeAt(i);out.set(data,8);let crc=0xffffffff;for(let i=4;i<out.length-4;i++)crc=(crc>>>8)^table[(crc^out[i])&255];view.setUint32(out.length-4,(crc^0xffffffff)>>>0);return out;};
 const head=new Uint8Array(13),view=new DataView(head.buffer);view.setUint32(0,width);view.setUint32(4,height);head[8]=8;head[9]=6;
 const parts=[Uint8Array.of(137,80,78,71,13,10,26,10),chunk('IHDR',head),chunk('IDAT',z),chunk('IEND',new Uint8Array(0))];
 const result=new Uint8Array(parts.reduce((n,x)=>n+x.length,0));let at=0;for(const x of parts){result.set(x,at);at+=x.length;}return result;
}
export function repairStickerBackground(bytes,outline){
 try{
  const image=stickerPngTransparency(bytes,true);if(!image?.rgba)return null;
  const {width:w,height:h,rgba:p}=image,n=w*h;
  const corners=[0,w-1,(h-1)*w,n-1].map(i=>Array.from(p.subarray(i*4,i*4+4)));
  const [r,g,b,a]=corners[0],white=Math.min(r,g,b)>=245,green=g>=210&&r<=40&&b<=40,magenta=r>=210&&b>=210&&g<=40;
  if(a<250||!(white||green||magenta)||corners.some(v=>v[3]<250||Math.max(Math.abs(v[0]-r),Math.abs(v[1]-g),Math.abs(v[2]-b))>10))return null;
  const candidate=i=>{const k=i*4;return p[k+3]===0||(Math.max(Math.abs(p[k]-r),Math.abs(p[k+1]-g),Math.abs(p[k+2]-b))<=18&&(white?Math.min(p[k],p[k+1],p[k+2])>=235:true));};
  const seen=new Uint8Array(n),queue=new Uint32Array(n);let head=0,tail=0;
  const add=i=>{if(!seen[i]&&candidate(i)){seen[i]=1;queue[tail++]=i;}};
  for(let x=0;x<w;x++){add(x);add((h-1)*w+x);}for(let y=0;y<h;y++){add(y*w);add(y*w+w-1);}
  while(head<tail){const i=queue[head++],x=i%w;if(x>0)add(i-1);if(x<w-1)add(i+1);if(i>=w)add(i-w);if(i<n-w)add(i+w);}
  if(tail<n*.05||tail>n*.90)return null;
  let border=0,removed=0;for(let i=0;i<n;i++){const x=i%w,y=Math.floor(i/w);if(x===0||x===w-1||y===0||y===h-1){border++;if(seen[i])removed++;}}
  if(removed<border*.98)return null;
  // Retain a uniform thin band of white pixels next to the foreground.
  // This is a conservative replacement for an otherwise invisible white outline.
  let keep=null;
  if(white&&outline==='white'){
   keep=new Uint8Array(n);const radius=Math.max(1,Math.min(10,Math.round(w*.007)));
   // Multi-source Manhattan distance from the intact design, only in the removed region.
   let start=0,end=0;for(let i=0;i<n;i++)if(seen[i]){
    const x=i%w;if(x>0&&!seen[i-1]||x<w-1&&!seen[i+1]||i>=w&&!seen[i-w]||i<n-w&&!seen[i+w]){keep[i]=1;queue[end++]=i;}
   }
   const addBand=(i,d)=>{if(seen[i]&&!keep[i]){keep[i]=d;queue[end++]=i;}};
   while(start<end){const i=queue[start++],d=keep[i];if(d>=radius)continue;const x=i%w;if(x>0)addBand(i-1,d+1);if(x<w-1)addBand(i+1,d+1);if(i>=w)addBand(i-w,d+1);if(i<n-w)addBand(i+w,d+1);}
  }
  for(let i=0;i<n;i++)if(seen[i]&&!keep?.[i]){const k=i*4;p[k]=p[k+1]=p[k+2]=p[k+3]=0;}
  const result=encodeStickerRgba(w,h,p);
  return stickerPngTransparency(result)===''?result:null;
 }catch{return null;}
}


// The GIF is made from the nine independently generated drawings, not motion
// transforms of the source. RGB/RGBA PNG decoding does not enforce alpha thresholds.
export function animationGifFromSheet(bytes){
 const sheet=stickerPngTransparency(bytes,true);
 if(!sheet?.rgba||sheet.width!==1024||sheet.height!==1024)return null;
 const n=320,palette=new Uint8Array(768);
 for(let r=0;r<6;r++)for(let g=0;g<7;g++)for(let b=0;b<6;b++){const i=1+r*42+g*6+b;palette[i*3]=Math.round(r*255/5);palette[i*3+1]=Math.round(g*255/6);palette[i*3+2]=Math.round(b*255/5);}
 const parts=[Uint8Array.of(71,73,70,56,57,97,n&255,n>>8,n&255,n>>8,247,0,0),palette,Uint8Array.of(33,255,11,78,69,84,83,67,65,80,69,50,46,48,3,1,0,0,0)];
 for(let frame=0;frame<9;frame++){
  const left=Math.floor((frame%3)*1024/3),top=Math.floor(Math.floor(frame/3)*1024/3),right=Math.floor((frame%3+1)*1024/3),bottom=Math.floor((Math.floor(frame/3)+1)*1024/3);
  const indices=new Uint8Array(n*n);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){const p=((top+Math.floor(y*(bottom-top)/n))*1024+left+Math.floor(x*(right-left)/n))*4,a=sheet.rgba;if(a[p+3]>=128)indices[y*n+x]=1+Math.round(a[p]*5/255)*42+Math.round(a[p+1]*6/255)*6+Math.round(a[p+2]*5/255);}
  const data=new Uint8Array(Math.ceil((indices.length+Math.ceil(indices.length/240)+2)*9/8));let bit=0;
  const code=v=>{const i=bit>>3,shift=bit&7;data[i]|=(v<<shift)&255;if(i+1<data.length)data[i+1]|=v>>(8-shift);bit+=9;};
  for(let i=0;i<indices.length;i+=240){code(256);for(let k=i;k<Math.min(i+240,indices.length);k++)code(indices[k]);}code(257);
  parts.push(Uint8Array.of(33,249,4,9,20,0,0,0),Uint8Array.of(44,0,0,0,0,n&255,n>>8,n&255,n>>8,0,8));
  for(let i=0;i<Math.ceil(bit/8);i+=255){const chunk=data.subarray(i,Math.min(i+255,Math.ceil(bit/8)));parts.push(Uint8Array.of(chunk.length),chunk);}
  parts.push(Uint8Array.of(0));
 }
 parts.push(Uint8Array.of(59));const out=new Uint8Array(parts.reduce((sum,p)=>sum+p.length,0));let at=0;for(const p of parts){out.set(p,at);at+=p.length;}return out;
}
