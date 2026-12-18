import {api,db,kv,cache,EndpointError} from 'sdk';
import {requireStaff,auditAction} from './nativeAdminData.js';
import {adminIds} from './accountModel.js';
import {studioAccess} from './economy.js';
import {promoCode,promoSpec,REDEEM_SQL,PROMOS_SQL,campaignId,campaignText,CAMPAIGN_LIST_SQL,CAMPAIGN_ELIGIBLE_SQL,CAMPAIGN_PREVIEW_SQL,CLAIM_SEND_SQL} from './campaignModel.js';
const send=(id,text)=>api.sendMessage({chat_id:id,text});
const err=(code)=>new EndpointError('Операция не подтверждена. Обнови данные.',{code});
async function requireAdmin(ctx){
 return (await requireStaff(ctx,'marketing')).id;
}
export async function redeemPromo(id,text){
 const code=promoCode(String(text).trim().split(/\s+/)[1]);
 if(!code)return send(id,'Введи /promo КОД');
 if(!await studioAccess(id)||adminIds(await kv.get('private:config',{consistent:true})).includes(id))return send(id,'Промокоды доступны обычным участникам студии.');
 try{
  const result=await db.run(REDEEM_SQL,{':uid':id,':code':code,':now':Date.now()});
  if(result.rowsAffected===1)return send(id,'🎁 Промокод активирован! Бонус добавлен к балансу. /wallet — проверить.');
  const old=await db.get('SELECT delta FROM wallet_events WHERE id=:id AND user_id=:uid',{':id':'promo:'+code+':'+id,':uid':id});
  return send(id,old?'Этот промокод уже активирован. /wallet':'Промокод недоступен: проверь код, срок и лимит активаций.');
 }catch{return send(id,'Не удалось подтвердить активацию. Повтори тот же код — двойного начисления не будет.');}
}
export async function newsPreference(id,enabled){
 try{
  await db.run("INSERT INTO broadcast_subscribers(user_id,enabled,changed_at) VALUES(:uid,:enabled,:now) ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled,changed_at=excluded.changed_at WHERE broadcast_subscribers.enabled<>excluded.enabled",{':uid':id,':enabled':enabled?1:0,':now':Date.now()});
  return send(id,enabled?'✅ Подписка на новости и акции включена. /news_off — отписаться.':'Новости и акции отключены. Сервисные сообщения о твоих заказах и генерациях останутся.');
 }catch{return send(id,'Не удалось сохранить настройку. Повтори команду.');}
}
export async function readCampaigns(input,ctx){
 await requireAdmin(ctx);
 if(input?.action==='preview'){
  const campaign=campaignId(input.id);
  if(!campaign)throw err('CAMPAIGN_INVALID');
  const [row,n]=await Promise.all([
   db.get('SELECT body FROM broadcast_campaigns WHERE id=:campaign',{':campaign':campaign}),
   db.get(CAMPAIGN_PREVIEW_SQL,{':campaign':campaign,':now':Date.now()})
  ]);
  if(!row)throw err('CAMPAIGN_INVALID');
  return {body:row.body,eligible:n.eligible,frequencyHours:24,batchSize:Math.min(10,n.eligible)};
 }
 const [promos,campaigns,audience]=await Promise.all([db.all(PROMOS_SQL),db.all(CAMPAIGN_LIST_SQL),db.get('SELECT count(*) AS n FROM broadcast_subscribers WHERE enabled=1')]);
 return {promos,campaigns,audience:audience.n};
}
export async function managePromo(input,ctx){
 const admin=await requireAdmin(ctx);
 if(input?.action==='disable'){
  const code=promoCode(input.code);if(!code)throw err('PROMO_INVALID');
  await db.run('UPDATE promo_codes SET enabled=0 WHERE code=:code',{':code':code});
  await auditAction(admin,'promo_disable',code);return {ok:true};
 }
 if(input?.action!=='create')throw err('PROMO_INVALID');
 let p;try{p=promoSpec(input);}catch{throw err('PROMO_INVALID');}
 const r=await db.run('INSERT INTO promo_codes(code,credits,max_uses,expires_at,enabled,created_at,admin_id) VALUES(:code,:credits,:limit,:expires,1,:now,:admin) ON CONFLICT(code) DO NOTHING',{':code':p.code,':credits':p.credits,':limit':p.limit,':expires':p.expires,':now':Date.now(),':admin':admin});
 if(r.rowsAffected!==1)throw err('PROMO_EXISTS');
 await auditAction(admin,'promo_create',p.code);return {ok:true,code:p.code};
}
export async function createCampaign(input,ctx){
 const admin=await requireAdmin(ctx),id=campaignId(input?.id),body=campaignText(input?.body);
 if(!id||!body)throw err('CAMPAIGN_INVALID');
 await db.run('INSERT INTO broadcast_campaigns(id,body,created_at,admin_id) VALUES(:id,:body,:now,:admin) ON CONFLICT(id) DO NOTHING',{':id':id,':body':body,':now':Date.now(),':admin':admin});
 const row=await db.get('SELECT body FROM broadcast_campaigns WHERE id=:id',{':id':id});
 if(row?.body!==body)throw err('CAMPAIGN_CONFLICT');
 await auditAction(admin,'campaign_create',id);return {ok:true,id};
}
export async function sendCampaignBatch(input,ctx){
 const admin=await requireAdmin(ctx),campaign=campaignId(input?.id),batch=campaignId(input?.batch);
 if(!campaign||!batch||input?.confirmed!==true)throw err('CAMPAIGN_INVALID');
 const key='campaign:lock:'+campaign,token=admin+':'+batch;
 if(!await cache.add(key,token,{ttl:120}))throw err('CAMPAIGN_BUSY');
 try{
  const row=await db.get('SELECT body FROM broadcast_campaigns WHERE id=:id',{':id':campaign});
  if(!campaignText(row?.body))throw err('CAMPAIGN_INVALID');
  // One explicit batch ID can never send a second batch, even on timeout.
  const gate=await db.run('INSERT INTO broadcast_batches(id,campaign_id,created_at) VALUES(:id,:campaign,:now) ON CONFLICT(id) DO NOTHING',{':id':batch,':campaign':campaign,':now':Date.now()});
  if(gate.rowsAffected!==1)return {duplicate:true,sent:0,uncertain:0};
  const users=await db.all(CAMPAIGN_ELIGIBLE_SQL,{':campaign':campaign,':now':Date.now()});
  let sent=0,uncertain=0;
  for(const u of users){
   const id=campaign+':'+u.user_id;
   const claim=await db.run(CLAIM_SEND_SQL,{':id':id,':campaign':campaign,':uid':u.user_id,':now':Date.now()});
   if(claim.rowsAffected!==1)continue;
   try{
    const r=await api.sendMessage({chat_id:u.user_id,text:row.body+'\n\n/news_off — отписаться от новостей.',disable_web_page_preview:true});
    if(r===false||r?.ok===false)throw Error('SEND_FAILED');
    await db.run("UPDATE broadcast_deliveries SET status='sent' WHERE id=:id",{':id':id});sent++;
   }catch{uncertain++;}
  }
  await auditAction(admin,'campaign_send',campaign);return {sent,uncertain,duplicate:false};
 }finally{try{if(String(await cache.get(key))===token)await cache.delete(key);}catch{}}
}
