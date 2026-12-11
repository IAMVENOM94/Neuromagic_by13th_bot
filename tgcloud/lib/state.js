import { api, kv, cache } from 'sdk';
import { detailsLabel } from './styles.js';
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
 await say(id,'🎨 Стиль: '+styleName+'\n✨ Образ: '+detailsLabel(s)+'\n\n9:16 • высокое качество • PNG\nЛицо и пропорции сохраняем максимально близко к исходнику.\n\nПодтверждение запускает новый платный запрос OpenAI.',{reply_markup:{inline_keyboard:[[{text:'✨ Создать портрет',callback_data:'g:'+s.messageId}],[{text:'✏️ Уточнить детали',callback_data:'e:'+s.messageId},{text:'🎨 Другой стиль',callback_data:'v:'+s.messageId}],[{text:'❌ Отмена',callback_data:'x:'+s.messageId}]]}});
}
