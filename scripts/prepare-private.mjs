import { writeFileSync } from 'node:fs';
const key=process.env.OPENAI_API_KEY;
const raw=process.env.TELEGRAM_ALLOWED_IDS || '';
const ids=raw.split(',').map(s=>s.trim()).filter(Boolean).map(Number);
if(!key || !ids.length || ids.some(id=>!Number.isSafeInteger(id)||id<=0)) throw new Error('Set OPENAI_API_KEY and TELEGRAM_ALLOWED_IDS');
const cfg={allowedIds:[...new Set(ids)],openaiKey:key,model:process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2.6-sunburst'};
writeFileSync('tgcloud/tasks/setupPrivate.js',"import { kv } from 'sdk';\nexport default async function(){ await kv.set('private:config', "+JSON.stringify(cfg)+"); return {configured:true}; }\n",{mode:0o600});
