import {db,kv,cache,api} from 'sdk';
import {screen} from './ui.js';
import {homeRow,section} from './uiModel.js';
import {adminIds} from './accountModel.js';
import {validUserId,parseReferrer,referralLink,referralRows,REGISTER_REFERRAL_SQL,REFERRAL_STATS_SQL,REFERRAL_ADMIN_SQL} from './referralModel.js';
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
export async function showReferrals(id,mid){
 try{
  if(!await registerReferral(id))throw Error('REFERRAL_STORAGE');
  const r=await db.get(REFERRAL_STATS_SQL,{':uid':id});
  return screen(id,section('✦  ПРИГЛАСИ ДРУЗЕЙ','Поделись Нейромагией с друзьями ✨\n\nТвоя персональная ссылка:\n'+referralLink(id)+'\n\n👥 Приглашено: '+(r?.invited||0)+'\n⭐ Совершили покупку: '+(r?.buyers||0)+'\n\nУчитываются новые пользователи, которые впервые открыли бота по твоей ссылке. Бонусы за приглашения пока не начисляются.'),referralRows(id),mid);
 }catch{return api.sendMessage({chat_id:id,text:'Реферальный раздел временно недоступен. Попробуй /referral позже.'});}
}
export async function showReferralAdmin(id,mid){
 if(!adminIds(await kv.get('private:config')).includes(id))return api.sendMessage({chat_id:id,text:'Нет доступа.'});
 try{
  const r=await db.get(REFERRAL_ADMIN_SQL);
  return screen(id,section('✦  РЕФЕРАЛЬНАЯ СТАТИСТИКА','Пользователей учтено с момента обновления: '+(r?.users||0)+'\n👥 Пришли по ссылкам: '+(r?.invited||0)+'\n⭐ Из них оплатили Stars: '+(r?.buyers||0)+'\n\nПовторные переходы не увеличивают счётчик. Начисление бонусов отключено.'),[[{text:'🔄 Обновить',callback_data:'referral_admin'}],[{text:'⚙️ Админ-панель',callback_data:'admin'}],homeRow()],mid);
 }catch{return api.sendMessage({chat_id:id,text:'Статистика временно недоступна.'});}
}
