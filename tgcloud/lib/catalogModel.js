import {PACKAGES} from './economyModel.js';
export const PUBLIC_CATALOG=true;
export const RUB_PACKAGES=Object.freeze([{id:'single',credits:1,draftRub:39,stars:null},...PACKAGES.map(p=>({id:p.id,credits:p.credits,draftRub:p.draftRub,stars:null}))]);
export function publicPackage(id){return RUB_PACKAGES.find(p=>p.id===id)||null;}
export function packageLabel(p){return p.credits+(p.credits===1?' генерация':' генераций')+' · '+String(p.draftRub).replace(/\B(?=(\d{3})+(?!\d))/g,' ')+' ₽';}
export function publicAction(data){
 if(['shop','styles','about','support','public_menu','my_orders'].includes(data))return true;
 return typeof data==='string'&&((data.startsWith('package:')&&!!publicPackage(data.slice(8)))||(data.startsWith('request:')&&!!publicPackage(data.slice(8)))||/^cancel_request:rq_\d{1,32}$/.test(data));
}
export function publicRows(){return [[{text:'🎨 Каталог стилей',callback_data:'styles'}],[{text:'💎 Тарифы и заказ',callback_data:'shop'}],[{text:'📋 Мои заявки',callback_data:'my_orders'}],[{text:'ℹ️ Об услуге',callback_data:'about'},{text:'🛟 Поддержка',callback_data:'support'}]];}
