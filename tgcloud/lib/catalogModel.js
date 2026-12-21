import {validManagedStyleId} from './styles.js';
import {PACKAGES} from './economyModel.js';
import {styleInfo,uiButton,guideAction} from './uiModel.js';
export const PUBLIC_CATALOG=true;
export const RUB_PACKAGES=Object.freeze(PACKAGES.map(p=>({id:p.id,credits:p.credits,draftRub:p.draftRub,stars:null})));
export function publicPackage(id){return RUB_PACKAGES.find(p=>p.id===id)||null;}
// Retired package is recognized only for historical payment reconciliation.
export function historicalRubPackage(id){return publicPackage(id)||(id==='single'?{id:'single',credits:1,draftRub:39,stars:null}:null);}
export function packageLabel(p){return p.credits+(p.credits===1?' генерация':' генераций')+' · '+String(p.draftRub).replace(/\B(?=(\d{3})+(?!\d))/g,' ')+' ₽';}
export function publicAction(data){
 if(guideAction(data))return true;
 if(['shop','shop_stars','shop_rub','styles','about','support','public_menu','my_orders','purchases'].includes(data))return true;
 return typeof data==='string'&&((data.startsWith('package:')&&!!publicPackage(data.slice(8)))||(data.startsWith('style_info:')&&(!!styleInfo(data.slice(11))||validManagedStyleId(data.slice(11))))||(data.startsWith('request:')&&!!publicPackage(data.slice(8)))||/^cancel_request:rq_\d{1,32}$/.test(data));
}
export function publicRows(){return [[uiButton('🎨 Коллекции образов','styles')],[uiButton('💎 Пополнить баланс','shop')],[uiButton('📜 История покупок','purchases')],[uiButton('📖 Гайд','guide'),uiButton('🛟 Помощь','support')],[uiButton('ℹ️ О студии','about')]];}

