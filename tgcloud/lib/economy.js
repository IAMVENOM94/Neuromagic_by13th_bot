import {api,kv,cache,db,fetch} from 'sdk';
import {styles,STYLE_REGISTRY_KEY,normalizeStyleRegistry,styleDefinitions,patchStyleRegistry} from './styles.js';
import {BASE_RESPONSE_MODEL} from './backgroundTransport.js';
import {STUDIO_SETTINGS_KEY,STYLE_SETTING_IDS,normalizeStudioSettings,effectivePackages,effectiveImageModel,patchStudioSettings,IMAGE_MODEL_ID,snapshotParams,readSettingsSnapshot,restoreSettingsSnapshot,snapshotDiff,backupVersion,SETTINGS_BACKUP_INSERT,SETTINGS_BACKUP_ONE,SETTINGS_BACKUP_LIST,SETTINGS_BACKUP_COUNT} from './economyModel.js';
import {withEconomyLock} from './budgetContention.js';
import {changePause,pauseView} from './adminOpsModel.js';
import {launchSettings,hasStudioAccess,initialPublicLaunch} from './launchModel.js';
import {dayKey,adminIds} from './accountModel.js';
import {starsLabel,starsPackages} from './paymentModel.js';
import {RUB_PACKAGES,packageLabel} from './catalogModel.js';
import {paymentRows,starsRows,rubRows,miniAppUrl} from './shopModel.js';
import {rubSettings} from './rubTelegram.js';
import {screen} from './ui.js';
import {section,homeRow,uiButton as btn} from './uiModel.js';
import {policy,reserveGlobal,settleGlobal,summarize,PACKAGES,LEDGER_TTL,storageSafe,unmeteredAdmission} from './economyModel.js';
const POLICY='economy:policy:v1';
const key=day=>'economy:day:'+day;
const send=(id,text)=>api.sendMessage({chat_id:id,text});
export async function economyPolicy(){return policy(await kv.get(POLICY,{consistent:true}));}
export async function pauseStudio(){return serialized(async()=>{const p=changePause(await economyPolicy(),true);await kv.set(POLICY,p);return (await economyPolicy()).paused;});}
export async function setStudioPauseFromWeb(id,input){
 return serialized(async()=>{
  if(!adminIds(await kv.get('private:config',{consistent:true})).includes(id))throw Error('ADMIN_DENIED');
  const p=await economyPolicy();
  const next=changePause(p,input?.paused,{admin:id,source:'miniapp',expectedVersion:input?.expectedVersion,expectedPaused:input?.expectedPaused});
  if(next!==p)await kv.set(POLICY,next);
  return pauseView(await economyPolicy());
 });
}
async function serialized(fn){
 const result=await withEconomyLock(cache,fn);
 if(!result.acquired)throw Error('ECONOMY_BUSY');
 return result.value;
}
export async function reserveBudget(id,mid){
 // No daily quantity limit in production. Avoid the shared ledger entirely
 // when no monetary budget is configured. Do not bypass an explicit stop.
 const current=await economyPolicy();
 if(unmeteredAdmission(current))return {ok:true,day:'',unmetered:true};
 const result=await withEconomyLock(cache,async()=>{
  const now=Date.now(),day=dayKey(now),p=await economyPolicy();
  const r=reserveGlobal(await kv.get(key(day),{consistent:true}),p,String(id)+':'+String(mid),now);
  if(r.ok)await kv.set(key(day),storageSafe(r.ledger),{ttl:LEDGER_TTL});
  return r;
 });
 return result.acquired?result.value:{ok:false,reason:'busy'};
}
export async function settleBudget(id,mid,day,data){
 if(!day||!/^\d{4}-\d{2}-\d{2}$/.test(day))return;
 return serialized(async()=>{
 const r=settleGlobal(await kv.get(key(day),{consistent:true}),day,String(id)+':'+String(mid),data);
 if(r.ok)await kv.set(key(day),storageSafe(r.ledger),{ttl:LEDGER_TTL});
 });
}
export async function activateProductionStars(){
 const cfg=await kv.get('private:config',{consistent:true});
 if(!cfg?.openaiKey||!adminIds(cfg).length)throw Error('STARS_LAUNCH_CONFIG_MISSING');
 return serialized(async()=>{
  const p=await economyPolicy();
  if(p.publicLaunchVersion!==1){
   await kv.set(POLICY,initialPublicLaunch(p));
   const fresh=await economyPolicy();
   if(fresh.publicLaunchVersion!==1||!fresh.publicAccess||!fresh.starsEnabled||!fresh.creditMode)throw Error('STARS_LAUNCH_NOT_CONFIRMED');
   return {activated:true,starsEnabled:true,publicAccess:true,creditMode:true};
  }
  return {activated:false,starsEnabled:p.starsEnabled,publicAccess:p.publicAccess,creditMode:p.creditMode,paused:p.paused};
 });
}
export async function studioAccess(id){return hasStudioAccess(await kv.get('private:config'),await economyPolicy(),id);}
export async function starsLaunchCommand(id,text){
 const cfg=await kv.get('private:config');
 if(!adminIds(cfg).includes(id))return send(id,'Нет доступа.');
 const parts=String(text).trim().split(/\s+/),mode=parts[1]||'public';
 try{
  if(parts[0]==='/stars_tester'){
   const tester=Number(parts[1]);
   if(parts.length!==2||!Number.isSafeInteger(tester)||tester<=0||adminIds(cfg).includes(tester))return send(id,'Формат: /stars_tester ID (не администратор).');
   await serialized(async()=>{const p=await economyPolicy();if(p.pilotIds.length>=100&&!p.pilotIds.includes(tester))throw Error('TESTER_LIMIT');p.pilotIds=[...new Set([...p.pilotIds,tester])];await kv.set(POLICY,p);});
   return send(id,'✅ Тестировщик добавлен. Ему нужно открыть /start.');
  }
  if(parts[0]==='/pause_stars'){await serialized(async()=>kv.set(POLICY,launchSettings(await economyPolicy(),'pause')));return send(id,'⏸ Новые счета Stars отключены. Балансы и уже подтверждённые покупки сохранены.');}
  if(!['pilot','public'].includes(mode)||parts.length>2)return send(id,'Формат: /launch_stars pilot или /launch_stars public.');
  if(!cfg?.openaiKey)return send(id,'Запуск остановлен: нет конфигурации генерации.');
  for(const name of ['payment_orders','payment_receipts','wallet_events']){const r=await db.get('SELECT count(*) AS n FROM '+name);if(!Number.isSafeInteger(r?.n))throw Error('PAYMENT_SCHEMA_UNAVAILABLE');}
  await serialized(async()=>{const p=await economyPolicy();if(p.paused||p.cap<1)throw Error('STUDIO_PAUSED');await kv.set(POLICY,launchSettings(p,mode));});
  return send(id,mode==='public'?'✅ Stars открыты для всех пользователей.':'✅ Stars включены для тестировщиков. Добавить тестовый аккаунт: /stars_tester ID. После проверки оплаты — /launch_stars public.');
 }catch{return send(id,'Запуск не подтверждён. Проверь /economy, состояние базы и лимит студии. Платёжный режим не следует считать активным до подтверждения.');}
}
export async function showEconomy(id){
 if(!adminIds(await kv.get('private:config')).includes(id))return send(id,'Нет доступа.');
 const p=await economyPolicy();return send(id,(p.paused?'⏸ Новые генерации приостановлены.':'🟢 Генерация разрешена.')+'\nStars: '+(p.starsEnabled?(p.publicAccess?'публичные продажи':'пилот'):'выключены')+'\nТест 1 ⭐: '+(p.starsTestEnabled?'включён':'выключен')+'\nКредиты: '+(p.creditMode?'включены':'бесплатный тест')+'\nСуточный лимит: '+(p.cap===0?'аварийный стоп':p.creditMode?'отключён':p.cap+' в бесплатном тесте')+'.\nБюджет API: '+(p.budgetCents>0?p.budgetCents+' центов в сутки':'не задан')+'.\n\n/launch_stars pilot — платный тест\n/launch_stars public — открыть всем\n/pause_stars — закрыть новые счета\n/economy_starstest off — закрыть тест 1 ⭐\n/economy_starstest on — открыть тест');
}
export async function economyCommand(id,text){
 if(!adminIds(await kv.get('private:config')).includes(id))return send(id,'Нет доступа.');
 const parts=String(text).trim().split(/\s+/),cmd=parts[0];
 if(cmd==='/economy')return showEconomy(id,parts[1]);
 try{
 await serialized(async()=>{
 let p=await economyPolicy();const n=Number(parts[1]),m=Number(parts[2]);
 if(cmd==='/economy_pause'&&parts.length===1)p=changePause(p,true,{admin:id,source:'bot'});
 else if(cmd==='/economy_resume'&&parts.length===1)p=changePause(p,false,{admin:id,source:'bot'});
 else if(cmd==='/economy_cap'&&parts.length===2&&Number.isSafeInteger(n)&&n>=0&&n<=100)p.cap=n;
 else if(cmd==='/economy_budget'&&parts.length===3&&Number.isSafeInteger(n)&&Number.isSafeInteger(m)&&n>=0&&n<=1000000&&m>=0&&m<=100000&&(n===0&&m===0||n>0&&m>0&&m<=n)){p.budgetCents=n;p.reserveCents=m;}
 else if(cmd==='/economy_starstest'&&parts.length===2&&['on','off'].includes(parts[1]))p.starsTestEnabled=parts[1]==='on';
 else if(cmd==='/economy_credits'&&parts.length===2&&['on','off'].includes(parts[1])&&(!p.paidLaunch||parts[1]==='on'))p.creditMode=parts[1]==='on';
 else throw Error('INVALID');
 await kv.set(POLICY,p);
 });
 return showEconomy(id);
 }catch{return send(id,'Не удалось изменить настройку. Проверь формат или повтори позже. /economy — справка.');}
}
export async function showShop(id,mid){
 const config={rubEnabled:!!(await rubSettings())?.enabled};
 return screen(id,section('✦  ПОПОЛНЕНИЕ БАЛАНСА','Выбери удобный способ оплаты.\n\nВсе купленные генерации поступают на единый баланс.\n\n'+((await economyPolicy()).starsEnabled?'Оплата Telegram Stars доступна.':'Продажи пока приостановлены.')+'\n'+(config.rubEnabled?'ЮKassa: оплата в рублях.':'ЮKassa пока не настроена.')),paymentRows(config),mid);
}
export async function showStarsShop(id,mid){
 const [policy,s]=await Promise.all([economyPolicy(),studioSettings()]),trial=policy.starsEnabled&&policy.creditMode&&!policy.paused&&policy.starsTestEnabled&&await studioAccess(id);
 const packages=effectivePackages(s,'stars');
 return screen(id,section('⭐  TELEGRAM STARS',(trial?'🧪 Тест оплаты — 1 генерация за 1 ⭐ (один раз на аккаунт).\n\n':'')+ (packages.length?packages.map(p=>p.id.toUpperCase()+' · '+starsLabel(p)).join('\n'):'Нет доступных обычных пакетов.')+'\n\n'+(policy.starsEnabled?'Выбери пакет. Если звёзд недостаточно, пополни баланс в Telegram: Настройки → Мои звёзды. Условия покупки: /terms.':'Продажи пока выключены.')),starsRows(trial,packages),mid);
}
export async function showRubShop(id,mid){
 const [c,p,s]=await Promise.all([rubSettings(),economyPolicy(),studioSettings()]),packages=effectivePackages(s,'rub');
 const enabled=!!c?.enabled&&p.creditMode&&!p.paused&&await studioAccess(id);
 return screen(id,section('💳  ЮKASSA',(packages.length?packages.map(p=>p.id.toUpperCase()+' · '+packageLabel(p)).join('\n'):'Нет доступных пакетов.')+'\n\n'+(enabled?'Выбери пакет — бот выставит счёт в рублях. Доступные способы оплаты покажет ЮKassa. Условия: /terms.':'Оплата ЮKassa пока недоступна.')),rubRows(enabled,packages,s.tariffVersion),mid);
}

