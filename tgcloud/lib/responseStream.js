// The background response survives closing the SSE stream. Capture its ID
// before leaving the stream, and retrieve that same response in a later task.
// The ID and status are ASCII; do not retain or log event contents.
export const validResponseId=id=>typeof id==='string'&&/^resp_[A-Za-z0-9_-]{1,200}$/.test(id);
function eventId(block){
 const data=block.split(/\r?\n/).filter(l=>l.startsWith('data:')).map(l=>l.slice(5).replace(/^ /,'')).join('\n');
 if(!data||data==='[DONE]')return null;
 let event;try{event=JSON.parse(data);}catch{return null;}
 const id=event?.response?.id;
 if(validResponseId(id)&&['response.created','response.queued','response.in_progress','response.completed','response.failed','response.incomplete'].includes(event.type))return id;
 if(event?.type==='error')throw Error('STREAM_API_ERROR');
 return null;
}
export async function captureResponseId(res,onId){
 const type=String(res.headers?.get('content-type')||'').toLowerCase();
 if(type.includes('application/json')){
  const data=await res.json();
  if(!validResponseId(data?.id))throw Error('MISSING_RESPONSE_ID');
  await onId(data.id);return data.id;
 }
 if(!res.body)throw Error('STREAM_EMPTY');
 let buffer='';
 for await(const bytes of res.body){
  if(!(bytes instanceof Uint8Array))throw Error('STREAM_INVALID_CHUNK');
  // Parse ASCII-compatible JSON framing without relying on TextDecoder in
  // the sandbox. Non-ASCII UTF-8 bytes only occur inside JSON strings; all
  // fields used here (event type and response ID) are strictly ASCII.
  for(let i=0;i<bytes.length;i+=8192)buffer+=String.fromCharCode(...bytes.subarray(i,i+8192));
  let m;while((m=/\r?\n\r?\n/.exec(buffer))){
   const block=buffer.slice(0,m.index);buffer=buffer.slice(m.index+m[0].length);
   const id=eventId(block);if(id){await onId(id);return id;}
  }
  if(buffer.length>2*1024*1024)throw Error('STREAM_EVENT_TOO_LARGE');
 }
 const id=eventId(buffer);if(id){await onId(id);return id;}
 throw Error('MISSING_RESPONSE_ID');
}
