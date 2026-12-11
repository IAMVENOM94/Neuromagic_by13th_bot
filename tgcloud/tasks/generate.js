import { api, fetch, FormData, InputFile, kv, cache } from 'sdk';
import { buildPrompt, styles, size } from '../lib/styles.js';
import { decodeBase64 } from '../lib/base64.js';
import { say } from '../lib/state.js';
export default async function(s) {
 const lock='busy:'+s.id;
 let stage='Запуск задачи';
 const mark=async(next,code)=>{
  stage=next;
  try { await cache.set('job:'+s.id+':'+s.messageId,{stage:next,updated:Date.now(),...(code?{code}:{})},{ttl:86400}); } catch {}
 };
 try {
  await mark('Проверка настроек');
  const cfg=await kv.get('private:config');
  if (!cfg?.openaiKey || !cfg.allowedIds?.includes(s.id)) throw Error('Configuration missing');
  await mark('Загрузка исходной фотографии');
  const bytes=await api.getFileContent(s.fileId);
  if(bytes.length>10*1024*1024) throw Error('Image too large');
  const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[s.mime];
  if(!ext) throw Error('Invalid image type');
  const form=new FormData();
  form.append('image[]',new InputFile(bytes,'input.'+ext,{type:s.mime}));
  form.append('model',cfg.model || 'gpt-image-2.6-sunburst');
  form.append('prompt',buildPrompt(s.style,s.details));
  form.append('size',size); form.append('quality','high'); form.append('output_format','png');
  await mark('Запрос отправляется в OpenAI');
  const res=await fetch('https://api.openai.com/v1/images/edits',{method:'POST',headers:{Authorization:'Bearer '+cfg.openaiKey},body:form});
  if(!res.ok) throw Error('Image API HTTP '+res.status);
  await mark('OpenAI ответил: HTTP '+res.status);
  const data=await res.json();
  await mark('Декодирование изображения');
  const result=decodeBase64(data?.data?.[0]?.b64_json);
  await mark('Отправка PNG в Telegram');
  await api.sendDocument({chat_id:s.id,document:new InputFile(result,'neuromagic.png',{type:'image/png'}),caption:'✨ Готово! '+styles[s.style].name+'\n9:16 • PNG\nДля нового портрета отправь фотографию.'});
  await mark('Готово');
 } catch(e) {
  const failedStage=stage;
  const code=e?.message?.match(/^Image API HTTP (\d{3})$/)?.[1] || (Number.isInteger(e?.code)?String(e.code):'INTERNAL');
  await mark('Ошибка',failedStage+' / '+code);
  console.error('Generation failed', e?.message?.startsWith('Image API HTTP ')?e.message:'internal');
  await say(s.id,'Не удалось завершить обработку. Этап: '+failedStage+'. Код: '+code+'. /status — подробности. Не повторяй платный запрос автоматически.');
 } finally {
  if(String(await cache.get(lock))===String(s.messageId)) await cache.delete(lock);
 }
}
