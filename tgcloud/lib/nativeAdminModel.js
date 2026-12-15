import {adminIds} from './accountModel.js';
export const ADMIN_WEB_URL='https://app9066784995.tgcloud.ai/';
export const ADMIN_PAGE_SIZE=20;
export function authorizedAdmin(cfg,ctx){
 const u=ctx?.initData?.user;
 return Number.isSafeInteger(u?.id)&&u.id>0&&u.is_bot!==true&&adminIds(cfg).includes(u.id);
}
export function adminPage(requested,total){
 if(!Number.isSafeInteger(total)||total<0)throw Error('INVALID_COUNT');
 const pages=Math.max(1,Math.ceil(total/ADMIN_PAGE_SIZE));
 const page=Math.min(pages-1,Number.isSafeInteger(requested)&&requested>=0?requested:0);
 return {page,pages,offset:page*ADMIN_PAGE_SIZE};
}