export async function studioSettings(){return normalizeStudioSettings(await kv.get(STUDIO_SETTINGS_KEY,{consistent:true}));}
export async function readStyleRegistry(){return normalizeStyleRegistry(await kv.get(STYLE_REGISTRY_KEY,{consistent:true}));}
export async function publishedStyles(){return styleDefinitions(await readStyleRegistry());}
export async function saveStyleRegistry(admin,input){
 return serialized(async()=>{
  if(!adminIds(await kv.get('private:config',{consistent:true})).includes(admin))throw Error('ADMIN_DENIED');
  const before=await readStyleRegistry(),next=patchStyleRegistry(before,input);
  await kv.set(STYLE_REGISTRY_KEY+':previous',before);
  await kv.set(STYLE_REGISTRY_KEY,next);
  return readStyleRegistry();
 });
}
export async function studioSettingsView(){
 const [s,cfg,definitions]=await Promise.all([studioSettings(),kv.get('private:config',{consistent:true}),publishedStyles()]);
 return {version:s.version,tariffVersion:s.tariffVersion,updatedAt:s.updatedAt,updatedBy:s.updatedBy,model:s.model,effectiveModel:effectiveImageModel(s,cfg?.model),configuredModel:cfg?.model||'gpt-image-2.6-sunburst',baseModel:BASE_RESPONSE_MODEL,tariffs:s.tariffs.map(t=>({...t,credits:PACKAGES.find(p=>p.id===t.id).credits})),styles:STYLE_SETTING_IDS.map(id=>({id,name:definitions[id].name,base:definitions[id].prompt,extra:s.styleExtras[id]||''}))};
}
export async function saveStudioSettings(admin,input){
 const cfg=await kv.get('private:config',{consistent:true});
 if(!adminIds(cfg).includes(admin))throw Error('ADMIN_DENIED');
 const before=await studioSettings();
 const next=patchStudioSettings(before,input,admin);
 // A read-only catalog lookup does not prove image tool compatibility, but
 // rejects inaccessible model IDs without any paid generation.
 await validateSettingsModel(cfg,before,next);
 // No external network request inside the short accounting mutex.
 await serialized(async()=>{
  if(!adminIds(await kv.get('private:config',{consistent:true})).includes(admin))throw Error('ADMIN_DENIED');
  const current=await studioSettings();
  const updated=patchStudioSettings(current,input,admin);
  await ensureSettingsBackup(current,admin,'automatic');
  await kv.set(STUDIO_SETTINGS_KEY,updated);
 });
 return studioSettingsView();
}
async function validateSettingsModel(cfg,before,next){
 if(next.model&&next.model!==before.model&&next.model!==(cfg?.model||'gpt-image-2.6-sunburst')){
  if(!cfg?.openaiKey||!IMAGE_MODEL_ID.test(next.model))throw Error('MODEL_UNAVAILABLE');
  try{
   const r=await fetch('https://api.openai.com/v1/models/'+encodeURIComponent(next.model),{method:'GET',headers:{Authorization:'Bearer '+cfg.openaiKey}});
   if(!r.ok||(await r.json())?.id!==next.model)throw Error('MODEL_UNAVAILABLE');
  }catch{throw Error('MODEL_UNAVAILABLE');}
 }
}


