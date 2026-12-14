// Telegram Ed25519 validation, without sharing the bot token with the web host.
import {createPublicKey,verify} from 'node:crypto';
const PROD_KEY='e7bf03a2fa4602af4580703d88dda5bb59f32ed8b02a56c187fe7d34caed242d';
function publicKey(hex){return createPublicKey({key:Buffer.from('302a300506032b6570032100'+hex,'hex'),format:'der',type:'spki'});}
export function verifyTelegramInitData(raw,botId,{now=Date.now(),key=publicKey(PROD_KEY)}={}){
 if(typeof raw!=='string'||raw.length>8192||typeof botId!=='string'||!/^\d{1,20}$/.test(botId))return null;
 try{
  const params=new URLSearchParams(raw),fields=new Map();
  for(const [k,v] of params){if(fields.has(k)||!/^\w+$/.test(k))return null;fields.set(k,v);}
  const sig=fields.get('signature'),hash=fields.get('hash'),date=fields.get('auth_date');
  if(!sig||! /^[A-Za-z0-9_-]{86}={0,2}$/.test(sig)||!hash||!/^[a-f0-9]{64}$/.test(hash)||!date||!/^\d{1,12}$/.test(date))return null;
  const age=Math.floor(now/1000)-Number(date);
  if(age< -30||age>600)return null;
  const data=botId+':WebAppData\n'+[...fields].filter(([k])=>k!=='signature'&&k!=='hash').sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>k+'='+v).join('\n');
  if(!verify(null,Buffer.from(data),key,Buffer.from(sig,'base64url')))return null;
  const user=JSON.parse(fields.get('user'));
  if(!Number.isSafeInteger(user?.id)||user.id<=0||user.is_bot===true)return null;
  return {userId:user.id};
 }catch{return null;}
}
