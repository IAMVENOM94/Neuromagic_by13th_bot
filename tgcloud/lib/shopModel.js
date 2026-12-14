import {uiButton,homeRow} from './uiModel.js';
import {starsPackages,starsLabel} from './paymentModel.js';
// URL is private operator configuration, never supplied by a user callback.
// A fallback menu is shown until the HTTPS Mini App is deployed.
export function miniAppUrl(value){
 if(typeof value!=='string'||value.length>512||!/^https:\/\/[A-Za-z0-9.-]+\/miniapp\/?$/.test(value))return null;
 const host=value.split('/')[2];
 if(!host.includes('.')||host.startsWith('.')||host.endsWith('.')||host.includes('..')||/^\d/.test(host)&&/^\d+(?:\.\d+){3}$/.test(host)||/\.(?:local|localhost|test|invalid)$/.test(host))return null;
 return value.replace(/\/$/,'');
}
export function paymentRows(config={}){
 const url=miniAppUrl(config?.paymentsMiniAppUrl);
 const sbp=url?{text:'💳 Оплатить через ЮKassa',web_app:{url}}:uiButton('💳 Оплатить через ЮKassa','shop_rub');
 return [[sbp],[uiButton('⭐ Оплатить звёздами','shop_stars')],[uiButton('📜 История покупок','purchases'),uiButton('🛟 Помощь','support')],homeRow()];
}
export function starsRows(){return [...starsPackages.map(p=>[uiButton(p.id.toUpperCase()+' · '+starsLabel(p),'package:'+p.id)]),[uiButton('‹ Способы оплаты','shop')],homeRow()];}
export function previewRows(){return [...starsPackages.map(p=>[uiButton('🧪 Предпросмотр '+p.id.toUpperCase(),'invoice_preview:'+p.id)]),[uiButton('‹ Платежи','payments')],homeRow()];}