async function ensureSettingsBackup(s,admin,kind){
 const params=snapshotParams(s,admin,kind);
 // Fail closed on storage failure or a conflicting version. The old
 // configuration is archived before the KV mutation, never after it.
 await db.run(SETTINGS_BACKUP_INSERT,params);
 const row=await db.get(SETTINGS_BACKUP_ONE,{':version':s.version});
 const saved=readSettingsSnapshot(row);
 if(JSON.stringify(saved)!==params[':payload'])throw Error('BACKUP_CONFLICT');
 return {version:row.version,createdAt:row.created_at,kind:row.kind};
}
async function ownerConfig(admin){
 const cfg=await kv.get('private:config',{consistent:true});
 if(!adminIds(cfg).includes(admin))throw Error('ADMIN_DENIED');return cfg;
}
export async function makeSettingsBackup(admin,input){
 if(input?.confirmed!==true||!backupVersion(input.expectedVersion))throw Error('BACKUP_INVALID');
 return serialized(async()=>{
  await ownerConfig(admin);
  const s=await studioSettings();
  if(s.version!==input.expectedVersion)throw Error('SETTINGS_STALE');
  return ensureSettingsBackup(s,admin,'manual');
 });
}
export async function listSettingsBackups(admin,input){
 await ownerConfig(admin);
 const page=input?.page??0;
 if(!Number.isSafeInteger(page)||page<0||page>100000)throw Error('BACKUP_INVALID');
 const [current,count]=await Promise.all([studioSettings(),db.get(SETTINGS_BACKUP_COUNT)]);
 const pages=Math.max(1,Math.ceil(count.n/20)),actual=Math.min(page,pages-1);
 return {currentVersion:current.version,page:actual,pages,count:count.n,rows:await db.all(SETTINGS_BACKUP_LIST,{':offset':actual*20})};
}
export async function getSettingsBackup(admin,version){
 await ownerConfig(admin);
 if(!backupVersion(version))throw Error('BACKUP_INVALID');
 const row=await db.get(SETTINGS_BACKUP_ONE,{':version':version});
 if(!row)throw Error('BACKUP_NOT_FOUND');
 const s=readSettingsSnapshot(row),current=await studioSettings();
 return {version:s.version,createdAt:row.created_at,actor:row.actor_id,kind:row.kind,settings:s,current,diff:snapshotDiff(current,s)};
}
export async function applySettingsBackup(admin,input){
 const cfg=await ownerConfig(admin),view=await getSettingsBackup(admin,input?.backupVersion);
 const next=restoreSettingsSnapshot(view.current,view.settings,input,admin);
 await validateSettingsModel(cfg,view.current,next);
 await serialized(async()=>{
  await ownerConfig(admin);
  const current=await studioSettings();
  const updated=restoreSettingsSnapshot(current,view.settings,input,admin);
  await ensureSettingsBackup(current,admin,'automatic');
  await kv.set(STUDIO_SETTINGS_KEY,updated);
 });
 return studioSettingsView();
}
