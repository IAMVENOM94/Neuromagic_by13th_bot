export function pollRecoveryAllowed(rec){
 return !!rec&&!rec.terminal&&/^resp_[A-Za-z0-9_-]{1,200}$/.test(rec.responseId||'')&&Number.isFinite(rec.started)&&typeof rec.style==='string';
}
export function shouldRetryRead(stage,started,now){
 return ['POLL_FETCH','POLL_PARSE'].includes(stage)&&Number.isFinite(started)&&now-started<540000;
}
export function recoverStalePoll(j,rec,now){
 return pollRecoveryAllowed(rec)&&['OpenAI: в очереди','OpenAI: генерация выполняется','Повторная проверка OpenAI'].includes(j?.stage)&&Number.isFinite(j.updated)&&now-j.updated>=90000&&now-rec.started<540000;
}
