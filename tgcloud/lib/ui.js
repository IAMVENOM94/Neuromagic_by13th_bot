import {api} from 'sdk';
import {renderScreenWith} from './uiModel.js';
export const screen=(id,text,rows,mid)=>renderScreenWith(api,id,text,rows,mid);

import {bannerId} from './banner.js';
import {renderHomeWith} from './uiModel.js';
export const homeScreen=async(id,text,rows,mid)=>renderHomeWith(api,id,text,rows,mid,await bannerId().catch(()=>null));
