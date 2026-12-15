const tg=window.Telegram?.WebApp;
const $=id=>document.getElementById(id);
let data=null,currentPage=0,loading=false,giftUser=null,pendingGift=null,giftSending=false,giftSequence=0,insightsSeq=0,pausePending=null,pauseSending=false;
function clearDashboard(){insightsSeq++;data=null;pausePending=null;$('pause-confirm').hidden=true;$('pause-message').textContent='';for(const id of ['sales-metrics','sales-packages','sales-recent','error-log'])$(id).replaceChildren();$('error-count').textContent='';$('dashboard').hidden=true;$('metrics').replaceChildren();$('users').replaceChildren();$('coverage').textContent='';}
const number=n=>n===null||n===undefined?'—':Number(n).toLocaleString('ru-RU');
const el=(tag,text,cls)=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e;};
function renderUsers(){
 const q=$('search').value.trim().toLowerCase().replace(/^@/,'');
 $('users').replaceChildren();
 const rows=data.users.filter(u=>String(u.id).includes(q)||u.username.toLowerCase().includes(q));
 for(const u of rows){
  const card=el('article','','user'),top=el('div','','line');
  top.append(el('strong',u.username?'@'+u.username:u.usernameKnown?'Без username':'Username неизвестен'),el('span',u.admin?'∞':number(u.total),'balance'));
  card.append(top,el('div','ID: '+u.id+(u.admin?' · Администратор':''),'detail'),el('div','Бесплатные: '+number(u.free)+' · Купленные + бонусы: '+number(u.paid),'detail'),el('div','Готово: '+number(u.completed)+' · '+(u.active===null?'Статус неизвестен':u.active?'Активная задача':'Свободен'),'detail'));
  const gift=el('button',u.admin?'История начислений':'🎁 Выдать генерации','secondary');gift.type='button';gift.addEventListener('click',()=>openGift(u));card.append(gift);
  $('users').append(card);
 }
 if(!rows.length)$('users').append(el('p','Ничего не найдено.','detail'));
}
function render(){
 $('metrics').replaceChildren();
 const active=data.users.filter(u=>u.active===true).length;
 for(const [label,value] of [['Всего пользователей',number(data.userCount)],['Активные в выборке',number(active)],['Поступления Stars',number(data.stars)+' ⭐'],['Поступления ЮKassa',(data.rubMinor/100).toLocaleString('ru-RU')+' ₽'],['Покупки Stars',number(data.starsPurchases)],['Покупки ЮKassa',number(data.rubPurchases)]]){
  const e=el('div','','metric');e.append(el('small',label),el('strong',value));$('metrics').append(e);
 }
 $('coverage').textContent='На странице '+data.users.length+' из '+data.userCount+' пользователей.';
 $('status').textContent=(data.paused?'Генерация приостановлена. ':'Генерация разрешена. ')+'Сводка: '+new Date(data.generatedAt).toLocaleTimeString('ru-RU');
 $('page').textContent=(data.page+1)+' / '+data.pages;
 $('prev').disabled=data.page===0;$('next').disabled=data.page+1>=data.pages;
 currentPage=data.page;$('dashboard').hidden=false;renderUsers();renderControl();loadInsights();
}
function load(page=currentPage){
 if(loading||giftSending||pendingGift||pauseSending)return;
 closeGift();clearDashboard();
 if(!tg?.initData||typeof tg.Serverless?.call!=='function'){$('status').textContent='Открой панель кнопкой из Telegram. При необходимости обнови Telegram.';return;}
 loading=true;$('refresh').disabled=true;$('status').textContent='Загружаем данные…';
 let settled=false;
 const finish=(err,result)=>{
  if(settled)return;settled=true;clearTimeout(timer);loading=false;$('refresh').disabled=false;
  if(err||!result){$('status').textContent=err?.parameters?.code==='ADMIN_DENIED'?'Доступ только администраторам.':'Не удалось получить данные. Попробуй обновить.';return;}
  try{data=result;render();}catch{clearDashboard();$('status').textContent='Не удалось отобразить данные.';}
 };
 const timer=setTimeout(()=>finish({type:'TIMEOUT'}),20000);
 try{tg.Serverless.call('adminDashboard',{page},finish);}catch(e){finish(e);}
}

