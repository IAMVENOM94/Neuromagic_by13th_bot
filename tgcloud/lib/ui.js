import {api} from 'sdk';
import {renderScreenWith} from './uiModel.js';
export const screen=(id,text,rows,mid)=>renderScreenWith(api,id,text,rows,mid);
