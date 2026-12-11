const chars='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function decodeBase64(s) {
 if(typeof s!=='string' || s.length%4!==0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw Error('Invalid image encoding');
 const len=s.length/4*3-(s.endsWith('==')?2:s.endsWith('=')?1:0);
 const out=new Uint8Array(len); let j=0;
 for(let i=0;i<s.length;i+=4){const n=(chars.indexOf(s[i])<<18)|(chars.indexOf(s[i+1])<<12)|(Math.max(0,chars.indexOf(s[i+2]))<<6)|Math.max(0,chars.indexOf(s[i+3])); if(j<len)out[j++]=n>>16; if(j<len)out[j++]=n>>8; if(j<len)out[j++]=n;}
 return out;
}

export function encodeBase64(bytes) {
 let out='', chunk='';
 for(let i=0;i<bytes.length;i+=3){
  const n=(bytes[i]<<16)|((bytes[i+1]||0)<<8)|(bytes[i+2]||0);
  chunk+=chars[(n>>18)&63]+chars[(n>>12)&63]+(i+1<bytes.length?chars[(n>>6)&63]:'=')+(i+2<bytes.length?chars[n&63]:'=');
  if(chunk.length>=8192){out+=chunk;chunk='';}
 }
 return out+chunk;
}
