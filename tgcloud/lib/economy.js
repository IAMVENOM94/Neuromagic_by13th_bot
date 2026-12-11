import {api,kv,cache} from 'sdk';
import {dayKey,adminIds} from './accountModel.js';
import {packageLabel,RUB_PACKAGES} from './catalogModel.js';
import {screen} from './ui.js';
import {section,homeRow,uiButton as btn} from './uiModel.js';
import {policy,reserveGlobal,settleGlobal,summarize,PACKAGES,LEDGER_TTL,storageSafe} from './economyModel.js';
const POLICY='economy:policy:v1';
const key=day=>'economy:day:'+day;
const send=(id,text)=>api.sendMessage({chat_id:id,text});
export async function economyPolicy(){return policy(await kv.get(POLICY,{consistent:true}));}
export async function pauseStudio(){return serialized(async()=>{const p=await economyPolicy();p.paused=true;await kv.set(POLICY,p);return (await economyPolicy()).paused;});}
async function serialized(fn){
 const lock='economy:mutex:v1',token=String(Date.now())+':'+String(Math.random());
 if(!await cache.add(lock,token,{ttl:30}))throw Error('ECONOMY_BUSY');
 try{return await fn();}finally{if(String(await cache.get(lock))===token)await cache.delete(lock);}
}
export async function reserveBudget(id,mid){
 return serialized(async()=>{
 const now=Date.now(),day=dayKey(now),p=await economyPolicy();
 const r=reserveGlobal(await kv.get(key(day),{consistent:true}),p,String(id)+':'+String(mid),now);
 if(r.ok)await kv.set(key(day),storageSafe(r.ledger),{ttl:LEDGER_TTL});
 return r;
 });
}
export async function settleBudget(id,mid,day,data){
 if(!day||!/^\d{4}-\d{2}-\d{2}$/.test(day))return;
 return serialized(async()=>{
 const r=settleGlobal(await kv.get(key(day),{consistent:true}),day,String(id)+':'+String(mid),data);
 if(r.ok)await kv.set(key(day),storageSafe(r.ledger),{ttl:LEDGER_TTL});
 });
}
export async function showEconomy(id,day=dayKey()){
 if(!adminIds(await kv.get('private:config')).includes(id))return send(id,'Нет доступа.');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return send(id,'Формат: /economy YYYY-MM-DD');
 const p=await economyPolicy(),s=summarize(await kv.get(key(day),{consistent:true}),day);
 return send(id,'📊 Экономика · '+day+' (МСК)\n\n'+(p.paused?'⏸ Пауза':'🟢 Генерация разрешена')+'\nЗарезервировано запросов: '+s.requests+' / '+p.cap+'\nЗавершено API: '+s.completed+'\nНе подтверждено: '+s.unresolved+'\nТокены управляющей модели: '+s.baseTokens+' ('+s.baseReported+' ответов)\nТокены изображения: '+s.imageTokens+' ('+s.imageReported+' ответов)\nРасчётный резерв: $'+(s.estimatedCents/100).toFixed(2)+'\nРасчётный бюджет: '+(p.budgetCents?'$'+(p.budgetCents/100).toFixed(2):'не настроен')+'\nРежим подарочных кредитов: '+(p.creditMode?'включены':'выключены')+'\n\n/economy_cap 25 — общий лимит\n/economy_budget 500 20 — бюджет и резерв в центах\n/economy_budget 0 0 — отключить оценочный бюджет\n/economy_pause — остановить новые запросы\n/economy_resume — разрешить\n/economy_credits on|off — режим тестовых кредитов\n/gift ID N — начислить подарочные генерации\n\nРезерв не равен счёту OpenAI. Отсутствие токенов не означает нулевую стоимость. Учёт до 30 дней. Продажи выключены.');
}
export async function economyCommand(id,text){
 if(!adminIds(await kv.get('private:config')).includes(id))return send(id,'Нет доступа.');
 const parts=String(text).trim().split(/\s+/),cmd=parts[0];
 if(cmd==='/economy')return showEconomy(id,parts[1]);
 try{
 await serialized(async()=>{
 const p=await economyPolicy(),n=Number(parts[1]),m=Number(parts[2]);
 if(cmd==='/economy_pause'&&parts.length===1)p.paused=true;
 else if(cmd==='/economy_resume'&&parts.length===1)p.paused=false;
 else if(cmd==='/economy_cap'&&parts.length===2&&Number.isSafeInteger(n)&&n>=0&&n<=100)p.cap=n;
 else if(cmd==='/economy_budget'&&parts.length===3&&Number.isSafeInteger(n)&&Number.isSafeInteger(m)&&n>=0&&n<=1000000&&m>=0&&m<=100000&&(n===0&&m===0||n>0&&m>0&&m<=n)){p.budgetCents=n;p.reserveCents=m;}
 else if(cmd==='/economy_credits'&&parts.length===2&&['on','off'].includes(parts[1]))p.creditMode=parts[1]==='on';
 else throw Error('INVALID');
 await kv.set(POLICY,p);
 });
 return showEconomy(id);
 }catch{return send(id,'Не удалось изменить настройку. Проверь формат или повтори позже. /economy — справка.');}
}
export async function showShop(id,mid){
 const names={single:'Пробный',start:'START',magic:'MAGIC',premium:'PREMIUM',vip:'VIP'};
 const rows=RUB_PACKAGES.map(p=>[btn(names[p.id]+' · '+packageLabel(p),'package:'+p.id)]);
 rows.push([btn('📋 Мои заявки','my_orders'),btn('🛟 Помощь','support')],homeRow());
 return screen(id,section('✦  ТАРИФЫ','Выбери количество будущих портретов.\n\n'+RUB_PACKAGES.map(p=>names[p.id]+'  ·  '+packageLabel(p)).join('\n')+'\n\nВсе цены предварительные, в рублях.\nОплата ещё недоступна. Можно оставить заявку без обязательств.'),rows,mid);
}
