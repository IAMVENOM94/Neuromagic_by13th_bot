import {uiButton,homeRow} from './uiModel.js';
import {starsPackages,starsLabel} from './paymentModel.js';
import {RUB_PACKAGES,packageLabel} from './catalogModel.js';
import {ADMIN_TEST_PACKAGE} from './rubTelegramModel.js';
// URL is private operator configuration, never supplied by a user callback.
// A fallback menu is shown until the HTTPS Mini App is deployed.
export function miniAppUrl(value){
 if(typeof value!=='string'||value.length>512||!/^https:\/\/[A-Za-z0-9.-]+\/miniapp\/?$/.test(value))return null;
 const host=value.split('/')[2];
 if(!host.includes('.')||host.startsWith('.')||host.endsWith('.')||host.includes('..')||/^\d/.test(host)&&/^\d+(?:\.\d+){3}$/.test(host)||/\.(?:local|localhost|test|invalid)$/.test(host))return null;
 return value.replace(/\/$/,'');
}
export function paymentRows(config={}){
 const sbp=uiButton(config.rubEnabled?'💳 Оплатить через ЮKassa':'💳 ЮKassa · пока недоступна','shop_rub');
 return [[uiButton('⭐ Оплатить звёздами','shop_stars')],[sbp],[uiButton('📜 История покупок','purchases'),uiButton('🛟 Помощь','support')],homeRow()];
}
export function starsRows(testEnabled=false){return [...(testEnabled===true?[[uiButton('🧪 Тест · 1 генерация за 1 ⭐','stars_buy:stars_test')]]:[]),...starsPackages.map(p=>[uiButton(p.id.toUpperCase()+' · '+starsLabel(p),'package:'+p.id)]),[uiButton('‹ Способы оплаты','shop')],homeRow()];}
export const PREMIUM_BOT_URL='https://t.me/PremiumBot';
// Official Telegram top-up deep link: the required balance is the package price.
export function starsTopupButton(amount,fallback=false){
 if(!Number.isSafeInteger(amount)||amount<1||amount>1000000000000)throw Error('INVALID_STARS_AMOUNT');
 return {text:'⭐ Купить звёзды в Telegram',url:fallback?PREMIUM_BOT_URL:'tg://stars_topup?balance='+amount};
}
export function packageRows(p,enabled,fallback=false){
 const rows=enabled?[[starsTopupButton(p.stars,fallback)],[uiButton('⭐ Оплатить '+p.stars+' Stars','stars_buy:'+p.id)]]:[];
 return [...rows,[uiButton('‹ Все тарифы','shop_stars'),uiButton('🛟 Помощь','support')],homeRow()];
}
export function previewRows(){return [...starsPackages.map(p=>[uiButton('🧪 Предпросмотр '+p.id.toUpperCase(),'invoice_preview:'+p.id)]),[uiButton('‹ Платежи','payments')],homeRow()];}

export function rubRows(enabled,admin=false){return [...(enabled?RUB_PACKAGES.map(p=>[uiButton(p.id.toUpperCase()+' · '+packageLabel(p),'rub_buy:'+p.id)]):[]),...(enabled&&admin===true?[[uiButton('🧪 Тестовая покупка · '+ADMIN_TEST_PACKAGE.draftRub+' ₽','rub_buy:admin_test')]]:[]),[uiButton('‹ Способы оплаты','shop')],homeRow()];}
