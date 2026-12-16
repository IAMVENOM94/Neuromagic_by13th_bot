import {studioSessionId,STUDIO_CHUNK_DELETE} from '../lib/nativeAdminModel.js';
import {batchOverview,fail,refreshBatchProgress} from '../lib/generation.js';
import {releaseGeneration} from '../lib/accounts.js';
import {activeJob,resetRows,batchParent,isBatchParent} from '../lib/resetModel.js';
import { cache, api, kv, tasks, db } from 'sdk';
import {recoverStalePoll} from '../lib/pollRecovery.js';
export default async function({id,mid,batchFinal,studioCleanup,session}) {
 if(studioCleanup===true){if(Number.isSafeInteger(id)&&id>0&&studioSessionId(session))await db.run(STUDIO_CHUNK_DELETE,{':uid':id,':session':session});return;}
 if(!await activeJob({cache,kv},id,mid))return;
 if(batchFinal===true&&isBatchParent(mid)){
  const overview=await batchOverview(id,mid);
  for(const row of overview?.rows||[])if(!row.done&&await activeJob({cache,kv},id,row.mid)){
   try{await releaseGeneration(id,row.mid);}catch{}
   try{await fail(id,row.mid,'BATCH_WATCH_LIMIT');}catch{}
  }
  try{await refreshBatchProgress(id,mid);}catch{}
  return;
 }
 const j=await cache.get('job:'+id+':'+mid);
 if(!j || ['Готово','Ошибка','Ошибка постановки в очередь','Ошибка запуска','Проверка приостановлена'].includes(j.stage)) return;
 if(String(await cache.get('lastjob:'+id))!==(batchParent(mid)||String(mid))) return;
 const rec=await kv.get('response:'+id+':'+mid,{consistent:true});
 if(recoverStalePoll(j,rec,Date.now())&&!await cache.get('poll:worker:'+id+':'+mid)){
  if(await cache.add('poll:watchdog:'+id+':'+mid,'1',{ttl:90})){
   try{await tasks.enqueue('pollGeneration',{id,mid});}catch{}
  }
 }
 const sec=Math.max(0,Math.floor((Date.now()-j.updated)/1000));
 const preflight=['Запуск обработки','Проверка допуска','Проверка лимита студии','Проверка настроек и бюджета','Ожидание учёта генерации','Загрузка исходной фотографии'].includes(j.stage);
 await api.sendMessage({chat_id:id,text:'⏳ Результат пока не подтверждён. Последний этап: '+j.stage+'. Обновление '+sec+' сек. назад. /status — проверить. '+(preflight?'Если этап не меняется, можно нажать сброс: незапущенная попытка возвращается при подтверждённом учёте. ':'')+'Повторный платный запрос не запускался.',reply_markup:{inline_keyboard:resetRows()}});
}