function rpc(name,input,done){
 let settled=false;
 const finish=(err,result)=>{if(settled)return;settled=true;clearTimeout(timer);done(err,result);};
 const timer=setTimeout(()=>finish({type:'TIMEOUT'}),20000);
 try{tg.Serverless.call(name,input,finish);}catch(e){finish(e);}
}
function showGiftHistory(){
 const uid=giftUser?.id,seq=++giftSequence;
 $('gift-history').replaceChildren(el('p','Загрузка…','detail'));
 rpc('adminGiftHistory',{target:uid},(err,result)=>{
  if(giftUser?.id!==uid||seq!==giftSequence)return;
  $('gift-history').replaceChildren();
  if(err||!result){$('gift-history').append(el('p','История недоступна.','detail'));return;}
  if(!result.history.length)$('gift-history').append(el('p','Начислений пока нет.','detail'));
  for(const g of result.history){
   const line=el('div','','gift-log');
   line.append(el('strong','+'+number(g.count)),el('span',new Date(g.at).toLocaleString('ru-RU')+' · '+(g.source==='miniapp'?'Mini App':'Бот'),'detail'));
   $('gift-history').append(line);
  }
 });
}
function openGift(u){
 if(giftSending||pendingGift)return;
 giftUser=u;$('gift-panel').hidden=false;
 $('gift-target').textContent=(u.username?'@'+u.username+' · ':'')+'ID '+u.id+' · бесплатные: '+number(u.free);
 $('gift-close').textContent='Закрыть';$('gift-count').value='5';$('gift-count').disabled=u.admin;
 $('gift-review').hidden=u.admin;$('gift-submit').hidden=true;$('gift-close').disabled=false;
 $('gift-message').textContent=u.admin?'Администратор генерирует без личного лимита.':'';
 showGiftHistory();$('gift-panel').scrollIntoView({block:'start',behavior:'smooth'});
}
function closeGift(){
 if(giftSending||pendingGift)return;
 giftSequence++;giftUser=null;$('gift-panel').hidden=true;$('gift-history').replaceChildren();
}
function reviewGift(){
 if(!giftUser||giftUser.admin||pendingGift||giftSending)return;
 const n=Number($('gift-count').value);
 if(!Number.isInteger(n)||n<1||n>1000){$('gift-message').textContent='Укажи целое число от 1 до 1000.';return;}
 const bytes=crypto.getRandomValues(new Uint8Array(16));
 pendingGift={target:giftUser.id,count:n,requestId:Date.now()+'-'+Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('')};
 $('gift-count').disabled=true;$('gift-review').hidden=true;$('gift-submit').hidden=false;
 $('gift-submit').textContent='Подтвердить +'+n+' генераций';
 $('gift-message').textContent='Проверка: выдать '+n+' подарочных генераций пользователю ID '+giftUser.id+'?';
 $('gift-close').textContent='Отменить';
}
function submitGift(){
 if(!pendingGift||giftSending)return;
 const operation=pendingGift;
 giftSending=true;$('gift-submit').disabled=true;$('gift-close').disabled=true;
 $('gift-message').textContent='Подтверждаем начисление…';
 rpc('adminGift',operation,(err,result)=>{
  giftSending=false;$('gift-submit').disabled=false;$('gift-close').disabled=false;
  if(err||!result){
   const expired=Date.now()-Number(operation.requestId.split('-')[0])>600000;
   $('gift-message').textContent=expired?'Срок операции истёк. Проверь историю перед новым начислением.':'Начисление не подтверждено. Можно проверить историю или повторить ту же операцию без двойного начисления.';
   $('gift-submit').textContent='Проверить повторно';$('gift-submit').hidden=expired;
   $('gift-close').textContent='Закрыть без нового начисления';showGiftHistory();return;
  }
  pendingGift=null;$('gift-submit').hidden=true;$('gift-count').disabled=false;$('gift-review').hidden=false;$('gift-close').textContent='Закрыть';
  $('gift-message').textContent=(result.duplicate?'Уже начислено. ':'Начислено успешно. ')+'Бесплатный баланс: '+number(result.free);
  const u=data?.users.find(x=>x.id===operation.target);
  if(u){u.free=result.free;u.total=u.paid===null?null:result.free+u.paid;giftUser=u;renderUsers();}
  showGiftHistory();
 });
}

