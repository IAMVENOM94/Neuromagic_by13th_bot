import {api,kv,fetch} from 'sdk';
import {adminIds} from './accountModel.js';
import {miniAppUrl} from './shopModel.js';
const KEY='private:miniapp';
export async function paymentConfig(){
 const config=await kv.get(KEY,{consistent:true});
 return {paymentsMiniAppUrl:miniAppUrl(config?.url)};
}
// URL configuration is separate from AI credentials and never rewrites them.
export async function miniappCommand(id,raw){
 if(!adminIds(await kv.get('private:config')).includes(id))return api.sendMessage({chat_id:id,text:'Нет доступа.'});
 const send=text=>api.sendMessage({chat_id:id,text});
 const input=String(raw||'').trim();
 if(!input){const c=await paymentConfig();return send(c.paymentsMiniAppUrl?'Mini App: '+c.paymentsMiniAppUrl:'Mini App не подключён. /miniapp_url https://your-domain/miniapp');}
 if(input==='off'){await kv.set(KEY,{url:''});return send('Mini App отключён. Рублёвый каталог остаётся доступен в боте.');}
 const url=miniAppUrl(input);if(!url)return send('Нужен корректный публичный HTTPS-адрес /miniapp.');
 try{
  const res=await fetch(url.slice(0,-8)+'/api/miniapp/catalog',{method:'GET',redirect:'error'});
  if(!res.ok)throw Error('BAD_STATUS');const data=await res.json();
  if(data?.live!==false||!Array.isArray(data.catalog)||data.catalog.length!==5||!data.catalog.every(p=>Number.isSafeInteger(p.price)&&p.price>0&&Number.isSafeInteger(p.credits)&&p.credits>0))throw Error('BAD_CATALOG');
  await kv.set(KEY,{url});return send('Mini App подключён в режиме предпросмотра. Реальные платежи отключены.');
 }catch{return send('Не удалось проверить HTTPS-витрину. Адрес не изменён.');}
}
