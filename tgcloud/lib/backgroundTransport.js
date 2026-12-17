// Transport from the known-good v0.2 release. One POST, one JSON response.
// No stream negotiation and no retry of an ambiguous submission.
export const BASE_RESPONSE_MODEL='gpt-5.4';
export const PROMPT_RELAY_INSTRUCTIONS='Use the image_generation tool to perform the requested image edit. Follow applicable safety requirements. Pass the supplied image-edit text verbatim to the image generation tool whenever possible. Do not paraphrase, translate, shorten, soften, amplify, omit or invent creative instructions. Preserve all user clarifications in their original wording and order. Explicit user clarifications take precedence over conflicting artistic defaults. Do not add unsolicited changes.';
export function makePayload({imageModel,size,prompt,mime,base64,fileId,background,textOnly=false,animationSeconds}){
 const gif=animationSeconds===undefined?null:gifTiming(animationSeconds);
 const image=textOnly?null:fileId?{type:'input_image',file_id:fileId,detail:'high'}:{type:'input_image',image_url:'data:'+mime+';base64,'+base64,detail:'high'};
 return {model:BASE_RESPONSE_MODEL,instructions:textOnly?'Use the image_generation tool to create the requested original image. Follow the supplied creative brief and preserve exact requested lettering.':PROMPT_RELAY_INSTRUCTIONS,background:true,store:true,input:[{role:'user',content:[{type:'input_text',text:prompt},...(image?[image]:[])]}],tools:[{type:'image_generation',model:gif?'gpt-image-2.6-flare':imageModel,action:textOnly?'generate':'edit',size:gif?'auto':size,quality:'high',...(gif?{output_format:'gif',...gif}:{output_format:'png',...(background==='transparent'?{background}:{})})}],tool_choice:{type:'image_generation'}};
}
// Large strings can hit the runtime's message transport limits. The SDK
// streams Uint8Array request bodies. Keep the existing JSON API and single POST.
export const STREAM_BODY_THRESHOLD=512*1024;
function utf8Size(s){
 let n=0;
 for(const c of s){const p=c.codePointAt(0);n+=p<128?1:p<2048?2:p<65536?3:4;}
 return n;
}
export function encodeJsonUtf8(s){
 if(typeof TextEncoder==='function')return new TextEncoder().encode(s);
 const out=new Uint8Array(utf8Size(s));let i=0;
 for(const c of s){
  let p=c.codePointAt(0);
  if(p>=0xd800&&p<=0xdfff)p=0xfffd;
  if(p<128)out[i++]=p;
  else if(p<2048){out[i++]=0xc0|(p>>6);out[i++]=0x80|(p&63);}
  else if(p<65536){out[i++]=0xe0|(p>>12);out[i++]=0x80|((p>>6)&63);out[i++]=0x80|(p&63);}
  else{out[i++]=0xf0|(p>>18);out[i++]=0x80|((p>>12)&63);out[i++]=0x80|((p>>6)&63);out[i++]=0x80|(p&63);}
 }
 return out;
}
export function prepareBackground(payload){
 const json=JSON.stringify(payload),bodyBytes=utf8Size(json);
 if(bodyBytes<STREAM_BODY_THRESHOLD)return {body:json,bodyBytes,transport:'json_string'};
 const body=encodeJsonUtf8(json);
 if(body.length!==bodyBytes)throw Error('BODY_ENCODING');
 return {body,bodyBytes,transport:'json_bytes'};
}
export function submitBackground(fetch,key,payload,{prepared,clientRequestId}={}){
 const request=prepared||prepareBackground(payload);
 const headers={Authorization:'Bearer '+key,'Content-Type':'application/json'};
 if(typeof clientRequestId==='string'&&/^nm-[A-Za-z0-9_-]{1,100}$/.test(clientRequestId))headers['X-Client-Request-Id']=clientRequestId;
 return fetch('https://api.openai.com/v1/responses',{method:'POST',headers,body:request.body});
}

// Legacy direct edit helpers retained for transport regression tests only.
// Production uses the background Responses API; never retry uncertain POSTs.
export function makeDirectEditPayload({imageModel,size,prompt,mime,base64,fileId}){
 const image=fileId?{file_id:fileId}:{image_url:'data:'+mime+';base64,'+base64};
 return {model:imageModel,images:[image],prompt,size,quality:'high',output_format:'png',n:1};
}
export function submitDirectEdit(fetch,key,{prepared,clientRequestId}){
 const headers={Authorization:'Bearer '+key,'Content-Type':'application/json'};
 if(typeof clientRequestId==='string'&&/^nm-[A-Za-z0-9_-]{1,100}$/.test(clientRequestId))headers['X-Client-Request-Id']=clientRequestId;
 return fetch('https://api.openai.com/v1/images/edits',{method:'POST',headers,body:prepared.body});
}
// Adapt only the completed Image API result to our existing delivery and
// budget accounting. Image tokens are not counted as Responses-model tokens.
export function normalizeDirectEditResult(data){
 const result=data?.data?.[0]?.b64_json;
 return {status:'completed',output:typeof result==='string'&&result.trim()?[{type:'image_generation_call',result}]:[],...(data?.usage?{tool_usage:{image_gen:data.usage}}:{})};
}

export function gifTiming(seconds){
 if(![5,10,15,30].includes(seconds))throw Error('ANIMATION_DURATION');
 const frame_count=seconds>=15?15:10;return {frame_count,frame_duration_ms:seconds*1000/frame_count};
}