function renderControl(){
 const c=data?.control;
 if(!c){$('pause-review').disabled=true;$('control-state').textContent='Состояние недоступно.';return;}
 $('control-state').textContent=c.paused?'⏸ Новые генерации на паузе':c.cap===0?'⛔ Аварийный лимит = 0':'🟢 Новые генерации разрешены';
 $('pause-review').disabled=pauseSending;
 $('pause-review').textContent=c.paused?'▶ Снять паузу':'⏸ Приостановить новые генерации';
 $('control-audit').textContent=c.audit?.at?'Последнее изменение паузы: '+new Date(c.audit.at).toLocaleString('ru-RU')+' · '+c.audit.source:'История изменений паузы пока отсутствует.';
}
function reviewPause(){
 if(!data?.control||pauseSending||giftSending||pendingGift)return;
 const c=data.control;
 pausePending={paused:!c.paused,expectedPaused:c.paused,expectedVersion:c.audit.version};
 $('pause-warning').textContent=pausePending.paused?'Остановить новые генерации? Уже принятые OpenAI запросы продолжат обработку. Новые покупки могут стать недоступны.':'Разрешить новые генерации? Настроенный бюджет и аварийный лимит сохраняются.';
 $('pause-confirm').hidden=false;$('pause-review').disabled=true;
 $('pause-submit').textContent=pausePending.paused?'Да, приостановить':'Да, снять паузу';
}
function cancelPause(){if(pauseSending)return;pausePending=null;$('pause-confirm').hidden=true;renderControl();}
function submitPause(){
 if(!pausePending||pauseSending||giftSending||pendingGift)return;
 pauseSending=true;$('pause-submit').disabled=true;$('pause-cancel').disabled=true;
 rpc('adminPause',pausePending,(err,result)=>{
  pauseSending=false;$('pause-submit').disabled=false;$('pause-cancel').disabled=false;
  pausePending=null;$('pause-confirm').hidden=true;
  if(err||!result){$('pause-message').textContent='Состояние не подтверждено. Обнови данные перед повтором.';$('pause-review').disabled=true;return;}
  if(data){data.control=result;data.paused=result.paused;renderControl();}
  $('pause-message').textContent=result.paused?'Пауза включена.':'Пауза снята. Другие ограничения сохранены.';
 });
}
function money(channel,amount){return channel==='stars'?number(amount)+' ⭐':(amount/100).toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₽';}
function logLine(title,detail){const line=el('div','','ops-line');line.append(el('strong',title),el('div',detail,'detail'));return line;}
function renderInsights(x){
 for(const id of ['sales-metrics','sales-packages','sales-recent','error-log'])$(id).replaceChildren();
 for(const [label,value] of [['Stars без тестов',money('stars',x.sales.stars.amount)],['ЮKassa без тестов',money('rub',x.sales.rub.amount)],['Покупок без тестов',number(x.sales.stars.purchases+x.sales.rub.purchases)],['Куплено генераций',number(x.sales.stars.credits+x.sales.rub.credits)],['Тестовые Stars',money('stars',x.sales.testStars.amount)],['Тестовые рубли',money('rub',x.sales.testRub.amount)]]){
  const item=el('div','','metric');item.append(el('small',label),el('strong',value));$('sales-metrics').append(item);
 }
 for(const p of x.sales.packages)$('sales-packages').append(logLine(p.package.toUpperCase()+' · '+money(p.channel,p.amount)+(p.test?' · Тест':''),number(p.purchases)+' покупок · '+number(p.credits)+' генераций'));
 if(!x.sales.packages.length)$('sales-packages').append(el('p','За период покупок нет.','detail'));
 for(const p of x.recent)$('sales-recent').append(logLine(p.package_id.toUpperCase()+' · '+money(p.channel,p.amount),'ID '+p.user_id+' · '+p.credits+' ген. · '+new Date(p.credited_at).toLocaleString('ru-RU')));
 if(!x.recent.length)$('sales-recent').append(el('p','Нет подтверждённых покупок.','detail'));
 $('error-count').textContent='('+number(x.errorCount)+')';
 for(const e of x.errors)$('error-log').append(logLine(e.code,'ID '+e.user_id+' · задача '+e.mid+' · '+new Date(e.created_at).toLocaleString('ru-RU')));
 if(!x.errors.length)$('error-log').append(el('p','Новых записей об ошибках нет.','detail'));
 $('sales-status').textContent='Обновлено: '+new Date(x.generatedAt).toLocaleTimeString('ru-RU');
}
function loadInsights(){
 const seq=++insightsSeq;
 $('sales-status').textContent='Загрузка статистики…';
 rpc('adminInsights',{days:Number($('sales-period').value)},(err,result)=>{
  if(seq!==insightsSeq||!data)return;
  if(err||!result){$('sales-status').textContent='Статистика временно недоступна.';return;}
  try{renderInsights(result);}catch{$('sales-status').textContent='Не удалось отобразить статистику.';}
 });
}
$('pause-review').addEventListener('click',reviewPause);
$('pause-submit').addEventListener('click',submitPause);
$('pause-cancel').addEventListener('click',cancelPause);
$('sales-period').addEventListener('change',loadInsights);

$('gift-review').addEventListener('click',reviewGift);
$('gift-submit').addEventListener('click',submitGift);
$('gift-close').addEventListener('click',()=>{
 if(giftSending)return;
 pendingGift=null;$('gift-close').textContent='Закрыть';closeGift();
});

$('search').addEventListener('input',()=>{if(data)renderUsers();});
$('refresh').addEventListener('click',()=>load());
$('prev').addEventListener('click',()=>load(Math.max(0,currentPage-1)));
$('next').addEventListener('click',()=>load(currentPage+1));
$('back').addEventListener('click',()=>{if(tg)tg.close();});
tg?.ready();tg?.expand();load(0);
