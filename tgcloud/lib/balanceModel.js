import {normalizeAccount,quota} from './accountModel.js';
export function balanceSummary(raw,paid,admin=false,now=Date.now()){
 const a=normalizeAccount(raw),q=quota(a,now);
 const known=Number.isSafeInteger(paid)&&paid>=0;
 const total=known?a.testCredits+paid:null;
 return {free:a.testCredits,paid:known?paid:null,total,today:admin?null:total===null?null:Math.min(q.remaining,total),remaining:q.remaining,limit:q.limit,admin:admin===true};
}
export function balanceLines(raw,paid,admin=false,now=Date.now()){
 const b=balanceSummary(raw,paid,admin,now);
 return '🎁 Бесплатные и подарочные: '+b.free+
 '\n💎 Купленные + реферальные: '+(b.paid===null?'не удалось загрузить':b.paid)+
 '\n\nВсего на балансе: '+(b.total===null?'не удалось загрузить':b.total)+
 '\nДоступно сегодня: '+(b.admin?'без личного лимита (админ)':b.today===null?'не удалось определить':b.today)+
 '\nСуточный лимит (остаток): '+(b.admin?'без личного лимита':b.remaining+' из '+b.limit);
}
