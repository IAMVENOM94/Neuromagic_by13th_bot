import { api, kv, cache } from 'sdk';
export const stateKey = id => 'state:'+id;
export const state = id => kv.get(stateKey(id));
export const save = (id, value) => kv.set(stateKey(id), value, {ttl: 3600});
export const clear = id => kv.delete(stateKey(id));
export const busy = id => cache.get('busy:'+id);
export async function allowed(id) {
 const cfg = await kv.get('private:config');
 return !!cfg && Array.isArray(cfg.allowedIds) && cfg.allowedIds.includes(id);
}
export const say = (id,text,extra={}) => api.sendMessage({chat_id:id,text,...extra});
export async function confirm(id,s,styleName) {
 await say(id,'Стиль: '+styleName+'\nДетали: '+(s.details || 'на усмотрение ИИ')+'\nФормат: 9:16. Лицо сохраняем максимально близко к исходнику.',{reply_markup:{inline_keyboard:[[{text:'✨ Создать портрет',callback_data:'g:'+s.messageId}],[{text:'❌ Отмена',callback_data:'x:'+s.messageId}]]}});
}
