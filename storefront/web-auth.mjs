import {createHash,createPublicKey,randomBytes,verify} from 'node:crypto';
export const randomToken=()=>randomBytes(32).toString('base64url');
export function beginLogin(origin,clientId){
 const state=randomToken(),verifier=randomToken(),nonce=randomToken();
 const u=new URL('https://oauth.telegram.org/auth');
 u.search=new URLSearchParams({client_id:clientId,redirect_uri:origin+'/auth/callback',response_type:'code',scope:'openid profile',state,nonce,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'}).toString();
 return {state,verifier,nonce,url:u.href};
}
export function verifyLoginToken(token,keys,clientId,nonce,now=Date.now()){
 try{
  if(typeof token!=='string'||token.length>16000)return null;
  const parts=token.split('.');if(parts.length!==3||parts.some(p=>! /^[A-Za-z0-9_-]+$/.test(p)))return null;
  const [h,p,s]=parts,header=JSON.parse(Buffer.from(h,'base64url')),claims=JSON.parse(Buffer.from(p,'base64url'));
  if(header.alg!=='RS256'||typeof header.kid!=='string'||!Array.isArray(keys))return null;
  const matching=keys.filter(k=>k.kid===header.kid&&k.kty==='RSA'&&(!k.alg||k.alg==='RS256')&&(!k.use||k.use==='sig'));
  if(matching.length!==1||!verify('RSA-SHA256',Buffer.from(h+'.'+p),createPublicKey({key:matching[0],format:'jwk'}),Buffer.from(s,'base64url')))return null;
  const t=Math.floor(now/1000);
  if(claims.iss!=='https://oauth.telegram.org'||claims.aud!==clientId||claims.nonce!==nonce||typeof claims.sub!=='string'||!claims.sub||!Number.isSafeInteger(claims.iat)||!Number.isSafeInteger(claims.exp)||claims.exp<=t||claims.iat>t+30||t-claims.iat>600||!Number.isSafeInteger(claims.id)||claims.id<=0)return null;
  return {userId:claims.id};
 }catch{return null;}
}
export async function exchangeLogin({origin,clientId,clientSecret,code,verifier,nonce,fetchImpl=fetch}){
 if(typeof code!=='string'||code.length>2048||!code)throw Error('LOGIN_CODE');
 const r=await fetchImpl('https://oauth.telegram.org/token',{method:'POST',headers:{Authorization:'Basic '+Buffer.from(clientId+':'+clientSecret).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',code,redirect_uri:origin+'/auth/callback',client_id:clientId,code_verifier:verifier}),redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error('LOGIN_EXCHANGE');
 const {id_token}=await r.json();
 const k=await fetchImpl('https://oauth.telegram.org/.well-known/jwks.json',{redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!k.ok)throw Error('LOGIN_KEYS');
 const user=verifyLoginToken(id_token,(await k.json()).keys,clientId,nonce);
 if(!user)throw Error('LOGIN_INVALID');
 return user;
}
