export function pollRecoveryAllowed(rec){
 return !!rec&&!rec.terminal&&/^resp_[A-Za-z0-9_-]{1,200}$/.test(rec.responseId||'')&&Number.isFinite(rec.started)&&typeof rec.style==='string';
}
export function shouldRetryRead(stage,started,now,code=''){
 return ['POLL_FETCH','POLL_PARSE'].includes(stage)&&Number.isFinite(started)&&now-started<540000&&!/HTTP_4\d\d(?!\d)/.test(code.replace(/HTTP_429/g,''));
}
export function recoverStalePoll(j,rec,now){
 if(!pollRecoveryAllowed(rec)||!Number.isFinite(j?.updated)||now-j.updated<90000)return false;
 if(j.stage==='AI: проверка качества')return now-rec.started<720000;
 return ['OpenAI: в очереди','OpenAI: генерация выполняется','Повторная проверка OpenAI'].includes(j.stage)&&now-rec.started<540000;
}

// Batch delivery recovery shares this module to stay within the Serverless module quota.
export function batchDeliveryReceipt(r){
 if(typeof r?.fileId!=='string'||!r.fileId||r.fileId.length>1024||!Number.isSafeInteger(r.messageId)||r.messageId<1)return null;
 return {fileId:r.fileId,messageId:r.messageId,previewFileId:typeof r.previewFileId==='string'&&r.previewFileId.length<=1024?r.previewFileId:''};
}
export function deliveryRecoveryAllowed(job,done,rec,receipt,locked,now){
 if(locked)return false;
 if(done?.stage==='Готово'&&done.code!=='PNG_HISTORY_UNCONFIRMED')return false;
 if(batchDeliveryReceipt(receipt))return true;
 if(rec?.terminal||!/^resp_[A-Za-z0-9_-]{1,200}$/.test(rec?.responseId||'')||typeof rec.style!=='string')return false;
 return !!done||(['Отправка PNG в Telegram','Отправка оригинального PNG в Telegram'].includes(job?.stage)&&Number.isFinite(job.updated)&&now-job.updated>=180000);
}
