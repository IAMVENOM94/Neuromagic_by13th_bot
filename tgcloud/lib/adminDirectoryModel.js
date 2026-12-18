import {userDirectoryQueries,normalizeUsername} from './adminUsersModel.js';
export const INDEX_UPSERT_SQL="INSERT INTO admin_identity_index(user_id,username,updated_at) VALUES(:uid,:name,:now) ON CONFLICT(user_id) DO UPDATE SET username=excluded.username,updated_at=excluded.updated_at WHERE excluded.updated_at>=admin_identity_index.updated_at AND (excluded.username<>admin_identity_index.username OR excluded.updated_at-admin_identity_index.updated_at>86400000)";
export const INDEX_BACKFILL_SQL="INSERT INTO admin_identity_index(user_id,username,updated_at) VALUES(:uid,:name,0) ON CONFLICT(user_id) DO NOTHING";
export function indexParams(uid,profile,now=Date.now()){
 if(!Number.isSafeInteger(uid)||uid<=0||typeof profile?.username!=='string')return null;
 return {':uid':uid,':name':normalizeUsername(profile.username).toLowerCase(),':now':now};
}
export function normalizeSearch(raw){
 if(raw===undefined||raw===null)return {query:'',mode:'all'};
 if(typeof raw!=='string')throw Error('SEARCH_INVALID');
 const query=raw.trim().replace(/^@/,'').toLowerCase();
 if(query==='')return {query:'',mode:'all'};
 if(!/^[a-z0-9_]{1,32}$/.test(query))throw Error('SEARCH_INVALID');
 return {query,mode:/^\d+$/.test(query)&&!raw.trim().startsWith('@')?'id':'username'};
}
export function directorySearch(configured,raw){
 const {query,mode}=normalizeSearch(raw),known=userDirectoryQueries(configured).known;
 const filter=mode==='id'?" AND CAST(k.user_id AS TEXT)=:search":mode==='username'?" AND instr(i.username,:search)>0":"";
 const from=" FROM ("+known+") AS k LEFT JOIN admin_identity_index i ON i.user_id=k.user_id WHERE k.user_id>0";
 return {query,mode,params:mode==='all'?{}:{':search':query},count:"SELECT count(*) AS n"+from+filter,page:"SELECT k.user_id,i.username AS indexed_username,(SELECT coalesce(sum(w.delta),0) FROM wallet_events w WHERE w.user_id=k.user_id) AS paid"+from+filter+" ORDER BY k.user_id LIMIT :limit OFFSET :offset",coverage:"SELECT count(i.user_id) AS indexed,count(*) AS total"+from,backfill:"SELECT k.user_id"+from+" AND i.user_id IS NULL ORDER BY k.user_id LIMIT :limit",one:"SELECT k.user_id,i.username AS indexed_username,(SELECT coalesce(sum(w.delta),0) FROM wallet_events w WHERE w.user_id=k.user_id) AS paid"+from+" AND k.user_id=:uid"};
}
export const USER_WALLET_SQL="SELECT kind,delta,source,created_at FROM wallet_events WHERE user_id=:uid ORDER BY created_at DESC,id DESC LIMIT 20";
export const USER_ERROR_SQL="SELECT mid,code,created_at FROM generation_errors WHERE user_id=:uid AND created_at>=:since ORDER BY created_at DESC LIMIT 15";
export function safePurchases(rows){return rows.map(r=>({source:r.source,delta:r.delta,created_at:r.created_at,amount:r.amount,currency:r.currency}));}
export function safeLastJob(raw){
 if(!raw||typeof raw.stage!=='string'||!Number.isSafeInteger(raw.updated))return null;
 // Only application-defined stage labels and sanitized error codes.
 const stages=['Запуск обработки','Запуск пакета','Загрузка исходной фотографии','Чтение загруженного исходника Mini App','Подготовка текстового запроса','Резервная загрузка файла Telegram','Подготовка изображения в OpenAI','Проверка допуска','Отправка запроса OpenAI','OpenAI: в очереди','OpenAI: генерация выполняется','Повторная проверка OpenAI','AI: проверка качества','Отправка PNG в Telegram','Отправка оригинального PNG в Telegram','Готово','Ошибка','Ошибка запуска','Запуск не подтверждён','Пакет завершён','Проверка приостановлена','Генерация сброшена'];
 return {stage:stages.includes(raw.stage)||/^Пакет: [0-5]\/[2-5]$/.test(raw.stage)?raw.stage:'Другой этап',updated:raw.updated,code:typeof raw.code==='string'&&/^[A-Z0-9_]{1,120}$/.test(raw.code)?raw.code:null};
}
export function studioJobState(row){
 if(!row)return 'unknown';
 const {stage,code=''}=row;
 if(stage==='Генерация сброшена'||/^OPENAI_CANCELLED$/.test(code??''))return 'cancelled';
 if(/^PNG_(?:DELIVERY|HISTORY)/.test(code??''))return 'delivery';
 if(stage==='Запуск не подтверждён'||stage==='Проверка приостановлена'||/UNKNOWN|UNCONFIRMED|MISSING_RESPONSE_ID|^SUBMIT_(?!HTTP_4)|^SAVE_RESPONSE|^POLL_/.test(code??''))return 'unknown';
 if(/DOWNLOAD|SOURCE|REFERENCE|INVALID_INPUT/.test(code??''))return 'source';
 if(/OPENAI|^SUBMIT_HTTP_4/.test(code??''))return 'provider';
 if(stage==='Готово'||stage==='Пакет завершён')return 'ready';
 if(stage==='Ошибка'||stage==='Ошибка запуска')return 'failed';
 return 'processing';
}
