// Transport from the known-good v0.2 release. One POST, one JSON response.
// No stream negotiation and no retry of an ambiguous submission.
export function makePayload({imageModel,size,prompt,mime,base64}){
 return {model:'gpt-5.4-mini',background:true,store:true,input:[{role:'user',content:[{type:'input_text',text:prompt},{type:'input_image',image_url:'data:'+mime+';base64,'+base64,detail:'high'}]}],tools:[{type:'image_generation',model:imageModel,action:'edit',size,quality:'high',output_format:'png'}],tool_choice:{type:'image_generation'}};
}
export function submitBackground(fetch,key,payload){
 return fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(payload)});
}
