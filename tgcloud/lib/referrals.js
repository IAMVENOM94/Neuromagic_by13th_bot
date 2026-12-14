import {db,kv,cache,api} from 'sdk';
import {screen} from './ui.js';
import {homeRow,section} from './uiModel.js';
import {adminIds} from './accountModel.js';
import {validUserId,parseReferrer,referralLink,referralRows,REGISTER_REFERRAL_SQL,REFERRAL_STATS_SQL,REFERRAL_ADMIN_SQL,REFERRAL_BONUS_SQL,REFERRAL_BONUS_COUNT_SQL} from './referralModel.js';
export async function registerReferral(id,text=''){
 if(!validUserId(id))return false;
 try{
  const cacheKey='referral:registered:v1:'+id;
  if(await cache.get(cacheKey))return true;
  let ref=parseReferrer(text,id);
  if(ref){
   const [cfg,account,notice]=await Promise.all([
    kv.get('private:config',{consistent:true}),
    kv.get('account:v1:'+id,{consistent:true}),
    kv.get('archive:notice:v1:'+id,{consistent:true})
   ]);
   if(account||notice||cfg?.allowedIds?.includes(id))ref=0;
  }
  await db.run(REGISTER_REFERRAL_SQL,{':uid':id,':ref':ref,':now':Date.now()});
  try{await cache.set(cacheKey,'1',{ttl:86400});}catch{}
  return true;
 }catch{return false;}
}
export async function awardReferralBonus(buyer){
 if(!validUserId(buyer))return false;
 const result=await db.run(REFERRAL_BONUS_SQL,{':buyer':buyer,':inviter':0,':now':Date.now()});
 if(result.rowsAffected!==1)return false;
 try{
  const row=await db.get('SELECT user_id FROM wallet_events WHERE id=:id',{':id':'referral:bonus:'+buyer});
  if(validUserId(row?.user_id))await api.sendMessage({chat_id:row.user_id,text:'🎁 Твой приглашённый друг впервые оплатил пакет! Начислена 1 бесплатная генерация. /referral — статистика, /wallet — баланс.'});
 }catch{}
 return true;
}
export async function reconcileReferralBonuses(inviter=0){
 if(inviter!==0&&!validUserId(inviter))throw Error('INVALID_INVITER');
 return db.run(REFERRAL_BONUS_SQL,{':buyer':0,':inviter':inviter,':now':Date.now()});
}
export async function showReferrals(id,mid){
 try{
  if(!await registerReferral(id))throw Error('REFERRAL_STORAGE');
  await reconcileReferralBonuses(id);
  const r=await db.get(REFERRAL_STATS_SQL,{':uid':id});
  const b=await db.get(REFERRAL_BONUS_COUNT_SQL,{':uid':id});
  return screen(id,section('✦  ПРИГЛАСИ ДРУЗЕЙ','Поделись Нейромагией с друзьями ✨\n\nТвоя персональная ссылка:\n'+referralLink(id)+'\n\n👥 Приглашено: '+(r?.invited||0)+'\n⭐ Совершили покупку: '+(r?.buyers||0)+'\n🎁 Заработано генераций: '+(b?.earned||0)+'\n\nЗа первую подтверждённую покупку каждого нового друга — 1 бесплатная генерация. Бонус начисляется один раз на общий баланс, не сгорает и не обменивается на деньги. Бонусы можно использовать без суточного лимита. За переходы и повторные покупки бонусов нет.'),referralRows(id),mid);
 }catch{return api.sendMessage({chat_id:id,text:'Реферальный раздел временно недоступен. Попробуй /referral позже.'});}
}
export async function showReferralAdmin(id,mid){
 if(!adminIds(await kv.get('private:config')).includes(id))return api.sendMessage({chat_id:id,text:'Нет доступа.'});
 try{
  await reconcileReferralBonuses();
  const r=await db.get(REFERRAL_ADMIN_SQL);
  const b=await db.get(REFERRAL_BONUS_COUNT_SQL,{':uid':0});
  return screen(id,section('✦  РЕФЕРАЛЬНАЯ СТАТИСТИКА','Пользователей учтено с момента обновления: '+(r?.users||0)+'\n👥 Пришли по ссылкам: '+(r?.invited||0)+'\n⭐ Из них оплатили Stars: '+(r?.buyers||0)+'\n🎁 Начислено бонусных генераций: '+(b?.earned||0)+'\n\nБонус: 1 генерация за первую подтверждённую оплату каждого приглашённого. Повторные переходы и покупки не начисляют дополнительные бонусы.'),[[{text:'🔄 Обновить',callback_data:'referral_admin'}],[{text:'⚙️ Админ-панель',callback_data:'admin'}],homeRow()],mid);
 }catch{return api.sendMessage({chat_id:id,text:'Статистика временно недоступна.'});}
}
