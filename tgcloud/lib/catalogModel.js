import {PACKAGES} from './economyModel.js';
export const PUBLIC_CATALOG=true;
export function publicPackage(id){return PACKAGES.find(p=>p.id===id)||null;}
export function packageLabel(p){return p.credits+' генераций · '+p.draftStars+' ⭐';}
export function publicAction(data){
 if(['shop','styles','about','support','public_menu'].includes(data))return true;
 return typeof data==='string'&&data.startsWith('package:')&&!!publicPackage(data.slice(8));
}
export function publicRows(){return [[{text:'🎨 Каталог стилей',callback_data:'styles'}],[{text:'💎 Тарифы и заказ',callback_data:'shop'}],[{text:'ℹ️ Об услуге',callback_data:'about'},{text:'🛟 Поддержка',callback_data:'support'}]];}
