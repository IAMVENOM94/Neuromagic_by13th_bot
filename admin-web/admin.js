const tg=window.Telegram?.WebApp;
const $=id=>document.getElementById(id);
let data=null,currentPage=0,loading=false,giftUser=null,pendingGift=null,giftSending=false,giftSequence=0,insightsSeq=0,pausePending=null,pauseSending=false;
function clearDashboard(){insightsSeq++;data=null;pausePending=null;$('pause-confirm').hidden=true;$('pause-message').textContent='';for(const id of ['sales-metrics','sales-packages','sales-recent','error-log'])$(id).replaceChildren();$('error-count').textContent='';$('dashboard').hidden=true;$('metrics').replaceChildren();$('users').replaceChildren();$('coverage').textContent='';}
const number=n=>n===null||n===undefined?'—':Number(n).toLocaleString('ru-RU');
const el=(tag,text,cls)=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e;};
function renderUsers(){
 $('users').replaceChildren();
 const rows=directory?.users||data?.users||[];
 for(const u of rows){
  const card=el('article','','user'),top=el('div','','line');
  top.append(el('strong',u.username?'@'+u.username:u.usernameKnown?'Без username':'Username неизвестен'),el('span',u.admin?'∞':number(u.total),'balance'));
  card.append(top,el('div','ID: '+u.id+(u.admin?' · Администратор':''),'detail'),el('div','Бесплатные: '+number(u.free)+' · Купленные + бонусы: '+number(u.paid),'detail'),el('div','Готово: '+number(u.completed)+' · '+(u.active===null?'Статус неизвестен':u.active?'Активная задача':'Свободен'),'detail'));
  if(can('gift')){const gift=el('button',u.admin?'История начислений':'🎁 Выдать генерации','secondary');gift.type='button';gift.addEventListener('click',()=>openGift(u));card.append(gift);}
  const profile=el('button','Карточка пользователя','secondary');profile.type='button';profile.onclick=()=>openUserCard(u.id);card.append(profile);
  $('users').append(card);
 }
 if(!rows.length)$('users').append(el('p','Ничего не найдено.','detail'));
}
function render(){
 $('metrics').replaceChildren();
 if(!can('overview')){$('dashboard').hidden=false;applyRole();if(can('quality'))loadQuality(0);if(can('technical'))loadTechnical();return;}
 const active=data.users.filter(u=>u.active===true).length;
 for(const [label,value] of [['Всего пользователей',number(data.userCount)],['Активные в выборке',number(active)],['Поступления Stars',number(data.stars)+' ⭐'],['Поступления ЮKassa',(data.rubMinor/100).toLocaleString('ru-RU')+' ₽'],['Покупки Stars',number(data.starsPurchases)],['Покупки ЮKassa',number(data.rubPurchases)]]){
  const e=el('div','','metric');e.append(el('small',label),el('strong',value));$('metrics').append(e);
 }
 $('coverage').textContent='На странице '+data.users.length+' из '+data.userCount+' пользователей.';
 $('status').textContent=(data.paused?'Генерация приостановлена. ':'Генерация разрешена. ')+'Сводка: '+new Date(data.generatedAt).toLocaleTimeString('ru-RU');
 $('page').textContent=(data.page+1)+' / '+data.pages;
 $('prev').disabled=data.page===0;$('next').disabled=data.page+1>=data.pages;
 currentPage=data.page;$('dashboard').hidden=false;directory=null;applyRole();if(can('members')){renderUsers();loadDirectory(0,searchQuery);}if(can('pause'))renderControl();if(can('finance'))loadInsights();if(can('marketing'))loadMarketing();if(can('settings')&&document.querySelector('[data-tab="settings"][aria-pressed="true"]'))loadSettings();if(can('lab')&&document.querySelector('[data-tab="lab"][aria-pressed="true"]'))loadLab();if(can('quality')&&document.querySelector('[data-tab="quality"][aria-pressed="true"]'))loadQuality();if(can('notices'))noticeLoad();if(can('staff')&&document.querySelector('[data-tab="staff"][aria-pressed="true"]'))loadStaff();
}
function load(page=currentPage){
 if(loading||giftSending||pendingGift||pauseSending||marketingBusy||settingsBusy||labBusy||qualityBusy||noticeBusy||staffBusy||backupBusy)return;
 backupSeq++;closeBackup();staffSeq++;staffLookupSeq++;staffTarget=null;$('staff-save').disabled=true;noticeSeq++;noticeData=null;qualitySeq++;labSeq++;labData=null;invalidateLabPreview();settingsSeq++;settingsData=null;
 closeGift();closeUserCard();directorySeq++;clearDashboard();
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
  for(const rows of [data?.users||[],directory?.users||[]]){const u=rows.find(x=>x.id===operation.target);if(u){u.free=result.free;u.total=u.paid===null?null:result.free+u.paid;giftUser=u;}}
  renderUsers();if(cardTarget===operation.target)openUserCard(operation.target);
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
 loadGenerationMetrics(seq);
 loadAdvancedAnalytics(seq);
 $('sales-status').textContent='Загрузка статистики…';
 rpc('adminInsights',{days:Number($('sales-period').value)},(err,result)=>{
  if(seq!==insightsSeq||!data)return;
  if(err||!result){$('sales-status').textContent='Статистика временно недоступна.';return;}
  try{renderInsights(result);}catch{$('sales-status').textContent='Не удалось отобразить статистику.';}
 });
}


let analyticsData=null,exportSending=false;
function svgNode(name,attrs={}){
 const x=document.createElementNS('http://www.w3.org/2000/svg',name);
 for(const [k,v] of Object.entries(attrs))x.setAttribute(k,String(v));return x;
}
function drawTrend(rows,key,title,format){
 const block=el('div','','trend-block');block.append(el('strong',title));
 if(!rows.length){block.append(el('p','За период покупок нет.','detail'));return block;}
 const max=Math.max(1,...rows.map(r=>r[key])),sum=rows.reduce((s,r)=>s+r[key],0);
 block.append(el('div',format(sum)+' за период','detail'));
 const svg=svgNode('svg',{viewBox:'0 0 320 126',role:'img','aria-label':title+'; максимум '+format(max)});
 svg.append(svgNode('line',{x1:14,y1:102,x2:310,y2:102,class:'trend-axis'}));
 const step=296/rows.length,width=Math.max(.5,Math.min(18,step*.7));
 rows.forEach((r,i)=>{
  const y=90*r[key]/max,x=14+step*i+(step-width)/2;
  const rect=svgNode('rect',{x,y:102-y,width,height:y,rx:Math.min(2,width/2),class:'trend-bar'});
  const tip=svgNode('title');tip.textContent=r.date+': '+format(r[key]);rect.append(tip);svg.append(rect);
 });
 const first=svgNode('text',{x:14,y:120,class:'trend-label'});first.textContent=rows[0].date;svg.append(first);
 if(rows.length>1){const last=svgNode('text',{x:310,y:120,'text-anchor':'end',class:'trend-label'});last.textContent=rows.at(-1).date;svg.append(last);}
 block.append(svg);return block;
}
const percent=v=>v==null?'нет данных':number(v)+'%';
function renderAdvanced(x){
 const r=x.retention,f=x.referral;
 const t=x.trend.map(d=>({...d,rub:d.rubMinor/100}));
 $('trend-charts').replaceChildren(drawTrend(t,'rub','Рубли',v=>number(v)+' ₽'),drawTrend(t,'stars','Stars',v=>number(v)+' ⭐'),drawTrend(t,'purchases','Покупки',number));
 $('trend-note').textContent=(x.days===0?'По месяцам':'По дням')+' · МСК · без тестовых покупок.';
 $('retention').replaceChildren(logLine('Повторные покупатели: '+percent(r.repeatPurchaseRate),r.repeatBuyers+' из '+r.buyers+' покупателей периода имеют ≥2 покупки за всю историю к дате отчёта.'),logLine('Возвращались за портретом: '+percent(r.returnRate),r.returning+' из '+r.active+' пользователей получили PNG в разные дни периода.'),logLine('D7: '+percent(r.d7Rate),r.returned+' из '+r.eligible+' пользователей с завершённым 7-м днём.'),el('p',r.firstRecordedAt?'Учёт доставок доступен с '+new Date(r.firstRecordedAt).toLocaleDateString('ru-RU')+'.':'История доставок пока не накоплена.','detail'));
 $('referral-metrics').replaceChildren(logLine('Пришли по приглашению: '+number(f.invited),'Всего регистраций: '+number(f.registered)),logLine('Конверсия: '+percent(f.conversion),number(f.buyers)+' приглашённых совершили коммерческую покупку'),logLine('Бонусов начислено: '+number(f.bonuses),'По дате начисления бонуса'));
 $('referral-leaders').replaceChildren();
 for(const a of f.leaders)$('referral-leaders').append(logLine('ID '+a.referrer_id,a.invited+' приглашено · '+a.buyers+' купили · '+a.bonuses+' бонусов'));
 if(!f.leaders.length)$('referral-leaders').append(el('p','Нет реферальных регистраций за период.','detail'));
 const e=x.economics,root=$('analytics-economics');
 root.replaceChildren();
 if(e){
  const rub=v=>v==null?'неизвестно':money('rub',v);
  root.append(logLine('Первая доставка PNG: '+number(e.activation),'Первые зарегистрированные доставки за период по МСК.'),
   logLine('Сверенные затраты на генерации: '+rub(e.cost.knownRubMinor),'Учтено '+e.cost.pricedCalls+' из '+e.cost.measuredCalls+' терминальных записей; без стоимости: '+Math.max(0,e.cost.measuredCalls-e.cost.pricedCalls)+'. Не включает неподтверждённые или неучтённые расходы.'),
   logLine('Разница рублёвой выручки и учтённых затрат: '+rub(e.cost.rubBeforeFees),'Не чистая прибыль: до комиссий, налогов и других расходов. При Stars, возвратах или неполной сверке не рассчитывается.'));
  const service={photo:'Фото',logo:'Логотипы',sticker:'Стикеры',editor:'Редактор',retouch:'Ретушь',shoot:'Фотосессии',unknown:'Тип не записан'};
  for(const s of e.services.slice(0,12))root.append(logLine(service[s.mode]+' · '+s.style,s.delivered+' доставлено · '+s.terminal+' завершено'));
  const operation={purchase:'Покупка',generation:'Расход',preflight_restore:'Возврат кредита',quality_compensation:'Компенсация',payment_refund:'Возврат платежа'};
  for(const w of e.wallet)root.append(logLine(operation[w.kind]+' · '+w.source,w.events+' операций · '+w.credits+' кр.'));
  const payment={credited:'Сверено с кошельком',unconfirmed:'Ожидает сверки',issued:'Счёт выпущен',pending:'Ожидает оплаты',cancelled:'Отменён',expired:'Истёк',failed:'Ошибка',other:'Другой статус'};
  for(const p of e.payments)root.append(logLine((p.channel==='rub'?'Рубли':'Stars')+' · '+payment[p.state],p.count+' заказов'));
 }
}
// Owner-only UI for explicitly reconciled costs. No provider or wallet operations.
let costBusy=false,costCursor=null,costPreview=null,costSeq=0,costListDays=null;
function costInput(){return {rows:$('api-cost-rows').value.trim(),source:$('api-cost-source').value.trim()};}
function costResetPreview(){costPreview=null;$('api-cost-save').disabled=true;$('api-cost-preview-list').replaceChildren();}
function costControls(busy){
 costBusy=busy;for(const id of ['api-cost-source','api-cost-rows','api-cost-preview','api-cost-missing','api-cost-next'])$(id).disabled=busy;
 $('api-cost-save').disabled=busy||!costPreview?.result?.ready;
}
function costOwner(){return data?.access?.role==='owner';}
function costRenderRows(result){
 const holder=$('api-cost-preview-list'),labels={new:'Новая запись',same:'Уже учтено',unknown:'ID не найден',conflict:'Расход уже записан с другой суммой или источником'};
 holder.replaceChildren(logLine('Новых: '+result.newCount+' · Уже учтено: '+result.sameCount,'Сумма новых записей: '+money('rub',result.newRubMinor)));
 for(const row of result.rows)holder.append(logLine(row.id+' · '+money('rub',row.rub_minor),labels[row.state]||'Неизвестный статус'));
}
function costMissing(append=false){
 if(!costOwner()||costBusy)return;
 const days=Number($('sales-period').value);
 if(append&&(!costCursor||costListDays!==days))return;
 const seq=++costSeq;costControls(true);
 if(!append){costCursor=null;$('api-cost-list').replaceChildren();$('api-cost-next').hidden=true;}
 $('api-cost-status').textContent='Загружаем записи без стоимости…';
 rpc('adminInsights',{action:'cost_missing',days,cursor:append?costCursor:null},(e,x)=>{
  if(seq!==costSeq)return;
  costControls(false);
  if(!costOwner())return;
  if(e||!Array.isArray(x?.items)){$('api-cost-status').textContent='Не удалось получить список. Повтори загрузку.';return;}
  if(days!==Number($('sales-period').value)){$('api-cost-status').textContent='Период изменился. Обнови список затрат.';return;}
  costCursor=x.cursor||null;costListDays=days;$('api-cost-next').hidden=!costCursor;
  for(const row of x.items){
   const line=logLine(row.id,(row.style||'Неизвестный стиль')+' · '+row.status+' · '+new Date(row.created_at).toLocaleDateString('ru-RU')+' · токены: '+(row.base_tokens<0?'—':row.base_tokens)+' / '+(row.image_tokens<0?'—':row.image_tokens));
   const b=el('button','Добавить ID в список','secondary');b.type='button';b.onclick=()=>{
    if(costBusy||!costOwner())return;const field=$('api-cost-rows');
    if(field.value.split(/\r?\n/).some(s=>s.trim().startsWith(row.id+';')))return;
    const value=(field.value.trim()?field.value.trim()+'\n':'')+row.id+';';
    if(value.split('\n').length>50){$('api-cost-status').textContent='Максимум 50 строк за раз.';return;}
    field.value=value;costResetPreview();field.focus();
   };line.append(b);$('api-cost-list').append(line);
  }
  $('api-cost-status').textContent=x.items.length?'Выбери ID и введи сверенную сумму в рублях.':'Нет записей без стоимости на этой странице.';
 });
}
$('api-cost-missing').onclick=()=>costMissing();
$('api-cost-next').onclick=()=>costMissing(true);
$('sales-period').addEventListener('change',()=>{costCursor=null;costListDays=null;$('api-cost-list').replaceChildren();$('api-cost-next').hidden=true;if(costOwner()&&!costBusy)$('api-cost-status').textContent='Выбран новый период. Обнови список затрат.';});
$('api-cost-source').oninput=$('api-cost-rows').oninput=()=>{costResetPreview();$('api-cost-status').textContent='Проверь строки перед сохранением.';};
$('api-cost-preview').onclick=()=>{
 if(!costOwner()||costBusy)return;
 const input=costInput();costResetPreview();costControls(true);$('api-cost-status').textContent='Проверяем строки…';
 rpc('adminInsights',{action:'cost_preview',...input},(e,x)=>{
  costControls(false);if(!costOwner())return;
  if(e||!Array.isArray(x?.rows)){$('api-cost-status').textContent='Проверь формат ID;рубли, источник и лимит 50 строк.';return;}
  costRenderRows(x);costPreview={input,result:x};costControls(false);
  $('api-cost-status').textContent=x.ready?'Сверка готова. Подтверди запись.':'Исправь неизвестные ID или конфликты. Ничего не записано.';
 });
};
$('api-cost-save').onclick=()=>{
 if(!costOwner()||costBusy||!costPreview?.result?.ready)return;
 const checked=costPreview,input=costInput();
 if(JSON.stringify(input)!==JSON.stringify(checked.input)){costResetPreview();return;}
 confirmStyle('Записать '+checked.result.newCount+' сверенных расходов на '+money('rub',checked.result.newRubMinor)+'? Это не платёж.',()=>{
  if(costBusy||!costOwner()||costPreview!==checked||JSON.stringify(input)!==JSON.stringify(costInput()))return;
  costControls(true);$('api-cost-status').textContent='Записываем сверенные затраты…';
  rpc('adminInsights',{action:'cost_commit',...input,confirmed:true},(e,x)=>{
   costResetPreview();costControls(false);if(!costOwner())return;
   if(e||!x?.saved){if(x?.rows)costRenderRows(x);$('api-cost-status').textContent='Запись не подтверждена. Снова проверь строки; одинаковые записи безопасно повторить.';return;}
   costRenderRows(x);$('api-cost-rows').value='';$('api-cost-list').replaceChildren();costCursor=null;$('api-cost-next').hidden=true;
   $('api-cost-status').textContent='Сохранено новых записей: '+number(x.inserted)+'.';loadInsights();
  });
 });
};
function loadAdvancedAnalytics(seq){
 analyticsData=null;$('export-report').disabled=true;
 for(const id of ['trend-charts','retention','referral-metrics','referral-leaders','analytics-economics'])$(id).replaceChildren();
 $('analytics-status').textContent='Загрузка аналитики…';
 rpc('adminInsights',{action:'analytics',days:Number($('sales-period').value)},(e,x)=>{
  if(seq!==insightsSeq||!data)return;
  if(e||!x){$('analytics-status').textContent='Аналитика временно недоступна.';return;}
  try{renderAdvanced(x);analyticsData=x;$('export-report').disabled=exportSending||!can('export');$('analytics-status').textContent='Отчёт готов к экспорту.';}catch{$('analytics-status').textContent='Не удалось отобразить аналитику.';}
 });
}
$('export-report').onclick=()=>{
 if(!analyticsData||!data||exportSending)return;
 const days=analyticsData.days,requestId=randomId();
 exportSending=true;$('export-report').disabled=true;$('analytics-status').textContent='Формируем XLSX…';
 rpc('adminInsights',{action:'export',days,requestId,confirmed:true},(e,x)=>{
  exportSending=false;$('export-report').disabled=!analyticsData;
  $('analytics-status').textContent=e||!x?'Отправка не подтверждена. Проверь личный чат с ботом.':x.duplicate?'Отчёт уже запрошен. Проверь чат.':'Отчёт отправлен в личный чат.';
 });
};

let marketingBusy=false,marketingSeq=0,generationStats=null;
function randomId(){return Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');}
function loadMarketing(){
 const seq=++marketingSeq;
 for(const id of ['promo-list','campaign-list'])$(id).replaceChildren();
 $('audience').textContent='Загрузка подписчиков…';
 rpc('adminCampaigns',{},(e,x)=>{
  if(seq!==marketingSeq||!data)return;
  if(e||!x){$('marketing-status').textContent='Маркетинг временно недоступен.';return;}
  $('audience').textContent='Подписчиков на новости: '+number(x.audience);
  for(const p of x.promos){
   const row=logLine(p.code+' · +'+p.credits,'Активаций '+p.used+'/'+p.max_uses+' · '+(p.enabled&&p.expires_at>Date.now()?'До '+new Date(p.expires_at).toLocaleDateString('ru-RU'):'Неактивен'));
   if(p.enabled){const b=el('button','Отключить','secondary');b.type='button';b.onclick=()=>confirmAction('Отключить '+p.code+'?', 'adminPromo',{action:'disable',code:p.code});row.append(b);}
   $('promo-list').append(row);
  }
  if(!x.promos.length)$('promo-list').append(el('p','Промокодов пока нет.','detail'));
  for(const c of x.campaigns){
   const row=logLine(c.body,'Отправлено: '+c.sent+' · Не подтверждено: '+c.uncertain+' · Осталось: '+c.remaining);
   if(c.remaining>0){const b=el('button','Предпросмотр рассылки','secondary');b.type='button';b.onclick=()=>{
    b.disabled=true;
    rpc('adminCampaigns',{action:'preview',id:c.id},(e,preview)=>{
     b.disabled=false;
     if(e||!preview){$('marketing-status').textContent='Предпросмотр недоступен.';return;}
     $('marketing-status').textContent='Допущено подписчиков: '+preview.eligible+'. Интервал — '+preview.frequencyHours+' ч.';
     if(preview.batchSize)confirmAction('Отправить '+preview.batchSize+' подписчикам?\n\n'+preview.body,'adminCampaignSend',{id:c.id,batch:randomId(),confirmed:true});
    });
   };row.append(b);}
   $('campaign-list').append(row);
  }
  if(!x.campaigns.length)$('campaign-list').append(el('p','Рассылок пока нет.','detail'));
 });
}
function confirmAction(message,endpoint,input){
 if(marketingBusy||!data)return;
 const start=()=>{if(marketingBusy||!data)return;marketingBusy=true;$('marketing-status').textContent='Выполняется…';
  rpc(endpoint,input,(e,x)=>{marketingBusy=false;$('marketing-status').textContent=e||!x?'Результат не подтверждён. Проверь список перед повтором.':endpoint==='adminCampaignSend'?'Отправлено: '+x.sent+' · Не подтверждено: '+x.uncertain:'Операция подтверждена.';loadMarketing();});
 };
 if(typeof tg?.showConfirm==='function')tg.showConfirm(message.slice(0,240),ok=>{if(ok)start();});
 else if(window.confirm(message))start();
}
$('promo-create').addEventListener('click',()=>{
 const code=$('promo-code').value.trim().toUpperCase(),credits=Number($('promo-credits').value),limit=Number($('promo-limit').value),days=Number($('promo-days').value);
 if(!/^[A-Z0-9_-]{4,32}$/.test(code)||![credits,limit,days].every(Number.isInteger)||credits<1||credits>100||limit<1||limit>10000||days<1||days>365){$('marketing-status').textContent='Проверь код и числовые ограничения.';return;}
 confirmAction('Создать '+code+' · '+credits+' ген. · '+limit+' активаций · '+days+' дней?', 'adminPromo',{action:'create',code,credits,limit,days});
});
$('campaign-create').addEventListener('click',()=>{
 const body=$('campaign-text').value.trim();if(!body||body.length>2000)return;
 confirmAction('Сохранить черновик? Сообщения не будут отправлены.', 'adminCampaignCreate',{id:randomId(),body});
});
function renderEstimate(){
 const raw=$('estimate').value,n=Number(raw);
 $('estimate-result').textContent=raw!==''&&Number.isFinite(n)&&n>=0&&n<=100&&generationStats?'Оценка только завершённых ответов: $'+(n*generationStats.completed).toFixed(2)+' (не фактические расходы; ошибки и незавершённые запросы не включены).':'Фактические списания недоступны без отдельного доступа к биллингу OpenAI.';
}
function loadGenerationMetrics(seq){
 generationStats=null;$('gen-metrics').replaceChildren();$('gen-styles').replaceChildren();renderEstimate();
 rpc('adminMetrics',{days:Number($('sales-period').value)},(e,x)=>{
  if(seq!==insightsSeq||!data)return;
  if(e||!x){$('gen-metrics').textContent='Данные недоступны.';return;}
  const t={terminal:0,completed:0,delivered:0,base_tokens:0,image_tokens:0,base_reported:0,image_reported:0};
  for(const r of x.rows){for(const k of Object.keys(t))t[k]+=r[k]||0;$('gen-styles').append(logLine(r.style,'Ответов: '+r.terminal+' · PNG доставлено: '+r.delivered));}
  generationStats=t;
  for(const [label,value] of [['Завершённых ответов OpenAI',t.terminal],['PNG доставлено',t.delivered],['Токены модели',t.base_reported?number(t.base_tokens)+' ('+t.base_reported+'/'+t.terminal+' отчётов)':'нет отчётов'],['Токены изображения',t.image_reported?number(t.image_tokens)+' ('+t.image_reported+'/'+t.terminal+' отчётов)':'нет отчётов']])$('gen-metrics').append(logLine(label,String(value)));
  renderEstimate();
 });
}
$('estimate').addEventListener('input',renderEstimate);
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
let directory=null,directorySeq=0,searchQuery='',directoryPage=0,cardTarget=null,cardSeq=0,cardUser=null;


let backupSeq=0,backupDetailSeq=0,backupPage=0,backupData=null,backupBusy=false;
function closeBackup(){backupDetailSeq++;backupData=null;$('backup-detail').hidden=true;$('backup-values').replaceChildren();$('backup-diff').replaceChildren();}
function loadBackups(page=backupPage){
 if(!can('settings')||backupBusy)return;
 const seq=++backupSeq;$('backup-create').disabled=true;$('backup-status').textContent='Загрузка истории…';
 rpc('adminInsights',{action:'backup_list',page},(e,x)=>{
  if(seq!==backupSeq||!can('settings'))return;
  if(e||!x){$('backup-status').textContent='Не удалось загрузить историю.';return;}
  backupPage=x.page;
  $('backup-create').disabled=!settingsData||x.currentVersion!==settingsData.version;
  $('backup-list').replaceChildren();
  for(const r of x.rows){
   const row=logLine('Версия '+r.version,(r.kind==='manual'?'Ручная копия':'Автоматическая копия')+' · '+new Date(r.created_at).toLocaleString('ru-RU'));
   const b=el('button','Открыть версию','secondary');b.type='button';b.onclick=()=>openBackup(r.version);row.append(b);$('backup-list').append(row);
  }
  if(!x.rows.length)$('backup-list').append(el('p','История начнётся с первой копии или изменения настроек.','detail'));
  $('backup-page').textContent=(x.page+1)+' / '+x.pages;$('backup-prev').disabled=x.page===0;$('backup-next').disabled=x.page+1>=x.pages;
  $('backup-status').textContent='Версий в истории: '+x.count+' · текущая v'+x.currentVersion;
 });
}
function openBackup(version){
 if(!can('settings')||backupBusy)return;
 closeBackup();const seq=++backupDetailSeq;$('backup-status').textContent='Открываем версию…';
 rpc('adminInsights',{action:'backup_get',version},(e,x)=>{
  if(seq!==backupDetailSeq||!can('settings'))return;
  if(e||!x){$('backup-status').textContent='Версия недоступна.';return;}
  backupData=x;$('backup-detail').hidden=false;$('backup-title').textContent='Версия '+x.version+' → текущая '+x.current.version;
  $('backup-diff').replaceChildren(logLine('Модель',x.diff.model?'Изменилась':'Без изменений'),logLine('Тарифы',x.diff.tariffs.join(', ')||'Без изменений'),logLine('Стили',x.diff.styles.join(', ')||'Без изменений'));
  $('backup-style').replaceChildren();for(const s of settingsData?.styles||[]){const o=el('option',s.name);o.value=s.id;$('backup-style').append(o);}
  $('backup-scope').value='all';renderBackupValues();$('backup-status').textContent='Версия открыта. Настройки не изменены.';
 });
}
function renderBackupValues(){
 const x=backupData,scope=$('backup-scope').value,style=$('backup-style').value;
 $('backup-style-label').hidden=scope!=='style';
 const host=$('backup-values');host.replaceChildren();
 if(!x)return;
 if(scope==='all'||scope==='model')host.append(logLine('Модель: '+(x.settings.model||'Исходная конфигурация'),'Сейчас: '+(x.current.model||'Исходная конфигурация')));
 if(scope==='all'||scope==='tariffs')for(const t of x.settings.tariffs){const a=x.current.tariffs.find(v=>v.id===t.id);host.append(logLine(t.id.toUpperCase()+': '+t.stars+' ⭐ / '+t.rub+' ₽','Сейчас '+a.stars+' ⭐ / '+a.rub+' ₽ · в копии Stars '+(t.starsEnabled?'вкл.':'выкл.')+', рубли '+(t.rubEnabled?'вкл.':'выкл.')));}
 if(['all','styles','style'].includes(scope))for(const s of settingsData?.styles||[]){if(scope==='style'&&s.id!==style)continue;const row=logLine(s.name,'Сохранённое дополнение: '+(x.settings.styleExtras[s.id]||'—'));row.append(el('p','Текущее: '+(x.current.styleExtras[s.id]||'—'),'detail'));host.append(row);}
}
function backupAction(action,params,done){
 if(!can('settings')||backupBusy||settingsBusy)return;
 backupBusy=true;$('backup-status').textContent='Выполняется…';
 rpc('adminInsights',{action,...params},(e,x)=>{
  backupBusy=false;
  if(e||!x){$('backup-status').textContent='Операция не подтверждена. Проверь историю и актуальные настройки.';return;}
  done(x);
 });
}
function confirmBackup(text,fn){if(typeof tg?.showConfirm==='function')tg.showConfirm(text.slice(0,240),ok=>{if(ok)fn();});else if(window.confirm(text))fn();}
$('backup-create').onclick=()=>{
 if(!settingsData)return;const version=settingsData.version;
 confirmBackup('Сохранить копию текущей версии '+version+'?',()=>backupAction('backup_create',{expectedVersion:version,confirmed:true},()=>loadBackups(0)));
};
$('backup-refresh').onclick=()=>{closeBackup();loadBackups();};
$('backup-prev').onclick=()=>{closeBackup();loadBackups(Math.max(0,backupPage-1));};
$('backup-next').onclick=()=>{closeBackup();loadBackups(backupPage+1);};
$('backup-close').onclick=closeBackup;
$('backup-scope').onchange=renderBackupValues;$('backup-style').onchange=renderBackupValues;
$('backup-restore').onclick=()=>{
 const x=backupData;if(!x||!settingsData)return;
 const scope=$('backup-scope').value,style=$('backup-style').value;
 confirmBackup('Восстановить выбранное из v'+x.version+'? Текущая версия будет сохранена. Изменения действуют на новые операции.',()=>{
  if(backupData!==x)return;
  backupAction('backup_restore',{backupVersion:x.version,expectedVersion:x.current.version,scope,style,confirmed:true},r=>{closeBackup();renderSettings(r);$('settings-status').textContent='Восстановлено как новая версия '+r.version+'.';});
 });
};
$('backup-export').onclick=()=>{
 const x=backupData;if(!x)return;
 confirmBackup('Отправить JSON-копию v'+x.version+' в твой личный чат?',()=>backupAction('backup_export',{version:x.version,requestId:randomId(),confirmed:true},r=>{$('backup-status').textContent=r.duplicate?'Отправка уже запрошена.':'Копия отправлена в личный чат.';}));
};

let settingsData=null,settingsSeq=0,settingsBusy=false;
function settingsField(type,value,min,max){
 const x=document.createElement('input');x.type=type;if(type==='checkbox')x.checked=value;else{x.value=String(value);x.min=String(min);x.max=String(max);x.step='1';x.inputMode='numeric';}return x;
}
function settingsLabel(text,input){const label=el('label',text);label.append(input);return label;}
function renderStyleSettings(){
 const s=settingsData?.styles.find(x=>x.id===$('settings-style').value);
 $('settings-style-base').textContent=s?.base||'';$('settings-style-extra').value=s?.extra||'';
}
function renderSettings(x){
 settingsData=x;
 $('settings-revision').textContent='Версия '+x.version+(x.updatedAt?' · '+new Date(x.updatedAt).toLocaleString('ru-RU')+' · ID '+x.updatedBy:' · исходная конфигурация');
 $('settings-tariffs').replaceChildren();
 for(const t of x.tariffs){
  const card=el('section','','ops-line');card.append(el('strong',t.id.toUpperCase()+' · '+t.credits+' генераций'));
  const stars=settingsField('number',t.stars,1,100000),rub=settingsField('number',t.rub,1,100000),se=settingsField('checkbox',t.starsEnabled),re=settingsField('checkbox',t.rubEnabled);
  card.append(settingsLabel('Цена Stars',stars),settingsLabel('Цена ₽',rub),settingsLabel('Доступен за Stars',se),settingsLabel('Доступен за рубли',re));
  const btn=el('button','Сохранить тариф');btn.type='button';
  btn.onclick=()=>{
   const a=Number(stars.value),b=Number(rub.value);
   if(!Number.isInteger(a)||a<1||a>100000||!Number.isInteger(b)||b<1||b>100000){$('settings-status').textContent='Цена должна быть целым числом от 1 до 100000.';return;}
   confirmSetting('Сохранить '+t.id.toUpperCase()+': '+a+' Stars / '+b+' ₽? Только новые счета.',{section:'tariff',tariff:{id:t.id,stars:a,rub:b,starsEnabled:se.checked,rubEnabled:re.checked}});
  };card.append(btn);$('settings-tariffs').append(card);
 }
 $('settings-model-current').textContent='Активная модель изображения: '+x.effectiveModel+' · Responses: '+x.baseModel;
 $('settings-model').value=x.model;
 const selected=$('settings-style').value;$('settings-style').replaceChildren();
 for(const s of x.styles){const o=el('option',s.name);o.value=s.id;$('settings-style').append(o);}
 if(x.styles.some(s=>s.id===selected))$('settings-style').value=selected;
 renderStyleSettings();$('settings-status').textContent='Настройки загружены.';closeBackup();loadBackups(0);
}
function loadSettings(){
 if(!data||settingsBusy||backupBusy)return;
 closeBackup();backupSeq++;const seq=++settingsSeq;settingsData=null;$('settings-status').textContent='Загрузка настроек…';$('settings-tariffs').replaceChildren();
 rpc('adminInsights',{action:'settings'},(e,x)=>{
  if(seq!==settingsSeq||!data)return;
  if(e||!x){$('settings-status').textContent='Настройки недоступны.';return;}
  renderSettings(x);
 });
}
function confirmSetting(message,change){
 if(!data||!settingsData||settingsBusy||backupBusy)return;
 const expectedVersion=settingsData.version;
 const send=()=>{
  if(settingsBusy||backupBusy||!data||settingsData?.version!==expectedVersion)return;
  settingsBusy=true;$('settings-status').textContent='Сохраняем…';
  rpc('adminInsights',{action:'settings_save',confirmed:true,expectedVersion,...change},(e,x)=>{
   settingsBusy=false;
   if(e||!x){settingsData=null;$('settings-status').textContent=e?.parameters?.code==='MODEL_UNAVAILABLE'?'Модель недоступна. Настройка не сохранена.':'Результат не подтверждён. Загрузи настройки заново.';return;}
   renderSettings(x);$('settings-status').textContent='Сохранено. Применяется к новым операциям.';
  });
 };
 if(typeof tg?.showConfirm==='function')tg.showConfirm(message.slice(0,240),ok=>{if(ok)send();});else if(window.confirm(message))send();
}
$('settings-refresh').onclick=loadSettings;
$('settings-style').onchange=renderStyleSettings;
$('settings-model-save').onclick=()=>{
 const model=$('settings-model').value.trim();
 if(model&&!/^gpt-image-[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(model)){$('settings-status').textContent='Укажи ID модели gpt-image-…';return;}
 confirmSetting('Изменить модель изображения на '+(model||'исходную')+'? Новые генерации будут использовать её.',{section:'model',model});
};
$('settings-model-reset').onclick=()=>confirmSetting('Вернуть исходную модель?',{section:'model',model:''});
$('settings-style-save').onclick=()=>confirmSetting('Сохранить творческое дополнение выбранного стиля?',{section:'style',style:$('settings-style').value,extra:$('settings-style-extra').value});
$('settings-style-reset').onclick=()=>confirmSetting('Удалить творческое дополнение?',{section:'style',style:$('settings-style').value,extra:''});


let labData=null,labPreview=null,labInput=null,labBusy=false,labSeq=0,styleEditId=null,styleEditVersion=null;
let styleVariants=[],styleVariantsDirty=false;
function renderVariants(){
 const root=$('style-variants');root.replaceChildren();
 styleVariants.forEach((v,i)=>{
  const card=el('details','','variant-row'),summary=el('summary',v.name+(v.hidden?' · Скрыт':''));
  card.append(summary,el('p',v.id,'detail'));
  const name=el('input','');name.maxLength=60;name.value=v.name;name.setAttribute('aria-label','Название подстиля');name.oninput=()=>{v.name=name.value;styleVariantsDirty=true;summary.textContent=v.name+(v.hidden?' · Скрыт':'');};
  const prompt=el('textarea','');prompt.maxLength=1500;prompt.rows=4;prompt.value=v.prompt;prompt.setAttribute('aria-label','Промпт подстиля');prompt.oninput=()=>{v.prompt=prompt.value;styleVariantsDirty=true;};
  const hide=el('input','');hide.type='checkbox';hide.checked=v.hidden===true;hide.disabled=v.id==='auto';hide.onchange=()=>{v.hidden=hide.checked;styleVariantsDirty=true;summary.textContent=v.name+(v.hidden?' · Скрыт':'');};
  const label=el('label','','lab-check');label.append(hide,document.createTextNode(' Скрыть подстиль'));
  const actions=el('div','','variant-actions');
  for(const [delta,text] of [[-1,'↑ Выше'],[1,'↓ Ниже']]){
   const b=el('button',text,'secondary');b.type='button';b.disabled=i+delta<0||i+delta>=styleVariants.length;b.onclick=()=>{[styleVariants[i],styleVariants[i+delta]]=[styleVariants[i+delta],styleVariants[i]];styleVariantsDirty=true;renderVariants();};actions.append(b);
  }
  card.append(name,prompt,label,actions);root.append(card);
 });
 $('style-variant-add').disabled=styleVariants.length>=40;
}
$('style-variant-add').onclick=()=>{
 if(!styleEditId||labBusy||styleVariants.length>=40)return;
 let id;try{id='v_'+randomId().slice(0,8);}catch{return;}
 if(styleVariants.some(v=>v.id===id))return;
 styleVariants.push({id,name:'Новый образ',prompt:'',hidden:false});styleVariantsDirty=true;renderVariants();$('style-variants').lastElementChild.open=true;
};
function renderStyleRegistry(x){
 const list=$('style-registry-list');list.replaceChildren();
 for(const row of x.collection||[]){
  const card=el('div','','registry-row');
  const label=el('div','','registry-label');label.append(el('strong',row.name),el('p',row.id+' · '+(row.published?(row.publishedHidden?'Скрыт':'Опубликован'):'Не опубликован')+(row.hasDraft?' · Есть черновик':''),'detail'));
  const b=el('button','Изменить','secondary');b.type='button';b.onclick=()=>openStyleEditor(row.id);card.append(label,b);list.append(card);
 }
 $('style-registry-count').textContent=(x.collection||[]).filter(r=>r.id.startsWith('st_')).length+' / '+x.styleNewLimit+' дополнительных стилей';
}
function openStyleEditor(id){
 const row=labData?.collection?.find(x=>x.id===id);
 styleEditId=id;styleEditVersion=labData?.catalogVersion;
 $('style-editor').hidden=false;
 $('style-editor-title').textContent=row?'Редактирование стиля':'Новый стиль';
 $('style-editor-info').textContent=id+' · '+(row?.published?'В каталоге: '+row.publishedName:'Не опубликован');
 $('style-name').value=row?.name||'';$('style-description').value=row?.description||'';$('style-prompt').value=row?.prompt||'';
 $('style-hidden').checked=row?.hidden===true;$('style-order').value=row?.order??1000;$('style-price').value=row?.price??1;$('style-exclusive').checked=row?.exclusive===true;
 styleVariants=(row?.variants||[{id:'auto',name:'✨ На усмотрение ИИ',prompt:'Follow the published style and user creative direction. Choose a coherent visual concept.',hidden:false}]).map(v=>({...v}));styleVariantsDirty=false;renderVariants();
 setupStyleCovers(row);
 for(const key of ['style-test','style-publish','style-discard'])$(key).disabled=!row?.hasDraft;
}
function styleMutation(action,fields){
 if(!styleEditId||!labData||labBusy)return;
 if(styleEditVersion!==labData.catalogVersion){$('style-status').textContent='Каталог изменился. Открой стиль заново перед сохранением.';return;}
 $('style-status').textContent='Сохраняем…';
 labRequest(action,{id:styleEditId,expectedCatalogVersion:styleEditVersion,...fields},x=>{
  const id=styleEditId;renderLabState(x);
  if(x.collection?.some(row=>row.id===id))openStyleEditor(id);else{styleEditId=null;$('style-editor').hidden=true;}
  $('style-status').textContent=action==='lab_style_cover'?'Обложка опубликована.':action==='lab_style_cover_remove'?'Обложка убрана.':action==='lab_style_publish'?'Стиль опубликован.':action==='lab_style_discard'?'Черновик отменён.':'Черновик сохранён. Теперь можно протестировать или опубликовать.';
 });
}
$('style-new').onclick=()=>{if(!labData||labBusy)return;let id;try{id='st_'+randomId().slice(0,8);}catch{return;}openStyleEditor(id);$('style-editor').scrollIntoView({block:'start',behavior:'smooth'});};
$('style-save').onclick=()=>{
 const name=$('style-name').value.trim(),description=$('style-description').value.trim(),prompt=$('style-prompt').value.trim();
 if(!name||name.length>60||description.length>400||!prompt||prompt.length>6000){$('style-status').textContent='Заполни название и промпт в пределах лимитов.';return;}
 const order=Number($('style-order').value),hidden=$('style-hidden').checked,price=Number($('style-price').value),exclusive=$('style-exclusive').checked;
 if(!Number.isInteger(price)||price<1||price>5){$('style-status').textContent='Укажи стоимость от 1 до 5 кредитов.';return;}
 if(!Number.isInteger(order)||order<0||order>1000||styleVariantsDirty&&styleVariants.some(v=>!v.name.trim()||!v.prompt.trim())){$('style-status').textContent='Проверь порядок и заполни название и промпт каждого подстиля.';return;}
 styleMutation('lab_style_save',{name,description,prompt,hidden,order,price,exclusive,...(styleVariantsDirty?{variants:styleVariants}:{}),creating:!labData?.collection?.some(x=>x.id===styleEditId)});
};
$('style-test').onclick=()=>{
 if(!labData?.collection?.some(x=>x.id===styleEditId&&x.hasDraft))return;
 $('lab-style').value=styleEditId;labStyleChanged();$('lab-catalog-draft').checked=true;$('lab-compare-style').checked=true;labPresetChanged();$('lab-style').scrollIntoView({block:'center',behavior:'smooth'});$('style-status').textContent='Выбран сохранённый черновик. Создай предпросмотр A/B.';
};
// Cover uploads are cheap local crops, not generation jobs.
let coverSequence=0,coverSourceSequence=0,coverGallerySequence=0,coverImage=null,coverCursor=null,coverBusy=false;
function coverContext(){return {id:styleEditId,preset:$('style-cover-target').value,version:styleEditVersion};}
function sameCover(c){return !!data&&!!labData&&c.id===styleEditId&&c.preset===$('style-cover-target').value&&c.version===styleEditVersion&&!$('style-cover-section').hidden;}
function resetCoverSource(){
 coverSourceSequence++;coverImage=null;$('style-cover-file').value='';$('style-cover-source').replaceChildren();$('style-cover-crop').hidden=true;$('style-cover-save').disabled=true;
 $('style-cover-x').value='50';$('style-cover-y').value='50';
}
function setupStyleCovers(row){
 coverSequence++;coverGallerySequence++;resetCoverSource();
 $('style-cover-section').hidden=!row?.published;
 const target=$('style-cover-target');target.replaceChildren();const all=el('option','Общая обложка коллекции');all.value='';target.append(all);
 const published=labData?.styles?.find(x=>x.id===row?.id)?.publishedPresets||[];
 for(const v of published){const o=el('option',v.name);o.value=v.id;target.append(o);}
 const pick=$('style-cover-select'),empty=el('option','Не выбрана');empty.value='';pick.replaceChildren(empty);
 for(const w of row?.coverChoices||[]){const o=el('option',new Date(w.at).toLocaleString('ru-RU')+' · '+w.mid);o.value=w.mid;pick.append(o);}
 coverCursor=null;$('style-cover-more').disabled=false;$('style-cover-more').textContent='Загрузить работы';
 $('style-cover-current').hidden=true;$('style-cover-current').replaceChildren();$('style-cover-remove').disabled=true;
 $('style-cover-status').textContent='Статус обложки не проверен.';
 if(row?.published&&$('style-cover-section').open)loadStyleCover();
}
function loadStyleCover(){
 const c=coverContext(),seq=++coverSequence,box=$('style-cover-current');
 if(!c.id||$('style-cover-section').hidden)return;
 const valid=()=>seq===coverSequence&&sameCover(c);
 box.hidden=true;box.replaceChildren();$('style-cover-remove').disabled=true;
 $('style-cover-status').textContent='Проверяем обложку…';
 rpc('adminInsights',{action:'lab_style_cover_state',id:c.id,preset:c.preset},(e,x)=>{
  if(!valid())return;
  $('style-cover-status').textContent=e||!x?'Не удалось проверить обложку.':x.coverAvailable?'Обложка опубликована.':'Обложка ещё не назначена.';
  if(x?.coverAvailable){box.hidden=false;$('style-cover-remove').disabled=coverBusy;loadPrivatePreview({action:'lab_style_cover_preview',id:c.id,preset:c.preset},box,valid,()=>{},false,960,'adminInsights');}
 });
}
$('style-cover-section').ontoggle=()=>{if($('style-cover-section').open)loadStyleCover();};
$('style-cover-target').onchange=()=>{coverGallerySequence++;resetCoverSource();$('style-cover-select').value='';$('style-cover-more').disabled=false;loadStyleCover();};
$('style-cover-more').onclick=()=>{
 if(coverBusy||!labData)return;
 const seq=++coverGallerySequence,c=coverContext(),button=$('style-cover-more');button.disabled=true;button.textContent='Загрузка…';
 rpc('adminDashboard',{action:'member_gallery',cursor:coverCursor},(e,x)=>{
  if(seq!==coverGallerySequence||!sameCover(c))return;
  if(e||!Array.isArray(x?.items)){button.disabled=false;button.textContent='Повторить загрузку';return;}
  const pick=$('style-cover-select');
  for(const w of x.items){if(w.kind==='sticker_animation'||Array.from(pick.options).some(o=>o.value===w.mid))continue;const o=el('option',(w.title||'Работа')+' · '+new Date(w.at).toLocaleDateString('ru-RU'));o.value=w.mid;pick.append(o);}
  coverCursor=x.cursor||null;button.disabled=!coverCursor;button.textContent=coverCursor?'Ещё работы':'Все работы загружены';
 });
};
function paintCover(){
 if(!coverImage)return;
 const canvas=$('style-cover-canvas'),ctx=canvas.getContext('2d',{alpha:false}),w=coverImage.naturalWidth,h=coverImage.naturalHeight;
 const scale=Math.max(canvas.width/w,canvas.height/h),sw=canvas.width/scale,sh=canvas.height/scale;
 ctx.fillStyle='#201b29';ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.drawImage(coverImage,(w-sw)*Number($('style-cover-x').value)/100,(h-sh)*Number($('style-cover-y').value)/100,sw,sh,0,0,canvas.width,canvas.height);
 $('style-cover-x').disabled=w-sw<1;$('style-cover-y').disabled=h-sh<1;
}
function acceptCoverImage(img,valid){
 if(!valid())return;
 if(!img?.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>40000000){$('style-cover-status').textContent='Изображение повреждено или превышает 40 Мп.';return;}
 coverImage=img;try{paintCover();$('style-cover-crop').hidden=false;$('style-cover-save').disabled=coverBusy;$('style-cover-status').textContent='Кадрируй и подтверди публикацию.';}catch{$('style-cover-status').textContent='Не удалось подготовить изображение.';}
}
$('style-cover-x').oninput=$('style-cover-y').oninput=paintCover;
$('style-cover-file').onchange=()=>{
 const file=$('style-cover-file').files?.[0],c=coverContext();resetCoverSource();$('style-cover-select').value='';
 if(!file)return;
 if(file.size>20*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type)){$('style-cover-status').textContent='Выбери JPG, PNG или WebP до 20 МБ.';return;}
 const seq=coverSourceSequence,valid=()=>seq===coverSourceSequence&&sameCover(c),img=new Image(),url=URL.createObjectURL(file);
 $('style-cover-status').textContent='Подготавливаем фото…';
 img.onload=()=>{try{acceptCoverImage(img,valid);}finally{URL.revokeObjectURL(url);}};
 img.onerror=()=>{URL.revokeObjectURL(url);if(valid())$('style-cover-status').textContent='Не удалось открыть фото.';};img.src=url;
};
$('style-cover-select').onchange=()=>{
 const mid=$('style-cover-select').value,c=coverContext();resetCoverSource();if(!mid)return;
 const seq=coverSourceSequence,valid=()=>seq===coverSourceSequence&&sameCover(c),target=$('style-cover-source');
 $('style-cover-status').textContent='Загружаем работу…';
 loadPrivatePreview({action:'member_preview',mid},target,valid,()=>{
  if(!valid())return;const img=target.querySelector('img');if(img)acceptCoverImage(img,valid);else $('style-cover-status').textContent='Работа недоступна. Выбери другое фото.';
 },true);
};
function coverMutation(action,c,fields={}){
 if(coverBusy||labBusy||!sameCover(c))return;
 coverBusy=true;$('style-cover-save').disabled=true;$('style-cover-remove').disabled=true;
 $('style-cover-status').textContent='Сохраняем обложку…';
 rpc('adminInsights',{action,id:c.id,preset:c.preset,expectedCatalogVersion:c.version,confirmed:true,coverOnly:true,...fields},(e,x)=>{
  coverBusy=false;if(!sameCover(c))return;
  if(e||!x){$('style-cover-status').textContent='Сохранение не подтверждено. Проверь текущую обложку перед повтором.';$('style-cover-save').disabled=!coverImage;loadStyleCover();return;}
  resetCoverSource();$('style-cover-select').value='';loadStyleCover();
 });
}
$('style-cover-save').onclick=()=>{
 if(!coverImage||coverBusy||labBusy)return;
 const c=coverContext(),seq=coverSourceSequence,canvas=$('style-cover-canvas');let body='';
 try{for(const quality of [.9,.82,.72,.6,.48,.36]){const value=canvas.toDataURL('image/jpeg',quality);if(!value.startsWith('data:image/jpeg;base64,'))throw Error('JPEG');body=value.split(',')[1];if(body.length<=192*1024/3*4)break;}}catch{body='';}
 if(!body||body.length>192*1024/3*4){$('style-cover-status').textContent='Не удалось сжать обложку. Попробуй другое фото.';return;}
 confirmStyle('Опубликовать обложку для всех пользователей? Подтверди право показа и согласие изображённого человека.',()=>{if(seq===coverSourceSequence)coverMutation('lab_style_cover_upload',c,{body});});
};
$('style-cover-remove').onclick=()=>{const c=coverContext();confirmStyle('Убрать опубликованную обложку?',()=>coverMutation('lab_style_cover_remove',c));};
function loadStyleStats(){
 const days=Number($('style-stats-days').value);$('style-stats-list').replaceChildren(el('p','Загрузка статистики…','detail'));
 labRequest('lab_style_stats',{days},x=>{
  const root=$('style-stats-list');root.replaceChildren();
  for(const row of x.rows||[]){const c=labData?.collection?.find(v=>v.id===row.style),v=c?.variants?.find(p=>p.id===row.preset);const title=(c?.name||(row.style==='custom'?'Свои запросы':row.style))+' · '+(v?.name||(row.preset==='unknown'?'Образ не записан':row.preset==='custom'?'Свой вариант':row.preset));root.append(logLine(title,number(row.delivered)+' PNG · '+number(row.terminal)+' завершённых запросов'));}
  if(!root.children.length)root.append(el('p','Нет завершённых запросов за период.','detail'));
 });
}
$('style-stats-refresh').onclick=loadStyleStats;
function confirmStyle(text,run){if(typeof tg?.showConfirm==='function')tg.showConfirm(text,ok=>{if(ok)run();});else if(window.confirm(text))run();}
$('style-publish').onclick=()=>confirmStyle('Опубликовать сохранённый черновик для всех пользователей? Несохранённые правки формы не публикуются.',()=>styleMutation('lab_style_publish',{confirmed:true}));
$('style-discard').onclick=()=>confirmStyle('Отменить сохранённый черновик? Опубликованный вариант останется прежним.',()=>styleMutation('lab_style_discard',{confirmed:true}));
function labSelect(id,items,preferred){
 const e=$(id);e.replaceChildren();for(const item of items){const o=el('option',item.name);o.value=item.id;e.append(o);}
 if(items.some(x=>x.id===preferred))e.value=preferred;
}
function invalidateLabPreview(){
 labPreview=null;labInput=null;$('lab-prepare').disabled=true;$('lab-preview-info').textContent='Параметры изменились. Создай новый предпросмотр.';$('lab-prompt-a').textContent='';$('lab-prompt-b').textContent='';
}
function labStyleChanged(){
 const style=labData?.styles.find(x=>x.id===$('lab-style').value);if(!style)return;
 $('lab-extra').value=style.extra;$('lab-catalog-draft').checked=!style.published;$('lab-catalog-draft').disabled=!style.hasDraft||!style.published;labPresetChanged();
}
function labPresetChanged(){
 const style=labData?.styles.find(x=>x.id===$('lab-style').value);if(!style)return;
 const rows=$('lab-catalog-draft').checked?style.presets:style.publishedPresets;
 labSelect('lab-preset',rows?.length?rows:[{id:'',name:'Без пресета'}],$('lab-preset').value||'auto');invalidateLabPreview();
}
function renderLabState(x){
 const first=!labData,changed=!first&&labData.catalogVersion!==x.catalogVersion,selected=$('lab-style').value;labData=x;
 renderStyleRegistry(x);
 if(changed){labSelect('lab-style',x.styles,selected);labStyleChanged();}
 $('lab-source').textContent=x.source?'Исходник: сообщение '+x.source.messageId+' · '+new Date(x.source.at).toLocaleTimeString('ru-RU'):'Исходник не выбран. Пришли фото с подписью /lab_photo.';
 $('lab-budget').textContent=(x.paused?'⏸ Студия на паузе. ':'')+'Осталось тестовых запусков сегодня: '+x.remaining;
 if(first){
  labSelect('lab-style',x.styles,'magic');labSelect('lab-intensity',x.intensities,'medium');
  $('lab-model-a').value=x.activeModel;$('lab-model-b').value=x.activeModel;labStyleChanged();
 }
 renderLabSession(x.session);
 $('lab-prepare').disabled=!(labPreview&&x.source&&(!x.session||x.session.canPrepare)&&labPreview.version===x.version&&labPreview.catalogVersion===x.catalogVersion);
}
function loadLab(){
 if(!data||labBusy)return;
 const seq=++labSeq;$('lab-status').textContent='Загружаем лабораторию…';
 rpc('adminInsights',{action:'lab_state'},(e,x)=>{
  if(seq!==labSeq||!data)return;
  if(e||!x){$('lab-status').textContent='Лаборатория недоступна.';return;}
  renderLabState(x);$('lab-status').textContent='Данные обновлены.';
 });
}
function labForm(){
 return {style:$('lab-style').value,catalogDraft:$('lab-catalog-draft').checked,preset:$('lab-preset').value,intensity:$('lab-intensity').value,details:$('lab-details').value,extra:$('lab-extra').value,compareStyle:$('lab-compare-style').checked,modelA:$('lab-model-a').value.trim(),modelB:$('lab-model-b').value.trim()};
}
function showLabPreview(p){
 $('lab-preview-info').textContent=p.size+' · '+p.quality+' · '+(p.samePrompt?'Одинаковый промпт для A/B':p.catalogDraft?'Сравнение базового промпта':'Разные творческие дополнения')+' · версия '+p.version;
 $('lab-prompt-a').textContent=p.promptA;$('lab-prompt-b').textContent=p.promptB;
}
function labRequest(action,params,done){
 if(labBusy||!data)return;
 labBusy=true;$('lab-status').textContent='Выполняется…';
 rpc('adminInsights',{action,...params},(e,x)=>{
  labBusy=false;
  if(e||!x){$('lab-status').textContent='Операция не подтверждена. Обнови статус перед повтором.';if(action.startsWith('lab_style_'))$('style-status').textContent='Изменение не подтверждено. Проверь поля и лимиты, обнови лабораторию и открой стиль заново.';return;}
  done(x);
 });
}
$('lab-refresh').onclick=loadLab;
$('lab-style').onchange=labStyleChanged;
for(const id of ['lab-preset','lab-intensity','lab-details','lab-extra','lab-compare-style','lab-model-a','lab-model-b'])$(id).addEventListener('input',invalidateLabPreview);
$('lab-preview').onclick=()=>{
 const form=labForm();
 if(![form.modelA,form.modelB].every(x=>/^gpt-image-[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(x))){$('lab-status').textContent='Укажи корректные ID моделей.';return;}
 labRequest('lab_preview',form,x=>{
  if(JSON.stringify(form)!==JSON.stringify(labForm())){invalidateLabPreview();return;}
  labPreview=x;labInput=form;showLabPreview(x);
  $('lab-prepare').disabled=!(labData?.source&&(!labData.session||labData.session.canPrepare)&&x.version===labData.version&&x.catalogVersion===labData.catalogVersion);
  $('lab-status').textContent='Предпросмотр готов. Платных запросов не было.';
 });
};
for(const slot of ['a','b'])$('lab-check-'+slot).onclick=()=>{
 const model=$('lab-model-'+slot).value.trim();
 labRequest('lab_model_check',{model},x=>{
  $('lab-model-status').textContent=x.model+': '+(x.available?'доступна в каталоге; совместимость image tool не проверена':x.unconfirmed?'доступ не подтверждён':'недоступна или проверка отклонена (HTTP '+x.httpStatus+')');
  $('lab-status').textContent='Проверка каталога завершена без генерации.';
 });
};
$('lab-prepare').onclick=()=>{
 if(!labPreview||!labInput||!labData?.source)return;
 labRequest('lab_prepare',{...labInput,session:randomId(),sourceMessage:labData.source.messageId,expectedVersion:labPreview.version,expectedCatalogVersion:labPreview.catalogVersion},x=>{
  labData.session=x;renderLabSession(x);$('lab-prepare').disabled=true;$('lab-status').textContent='Эксперимент зафиксирован. Ни одна генерация не запущена.';
 });
};
const labLabels={new:'Не запущен',queued:'Задача принята',preparing:'Подготовка исходника',submitting:'Отправка OpenAI',submitted:'Ожидание OpenAI',delivering:'Отправка PNG',delivered:'PNG отправлен',failed:'Ошибка',uncertain:'Отправка не подтверждена',delivery_unknown:'Доставка не подтверждена',poll_paused:'Нужна проверка статуса',expired:'Срок проверки истёк'};
function confirmLabRun(session,slot){
 const r=session.runs[slot];if(labBusy||r.status!=='new')return;
 const model=slot==='a'?session.preview.modelA:session.preview.modelB;
 const start=()=>labRequest('lab_start',{session:session.id,slot,confirmed:true},x=>{session.runs[slot]=x;renderLabSession(session);$('lab-status').textContent='Запуск зарегистрирован. PNG придёт в личный чат; обнови статус позже.';loadLab();});
 const warning='Запустить один платный тест '+slot.toUpperCase()+' · '+model+'? Оплата OpenAI по тарифу API. Пользовательский баланс и настройки не меняются.';
 if(typeof tg?.showConfirm==='function')tg.showConfirm(warning.slice(0,240),ok=>{if(ok)start();});else if(window.confirm(warning))start();
}
function renderLabSession(s){
 const host=$('lab-results');host.replaceChildren();
 $('lab-session').textContent=s?'Эксперимент '+s.id.slice(0,8)+' · исходник '+s.sourceMessage+(s.preview.samePrompt?' · одинаковый промпт':' · сравнение промптов'):'Эксперимент ещё не создан.';
 if(!s)return;
 for(const slot of ['a','b']){
  const r=s.runs[slot],model=slot==='a'?s.preview.modelA:s.preview.modelB,card=el('section','','ops-line');
  card.append(el('strong',slot.toUpperCase()+' · '+model),el('p',labLabels[r.status]||r.status,'detail'));
  if(r.code)card.append(el('p','Код: '+r.code,'detail'));
  if(Number.isFinite(r.elapsedMs))card.append(el('p','До ответа: '+Math.round(r.elapsedMs/1000)+' сек. · Токены модели: '+(r.baseTokens>=0?number(r.baseTokens):'нет отчёта')+' · изображения: '+(r.imageTokens>=0?number(r.imageTokens):'нет отчёта'),'detail'));
  if(r.status==='new'&&s.canStart){
   const b=el('button','Запустить '+slot.toUpperCase());b.type='button';b.disabled=labData?.paused||labData?.remaining<1;b.onclick=()=>confirmLabRun(s,slot);card.append(b);
  }else if(['submitted','poll_paused'].includes(r.status)){
   const b=el('button','Проверить ответ OpenAI','secondary');b.type='button';b.onclick=()=>labRequest('lab_poll',{session:s.id,slot},()=>{loadLab();});card.append(b);
  }
  host.append(card);
 }
 if(s.runs.a.status==='delivered'&&s.runs.b.status==='delivered')host.append(el('p','Оба PNG доставлены. Сравни их в личном чате по меткам A/B.','detail'));
 const inspect=el('button','Показать зафиксированные промпты','secondary');inspect.type='button';inspect.onclick=()=>showLabPreview(s.preview);host.append(inspect);
}


let qualitySeq=0,qualityPage=0,qualityBusy=false,qualityAutoData=null;
const qualityReasons={face:'Не похоже на меня',anatomy:'Анатомия и пропорции',makeup:'Макияж и образ',style:'Не соответствует запросу',technical:'Технический сбой',other:'Другое'};
const qualityAutoLabels={face:'Черты лица',anatomy:'Анатомия и руки',makeup:'Макияж и образ',request:'Выполнение запроса',artifacts:'Артефакты'};
const qualityAutoFlags={ok:'без видимых замечаний',issue:'возможный недочёт',uncertain:'неуверенно',not_applicable:'не применимо'};
const qualityAutoStatuses={queued:'В очереди',running:'Подготовка',submitted:'AI проверяет',passed:'Без видимых замечаний',issues:'Возможные недочёты',uncertain:'Неуверенная оценка',failed:'Проверка не завершена',timeout:'Истекло ожидание'};
function renderQualityAuto(x){
 qualityAutoData=x||null;
 $('quality-auto-panel').hidden=!x||!can('settings');
 if(!x||!can('settings'))return;
 $('quality-auto-mode').value=x.settings.mode;
 $('quality-auto-limit').value=x.settings.limit;
 $('quality-auto-stats').textContent=x.model+' · сегодня: '+x.stats.attempts+'/'+x.settings.limit+' попыток, '+x.stats.checked+' оценено, '+x.stats.issues+' с замечаниями · '+x.stats.tokens+' токенов ('+x.stats.reported+' отчётов API)';
 $('quality-auto-rows').replaceChildren();
 for(const r of x.rows){
  const card=el('section','','ops-line');
  card.append(el('strong',qualityAutoStatuses[r.status]||r.status),el('p','Задача '+r.id+' · '+new Date(r.created_at).toLocaleString('ru-RU'),'detail'));
  if(r.flags)for(const [k,v] of Object.entries(r.flags))card.append(el('p',(qualityAutoLabels[k]||k)+': '+(qualityAutoFlags[v]||v),'detail'));
  card.append(el('p',r.base_tokens>=0?r.base_tokens+' токенов':'Токены не подтверждены','detail'));
  $('quality-auto-rows').append(card);
 }
 if(!x.rows.length)$('quality-auto-rows').append(el('p','Проверок пока нет.','detail'));
 $('quality-auto-save').disabled=false;
}
$('quality-auto-save').onclick=()=>{
 if(!qualityAutoData||qualityBusy||!can('settings'))return;
 const mode=$('quality-auto-mode').value,limit=Number($('quality-auto-limit').value),expectedVersion=qualityAutoData.settings.version;
 if(!Number.isInteger(limit)||limit<1||limit>100){$('quality-auto-status').textContent='Лимит: от 1 до 100.';return;}
 const start=()=>{
  if(qualityBusy)return;
  qualityBusy=true;$('quality-auto-save').disabled=true;$('quality-auto-status').textContent='Сохраняем…';
  rpc('adminInsights',{action:'quality_auto_save',mode,limit,expectedVersion,confirmed:true},(e,x)=>{
   qualityBusy=false;$('quality-auto-save').disabled=false;
   if(e||!x){$('quality-auto-status').textContent='Не подтверждено. Обнови данные перед повтором.';return;}
   renderQualityAuto(x);$('quality-auto-status').textContent='Настройки сохранены.';
  });
 };
 const warning=mode==='all'?'Включить платные API-проверки для всех пользователей, максимум '+limit+' в сутки?':mode==='admins'?'Оставить проверки только для владельцев, максимум '+limit+' в сутки?':'Выключить новые AI-проверки?';
 if(typeof tg?.showConfirm==='function')tg.showConfirm(warning,ok=>{if(ok)start();});else if(window.confirm(warning))start();
};
function loadQuality(page=qualityPage){
 if(!data||qualityBusy)return;
 const seq=++qualitySeq;$('quality-status').textContent='Загрузка…';
 rpc('adminInsights',{action:'quality_list',filter:$('quality-filter').value,page},(e,x)=>{
  if(seq!==qualitySeq||!data)return;
  if(e||!x){$('quality-status').textContent='Отзывы недоступны.';return;}
  qualityPage=x.page;renderQualityAuto(x.automatic);
  $('quality-summary').replaceChildren(logLine('Средняя оценка: '+(x.stats.average==null?'нет оценок':Number(x.stats.average).toFixed(2)+' / 5'),number(x.stats.ratings)+' оценок · '+number(x.stats.low||0)+' оценок 1–2'));
  if(x.compensation)$('quality-summary').append(logLine('Автовозвраты: '+number(x.compensation.credits)+' генераций',number(x.compensation.count)+' подтверждённых операций за всё время'));
  $('quality-auto-refunds').replaceChildren();
  for(const r of x.compensationRecent||[])$('quality-auto-refunds').append(logLine('Автовозврат +'+r.delta+' · задача '+r.reference,new Date(r.created_at).toLocaleString('ru-RU')));
  if(!(x.compensationRecent||[]).length)$('quality-auto-refunds').append(el('p','Автовозвратов пока нет.','detail'));
  $('quality-styles').replaceChildren();
  for(const s of x.styles)$('quality-styles').append(logLine(s.style,Number(s.average).toFixed(2)+' / 5 · '+s.ratings+' оценок'));
  $('quality-cases').replaceChildren();
  for(const r of x.rows){
   const card=el('section','','ops-line');card.append(el('strong',qualityReasons[r.reason]||r.reason),el('p','ID '+r.user_id+' · задача '+r.mid+' · '+r.style+' · '+new Date(r.created_at).toLocaleString('ru-RU'),'detail'),el('p',r.rating?'Оценка: '+r.rating+' / 5':'Без оценки','detail'));
   if(r.comment)card.append(el('p',r.comment));
   card.append(el('p',r.effective_status==='compensated'?(r.compensation_source==='automatic_technical'?'Автоматический возврат за технический сбой':'Компенсация начислена'):r.effective_status==='closed'?'Закрыто без компенсации':'На рассмотрении','detail'));
   if(r.effective_status==='open')for(const [label,decision] of [['🎁 Вернуть списанные кредиты','compensate'],['Закрыть без компенсации','close']]){
    if(!can(decision==='close'?'quality_close':'quality_compensate'))continue;
    const b=el('button',label,decision==='close'?'secondary':'');b.type='button';b.onclick=()=>resolveQuality(r,decision);card.append(b);
   }
   $('quality-cases').append(card);
  }
  if(!x.rows.length)$('quality-cases').append(el('p','Нет обращений в этой категории.','detail'));
  $('quality-page').textContent=(x.page+1)+' / '+x.pages;$('quality-prev').disabled=x.page===0;$('quality-next').disabled=x.page+1>=x.pages;
  $('quality-status').textContent='Обращений: '+x.count;
 });
}
function resolveQuality(row,decision){
 if(qualityBusy||!data)return;
 const start=()=>{if(qualityBusy||!data)return;qualityBusy=true;$('quality-status').textContent='Проверяем решение…';
  rpc('adminInsights',{action:'quality_resolve',id:row.id,decision,confirmed:true},(e,x)=>{
   qualityBusy=false;
   if(e||!x){$('quality-status').textContent='Решение не подтверждено. Компенсация возможна только при подтверждённом расходе. Обнови список.';return;}
   loadQuality();
  });
 };
 const text=decision==='compensate'?'Вернуть списанные кредиты пользователю '+row.user_id+' за задачу '+row.mid+'?':'Закрыть жалобу '+row.mid+' без компенсации?';
 if(typeof tg?.showConfirm==='function')tg.showConfirm(text.slice(0,240),ok=>{if(ok)start();});else if(window.confirm(text))start();
}
$('quality-refresh').onclick=()=>loadQuality();
$('quality-filter').onchange=()=>loadQuality(0);
$('quality-prev').onclick=()=>loadQuality(Math.max(0,qualityPage-1));
$('quality-next').onclick=()=>loadQuality(qualityPage+1);


let noticeSeq=0,noticePage=0,noticeBusy=false,noticeData=null;
const noticeKinds=['purchase','registration','complaint','error','daily'];
function noticeLoad(page=noticePage){
 if(!data||noticeBusy)return;
 const seq=++noticeSeq;$('notice-status').textContent='Загрузка…';
 rpc('adminInsights',{action:'notice_list',type:$('notice-type').value,unread:$('notice-unread').checked,page},(e,x)=>{
  if(seq!==noticeSeq||!data)return;
  if(e||!x){$('notice-status').textContent='События недоступны.';return;}
  noticeData=x;noticePage=x.page;
  $('notice-badge').textContent=x.unread?'('+number(x.unread)+')':'';
  $('notice-summary').replaceChildren(logLine('Непрочитанных: '+number(x.unread),'За последние 30 дней'));
  $('notice-list').replaceChildren();
  for(const r of x.rows){
   const row=logLine((r.read_at?'':'● ')+r.text,new Date(r.at).toLocaleString('ru-RU')+(r.critical?' · критическая категория':'')+(r.push_status==='claimed'?' · отправка не подтверждена':r.push_status==='sent'?' · сообщение отправлено':''));
   if(!r.read_at){const b=el('button','Прочитано','secondary');b.type='button';b.onclick=()=>noticeAction('notice_read',{ids:[r.id]});row.append(b);}
   if(r.type==='complaint'||r.type==='error'){const b=el('button',r.type==='complaint'?'К жалобам':'К журналу ошибок','secondary');b.type='button';b.onclick=()=>selectTab(r.type==='complaint'?'quality':'technical');row.append(b);}
   $('notice-list').append(row);
  }
  if(!x.rows.length)$('notice-list').append(el('p','Нет событий по фильтру.','detail'));
  for(const k of noticeKinds)$('notice-pref-'+k).checked=x.prefs[k]>0;
  $('notice-save').disabled=false;
  $('notice-read-page').disabled=!x.rows.some(r=>!r.read_at);
  $('notice-page').textContent=(x.page+1)+' / '+x.pages;$('notice-prev').disabled=x.page===0;$('notice-next').disabled=x.page+1>=x.pages;
  $('notice-status').textContent='Событий: '+x.count;
 });
}
function noticeAction(action,params){
 if(!data||noticeBusy)return;
 noticeBusy=true;$('notice-status').textContent='Сохраняем…';
 rpc('adminInsights',{action,...params},(e,x)=>{
  noticeBusy=false;
  if(e||!x){$('notice-status').textContent='Не подтверждено. Обнови данные.';return;}
  noticeLoad();
 });
}
$('notice-refresh').onclick=()=>noticeLoad();
$('notice-type').onchange=()=>noticeLoad(0);
$('notice-unread').onchange=()=>noticeLoad(0);
$('notice-prev').onclick=()=>noticeLoad(Math.max(0,noticePage-1));
$('notice-next').onclick=()=>noticeLoad(noticePage+1);
$('notice-read-page').onclick=()=>{const ids=noticeData?.rows.filter(r=>!r.read_at).map(r=>r.id)||[];if(ids.length)noticeAction('notice_read',{ids});};
$('notice-save').onclick=()=>{
 if(!noticeData)return;
 const input={confirmed:true,expectedVersion:noticeData.prefs.version};
 for(const k of noticeKinds)input[k]=$('notice-pref-'+k).checked;
 noticeAction('notice_settings',input);
};


let staffSeq=0,staffLookupSeq=0,staffBusy=false,staffTarget=null;
const roleNames={owner:'Владелец',administrator:'Администратор',moderator:'Модератор',support:'Поддержка',none:'Нет доступа'};
function can(right){return Array.isArray(data?.access?.rights)&&data.access.rights.includes(right);}
function applyRole(){
 const name=data?.access?.role;
 $('status').textContent='Роль: '+(roleNames[name]||'—')+' · '+new Date(data.generatedAt).toLocaleTimeString('ru-RU');
 const buttons=[...document.querySelectorAll('[data-tab]')];
 for(const b of buttons)b.hidden=!can(b.dataset.tab);
 let active=buttons.find(b=>b.getAttribute('aria-pressed')==='true'&&!b.hidden);
 if(!active)active=buttons.find(b=>!b.hidden);
 for(const b of buttons)b.setAttribute('aria-pressed',String(b===active));
 for(const p of document.querySelectorAll('[data-panel]'))p.hidden=p.dataset.panel!==active?.dataset.tab;
 $('control-title').closest('section').hidden=!can('pause');
 $('export-report').closest('section').hidden=!can('export');
 $('api-cost-reconcile').hidden=name!=='owner';
 if(active?.dataset.tab==='casework')loadCasework();
 if(active?.dataset.tab==='video')heliLoad();
}
function loadTechnical(){
 const seq=++insightsSeq;
 rpc('adminInsights',{action:'support_errors'},(e,x)=>{
  if(seq!==insightsSeq||!data||!can('technical'))return;
  $('error-log').replaceChildren();$('error-count').textContent='';
  if(e||!x){$('error-log').append(el('p','Журнал недоступен.','detail'));return;}
  $('error-count').textContent='('+number(x.errorCount)+')';
  for(const a of x.errors)$('error-log').append(logLine(a.code,'ID '+a.user_id+' · задача '+a.mid+' · '+new Date(a.created_at).toLocaleString('ru-RU')));
  if(!x.errors.length)$('error-log').append(el('p','Новых записей нет.','detail'));
 });
}
function loadStaff(){
 if(!can('staff')||staffBusy)return;
 const seq=++staffSeq;
 rpc('adminInsights',{action:'staff_list'},(e,x)=>{
  if(seq!==staffSeq||!can('staff'))return;
  if(e||!x){$('staff-status').textContent='Список недоступен.';return;}
  $('staff-owners').replaceChildren(el('p','Защищённые владельцы: '+x.owners.join(', '),'detail'));
  for(const id of ['staff-list','staff-roles-log','staff-action-log'])$(id).replaceChildren();
  for(const r of x.staff){const row=logLine('ID '+r.target_id,roleNames[r.role]+' · версия '+r.version);const b=el('button','Изменить','secondary');b.type='button';b.onclick=()=>{$('staff-target').value=String(r.target_id);lookupStaff();};row.append(b);$('staff-list').append(row);}
  if(!x.staff.length)$('staff-list').append(el('p','Сотрудники ещё не назначены.','detail'));
  for(const r of x.roles)$('staff-roles-log').append(logLine('ID '+r.target_id+' → '+roleNames[r.role],'Владелец '+r.actor_id+' · '+new Date(r.created_at).toLocaleString('ru-RU')));
  for(const r of x.audit)$('staff-action-log').append(logLine(r.action+(r.target?' · '+r.target:''),'ID '+r.actor_id+' · '+new Date(r.created_at).toLocaleString('ru-RU')));
 });
}
function lookupStaff(){
 if(!can('staff')||staffBusy)return;
 const target=Number($('staff-target').value.trim());
 staffTarget=null;$('staff-save').disabled=true;
 if(!Number.isSafeInteger(target)||target<=0){$('staff-status').textContent='Укажи Telegram ID.';return;}
 const seq=++staffLookupSeq;
 rpc('adminInsights',{action:'staff_lookup',target},(e,x)=>{
  if(seq!==staffLookupSeq||!can('staff'))return;
  if(e||!x){$('staff-status').textContent='Пользователь не найден или является защищённым владельцем. Сначала /start.';return;}
  if(Number($('staff-target').value)!==target)return;
  staffTarget=x;$('staff-current').textContent='Текущая роль: '+roleNames[x.role]+' · версия '+x.version;$('staff-role').value=x.role;$('staff-save').disabled=false;
 });
}
$('staff-target').oninput=()=>{staffLookupSeq++;staffTarget=null;$('staff-save').disabled=true;$('staff-current').textContent='';};
$('staff-lookup').onclick=lookupStaff;
$('staff-save').onclick=()=>{
 if(!can('staff')||staffBusy||!staffTarget)return;
 const target=staffTarget.target,role=$('staff-role').value,expectedVersion=staffTarget.version,requestId=randomId();
 const start=()=>{
  if(!can('staff')||staffBusy||staffTarget?.target!==target||staffTarget?.version!==expectedVersion)return;
  staffBusy=true;$('staff-save').disabled=true;
  rpc('adminInsights',{action:'staff_change',target,role,expectedVersion,requestId,confirmed:true},(e,x)=>{
   staffBusy=false;staffTarget=null;
   $('staff-status').textContent=e||!x?'Решение не подтверждено. Проверь текущую роль.':'Роль сохранена.';
   loadStaff();lookupStaff();
  });
 };
 const text='ID '+target+': '+roleNames[role]+'?';
 if(typeof tg?.showConfirm==='function')tg.showConfirm(text,ok=>{if(ok)start();});else if(window.confirm(text))start();
};

function selectTab(name){
 if(!can(name))return;
 if(giftSending||pendingGift||pauseSending||marketingBusy||settingsBusy||labBusy||qualityBusy||noticeBusy||staffBusy||backupBusy)return;
 for(const b of document.querySelectorAll('[data-tab]'))b.setAttribute('aria-pressed',String(b.dataset.tab===name));
 for(const p of document.querySelectorAll('[data-panel]'))p.hidden=p.dataset.panel!==name;
 if(name==='members'&&data&&!directory)loadDirectory(0,searchQuery);
 if(name==='settings'&&data)loadSettings();
 if(name==='lab'&&data)loadLab();
 if(name==='video'&&data)heliLoad();
 if(name==='quality'&&data)loadQuality(0);
 if(name==='notices'&&data)noticeLoad(0);
 if(name==='staff')loadStaff();
 if(name==='technical'&&!can('finance'))loadTechnical();
 if(name==='casework')loadCasework();
}
async function loadCasework(){
 if(!can('casework'))return;
 const root=$('casework-list'),requests=$('casework-erasure'),status=$('casework-status');
 status.textContent='Загружаем обращения…';root.replaceChildren();requests.replaceChildren();
 try{
  const x=await studioRpc({action:'admin_casework_list'});
  const save=async input=>{
   try{await studioRpc({...input,confirmed:true});loadCasework();}
   catch(error){status.textContent=error?.message||'Обновление не подтверждено.';}
  };
  for(const t of x.tickets){
   const card=logLine(t.statusLabel+' · ID '+t.userId,t.body);
   if(t.mid)card.append(el('p','Задача '+t.mid,'detail'));
   const reply=el('textarea','');reply.maxLength=1500;reply.value=t.reply;reply.setAttribute('aria-label','Ответ пользователю '+t.userId);
   const send=el('button','Сохранить ответ','secondary'),close=el('button','Ответить и закрыть','secondary');
   send.type=close.type='button';
   const answer=closed=>save({action:'admin_casework_reply',userId:t.userId,id:t.id,version:t.version,reply:reply.value,close:closed});
   send.onclick=()=>answer(false);close.onclick=()=>answer(true);card.append(reply,send,close);root.append(card);
  }
  for(const r of x.requests){
   const card=logLine(retentionLabels[r.scope]+' · ID '+r.user_id,(r.status==='pending'?'Ожидает рассмотрения':'Рассмотрено')+' · '+r.estimate+' записей');
   if(r.status==='pending'){
    const mark=el('button','Отметить рассмотренным','secondary');mark.type='button';
    mark.onclick=()=>save({action:'admin_casework_review',userId:r.user_id,id:r.id});card.append(mark);
   }
   requests.append(card);
  }
  if(!x.tickets.length)root.append(el('p','Обращений пока нет.','detail'));
  if(!x.requests.length)requests.append(el('p','Запросов пока нет.','detail'));
  status.textContent='';
 }catch{status.textContent='Очередь обращений временно недоступна.';}
}
async function loadOffers(input={action:'admin_offer_list'}){
 if(!can('settings'))return;
 const status=$('offer-status'),root=$('offer-list');
 try{
  const x=await studioRpc(input);root.replaceChildren();
  for(const o of x.offers)root.append(logLine(o.code+' · +'+o.credits+' кр.',
   (o.enabled?'Доступен':'Отключён')+' · '+o.kind+' · до '+new Date(o.expires_at).toLocaleDateString('ru-RU')));
  status.textContent=x.offers.length?'':'Предложений пока нет.';
 }catch{status.textContent='Операция с предложением не подтверждена.';}
}
$('casework-refresh').onclick=loadCasework;
$('settings-offers').ontoggle=()=>{if($('settings-offers').open)loadOffers();};
$('offer-kind').onchange=()=>{$('offer-price-wrap').hidden=$('offer-kind').value!=='tariff';};
$('offer-save').onclick=()=>loadOffers({action:'admin_offer_draft',kind:$('offer-kind').value,code:$('offer-code').value,
 credits:Number($('offer-credits').value),limit:Number($('offer-uses').value),days:Number($('offer-days').value),
 amount:Number($('offer-amount').value),currency:$('offer-currency').value});
for(const b of document.querySelectorAll('[data-tab]'))b.addEventListener('click',()=>selectTab(b.dataset.tab));
function loadDirectory(page=directoryPage,query=searchQuery){
 if(!data||giftSending||pendingGift)return;
 const seq=++directorySeq;closeGift();closeUserCard();
 $('directory-status').textContent='Поиск в базе…';$('search-submit').disabled=true;$('prev').disabled=true;$('next').disabled=true;
 rpc('adminDirectory',{page,query},(e,x)=>{
  if(seq!==directorySeq||!data)return;
  $('search-submit').disabled=false;
  if(e||!x){$('directory-status').textContent='Не удалось загрузить список. Проверь запрос и повтори.';return;}
  directory=x;directoryPage=x.page;searchQuery=query;
  $('coverage').textContent='Найдено: '+number(x.count)+' · На странице: '+x.users.length;
  $('directory-status').textContent='Username в индексе: '+number(x.coverage.indexed)+' из '+number(x.coverage.total)+'. Имена обновляются при обращении к боту; поиск по ID доступен для всех известных пользователей.';
  $('page').textContent=(x.page+1)+' / '+x.pages;$('prev').disabled=x.page===0;$('next').disabled=x.page+1>=x.pages;
  renderUsers();
 });
}
function closeUserCard(){cardSeq++;cardTarget=null;cardUser=null;$('user-card').hidden=true;$('user-card-content').replaceChildren();$('user-card-gift').hidden=true;}
function openUserCard(target){
 if(!data||giftSending||pendingGift)return;
 const seq=++cardSeq;cardTarget=target;cardUser=null;$('user-card').hidden=false;$('user-card-gift').hidden=true;$('user-card-title').textContent='Карточка · '+target;
 const content=$('user-card-content');content.replaceChildren(el('p','Загрузка…','detail'));
 rpc('adminUserCard',{target},(e,x)=>{
  if(seq!==cardSeq||!data||cardTarget!==target)return;
  content.replaceChildren();if(e||!x){content.append(el('p','Карточка недоступна.','detail'));return;}
  const u=x.user;cardUser=u;$('user-card-title').textContent=(u.username?'@'+u.username:'Пользователь')+' · '+u.id;
  content.append(logLine('Баланс: '+(u.admin?'∞':number(u.total)),'Бесплатные '+number(u.free)+' · Кошелёк '+number(u.paid)),logLine('Генерации','Запусков '+number(x.started)+' · Готово '+number(u.completed)),logLine('Рассылки',x.news?'Подписан':'Не подписан'));
  if(x.lastJob)content.append(logLine('Последняя задача: '+x.lastJob.stage,(x.lastJob.code||'')+' · '+new Date(x.lastJob.updated).toLocaleString('ru-RU')));
  function section(title,rows,render){content.append(el('h3',title));if(!rows?.length)content.append(el('p',rows===null?'Данные недоступны.':'Записей нет.','detail'));else for(const r of rows)content.append(render(r));}
  section('Покупки · последние 20',x.purchases,r=>logLine(r.amount==null?'Сумма неизвестна':money(r.source,r.amount),r.delta+' ген. · '+new Date(r.created_at).toLocaleString('ru-RU')));
  section('Операции кошелька · последние 20',x.wallet,r=>logLine((r.delta>0?'+':'')+r.delta+' · '+r.kind,r.source+' · '+new Date(r.created_at).toLocaleString('ru-RU')));
  section('Подарки · последние 20',x.gifts,r=>logLine('+'+r.count+' генераций',new Date(r.at).toLocaleString('ru-RU')+' · '+r.source));
  section('Ошибки · последние 15 за 30 дней',x.errors,r=>logLine(r.code,r.mid+' · '+new Date(r.created_at).toLocaleString('ru-RU')));
  $('user-card-gift').hidden=u.admin||!can('gift');
 });
 $('user-card').scrollIntoView({block:'start',behavior:'smooth'});
}
$('user-card-close').onclick=closeUserCard;
$('user-card-gift').onclick=()=>{if(cardUser)openGift(cardUser);};
$('search-submit').onclick=()=>loadDirectory(0,$('search').value.trim());
$('search-clear').onclick=()=>{$('search').value='';loadDirectory(0,'');};
$('search').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();loadDirectory(0,$('search').value.trim());}});

$('refresh').addEventListener('click',()=>load());
$('prev').addEventListener('click',()=>loadDirectory(Math.max(0,directoryPage-1)));
$('next').addEventListener('click',()=>loadDirectory(directoryPage+1));
$('back').addEventListener('click',()=>{if(tg)tg.close();});
const memberMode=new URLSearchParams(location.search).get('view')==='profile';
let memberBusy=false,memberData=null,memberSeq=0,memberGallerySeq=0,memberGalleryObserver=null,memberPreviewQueue=[],memberPreviewActive=false,memberVersionFilter=null;
const memberLabels={purchase:'Покупка',payment_refund:'Возврат платежа',referral_bonus:'Бонус за приглашение',promo_bonus:'Промокод',quality_compensation:'Компенсация',generation:'Генерация',preflight_restore:'Возврат до отправки'};
function memberTab(name){
 if(name!=='works'){closeGalleryViewer();clearPackContents();}else if(!packBusy)loadStickerPacks();
 if(name==='catalog'&&memberData)renderStyleCatalog();
 if(name==='more'&&memberData&&!memberBusy)loadMemberPreferences();
 if(name==='wallet'&&memberData&&!memberBusy){if(walletMethod==='rub')loadRubShop();else loadWalletShop();}
 for(const b of document.querySelectorAll('[data-member-tab]'))b.setAttribute('aria-pressed',String(b.dataset.memberTab===name));
 for(const p of document.querySelectorAll('[data-member-panel]'))p.hidden=p.dataset.memberPanel!==name;
 if(name==='works'&&memberData)renderMemberGallery();
 if(name==='home')studioShowLanding();
}
// The member's landing and workspace are independent views; switching never discards
// files, selected mode, prompt, references or the active/pending generation.
let studioWorkspaceVisited=false,landingPreviewSeq=0,landingPreviewKey=null,landingPreviewLoading=false;
function studioShowLanding(){
 $('studio-landing').hidden=false;$('studio-workspace').hidden=true;
 $('studio-continue').hidden=!studioWorkspaceVisited;
 if(memberData)renderStudioLandingPreview();
 if(memberMode)window.scrollTo(0,0);
}
function studioOpenWorkspace(){
 studioWorkspaceVisited=true;$('studio-continue').hidden=false;
 $('studio-landing').hidden=true;$('studio-workspace').hidden=false;
 $('studio-workspace-mode').textContent=studioLabels[studioMode];
 if(memberMode)window.scrollTo(0,0);
}
function renderStudioLandingPreview(){
 // Only published catalog samples may appear here; never use private member history.
 const styles=memberData?.catalog??[];
 const style=styles.find(x=>x.id==='magic'&&(x.sampleAvailable||x.presets?.some(p=>p.sampleAvailable)))??styles.find(x=>x.sampleAvailable||x.presets?.some(p=>p.sampleAvailable));
 const sample=$('studio-landing-sample'),preview=$('studio-landing-preview');
 if(!style){++landingPreviewSeq;landingPreviewKey=null;landingPreviewLoading=false;sample.hidden=true;$('studio-landing-hero').classList.remove('has-example');preview.replaceChildren();return;}
 const preset=style.sampleAvailable?null:style.presets.find(p=>p.sampleAvailable);
 const key=style.id+'|'+(preset?.id??'');
 if(key===landingPreviewKey&&(landingPreviewLoading||preview.querySelector('img')))return;
 landingPreviewKey=key;landingPreviewLoading=true;const seq=++landingPreviewSeq;
 sample.hidden=true;$('studio-landing-hero').classList.remove('has-example');preview.replaceChildren();
 $('studio-landing-caption').textContent=style.title+(preset?' · '+preset.name:'');
 loadPrivatePreview({action:'member_catalog_preview',style:style.id,...(preset?{preset:preset.id}:{})},preview,()=>seq===landingPreviewSeq&&preview.isConnected,()=>{
  if(seq!==landingPreviewSeq)return;
  landingPreviewLoading=false;const img=preview.querySelector('img');sample.hidden=!img;$('studio-landing-hero').classList.toggle('has-example',!!img);
  if(img)img.alt='Опубликованный пример: '+$('studio-landing-caption').textContent;
 },false,540);
}
function memberButtons(disabled){
 for(const b of document.querySelectorAll('#member-cabinet button'))if(b.id!=='member-back'&&!b.dataset.memberTab)b.disabled=disabled;
 // A generic UI refresh must not re-enable a missing/stale quote or a paused job.
 studioSyncAvailability();
}
function memberSend(input,closeAfter=false){
 if(!memberData||memberBusy)return;
 memberBusy=true;memberButtons(true);$('member-action-status').textContent='Отправляем в чат…';
 rpc('adminDashboard',input,(e,x)=>{
  memberBusy=false;memberButtons(false);
  if(e||!x?.sent){$('member-action-status').textContent=e?.parameters?.code==='MEMBER_SEND_BUSY'?'Недавняя отправка уже обрабатывается. Проверь чат.':'Отправка не подтверждена. Проверь чат, прежде чем повторять.';return;}
  $('member-action-status').textContent='Готово! Проверь личный чат с ботом.';
  if(closeAfter)tg?.close();
 });
}
// Previews are private, fetched only through authenticated SDK calls.
function resetMemberGallery(){
 closeGalleryViewer();memberGallerySeq++;memberGalleryObserver?.disconnect();memberGalleryObserver=null;memberPreviewQueue=[];clearGalleryDownload();
}
// A thumbnail is loaded first; legacy PNGs may arrive in bounded chunks.
const PREVIEW_TYPES=['image/png','image/jpeg','image/webp','image/gif'];
const PREVIEW_MAX_BYTES=10*1024*1024,PREVIEW_ANIMATION_BYTES=20*1024*1024,PREVIEW_CHUNK_BYTES=192*1024;
function loadPrivatePreview(input,target,isCurrent,done=()=>{},keepDecoded=false,previewSize=768,endpoint='adminDashboard'){
 let offset=0,total=null,mime=null,parts=[],finished=false,busyRetries=0;
 const limit=input.animation===true?PREVIEW_ANIMATION_BYTES:PREVIEW_MAX_BYTES;
 const finish=()=>{if(finished)return;finished=true;parts=[];done();};
 function unavailable(){
  if(!isCurrent()){finish();return;}
  const reason=target.dataset.previewError;
  const message=reason==='PREVIEW_TOO_LARGE'?'Файл превышает лимит предпросмотра. Получи его в чате.':reason==='PREVIEW_FORMAT'?'Не поддерживается формат предпросмотра.':reason==='TIMEOUT'?'Загрузка прервана. Попробуй ещё раз.':'Превью недоступно';
  const label=el('span',message,'detail'),retry=el('button','Повторить','preview-retry');
  retry.type='button';retry.onclick=()=>loadPrivatePreview(input,target,isCurrent,()=>{},keepDecoded,previewSize,endpoint);
  target.replaceChildren(label,retry);finish();
 }
 // Convert the assembled file to a stable data URL before decoding whenever
 // full pixels or animation must survive the loader. Never revoke an image URL
 // that is still in use, and never rasterize GIFs onto a static canvas.
 function displayBlob(blob){
  const reader=new FileReader();
  reader.onload=()=>{if(!isCurrent()){finish();return;}if(typeof reader.result!=='string'){unavailable();return;}display(reader.result);};
  reader.onerror=()=>{target.dataset.previewError='PREVIEW_READ_FAILED';unavailable();};
  try{reader.readAsDataURL(blob);}catch{unavailable();}
 }
 function display(src){
  if(!isCurrent()){finish();return;}
  const img=el('img','');img.alt='Предпросмотр работы';img.decoding='async';
  img.onload=()=>{
   if(!isCurrent()){finish();return;}
   if(!keepDecoded&&mime!=='image/gif'&&!src.startsWith('data:image/gif'))try{
    const scale=Math.min(1,previewSize/Math.max(img.naturalWidth,img.naturalHeight));
    if(scale<1){
     const canvas=document.createElement('canvas');
     canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
     const ctx=canvas.getContext('2d',{alpha:true});ctx.drawImage(img,0,0,canvas.width,canvas.height);
     const small=input.original===true?canvas.toDataURL('image/png'):input.action==='member_pack_preview'?canvas.toDataURL('image/png'):canvas.toDataURL('image/webp',0.86);
     if(!/^data:image\//.test(small))throw Error('preview encode');
     img.onload=null;img.src=small;
    }
   }catch{}
   target.replaceChildren(img);finish();
  };
  img.onerror=()=>{target.dataset.previewError='PREVIEW_FORMAT';unavailable();};
  img.src=src;
 }
 function request(){
  if(!isCurrent()){finish();return;}
  rpc(endpoint,{...input,offset},(e,x)=>{
   if(!isCurrent()){finish();return;}
   if((e?.parameters?.code==='MEMBER_PREVIEW_BUSY'||e?.type==='TIMEOUT')&&busyRetries++<4){setTimeout(request,1500);return;}
   busyRetries=0;
   const b=x?.base64;
   if(offset===0)target.dataset.previewSource=x?.source||'';
   target.dataset.previewError=e?.parameters?.code||e?.type||x?.reason||(!x?.available?'PREVIEW_UNAVAILABLE':'');
   if(e||!x?.available||typeof b!=='string'||b.length>524288||!/^[A-Za-z0-9+/]+={0,2}$/.test(b)){unavailable();return;}
   if(x.total===undefined){
    if(offset!==0||!PREVIEW_TYPES.includes(x.mime)){unavailable();return;}
    display('data:'+x.mime+';base64,'+b);return;
   }
   if(!Number.isSafeInteger(x.total)||x.total<12||x.total>limit||x.offset!==offset||(total!==null&&total!==x.total)){if(x.total>limit)target.dataset.previewError='PREVIEW_TOO_LARGE';unavailable();return;}
   if(offset===0){total=x.total;mime=x.mime;if(!PREVIEW_TYPES.includes(mime)){unavailable();return;}}
   let bytes;try{const raw=atob(b);bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));}catch{unavailable();return;}
   if(bytes.length!==Math.min(PREVIEW_CHUNK_BYTES,total-offset)){unavailable();return;}
   parts.push(bytes);const end=offset+bytes.length;
   if(end===total){
    if(x.nextOffset!==null){unavailable();return;}
    try{displayBlob(new Blob(parts,{type:mime}));}catch{unavailable();}return;
   }
   if(x.nextOffset!==end||end>=total){unavailable();return;}
   offset=end;target.replaceChildren(el('span','Загрузка · '+Math.floor(100*offset/total)+'%','detail'));request();
  });
 }
 delete target.dataset.previewError;target.replaceChildren(el('span','Загрузка превью…','detail'));request();
}
function pumpMemberPreviews(){
 if(memberPreviewActive||!memberPreviewQueue.length)return;
 const item=memberPreviewQueue.shift();
 const current=()=>item.seq===memberGallerySeq&&item.target.isConnected;
 if(!current()){pumpMemberPreviews();return;}
 memberPreviewActive=true;
 loadPrivatePreview({action:'member_preview',mid:item.mid,...(item.target.classList.contains('sticker-preview')?{original:true}:{}),...(item.target.dataset.kind==='sticker_animation'?{animation:true}:{})},item.target,current,()=>{memberPreviewActive=false;pumpMemberPreviews();});
}
let galleryOnlyFavorites=false,galleryFavoriteBusy=false;
let galleryDownloadBusy=false,galleryDownloadUrl=null,galleryDownloadButton=null,galleryDownloadFormat=null;
const STICKER_EXPORT_LIMIT=512*1024;
const galleryDownloadLabel=format=>format?'Telegram · '+format.toUpperCase()+' 512':'Скачать PNG';
function clearGalleryDownload(){
 if(galleryDownloadUrl){URL.revokeObjectURL(galleryDownloadUrl);galleryDownloadUrl=null;}
 if(galleryDownloadButton){galleryDownloadButton.textContent=galleryDownloadLabel(galleryDownloadFormat);galleryDownloadButton=null;}galleryDownloadFormat=null;
}
// Second user gesture starts saving the prepared private file.
async function downloadGalleryOriginal(w,button,seq,status=$('member-gallery-status'),valid=()=>true,format=null){
 const current=()=>seq===memberGallerySeq&&button.isConnected&&valid();
 if(memberBusy||!current()||(format!==null&&(w.kind!=='sticker'||!['png','webp'].includes(format))))return;
 if(galleryDownloadBusy){status.textContent='Дождись подготовки текущего файла.';return;}
 if(galleryDownloadUrl&&galleryDownloadButton===button&&galleryDownloadFormat===format){
  const url=galleryDownloadUrl,a=document.createElement('a');a.href=url;a.download='neuromagic-'+String(w.mid).replace(/[^a-zA-Z0-9_-]/g,'_')+(format?'-512.'+format:'.png');
  document.body.append(a);try{a.click();status.textContent=format?'Запрос сохранения стикера передан. Если загрузка заблокирована, открой Mini App на другом устройстве.':'Запрос сохранения передан. Если файл не скачался, используй «Получить в чате».';}
  catch{status.textContent=format?'WebView не поддерживает сохранение. Попробуй на другом устройстве.':'Скачивание не поддерживается. Используй «Получить в чате».';}
  finally{a.remove();galleryDownloadUrl=null;galleryDownloadButton=null;galleryDownloadFormat=null;button.textContent=galleryDownloadLabel(format);setTimeout(()=>URL.revokeObjectURL(url),60000);}return;
 }
 clearGalleryDownload();galleryDownloadBusy=true;button.disabled=true;
 let offset=0,total=null;const parts=[];
 try{
  while(current()){
   let x;
   for(let retry=0;;retry++){
    try{x=await studioRpc({action:'member_preview',mid:w.mid,original:true,offset});break;}
    catch(e){if(e?.parameters?.code!=='MEMBER_PREVIEW_BUSY'||retry>=2)throw e;await new Promise(r=>setTimeout(r,1200));if(!current())return;}
   }
   if(!current())return;
   const b=x?.base64;
   if(!x?.available||x.source!=='telegram_original'||typeof b!=='string'||b.length>524288||!/^[A-Za-z0-9+/]+={0,2}$/.test(b)||!Number.isSafeInteger(x.total)||x.total<12||x.total>PREVIEW_MAX_BYTES||x.offset!==offset||(total!==null&&total!==x.total))throw Error('PNG unavailable');
   if(offset===0){total=x.total;if(x.mime!=='image/png')throw Error('Not PNG');}
   const bytes=Uint8Array.from(atob(b),c=>c.charCodeAt(0));
   if(bytes.length!==Math.min(PREVIEW_CHUNK_BYTES,total-offset))throw Error('Invalid PNG chunk');
   if(offset===0&&![137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))throw Error('Invalid PNG signature');
   const end=offset+bytes.length;
   if(x.nextOffset!==(end===total?null:end))throw Error('Invalid PNG range');
   parts.push(bytes);offset=end;
   button.textContent='Загрузка '+Math.floor(100*offset/total)+'%';
   status.textContent='Подготовка оригинала PNG без повторной генерации…';
   if(end===total){
    let blob=new Blob(parts,{type:'image/png'});
    if(format){button.textContent='Подготовка 512 px…';status.textContent='Подготавливаем размер и вес…';blob=await encodeStickerExport(blob,format);if(!current())return;}
    galleryDownloadUrl=URL.createObjectURL(blob);galleryDownloadButton=button;galleryDownloadFormat=format;
    button.textContent='Сохранить '+(format?format.toUpperCase()+' 512':'PNG');
    status.textContent=format?'Готово: 512 × 512 · '+Math.ceil(blob.size/1024)+' КБ. Нажми кнопку сохранения.':'Оригинал готов. Нажми «Сохранить PNG».';return;
   }
  }
 }catch(e){if(current()){button.textContent=galleryDownloadLabel(format);status.textContent=format?(e?.message==='STICKER_TOO_LARGE'?'Файл больше 512 КБ. '+(format==='png'?'Попробуй WEBP.':'Упрощённый стикер будет легче.'):e?.message==='STICKER_FORMAT'?'Этот браузер не поддерживает выбранный формат. Попробуй PNG или другое устройство.':'Не удалось подготовить стикер. Попробуй повторить.'):'Оригинал не удалось загрузить. Используй «Получить в чате».';}}
 finally{parts.length=0;galleryDownloadBusy=false;if(current())button.disabled=memberBusy;}
}
// Resample the verified original, never a compressed gallery thumbnail.
function stickerExportRect(width,height){
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width*height>20000000)throw Error('STICKER_DIMENSIONS');
 const scale=512/Math.max(width,height),w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
 return {w,h,x:Math.floor((512-w)/2),y:Math.floor((512-h)/2)};
}
async function encodeStickerExport(original,format,packOptimize=false){
 if(!['png','webp'].includes(format))throw Error('STICKER_FORMAT');
 const url=URL.createObjectURL(original),img=new Image();
 try{
  await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('STICKER_DECODE'));img.src=url;});
  const rect=stickerExportRect(img.naturalWidth,img.naturalHeight),canvas=document.createElement('canvas');canvas.width=canvas.height=512;
  const ctx=canvas.getContext('2d',{alpha:true});if(!ctx)throw Error('STICKER_DECODE');
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(img,rect.x,rect.y,rect.w,rect.h);
  // Canvas retains the original alpha; do not reject artwork using alpha thresholds.
  const mime='image/'+format;
  for(const quality of format==='webp'?[0.95,0.85,0.7,0.55,0.4,0.25]:[undefined]){
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,mime,quality));
   if(!blob||blob.type!==mime)throw Error('STICKER_FORMAT');
   if(blob.size<=STICKER_EXPORT_LIMIT&&blob.size>0)return blob;
  }
  if(format==='png'&&packOptimize){const data=ctx.getImageData(0,0,512,512);for(const step of [4,8,16,32,64]){for(let i=0;i<data.data.length;i+=4)for(let k=0;k<3;k++)data.data[i+k]=Math.min(255,Math.round(data.data[i+k]/step)*step);ctx.putImageData(data,0,0);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(blob?.type==='image/png'&&blob.size>0&&blob.size<=STICKER_EXPORT_LIMIT)return blob;}}
  throw Error('STICKER_TOO_LARGE');
 }finally{URL.revokeObjectURL(url);}
}
function galleryStickerButtons(w,seq,status,valid){
 const buttons=['png','webp'].map(format=>{
  const button=el('button',galleryDownloadLabel(format),'secondary sticker-export');button.type='button';
  button.onclick=()=>downloadGalleryOriginal(w,button,seq,status,valid,format);return button;
 });
 const add=el('button','＋ В стикерпак','secondary sticker-export');add.type='button';add.onclick=()=>{if(valid()&&!memberBusy&&!galleryDownloadBusy&&!packBusy){closeGalleryViewer();openPackForm(w);}};return [...buttons,add];
}
let galleryViewer=null,galleryViewerSeq=0,galleryViewerTouch=null;
function closeGalleryViewer(){
 const dialog=$('gallery-viewer');
 if(dialog?.open)dialog.close();
 cleanupGalleryViewer();
}
function cleanupGalleryViewer(){
 if(!galleryViewer)return;
 resetGalleryCompare();
 const actions=$('gallery-viewer-actions');
 if(actions.contains(galleryDownloadButton))clearGalleryDownload();
 galleryViewer=null;galleryViewerSeq++;galleryViewerTouch=null;
 $('gallery-viewer-image').replaceChildren();actions.replaceChildren();$('gallery-viewer-status').textContent='';
}
function openGalleryViewer(items,mid,seq){
 if(seq!==memberGallerySeq||memberBusy)return;
 const index=items.findIndex(w=>w.mid===mid),dialog=$('gallery-viewer');
 if(index<0)return;
 if(typeof dialog.showModal!=='function'){$('member-gallery-status').textContent='Полноэкранный просмотр недоступен в этой версии Telegram. Используй получение PNG.';return;}
 if(!dialog.open){try{dialog.showModal();}catch{return;}}
 galleryViewer={items:items.slice(),index,seq};renderGalleryViewer();$('gallery-viewer-close').focus();
}
function moveGalleryViewer(step){
 if(!galleryViewer)return;
 const index=galleryViewer.index+step;
 if(index<0||index>=galleryViewer.items.length)return;
 galleryViewer.index=index;renderGalleryViewer();
}
function renderGalleryViewer(){
 if(!galleryViewer)return;
 resetGalleryCompare();
 const {items,index,seq}=galleryViewer,w=items[index],token=++galleryViewerSeq,dialog=$('gallery-viewer'),image=$('gallery-viewer-image'),actions=$('gallery-viewer-actions'),status=$('gallery-viewer-status');
 if(actions.contains(galleryDownloadButton))clearGalleryDownload();
 const current=()=>dialog.open&&galleryViewerSeq===token&&seq===memberGallerySeq;
 $('gallery-viewer-title').textContent=w.title;
 $('gallery-viewer-count').textContent=(index+1)+' / '+items.length;
 $('gallery-viewer-prev').disabled=index===0;$('gallery-viewer-next').disabled=index===items.length-1;
 status.textContent='';actions.replaceChildren();image.replaceChildren();
 const cached=Array.from($('member-works').querySelectorAll('.portrait-preview')).find(p=>p.dataset.mid===w.mid)?.querySelector('img');
 if(cached?.complete&&cached.naturalWidth){const img=el('img','');img.alt=w.title;img.src=cached.src;image.append(img);}
 else if(['sticker','logo','sticker_animation'].includes(w.kind))loadPrivatePreview({action:'member_preview',mid:w.mid,original:true,...(w.kind==='sticker_animation'?{animation:true}:{})},image,current);
 else loadPrivatePreview({action:'member_preview',mid:w.mid},image,current);
 const download=el('button','Скачать PNG');download.type='button';download.onclick=()=>downloadGalleryOriginal(w,download,seq,status,current);
 const chat=el('button','Получить в чате','secondary');chat.type='button';chat.onclick=()=>{if(!current()||memberBusy)return;closeGalleryViewer();memberSend({action:'member_work',mid:w.mid},false);};
 const edit=el('button','Доработать','secondary');edit.type='button';edit.onclick=()=>{if(!current()||memberBusy)return;closeGalleryViewer();studioUseWork(w);};
 if(w.kind==='sticker_animation')actions.append(chat);else actions.append(download,...(w.kind==='sticker'?galleryStickerButtons(w,seq,status,current):[]),chat,edit);
 if(w.kind!=='sticker_animation')actions.append(galleryReview(w,current));
 const compare=$('gallery-compare-toggle');compare.hidden=w.kind==='sticker_animation';compare.onclick=()=>{if(current())toggleGalleryCompare(w,current);};
}
function galleryReview(work,current){
 const details=el('details',''),summary=el('summary','Оценка и жалоба'),status=el('p','','detail');
 status.setAttribute('role','status');
 const reason=el('select','');reason.setAttribute('aria-label','Причина жалобы');
 studioSelectOptions(reason,[['face','Черты лица'],['anatomy','Анатомия'],['makeup','Макияж'],
  ['style','Не соответствует запросу'],['technical','Технический сбой'],['other','Другое']].map(([id,name])=>({id,name})));
 const comment=el('textarea','');comment.maxLength=500;comment.placeholder='Подробности';comment.setAttribute('aria-label','Подробности жалобы');
 const send=el('button','Отправить жалобу','secondary');send.type='button';
 const labels={passed:'Заметных недочётов не выявлено.',issues:'Проверка отметила возможные недочёты.',uncertain:'Часть деталей оценить не удалось.',
  failed:'Проверка не завершена.',timeout:'Время проверки истекло.',absent:'Оценки пока нет.'};
 const update=async(input)=>{
  try{
   const x=await studioRpc({mid:work.mid,...input});if(!current())return;
   const issues=x.criteria.filter(c=>c.value==='issue').map(c=>c.name);
   status.textContent=(labels[x.status]||'Проверка продолжается.')+(issues.length?' '+issues.join(', ')+'.':'')+
    (x.complaint?' Жалоба зарегистрирована.':'');
   send.disabled=!!x.complaint;
  }catch{if(current())status.textContent='Не удалось подтвердить запрос.';}
 };
 details.ontoggle=()=>{if(details.open)update({action:'member_gallery_review'});};
 send.onclick=()=>catalogConfirm('Отправить жалобу по этой работе?',()=>update({action:'member_gallery_complaint',reason:reason.value,comment:comment.value,confirmed:true}));
 details.append(summary,status,reason,comment,send);return details;
}
let galleryCompareSeq=0,galleryCompareActive=false,galleryCompareImages=null;
function resetGalleryCompare(){
 galleryCompareSeq++;galleryCompareActive=false;galleryCompareImages=null;
 $('gallery-compare-panel').hidden=true;$('gallery-compare-controls').hidden=true;$('gallery-viewer-image').hidden=false;
 $('gallery-compare-toggle').textContent='До / После';$('gallery-compare-toggle').disabled=false;
 $('gallery-compare-status').textContent='';$('gallery-compare-source').replaceChildren();$('gallery-compare-result').replaceChildren();
 const canvas=$('gallery-compare-canvas');canvas.width=1;canvas.height=1;
}
function drawGalleryCompare(){
 if(!galleryCompareImages)return;
 const [before,after]=galleryCompareImages,canvas=$('gallery-compare-canvas'),ctx=canvas.getContext('2d');
 if(!ctx)return;
 const width=canvas.width,height=canvas.height,x=width*Number($('gallery-compare-range').value)/100;
 function fit(img){
  const scale=Math.min(width/img.naturalWidth,height/img.naturalHeight),w=img.naturalWidth*scale,h=img.naturalHeight*scale;
  ctx.fillStyle='#0a0910';ctx.fillRect(0,0,width,height);ctx.drawImage(img,(width-w)/2,(height-h)/2,w,h);
 }
 fit(after);ctx.save();ctx.beginPath();ctx.rect(0,0,x,height);ctx.clip();fit(before);ctx.restore();
 ctx.strokeStyle='#e5c589';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,height);ctx.stroke();
}
function toggleGalleryCompare(w,viewerCurrent){
 if(galleryCompareActive){resetGalleryCompare();return;}
 galleryCompareActive=true;const token=++galleryCompareSeq,current=()=>viewerCurrent()&&galleryCompareActive&&token===galleryCompareSeq;
 const panel=$('gallery-compare-panel'),status=$('gallery-compare-status'),source=$('gallery-compare-source'),result=$('gallery-compare-result'),button=$('gallery-compare-toggle');
 button.textContent='Закрыть сравнение';panel.hidden=false;status.textContent='Ищем сохранённый исходник…';
 const fail=(target)=>{if(!current())return;status.textContent=target===result?'Не удалось загрузить готовый портрет. Закрой сравнение и попробуй снова.':target.dataset.previewError==='SOURCE_NOT_LINKED'?'У этой старой работы не сохранилась связь с исходником. Для новых работ исходник привязывается автоматически.':'Не удалось получить исходное фото. Попробуй открыть сравнение ещё раз.';};
 loadPrivatePreview({action:'member_preview',mid:w.mid,compare:true},source,current,()=>{
  if(!current())return;
  const before=source.querySelector('img');if(!before){fail(source);return;}
  $('gallery-compare-before').textContent=source.dataset.previewSource==='previous_version'?'Предыдущая версия':'До · исходник';
  status.textContent='Загружаем результат…';
  loadPrivatePreview({action:'member_preview',mid:w.mid},result,current,()=>{
   if(!current())return;
   const after=result.querySelector('img');if(!after?.naturalWidth||!after.naturalHeight||!before.naturalWidth||!before.naturalHeight){fail(result);return;}
   const canvas=$('gallery-compare-canvas'),scale=Math.min(1,1000/Math.max(after.naturalWidth,after.naturalHeight));
   canvas.width=Math.max(1,Math.round(after.naturalWidth*scale));canvas.height=Math.max(1,Math.round(after.naturalHeight*scale));
   galleryCompareImages=[before,after];$('gallery-compare-range').value='50';
   $('gallery-viewer-image').hidden=true;$('gallery-compare-controls').hidden=false;
   status.textContent='Двигай ползунок. Фото вписаны без растяжения; кадрирование может отличаться.';drawGalleryCompare();
  },true);
 },true);
}
function initGalleryViewer(){
 const dialog=$('gallery-viewer'),image=$('gallery-viewer-image');
 $('gallery-viewer-close').onclick=closeGalleryViewer;$('gallery-compare-range').oninput=drawGalleryCompare;
 $('gallery-viewer-prev').onclick=()=>moveGalleryViewer(-1);$('gallery-viewer-next').onclick=()=>moveGalleryViewer(1);
 dialog.addEventListener('close',()=>{if(!dialog.open)cleanupGalleryViewer();});
 dialog.addEventListener('keydown',e=>{if(e.target!==$('gallery-compare-range')&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){e.preventDefault();moveGalleryViewer(e.key==='ArrowLeft'?-1:1);}});
 image.addEventListener('touchstart',e=>{galleryViewerTouch=e.touches.length===1?{x:e.touches[0].clientX,y:e.touches[0].clientY}:null;},{passive:true});
 image.addEventListener('touchcancel',()=>{galleryViewerTouch=null;},{passive:true});
 image.addEventListener('touchend',e=>{const start=galleryViewerTouch;galleryViewerTouch=null;if(!start||e.changedTouches.length!==1)return;const touch=e.changedTouches[0],dx=touch.clientX-start.x,dy=touch.clientY-start.y;if(Math.abs(dx)>60&&Math.abs(dx)>Math.abs(dy)*1.5)moveGalleryViewer(dx<0?1:-1);},{passive:true});
}
let galleryItems=[],galleryProjects=[],galleryCursor=null,galleryRequest=0,galleryTrash=false,galleryProjectRequest=null;
const gallerySelection=new Set();
function gallerySelect(id,options){
 const select=$(id),value=select.value;
 select.replaceChildren(...options.map(([key,title])=>{const option=el('option',title);option.value=key;return option;}));
 if(options.some(([key])=>key===value))select.value=value;
}
function memberGalleryFilters(styles){
 gallerySelect('member-gallery-style',[['','Все стили'],...styles.map(id=>[id,memberData.catalog?.find(s=>s.id===id)?.title||(id==='custom'?'Свой стиль':id)])]);
 const projects=galleryProjects.map(p=>[p.id,p.name]);
 gallerySelect('member-gallery-project',[['','Все проекты'],['none','Без проекта'],...projects]);
 gallerySelect('member-gallery-target',[['','Без проекта'],...projects]);
 $('member-gallery-all').setAttribute('aria-pressed',String(!galleryOnlyFavorites));$('member-gallery-favorites').setAttribute('aria-pressed',String(galleryOnlyFavorites));
 $('member-gallery-trash-toggle').setAttribute('aria-pressed',String(galleryTrash));
}
async function gallerySave(input){
 if(galleryFavoriteBusy||memberBusy||!memberData)return;
 galleryFavoriteBusy=true;
 $('member-gallery-status').textContent='Сохраняем…';
 try{
  const saved=await studioRpc(input);
  if(!saved.saved)throw Error('GALLERY_UNKNOWN');
  if(input.action==='member_gallery_project')galleryProjectRequest=null;
  await renderMemberGallery();
 }catch{$('member-gallery-status').textContent='Изменение не подтверждено. Проверь выбор и повтори.';}
 finally{galleryFavoriteBusy=false;}
}
function initGalleryFilters(){
 let timer;
 const refresh=()=>{memberVersionFilter=null;renderMemberGallery();};
 $('member-gallery-search').oninput=()=>{clearTimeout(timer);timer=setTimeout(refresh,250);};
 for(const field of ['style','kind','order','project'])$('member-gallery-'+field).onchange=refresh;
 $('member-gallery-all').onclick=()=>{galleryOnlyFavorites=false;memberVersionFilter=null;renderMemberGallery();};
 $('member-gallery-favorites').onclick=()=>{galleryOnlyFavorites=true;memberVersionFilter=null;renderMemberGallery();};
 $('member-gallery-clear').onclick=()=>{
  for(const field of ['search','style','kind','project'])$('member-gallery-'+field).value='';
  $('member-gallery-order').value='newest';galleryOnlyFavorites=false;galleryTrash=false;refresh();
 };
 $('member-gallery-back').onclick=refresh;
 $('member-gallery-next').onclick=()=>renderMemberGallery(true);
 $('member-gallery-trash-toggle').onclick=()=>{galleryTrash=!galleryTrash;refresh();};
 const project=create=>{
  const name=$('member-gallery-project-name').value.trim(),selected=$('member-gallery-project').value;
  if(!name||!create&&!galleryProjects.some(p=>p.id===selected)){$('member-gallery-status').textContent='Введи название и выбери проект для переименования.';return;}
  if(create&&galleryProjectRequest?.name!==name)galleryProjectRequest={name,id:randomId()};
  gallerySave({action:'member_gallery_project',name,project:create?galleryProjectRequest.id:selected,create});
 };
 $('member-gallery-new-project').onclick=()=>project(true);
 $('member-gallery-rename-project').onclick=()=>project(false);
 const bulk=action=>{
  const mids=[...gallerySelection];
  if(!mids.length){$('member-gallery-status').textContent='Выбери работы в списке.';return;}
  const save=()=>gallerySave({action:'member_gallery_'+action,mids,project:$('member-gallery-target').value||null,confirmed:true});
  if(action==='trash')catalogConfirm('Переместить выбранные работы в корзину? Их можно восстановить.',save);else save();
 };
 for(const action of ['move','trash','restore'])$('member-gallery-'+action).onclick=()=>bulk(action);
 initGalleryCollage();
}
function initGalleryCollage(){
 const dialog=$('gallery-collage'),canvas=$('gallery-collage-canvas'),select=$('gallery-collage-layout');
 const status=$('gallery-collage-status'),save=$('gallery-collage-save');
 let request=0,images=[],urls=[];
 const release=()=>{images=[];for(const url of urls)URL.revokeObjectURL(url);urls=[];};
 const draw=()=>{
  const cols=Math.min(images.length,Number(select.value)),rows=Math.ceil(images.length/cols);
  if(!cols)return;
  const cell=640,gap=18,ctx=canvas.getContext('2d');
  canvas.width=cols*cell+(cols+1)*gap;canvas.height=rows*cell+(rows+1)*gap;
  ctx.fillStyle='#171428';ctx.fillRect(0,0,canvas.width,canvas.height);
  images.forEach((img,i)=>{
   const scale=Math.min(cell/img.naturalWidth,cell/img.naturalHeight);
   const w=img.naturalWidth*scale,h=img.naturalHeight*scale;
   ctx.drawImage(img,gap+(i%cols)*(cell+gap)+(cell-w)/2,gap+Math.floor(i/cols)*(cell+gap)+(cell-h)/2,w,h);
  });
  canvas.hidden=false;save.disabled=false;status.textContent=canvas.width+' × '+canvas.height+' px';
 };
 select.onchange=draw;
 $('gallery-collage-close').onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>{request++;release();});
 save.onclick=()=>canvas.toBlob(blob=>{
  if(!blob||!dialog.open)return;
  const url=URL.createObjectURL(blob),link=el('a','');link.href=url;link.download='neuromagic-collage.png';
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
 },'image/png');
 $('member-gallery-collage').onclick=async()=>{
  const works=galleryItems.filter(w=>gallerySelection.has(w.mid));
  if(works.length<2||works.length>6||works.some(w=>w.kind==='sticker_animation')){
   $('member-gallery-status').textContent='Для коллажа выбери от 2 до 6 работ PNG.';return;
  }
  if(typeof dialog.showModal!=='function')return;
  canvas.hidden=true;save.disabled=true;release();dialog.showModal();
  const seq=++request,current=()=>dialog.open&&request===seq;
  try{
   for(const work of works){
    const blob=await readPackOriginal(work,current,status);if(!current())return;
    const url=URL.createObjectURL(blob);urls.push(url);
    const img=el('img','');img.src=url;await img.decode();if(!current())return;images.push(img);
   }
   draw();
  }catch{if(current()){release();status.textContent='Не удалось открыть оригинал. Проверь выбранные работы.';}}
 };
}
async function renderMemberGallery(append=false){
 if(!memberData||$('member-works').closest('[data-member-panel]').hidden||append&&!galleryCursor)return;
 const request=++galleryRequest,root=memberVersionFilter,status=$('member-gallery-status'),next=$('member-gallery-next');
 const cursor=append?galleryCursor:null;
 if(!append){galleryItems=[];gallerySelection.clear();resetMemberGallery();$('member-works').replaceChildren();next.hidden=true;galleryCursor=null;}
 status.textContent='Загружаем галерею…';next.disabled=true;
 try{
  const filters=root?{root}:{search:$('member-gallery-search').value,style:$('member-gallery-style').value,
   kind:$('member-gallery-kind').value,order:$('member-gallery-order').value,project:$('member-gallery-project').value,
   favorites:galleryOnlyFavorites,trash:galleryTrash};
  const page=await studioRpc({action:'member_gallery',...filters,cursor});
  if(request!==galleryRequest||!memberData)return;
  galleryProjects=page.projects;galleryCursor=page.cursor;
  galleryItems.push(...page.items.filter(w=>!galleryItems.some(old=>old.mid===w.mid)));
  memberGalleryFilters(page.styles);paintMemberGallery();
  status.textContent='';
 }catch{
  if(request!==galleryRequest)return;
  status.textContent='Не удалось загрузить галерею.';
  const retry=el('button','Повторить','secondary');retry.type='button';retry.onclick=()=>renderMemberGallery(append);status.append(' ',retry);
 }finally{if(request===galleryRequest)next.disabled=false;}
}
function paintMemberGallery(){
 resetMemberGallery();
 const seq=memberGallerySeq,items=galleryItems;
 $('member-gallery-back').hidden=!memberVersionFilter;
 $('member-gallery-title').textContent=memberVersionFilter?'История версий':galleryTrash?'Корзина':'Галерея';
 $('member-gallery-filters').hidden=!!memberVersionFilter;
 $('member-gallery-move').hidden=$('member-gallery-trash').hidden=$('member-gallery-collage').hidden=galleryTrash;
 $('member-gallery-restore').hidden=!galleryTrash;
 $('member-gallery-next').hidden=!galleryCursor;
 $('member-works').replaceChildren();
 $('member-work-summary').textContent=items.length?'Показано: '+number(items.length):'';
 const queue=(target,mid)=>{if(target.dataset.queued)return;target.dataset.queued='1';memberPreviewQueue.push({target,mid,seq});pumpMemberPreviews();};
 const cover=$('member-gallery-cover'),project=galleryProjects.find(p=>p.id===$('member-gallery-project').value);
 cover.replaceChildren();cover.hidden=!!memberVersionFilter||galleryTrash||!project?.cover;
 if(!cover.hidden){const preview=el('div','','portrait-preview');preview.dataset.mid=project.cover;cover.append(preview);queue(preview,project.cover);}
 if(typeof IntersectionObserver==='function')memberGalleryObserver=new IntersectionObserver(entries=>{
  for(const entry of entries)if(entry.isIntersecting&&seq===memberGallerySeq){memberGalleryObserver?.unobserve(entry.target);queue(entry.target,entry.target.dataset.mid);}
 },{rootMargin:'100px'});
 for(const w of items){
  const root=w.rootMid||w.mid,count=w.versionCount||1;
  const card=el('article','','member-portrait user'),preview=el('div','','portrait-preview');
  const selection=el('label','Выбрать работу','gallery-selection'),checkbox=document.createElement('input');
  checkbox.type='checkbox';checkbox.checked=gallerySelection.has(w.mid);
  checkbox.onchange=()=>{
   if(checkbox.checked&&gallerySelection.size>=24){checkbox.checked=false;$('member-gallery-status').textContent='За раз можно выбрать до 24 работ.';return;}
   if(checkbox.checked)gallerySelection.add(w.mid);else gallerySelection.delete(w.mid);
  };
  selection.prepend(checkbox);
  if(galleryTrash){card.append(el('strong',w.title),selection);$('member-works').append(card);continue;}
  preview.dataset.mid=w.mid;preview.dataset.kind=w.kind||'';if(['sticker','logo','sticker_animation'].includes(w.kind))preview.classList.add('sticker-preview');preview.append(el('span','✦','portrait-placeholder'));
  preview.onclick=e=>{if(e.target.closest('button'))return;openGalleryViewer(items,w.mid,seq);};
  const view=el('button','На весь экран','secondary portrait-view');view.type='button';view.onclick=()=>openGalleryViewer(items,w.mid,seq);
  card.append(preview);const body=el('div','','portrait-body');
  const title=el('strong',w.title,'portrait-title');title.title=w.title;
  body.append(title,el('p',new Date(w.at).toLocaleDateString('ru-RU'),'portrait-date detail'));
  const version=el('div','','portrait-version');
  if(!memberVersionFilter&&count>1){const versions=el('button','Версии · '+count,'version-chip');versions.type='button';versions.onclick=()=>{memberVersionFilter=root;renderMemberGallery();};version.append(versions);}
  else version.append(el('span',w.version?'Версия '+w.version:'Оригинал · PNG','detail'));
  if(memberVersionFilter){
   if(w.activeVersion)version.append(el('span','Активная','detail'));
   else{const choose=el('button','Сделать активной','secondary');choose.type='button';choose.onclick=()=>gallerySave({action:'member_gallery_version',mid:w.mid});version.append(choose);}
  }
  body.append(version,view,selection);
  const favorite=el('button',w.favorite?'♥ В избранном':'♡ В избранное','secondary portrait-favorite');favorite.type='button';favorite.setAttribute('aria-pressed',String(w.favorite));favorite.onclick=()=>gallerySave({action:'member_favorite_set',mid:w.mid,enabled:!w.favorite});body.append(favorite);
  if(w.project){const setCover=el('button','Сделать обложкой','secondary');setCover.type='button';setCover.onclick=()=>gallerySave({action:'member_gallery_cover',mid:w.mid});body.append(setCover);}
  const download=el('button','Скачать PNG','secondary portrait-action');download.type='button';download.onclick=()=>downloadGalleryOriginal(w,download,seq);if(w.kind!=='sticker_animation')body.append(download);
  if(w.kind==='sticker')body.append(...galleryStickerButtons(w,seq,$('member-gallery-status'),()=>card.isConnected));
  const b=el('button','Получить в чате','secondary');b.type='button';b.onclick=()=>memberSend({action:'member_work',mid:w.mid},false);body.append(b);
  const edit=el('button','Доработать','secondary portrait-refine');edit.type='button';edit.onclick=()=>studioUseWork(w);if(w.kind!=='sticker_animation')body.append(edit);
  if(w.kind==='photo'){
   const reference=el('button','В референсы','secondary');reference.type='button';
   reference.onclick=()=>studioAddReference(w);body.append(reference);
  }
  if(w.dimensions)body.append(el('span',w.dimensions.width+' × '+w.dimensions.height,'detail'));
  card.append(body);$('member-works').append(card);
  if(memberGalleryObserver)memberGalleryObserver.observe(preview);else queue(preview,w.mid);
 }
 if(!$('sticker-pack-form').hidden&&!packBusy)renderPackSelection();
 if(!items.length)$('member-works').append(el('p',galleryTrash?'Корзина пуста.':'Работ по этому запросу пока нет.','detail'));
 memberButtons(memberBusy);
}
let catalogSeq=0,catalogLoading=false;
const catalogIcons={magic:'☾',art1:'✧',winter:'❄',fairy:'♛',cinema:'◈',dark:'☽',mafia:'♠'};
function catalogConfirm(text,run){if(typeof tg?.showConfirm==='function')tg.showConfirm(text,ok=>{if(ok)run();});else if(window.confirm(text))run();}
function changeCatalogSample(style,mid){
 if(!memberData?.catalogOwner||memberBusy)return;
 const removing=!mid;
 catalogConfirm(removing?'Убрать пример из каталога?':'Опубликовать эту работу для всех пользователей студии? Подтверди, что у тебя есть право показывать изображение и согласие изображённого человека.',()=>{
  if(memberBusy)return;
  memberBusy=true;memberButtons(true);
  $('member-action-status').textContent='Сохраняем пример…';
  rpc('adminDashboard',{action:removing?'member_catalog_remove':'member_catalog_publish',style,mid,confirmed:true},(e,x)=>{
   memberBusy=false;memberButtons(false);
   if(e||!Array.isArray(x?.catalog)){$('member-action-status').textContent='Изменение не подтверждено. Обнови кабинет.';return;}
   memberData.catalog=x.catalog;landingPreviewKey=null;renderStyleCatalog();
   $('member-action-status').textContent=removing?'Пример убран.':'Пример опубликован.';
  });
 });
}
function renderStyleCatalog(){
 if(!memberData)return;
 const seq=++catalogSeq,root=$('member-catalog');root.replaceChildren();
 const queue=[];
 for(const style of memberData.catalog||[]){
  const card=el('article','','catalog-card user'),cover=el('div','','catalog-cover catalog-'+style.id);
  let imageSeq=0;
  function showCatalogCover(preset,enqueue=false){
   const imageVersion=++imageSeq,variant=style.presets.find(p=>p.id===preset),target=variant?.sampleAvailable===true?preset:'',available=!!target||style.sampleAvailable;
   cover.replaceChildren(el('span',catalogIcons[style.id]||'✦','catalog-symbol'),el('small',available?'Пример загружается…':'Пример ещё не опубликован','catalog-note'));
   if(!available)return;
   const valid=()=>seq===catalogSeq&&imageVersion===imageSeq&&cover.isConnected;
   const input={action:'member_catalog_preview',style:style.id,...(target?{preset:target}:{})};
   if(enqueue)queue.push({input,cover,valid});else loadPrivatePreview(input,cover,valid);
  }
  const body=el('div','','catalog-body');
  body.append(el('h3',style.title),el('p',style.description,'detail'),el('p',(style.exclusive?'Эксклюзив · ':'')+(style.price??1)+' кр. за фото'+(style.exclusive?' · общий кошелёк':''),'catalog-price'));
  const select=el('select','');select.setAttribute('aria-label','Выбери образ: '+style.title);
  for(const p of style.presets){const opt=el('option',p.name);opt.value=p.id;select.append(opt);}
  if(style.presets.some(p=>p.id==='auto'))select.value='auto';
  showCatalogCover(select.value,true);select.onchange=()=>showCatalogCover(select.value);
  const choose=el('button','Выбрать образ');choose.type='button';choose.onclick=()=>studioChooseCatalog(style.id,select.value);
  body.append(select,choose);
  if(memberData.catalogOwner){
   const details=el('details','','catalog-owner');details.append(el('summary','Управление примером'));
   const works=memberData.history.filter(w=>w.style===style.id);
   const pick=el('select','');pick.setAttribute('aria-label','Работа для примера');
   for(const w of works){const opt=el('option',new Date(w.at).toLocaleDateString('ru-RU')+' · '+w.title+(w.version?' · v'+w.version:''));opt.value=w.mid;pick.append(opt);}
   if(works.length){
    const publish=el('button','Опубликовать выбранную работу','secondary');publish.type='button';publish.onclick=()=>changeCatalogSample(style.id,pick.value);details.append(pick,publish);
   }else details.append(el('p','Нет своих работ в этом стиле. Сначала создай пример.','detail'));
   if(style.sampleAvailable){const remove=el('button','Убрать пример','secondary');remove.type='button';remove.onclick=()=>changeCatalogSample(style.id,null);details.append(remove);}
   body.append(details);
  }
  card.append(cover,body);root.append(card);
 }
 if(!root.children.length)root.append(el('p','Каталог пока недоступен.','detail'));
 function next(){
  if(seq!==catalogSeq||!queue.length)return;
  const item=queue.shift();
  loadPrivatePreview(item.input,item.cover,item.valid,next);
 }
 next();memberButtons(memberBusy);
}
let personalDraftId=null,personalEdit=null;
function personalId(){
 const bytes=new Uint8Array(16);crypto.getRandomValues(bytes);
 return Array.from(bytes,v=>v.toString(16).padStart(2,'0')).join('');
}
function clearPersonalForm(){
 personalDraftId=null;personalEdit=null;
 $('personal-name').value='';$('personal-prompt').value='';
 $('personal-form-title').textContent='Новый стиль';$('personal-save').textContent='Сохранить стиль';
 $('personal-cancel').hidden=true;$('personal-count').textContent='0 / 500';
}
function editPersonal(row){
 personalEdit=row;personalDraftId=null;
 $('personal-name').value=row.name;$('personal-prompt').value=row.prompt;
 $('personal-form-title').textContent='Редактирование стиля';$('personal-save').textContent='Сохранить изменения';
 $('personal-cancel').hidden=false;$('personal-count').textContent=row.prompt.length+' / 500';
 $('personal-editor').scrollIntoView({block:'start',behavior:'smooth'});
}
function personalMutation(payload){
 if(!memberData||memberBusy)return;
 memberBusy=true;memberButtons(true);$('personal-status').textContent='Сохраняем…';
 rpc('adminDashboard',payload,(e,x)=>{
  memberBusy=false;memberButtons(false);
  if(e||!Array.isArray(x?.personalStyles)){
   $('personal-status').textContent='Изменение не подтверждено. Проверь данные или обнови кабинет.';
   return;
  }
  memberData.personalStyles=x.personalStyles;
  clearPersonalForm();renderPersonalStyles();
  $('personal-status').textContent=payload.action==='member_personal_delete'?'Стиль удалён.':'Стиль сохранён.';
 });
}
function renderPersonalStyles(){
 if(!memberData)return;
 const root=$('personal-list'),rows=memberData.personalStyles||[];root.replaceChildren();
 $('personal-total').textContent=rows.length+' / 20 сохранённых';
 for(const row of rows){
  const card=el('article','','personal-card user'),head=el('div','','personal-heading');
  head.append(el('span','✦','personal-symbol'),el('h3',row.name));card.append(head);
  const prompt=el('p',row.prompt,'personal-prompt');card.append(prompt);
  const choose=el('button','Применить стиль');choose.type='button';choose.onclick=()=>studioChoosePersonal(row.id);
  const actions=el('div','','personal-actions');
  const edit=el('button','Изменить','secondary');edit.type='button';edit.onclick=()=>editPersonal(row);
  const remove=el('button','Удалить','secondary');remove.type='button';remove.onclick=()=>catalogConfirm('Удалить стиль «'+row.name+'»? Готовые работы останутся в галерее.',()=>personalMutation({action:'member_personal_delete',id:row.id,version:row.version,confirmed:true}));
  actions.append(edit,remove);card.append(choose,actions);root.append(card);
 }
 if(!rows.length)root.append(el('p','Сохрани любимое описание обработки, чтобы больше не вводить его вручную.','detail'));
 memberButtons(memberBusy);
}
function initPersonal(){
 $('personal-jump').onclick=()=>$('personal-styles').scrollIntoView({block:'start',behavior:'smooth'});
 $('personal-prompt').oninput=()=>$('personal-count').textContent=$('personal-prompt').value.length+' / 500';
 $('personal-cancel').onclick=clearPersonalForm;
 $('personal-save').onclick=()=>{
  if(!memberData||memberBusy)return;
  const name=$('personal-name').value.trim(),prompt=$('personal-prompt').value.trim();
  if(!name||name.length>60||!prompt||prompt.length>500){$('personal-status').textContent='Заполни название и промпт: до 60 и 500 символов соответственно.';return;}
  if(personalEdit){personalMutation({action:'member_personal_update',id:personalEdit.id,version:personalEdit.version,name,prompt});return;}
  if((memberData.personalStyles||[]).length>=20){$('personal-status').textContent='Лимит 20 стилей. Удали ненужный шаблон.';return;}
  try{if(!personalDraftId)personalDraftId=personalId();}catch{$('personal-status').textContent='Обнови Telegram для безопасного сохранения.';return;}
  personalMutation({action:'member_personal_create',id:personalDraftId,name,prompt});
 };
}

const studioPhotoPhraseMap=new Map();
let studioMode='ready',studioFiles=[],studioWork=null,studioObjectUrls=[],studioSession=null,studioQuoteData=null,studioSealed=new Set(),studioBusy=false,studioBatch=false,studioTimer=null,studioPolling=false,studioLastActive=false,studioUncertain=false;
const STUDIO_CHUNK=192*1024,STUDIO_FILE_MAX=10*1024*1024,STUDIO_TOTAL=20*1024*1024;
const studioLabels={ready:'Авторские стили',editor:'Умный фоторедактор',retouch:'Профессиональная ретушь',custom:'Свой запрос',personal:'Мои стили',sticker:'Стикеры',logo:'Логотипы',shoot:'Фотосессия'};
const studioHints={ready:'Выбери коллекцию, образ и интенсивность. Пожелания необязательны.',editor:'Опиши конкретное изменение. Остальные детали сохраняем по возможности.',retouch:'Журнальная ретушь с сохранением черт лица. Можно добавить свои пожелания.',custom:'Опиши своими словами, что необходимо изменить.',personal:'Используй сохранённое описание. Дополнительные пожелания необязательны.',sticker:'Создай стикер по описанию, из текста или фотографии. Для пакета — один стикер на фото. Прозрачный PNG запрашивается у модели.',logo:'Создай логотип с нуля по описанию или приложи один референс. Один квадратный PNG за запуск.'};
studioHints.shoot='Выбери одно исходное фото. В пожеланиях укажи общие одежду, свет и стиль. Серия сохранится в проекте.';
const studioToolHints={bg:'Например: фон — уютная кофейня с вечерним светом.',clothes:'Например: тёмно-синий деловой костюм.',hair:'Например: мягкие локоны, сохранить цвет волос.',makeup:'Например: лёгкий дневной макияж.',remove:'Например: удалить стакан справа на столе.',add:'Например: добавить букет белых роз на столе слева.',light:'Например: убрать жёлтый оттенок, сделать мягкий дневной свет.'};
Object.assign(studioToolHints,{free:'Опиши правку и детали, которые нужно сохранить.',cutout:'Перечисли людей и предметы, которые нужно оставить.',restore:'Укажи дефекты, например царапины или выцветание.'});
const studioRefs=[],referenceNames={face:'Лицо',pose:'Поза',clothing:'Одежда',background:'Фон'};
function studioRenderReferences(){
 const root=$('studio-references');root.replaceChildren();
 for(const ref of studioRefs){
  const label=el('label',ref.title),select=el('select',''),remove=el('button','Убрать','secondary');remove.type='button';
  select.setAttribute('aria-label','Роль референса '+ref.title);
  studioSelectOptions(select,Object.entries(referenceNames).map(([id,name])=>({id,name})),ref.role);
  for(const option of select.options)option.disabled=studioRefs.some(other=>other!==ref&&other.role===option.value);
  select.onchange=()=>{ref.role=select.value;studioInvalidate();studioRenderReferences();};
  remove.onclick=()=>{studioRefs.splice(studioRefs.indexOf(ref),1);studioInvalidate();studioRenderReferences();};
  label.append(select);root.append(label,remove);
 }
 if(!studioRefs.length)root.append(el('p','Добавь до четырёх фото из галереи и укажи роль каждого.','detail'));
}
function studioAddReference(w){
 if(memberBusy||studioBusy)return;
 if(studioWork?.mid===w.mid||studioRefs.some(r=>r.mid===w.mid)||studioRefs.length>=4){
  $('member-gallery-status').textContent='Выбери другую работу. Можно добавить до четырёх референсов.';return;
 }
 const role=Object.keys(referenceNames).find(r=>!studioRefs.some(ref=>ref.role===r));
 studioRefs.push({mid:w.mid,title:w.title,role});
 memberTab('home');studioModeSet('editor');studioOpenWorkspace();studioRenderReferences();$('studio-editor-assets').scrollIntoView({block:'start'});
}
function initStudioMask(){
 const dialog=$('studio-mask'),image=$('studio-mask-image'),canvas=$('studio-mask-canvas'),frame=$('studio-mask-frame');
 const ctx=canvas.getContext('2d');
 let strokes=[],current=null,eraser=false,url=null,request=0;
 const paint=()=>{
  ctx.clearRect(0,0,canvas.width,canvas.height);
  for(const stroke of strokes){
   ctx.globalCompositeOperation=stroke.eraser?'destination-out':'source-over';
   ctx.strokeStyle='#e875ea';ctx.lineWidth=Math.max(2,canvas.width*0.035);
   ctx.lineCap=ctx.lineJoin='round';ctx.beginPath();
   for(const [index,p] of stroke.points.entries()){
    const x=p.x*canvas.width,y=p.y*canvas.height;
    if(index===0){ctx.moveTo(x,y);ctx.lineTo(x+0.01,y);}else ctx.lineTo(x,y);
   }
   ctx.stroke();
  }
  ctx.globalCompositeOperation='source-over';
 };
 const select=erase=>{
  eraser=erase;$('studio-mask-brush').setAttribute('aria-pressed',String(!erase));$('studio-mask-eraser').setAttribute('aria-pressed',String(erase));
 };
 const point=e=>{
  const rect=canvas.getBoundingClientRect();
  return {x:Math.min(1,Math.max(0,(e.clientX-rect.left)/rect.width)),y:Math.min(1,Math.max(0,(e.clientY-rect.top)/rect.height))};
 };
 canvas.onpointerdown=e=>{
  if(current||e.button!==0||strokes.length>=80)return;
  canvas.setPointerCapture(e.pointerId);current={pointer:e.pointerId,eraser,points:[point(e)]};strokes.push(current);paint();
 };
 canvas.onpointermove=e=>{if(current?.pointer===e.pointerId&&current.points.length<1500){current.points.push(point(e));paint();}};
 canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=()=>{current=null;};
 $('studio-mask-brush').onclick=()=>select(false);
 $('studio-mask-eraser').onclick=()=>select(true);
 $('studio-mask-undo').onclick=()=>{strokes.pop();current=null;paint();};
 $('studio-mask-reset').onclick=()=>{strokes=[];current=null;paint();};
 $('studio-mask-close').onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>{request++;image.replaceChildren();if(url)URL.revokeObjectURL(url);url=null;});
 $('studio-mask-open').onclick=()=>{
  if(!studioWork&&studioFiles.length!==1){studioStatus('Для выделения области выбери одно фото.');return;}
  if(typeof dialog.showModal!=='function'||!ctx){studioStatus('Предпросмотр маски недоступен в этом браузере.');return;}
  const seq=++request,status=$('studio-mask-status');
  strokes=[];current=null;select(false);canvas.hidden=true;image.replaceChildren();status.textContent='Загружаем исходник…';dialog.showModal();
  const valid=()=>request===seq&&dialog.open;
  const layout=img=>{
   if(!valid())return;
   if(!img?.naturalWidth){status.textContent='Исходник не открылся.';return;}
   const w=img.naturalWidth,h=img.naturalHeight,scale=Math.min(1,1200/Math.max(w,h));
   frame.style.aspectRatio=w+' / '+h;canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
   canvas.hidden=false;status.textContent=w+' × '+h+' px';paint();
  };
  if(studioWork)loadPrivatePreview({action:'member_preview',mid:studioWork.mid,original:true},image,valid,()=>layout(image.querySelector('img')),true);
  else{
   const img=el('img','');img.alt='Исходное фото';img.onload=()=>layout(img);img.onerror=()=>layout(null);
   url=URL.createObjectURL(studioFiles[0]);img.src=url;image.append(img);
  }
 };
}
function studioRpc(input,timeout=45000){
 return new Promise((resolve,reject)=>{
  let done=false;const finish=(e,x)=>{if(done)return;done=true;clearTimeout(timer);if(e||!x)reject(e||{message:'Нет ответа'});else resolve(x);};
  const timer=setTimeout(()=>finish({type:'TIMEOUT',message:'Ответ не получен'}),timeout);
  try{tg.Serverless.call('adminDashboard',input,finish);}catch(e){finish(e);}
 });
}
function studioStatus(text){$('studio-status').textContent=text;}
const studioDraftFields=[
 'studio-prompt','studio-style','studio-preset','studio-intensity','studio-tool','studio-personal-select','studio-logo-action',
 'studio-logo-edit-scope','studio-logo-edit-name','studio-logo-edit-bg','studio-logo-name','studio-logo-tagline','studio-logo-palette',
 'studio-logo-custom','studio-logo-layout','studio-logo-background','studio-logo-count','studio-logo-look','studio-sticker-composition',
 'studio-sticker-phrase','studio-sticker-phrases','studio-sticker-custom-style','studio-sticker-look','studio-sticker-outline',
 'studio-sticker-batch','studio-ratio','studio-shoot-plan','studio-shoot-name'
];
let studioDraftTimer,studioDraftReady=false,studioDraftLoading=false,studioDraftEdited=false,studioDraftQueue=Promise.resolve(),studioPending=null;
function setStudioPending(session){
 studioPending=session;
}
function saveStudioFields(){
 clearTimeout(studioDraftTimer);
 if(!studioDraftReady||!memberData||studioBusy)return;
 const fields={};
 for(const name of studioDraftFields){
  const field=$(name);if(field)fields[name]=field.type==='checkbox'?field.checked:field.value;
 }
 const draft={mode:studioMode,fields,extra:Array.from($('studio-extras').querySelectorAll('textarea'),t=>t.value),
  mid:studioWork?.mid??null,localCount:studioFiles.length,references:studioRefs.map(({mid,role})=>({mid,role}))};
 studioDraftQueue=studioDraftQueue.catch(()=>{}).then(()=>studioRpc({action:'member_studio_draft_save',draft}));
 studioDraftQueue.then(()=>{$('studio-draft-status').textContent='Черновик сохранён.';},()=>{$('studio-draft-status').textContent='Черновик пока не сохранён.';});
}
function deleteStudioFields(){
 clearTimeout(studioDraftTimer);
 studioDraftQueue=studioDraftQueue.catch(()=>{}).then(()=>studioRpc({action:'member_studio_draft_delete'}));
 studioDraftQueue.then(()=>{$('studio-draft-status').textContent='Черновик удалён.';},()=>{$('studio-draft-status').textContent='Удаление черновика не подтверждено.';});
}
async function restoreStudioFields(id){
 if(studioDraftReady||studioDraftLoading)return;
 studioDraftLoading=true;
 try{
  const {draft,work,missing,pendingSession}=await studioRpc({action:'member_studio_draft_get'});
  if(pendingSession){setStudioPending(pendingSession);studioUncertain=true;studioStatus('Проверяем предыдущий запуск.');studioSyncAvailability();studioPoll(true);}
  if(draft&&memberData?.profile.id===id&&!studioBusy&&!studioDraftEdited){
   studioWork=work;studioModeSet(draft.mode);studioWorkspaceVisited=true;$('studio-continue').hidden=false;
   studioRefs.splice(0,studioRefs.length,...(draft.references??[]));studioRenderReferences();
   for(const [name,value] of Object.entries(draft.fields)){
    const field=$(name);if(!studioDraftFields.includes(name)||!field)continue;
    if(field.type==='checkbox')field.checked=value;else field.value=value;
   }
   studioPreset(draft.fields['studio-preset']);
   for(const text of draft.extra){$('studio-extra-add').click();$('studio-extras').lastElementChild?.querySelector('textarea')?.setRangeText(text);}
   $('studio-prompt-count').textContent=$('studio-prompt').value.length+' / 500';
   $('studio-shoot-preview').replaceChildren(...studioShots().slice(0,5).map(shot=>el('li',shot)));
   studioLogoEditRender();studioRenderSources();
   $('studio-draft-status').textContent=missing?'Работа черновика недоступна. Выбери новый исходник.':draft.localCount?'Черновик восстановлен. Выбери локальные фото заново.':'Черновик восстановлен.';
  }
  studioDraftReady=true;
 }catch{$('studio-draft-status').textContent='Не удалось загрузить черновик.';}
 finally{studioDraftLoading=false;}
}
function studioInvalidate(){
 studioSession=null;studioQuoteData=null;studioSealed=new Set();$('studio-quote').hidden=true;studioSyncAvailability();
 if(studioDraftLoading)studioDraftEdited=true;
 if(studioDraftReady&&!studioBusy){
  clearTimeout(studioDraftTimer);studioDraftTimer=setTimeout(saveStudioFields,600);
 }
}
function studioSelectOptions(select,items,preferred){
 select.replaceChildren();for(const item of items){const option=el('option',item.name);option.value=item.id;select.append(option);}
 if(items.some(x=>x.id===preferred))select.value=preferred;
}
function studioPreset(preferred){
 const style=memberData?.catalog?.find(v=>v.id===$('studio-style').value);
 studioSelectOptions($('studio-preset'),style?.presets||[],preferred||'auto');
 $('studio-style-price').textContent=style?(style.price??1)+' кр. за фото'+(style.exclusive?' · только общий кошелёк':''):'Нет доступных коллекций.';
}
function studioPopulate(){
 const style=$('studio-style').value,preset=$('studio-preset').value,personal=$('studio-personal-select').value;
 studioSelectOptions($('studio-style'),(memberData?.catalog||[]).map(x=>({id:x.id,name:x.title})),style);studioPreset(preset);
 studioSelectOptions($('studio-personal-select'),(memberData?.personalStyles||[]).map(x=>({id:x.id,name:x.name})),personal);
 $('studio-personal-hint').textContent=memberData?.personalStyles?.length?'Промпт будет загружен из твоего сохранённого стиля.':'Создай личный стиль во вкладке «Стили».';
 const ratios=$('studio-ratio');
 for(const option of ratios.options)option.disabled=!(memberData?.photoFormats??['9:16','1:1']).includes(option.value);
 if(ratios.selectedOptions[0]?.disabled)ratios.value='9:16';
}
function studioSyncAvailability(){
 const unavailable=studioBusy||memberBusy||!memberData||memberData.paused||memberData.active||studioUncertain;
 $('studio-prepare').disabled=!!unavailable;
 $('studio-start').disabled=!!(unavailable||!studioSession||!studioQuoteData?.affordable);
 $('studio-file').disabled=studioBusy||memberBusy||!memberData||studioFiles.length>=5;
}
function studioSetBusy(value){
 studioBusy=value;memberBusy=value;memberButtons(value);
 for(const field of document.querySelectorAll('#studio-home input,#studio-home select,#studio-home textarea'))field.disabled=value;
 $('studio-file').disabled=value||!memberData||studioFiles.length>=5;
 studioSyncAvailability();
}
function studioLogoEditing(){return studioMode==='logo'&&$('studio-logo-action').value==='edit';}
function studioLogoEditRender(){
 const editing=studioLogoEditing(),scope=$('studio-logo-edit-scope').value;
 $('studio-logo-edit-fields').hidden=!editing;$('studio-logo-create-fields').hidden=editing;
 $('studio-logo-edit-name-wrap').hidden=!['text','free'].includes(scope);$('studio-logo-edit-bg-wrap').hidden=!['background','free'].includes(scope);
 if(studioMode==='logo')$('studio-prompt').placeholder=editing?'Например: замени надпись на новую, сохрани знак и геометрию.':'Расскажи о бренде, нише, символах и композиции.';
}
function studioModeSet(mode){
 if(studioBusy||!Object.hasOwn(studioLabels,mode))return;
 if(['shoot','personal'].includes(mode))$('studio-more-tools').open=true;
 studioMode=mode;studioInvalidate();if(mode==='logo')studioBatch=false;studioRenderSources();studioStickerBatchRender();
 for(const button of document.querySelectorAll('[data-studio-mode]'))button.setAttribute('aria-pressed',String(button.dataset.studioMode===mode));
 for(const name of ['ready','editor','personal','sticker','logo','shoot'])$('studio-'+name).hidden=name!==mode;
 $('studio-extra-add').hidden=mode==='shoot';
 $('studio-photo-format').hidden=['logo','sticker'].includes(mode);
 $('studio-editor-assets').hidden=mode!=='editor';
 if(mode==='editor')studioRenderReferences();
 $('studio-tool-title').textContent=studioLabels[mode];$('studio-workspace-mode').textContent=studioLabels[mode];$('studio-mode-hint').textContent=studioHints[mode];
 $('studio-prompt').placeholder=mode==='editor'?studioToolHints[$('studio-tool').value]:mode==='sticker'?'Например: персонаж держит фразу в руке, буквы объёмные, красная обводка.':mode==='logo'?'Расскажи о бренде, нише, символах и композиции.':'Например: мягкий свет, сохранить лицо и одежду.';studioLogoEditRender();
}
function studioChooseCatalog(id,preset){
 if(memberBusy)return;memberTab('home');studioModeSet('ready');$('studio-style').value=id;studioPreset(preset);studioOpenWorkspace();
}
function studioChoosePersonal(id){
 if(memberBusy)return;studioPopulate();memberTab('home');studioModeSet('personal');$('studio-personal-select').value=id;studioOpenWorkspace();
}
// The picker returns only its latest selection. Preserve existing File objects.
function studioMergeFiles(existing,incoming,maxFile=STUDIO_FILE_MAX,maxTotal=STUDIO_TOTAL){
 const files=[...existing,...incoming];
 if(files.length>5||files.some(f=>!['image/jpeg','image/png','image/webp'].includes(f.type)||!Number.isSafeInteger(f.size)||f.size<12||f.size>maxFile)||files.reduce((n,f)=>n+f.size,0)>maxTotal)return null;
 return files;
}
function studioRenderSources(){
 for(const url of studioObjectUrls)URL.revokeObjectURL(url);studioObjectUrls=[];
 const root=$('studio-photos');root.replaceChildren();
 if(studioWork){
  const card=el('div','','studio-source-card');const preview=el('div','','studio-source-preview');preview.append(el('span','✦'));
  card.append(preview,el('small',studioWork.title));root.append(card);
  const mid=studioWork.mid;loadPrivatePreview({action:'member_preview',mid},preview,()=>studioWork?.mid===mid&&preview.isConnected);
  $('studio-source-info').textContent='Выбрана работа из твоей галереи.';
 }else{
  for(const [index,file] of studioFiles.entries()){
   const url=URL.createObjectURL(file);studioObjectUrls.push(url);
   const card=el('div','','studio-source-card'),preview=el('div','','studio-source-preview'),img=el('img','');img.alt='Выбранное фото';img.src=url;preview.append(img);card.append(preview,el('small',file.name));const remove=el('button','× Убрать','secondary studio-source-remove');remove.type='button';remove.setAttribute('aria-label','Убрать фото '+(index+1));remove.disabled=studioBusy||memberBusy;remove.onclick=()=>{if(studioBusy||memberBusy)return;studioPhotoPhraseMap.delete(file);studioFiles=studioFiles.filter((_,i)=>i!==index);if(studioFiles.length<=1)studioBatch=false;studioInvalidate();studioRenderSources();studioStatus('');};card.append(remove);if(studioPhotoPhraseBatch()){const label=el('label','Фраза для фото '+(index+1)),field=el('textarea','');field.rows=2;field.maxLength=80;field.placeholder='Текст этого стикера';field.value=studioPhotoPhraseMap.get(file)||'';field.disabled=studioBusy||memberBusy;field.setAttribute('aria-label','Фраза для фото '+(index+1));field.oninput=()=>{studioPhotoPhraseMap.set(file,field.value);studioInvalidate();};label.append(field);card.append(label);}root.append(card);
  }
  $('studio-source-info').textContent=studioFiles.length?studioFiles.length+' фото · '+(studioFiles.reduce((sum,f)=>sum+f.size,0)/1048576).toFixed(1)+' МБ':'Одно фото или пакет до пяти снимков.';
 }
 $('studio-upload-title').textContent=studioMode==='logo'?(studioLogoEditing()?'Загрузить исходный логотип':'Референс (необязательно)'):studioMode==='sticker'&&!studioFiles.length&&!studioWork?'Фото (необязательно)':studioWork?'Выбрать новое фото':studioFiles.length?'＋ Добавить ещё фото':'Загрузить фотографию';
 $('studio-upload-hint').textContent=studioMode==='logo'?(studioLogoEditing()?'Один исходный логотип · JPG/PNG/WEBP':'До 1 изображения · можно без фото'):studioMode==='sticker'?'Можно без фото · либо 1–5 снимков':'1–5 фото · добавляй по одному или сразу несколько';
 if(!studioWork&&!studioFiles.length&&['logo','sticker'].includes(studioMode))$('studio-source-info').textContent=studioMode==='logo'?(studioLogoEditing()?'Выбери исходный логотип.':'Логотип можно создать только по описанию.'):'Стикер можно создать по описанию или из одной фразы, без фото.';
 $('studio-upload-label').classList.toggle('studio-source-full',studioFiles.length>=5);
 $('studio-file').disabled=studioBusy||memberBusy||!memberData||studioFiles.length>=5;
 $('studio-source-clear').hidden=!studioFiles.length&&!studioWork;
 $('member-batch').setAttribute('aria-pressed',String(studioBatch));studioStickerBatchRender();
}
function studioClearSource(){
 studioWork=null;studioFiles=[];studioPhotoPhraseMap.clear();studioBatch=false;$('studio-file').value='';studioInvalidate();studioRenderSources();
}
function studioUseWork(work){
 if(memberBusy)return;
 studioClearSource();studioWork=work;
 if(work.kind==='logo'){
  $('studio-logo-count').value='1';$('studio-logo-name').value=work.brand||'';$('studio-logo-action').value='edit';$('studio-logo-edit-scope').value='text';$('studio-logo-edit-name').value='';$('studio-logo-edit-bg').value='preserve';
  $('studio-prompt').value='';$('studio-extras').replaceChildren();$('studio-prompt-count').textContent='0 / 500';studioModeSet('logo');
 }else if(work.kind==='sticker'){
  $('studio-sticker-composition').value='illustration';$('studio-sticker-batch').checked=false;
  $('studio-sticker-phrase').value=work.phrase||'';$('studio-prompt').value='';$('studio-extras').replaceChildren();$('studio-prompt-count').textContent='0 / 500';studioModeSet('sticker');
 }else{
  $('studio-tool').value='free';studioModeSet('editor');
 }
 studioRenderSources();memberTab('home');studioOpenWorkspace();$('studio-config').scrollIntoView({block:'start',behavior:'smooth'});
 studioStatus('Выбрана готовая работа. Опиши, что нужно доработать.');
}
function studioDetails(){
 return [$('studio-prompt').value,...Array.from($('studio-extras').querySelectorAll('textarea')).map(t=>t.value)].map(t=>t.trim()).filter(Boolean);
}
function studioPhraseBatch(){return studioMode==='sticker'&&$('studio-sticker-batch').checked&&!studioFiles.length&&!studioWork;}
function studioPhotoPhraseBatch(){return studioMode==='sticker'&&$('studio-sticker-batch').checked&&studioFiles.length>0&&!studioWork;}
function studioPhotoPhrases(){return studioFiles.map(f=>(studioPhotoPhraseMap.get(f)||'').trim());}
function studioPhraseLines(){return $('studio-sticker-phrases').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);}
function studioShots(){return $('studio-shoot-plan').value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);}
function studioResultCount(){return studioMode==='shoot'?studioShots().length:studioPhraseBatch()?studioPhraseLines().length:studioMode==='logo'?(studioLogoEditing()?1:Number($('studio-logo-count').value)):studioWork?1:studioFiles.length||(studioMode==='sticker'?1:0);}
function studioStickerBatchRender(){
 const batch=studioPhraseBatch(),paired=studioPhotoPhraseBatch();$('studio-sticker-phrases-wrap').hidden=!batch;$('studio-sticker-phrase').hidden=batch||paired;$('studio-sticker-phrase-label').hidden=batch||paired;$('studio-sticker-photo-phrases-hint').hidden=!paired;
 const n=studioPhraseLines().length;$('studio-sticker-phrases-count').textContent=n+' / 5 фраз';
}
function studioQuoteRender(quote){
 studioQuoteData=quote;$('studio-quote').hidden=false;
 $('studio-quote-total').textContent=quote.total?quote.total+' кр. · '+quote.count+(studioMode==='logo'?' логотип':studioMode==='sticker'?' стикер(ов)':' фото'):'Без списания личных кредитов · '+quote.count+(studioMode==='logo'?' логотип':studioMode==='sticker'?' стикер(ов)':' фото');
 $('studio-quote-detail').textContent=(quote.charged?'Бесплатные/подарочные: '+quote.free+' · Общий кошелёк: '+quote.paid:'Доступ без списания личного баланса.')+(quote.exclusive?' · Эксклюзивная коллекция.':'')+(quote.affordable?'':' · Недостаточно кредитов.');
 studioSyncAvailability();
}
async function studioPrepare(){
 if(studioBusy||memberBusy||!memberData||memberData.paused||memberData.active||studioUncertain)return;
 const count=studioResultCount();
 const phraseBatch=studioPhraseBatch(),paired=studioPhotoPhraseBatch(),phrases=phraseBatch?studioPhraseLines():null,photoPhrases=paired?studioPhotoPhrases():null;
 if(studioMode==='sticker'&&$('studio-sticker-batch').checked&&studioWork){studioStatus('Для разных фраз загрузи 2–5 новых фото или убери работу из галереи.');return;}
 if(paired&&(count<2||count>5||photoPhrases.some(p=>!p||p.length>80||/[\x00-\x1f]/.test(p))||new Set(photoPhrases).size!==count)){studioStatus('Добавь 2–5 фото и введи отдельную непустую фразу под каждым фото (до 80 символов, без повторов).');return;}
 if(phraseBatch&&(studioWork||studioFiles.length)){studioStatus('Для пакета фраз убери фотографии.');return;}
 if(phraseBatch&&(count<2||count>5||phrases.some(p=>p.length>80||/[\x00-\x1f]/.test(p))||new Set(phrases).size!==count)){studioStatus('Введи 2–5 разных фраз, каждую с новой строки, до 80 символов.');return;}
 if(studioMode==='logo'&&count>1&&(studioFiles.length||studioWork)){studioStatus('Для нескольких концепций убери референс или выбери 1 вариант.');return;}
 if(studioLogoEditing()&&(!studioWork&&studioFiles.length!==1||studioFiles.length>1)){studioStatus('Для редактирования выбери один готовый логотип.');return;}
 if(studioMode==='logo'&&!studioLogoEditing()&&(studioFiles.length>1||!$('studio-logo-name').value.trim()||$('studio-logo-look').value==='custom'&&!$('studio-logo-custom').value.trim())){studioStatus('Введи название и описание произвольного стиля, если выбран, оставь не более одного референса.');return;}
 if(!count){studioStatus('Сначала выбери фотографию.');return;}
 if(studioMode!=='logo'&&studioBatch&&count<2&&!(studioMode==='sticker'&&!studioFiles.length&&!studioWork)){studioStatus('Для пакета выбери минимум два фото.');return;}
 const details=studioDetails();
 if(studioMode==='shoot'&&(!studioWork&&studioFiles.length!==1||count<2||count>5||!$('studio-shoot-name').value.trim()||!$('studio-prompt').value.trim())){
  studioStatus('Выбери одно фото, дай проекту название и добавь общий бриф и 2–5 кадров.');return;
 }
 if(studioLogoEditing()&&!details.length){studioStatus('Опиши, что изменить в исходном логотипе.');return;}
 if(studioMode==='sticker'){
  const phrase=phraseBatch?phrases[0]:paired?photoPhrases[0]:$('studio-sticker-phrase').value.trim(),text=$('studio-sticker-composition').value==='text',custom=$('studio-sticker-look').value==='custom'&&$('studio-sticker-custom-style').value.trim(),hasPhoto=!!studioWork||studioFiles.length>0;
  if(text&&hasPhoto){studioStatus('Для текстового стикера убери выбранные фото.');return;}
  if(text&&!phrase){studioStatus('Введи фразу текстового стикера.');return;}
  if(!hasPhoto&&!phrase&&!details.length&&!custom){studioStatus('Опиши стикер или введи фразу. Фото не обязательно.');return;}
 }
 if(studioMode==='sticker'&&$('studio-sticker-look').value==='custom'&&!$('studio-sticker-custom-style').value.trim()){studioStatus('Опиши произвольный стиль стикера.');return;}
 if(['custom','editor'].includes(studioMode)&&!details.length){studioStatus('Опиши желаемые изменения.');return;}
 if(['personal','retouch'].includes(studioMode)&&details.length>6){studioStatus('Для этого инструмента доступно до 6 дополнительных уточнений.');return;}
 if(studioMode==='ready'&&(!$('studio-style').value||!$('studio-preset').value)){studioStatus('Выбери доступный стиль и образ.');return;}
 if(studioMode==='personal'&&!$('studio-personal-select').value){studioStatus('Сначала сохрани личный стиль.');return;}
 studioInvalidate();studioSetBusy(true);studioStatus('Проверяем актуальную стоимость…');
 try{
  const session=personalId(),sources=studioWork?[{kind:'history',mid:studioWork.mid}]:studioFiles.map(f=>({kind:'upload',mime:f.type,bytes:f.size}));
  const x=await studioRpc({action:'member_studio_prepare',session,sources,mode:studioMode,details:studioMode==='shoot'?[$('studio-prompt').value.trim()]:details,...(studioMode==='shoot'?{shots:studioShots(),projectName:$('studio-shoot-name').value}:{}),ratio:$('studio-ratio').value,...(studioMode==='editor'&&studioRefs.length?{references:studioRefs.map(({mid,role})=>({mid,role}))}:{}),style:$('studio-style').value,preset:$('studio-preset').value,intensity:$('studio-intensity').value,tool:$('studio-tool').value,personalId:$('studio-personal-select').value,...(studioMode==='sticker'?{sticker:{composition:$('studio-sticker-composition').value,look:$('studio-sticker-look').value,outline:$('studio-sticker-outline').value,phrase:phraseBatch?phrases[0]:paired?photoPhrases[0]:$('studio-sticker-phrase').value.trim(),customStylePrompt:$('studio-sticker-custom-style').value.trim()},...(phraseBatch?{stickerPhrases:phrases}:paired?{stickerPhotoPhrases:photoPhrases}:{})}:{}),...(studioMode==='logo'?{logoCount:count,logo:studioLogoEditing()?{editScope:$('studio-logo-edit-scope').value,newName:['text','free'].includes($('studio-logo-edit-scope').value)?$('studio-logo-edit-name').value.trim():'',background:['background','free'].includes($('studio-logo-edit-scope').value)?$('studio-logo-edit-bg').value:'preserve'}:{name:$('studio-logo-name').value.trim(),tagline:$('studio-logo-tagline').value.trim(),palette:$('studio-logo-palette').value.trim(),look:$('studio-logo-look').value,layout:$('studio-logo-layout').value,background:$('studio-logo-background').value,custom:$('studio-logo-custom').value.trim()}}:{})});
  if(x.session!==session||!x.quote||x.quote.count!==count)throw Error('Количество работ не подтверждено. Рассчитай стоимость заново.');
  studioSession=session;studioQuoteRender(x.quote);studioStatus(x.quote.affordable?'Проверь стоимость. Загрузка и обработка начнутся после подтверждения.':'Недостаточно кредитов. Пополни баланс и рассчитай стоимость заново.');
 }catch(e){studioStatus(e?.message||'Стоимость не подтверждена. Обнови данные и попробуй снова.');$('studio-cancel-chat').hidden=e?.parameters?.code!=='STUDIO_CHAT_DRAFT';}
 finally{studioSetBusy(false);}
}
async function studioBase64(file,offset){
 const bytes=new Uint8Array(await file.slice(offset,offset+STUDIO_CHUNK).arrayBuffer());
 let text='';for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(text);
}
async function studioStart(){
 if(studioBusy||memberBusy||!memberData||memberData.paused||memberData.active||!studioSession||!studioQuoteData?.affordable||studioUncertain)return;
 const session=studioSession,expectedCount=studioResultCount(),phraseBatch=studioPhraseBatch(),paired=studioPhotoPhraseBatch();
 if(expectedCount!==studioQuoteData.count){studioInvalidate();studioStatus('Список работ изменился. Рассчитай стоимость заново.');return;}
 studioSetBusy(true);studioStatus('Подготавливаем фото…');let launchAttempted=false;
 try{
  if(!studioWork){
   for(let slot=0;slot<studioFiles.length;slot++){
    if(studioSealed.has(slot))continue;
    const file=studioFiles[slot];
    for(let offset=0;offset<file.size;offset+=STUDIO_CHUNK){
     const body=await studioBase64(file,offset);
     const x=await studioRpc({action:'member_studio_chunk',session,slot,offset,body});
     const expected=Math.min(file.size,offset+STUDIO_CHUNK);if(x.received!==expected)throw Error('Фрагмент не подтверждён.');
     studioStatus('Фото '+(slot+1)+'/'+studioFiles.length+' · загрузка '+Math.floor(100*expected/file.size)+'%');
    }
    studioStatus('Фото '+(slot+1)+'/'+studioFiles.length+' · проверка файла…');
    const x=await studioRpc({action:'member_studio_seal',session,slot},90000);if(!x.ready)throw Error('Файл не подтверждён.');
    studioSealed.add(slot);
   }
  }
  studioStatus('Запускаем фоновую обработку…');launchAttempted=true;setStudioPending(session);
  const x=await studioRpc({action:'member_studio_start',session,confirmed:true},90000);
  if(x.started){
   if(!x.unknown)setStudioPending(null);
   studioClearSource();$('studio-prompt').value='';$('studio-extras').replaceChildren();$('studio-prompt-count').textContent='0 / 500';
   deleteStudioFields();
   memberData.active=true;studioLastActive=true;studioStatus(x.unknown||x.count!==expectedCount?'Запуск принят, число задач требует проверки. Не повторяй обработку.':expectedCount>1?(studioMode==='logo'?'Запущено '+expectedCount+' концепций логотипа.':phraseBatch||paired?'Пакет из '+expectedCount+' стикеров запущен. Каждый стикер обрабатывается отдельно.':'Пакет из '+expectedCount+' фото запущен. Каждое фото обрабатывается отдельно.'):'Обработка запущена. Можно закрыть приложение.');
   $('studio-progress').hidden=false;$('studio-progress-title').textContent='Обработка запущена';studioPoll(true);return;
  }
  if(x.quote){setStudioPending(null);studioQuoteRender(x.quote);studioStatus(x.reason==='no_credits'?'Недостаточно кредитов. Пополни баланс.':'Цена изменилась. Подтверди обновлённую стоимость.');return;}
  if(x.unknown){studioUncertain=true;studioStatus('Запуск не подтверждён. Не повторяй обработку до проверки статуса и баланса.');$('studio-progress').hidden=false;studioPoll(true);return;}
  setStudioPending(null);studioStatus('Запуск отклонён: '+(x.reason==='busy'?'есть активная обработка':x.reason==='no_credits'?'недостаточно кредитов':'проверь настройки')+'.');
 }catch(e){
  if(launchAttempted){studioUncertain=true;studioStatus('Результат запуска неизвестен. Не повторяй платный запрос. Проверь статус и баланс.');$('studio-progress').hidden=false;studioPoll(true);}
  else{studioInvalidate();studioStatus((e?.message||'Загрузка не подтверждена.')+' Обработка не запускалась. Подготовь фото заново.');}
 }finally{studioSetBusy(false);if(memberData?.active||studioUncertain)studioPoll(true);}
}
let studioRecoverMid=null,studioRecoverChecks=0,studioSelectedJob=null;
function studioRecoveryButton(mid){
 const button=el('button','Восстановить готовый PNG','secondary');button.type='button';
 button.onclick=()=>catalogConfirm('Проверить готовый результат и доставить PNG? Если предыдущая отправка прошла, файл может прийти ещё раз.',async()=>{
  if(button.disabled)return;button.disabled=true;
  try{
   await studioRpc({action:'member_studio_recover_png',mid,confirmed:true});
   studioRecoverMid=mid;studioRecoverChecks=12;studioStatus('Запрошена доставка готового результата.');studioPoll(true);
  }catch(e){studioStatus(e?.message||'Восстановление не подтверждено.');}
  finally{button.disabled=false;}
 });
 return button;
}
function studioRetryButton(mid){
 const button=el('button','Повторить эту задачу','secondary');button.type='button';
 button.onclick=async()=>{
  if(studioBusy||memberBusy||studioUncertain)return;
  button.disabled=true;
  const session=personalId();
  try{
   const {quote}=await studioRpc({action:'member_studio_retry_prepare',mid,session});
   if(!quote?.affordable){studioStatus('Для новой задачи не хватает кредитов.');return;}
   const price=quote.charged?quote.total+' кр. · бесплатные '+quote.free+' · кошелёк '+quote.paid:'Без списания личных кредитов';
   catalogConfirm('Запустить заново только эту задачу? '+price+'.',async()=>{
    if(studioBusy||studioUncertain)return;
    studioSetBusy(true);setStudioPending(session);
    try{
     const result=await studioRpc({action:'member_studio_retry_start',mid,session,confirmed:true});
     if(!result.unknown)setStudioPending(null);
     studioUncertain=!!result.unknown;
     if(result.started){studioSelectedJob=null;memberData.active=true;studioStatus('Новая задача запущена.');}
     else studioStatus(result.unknown?'Запуск не подтверждён. Проверь статус.':'Запуск отклонён. Проверь цену и состояние студии.');
    }catch{studioUncertain=true;studioStatus('Запуск требует проверки.');}
    finally{studioSetBusy(false);studioPoll(true);}
   });
  }catch(e){studioStatus(e?.message||'Стоимость не подтверждена.');}
  finally{button.disabled=false;}
 };
 return button;
}
function studioRenderProgress(x){
 const panel=$('studio-progress');panel.hidden=!x.active&&!x.job&&!x.batch&&!studioUncertain;
 const stateNames={delivery:'Сбой доставки',unknown:'Результат не подтверждён',cancelled:'Отменено в студии',provider:'Сбой обработки OpenAI',source:'Сбой чтения исходника'};
 $('studio-progress-title').textContent=x.batch?'Пакет · получено '+x.batch.success+' из '+x.batch.total+' PNG':stateNames[x.job?.state]||x.job?.stage||'Статус пока неизвестен';
 const root=$('studio-progress-list');root.replaceChildren();
 if(x.activity?.length){
  const label=el('label','Недавние задачи');label.htmlFor='studio-task-list';
  const select=el('select','');select.id='studio-task-list';
  studioSelectOptions(select,[{id:'',name:'Текущая или последняя'},...x.activity.map(row=>({id:row.mid,
   name:row.stage+' · '+new Date(row.updated_at).toLocaleString('ru-RU')}))],studioSelectedJob);
  select.onchange=()=>{studioSelectedJob=select.value||null;studioPoll(true);};root.append(label,select);
 }
 if(x.batch){
  root.append(el('p','Завершено задач: '+x.batch.finished+'/'+x.batch.total,'detail'));
  for(const row of x.batch.rows||[]){
   const item=logLine((x.batch.kind==='sticker'?'Стикер ':x.batch.kind==='logo'?'Концепция ':'Фото ')+row.index,(stateNames[row.state]||row.stage)+(row.code?' · '+row.code:''));
   if(row.recoverable)item.append(studioRecoveryButton(row.mid));
   else if(row.retryable)item.append(studioRetryButton(row.mid));
   else if(row.mid&&row.done&&row.stage==='Готово'){
    const b=el('button','Получить PNG','secondary');b.type='button';b.onclick=()=>memberSend({action:'member_work',mid:row.mid},false);item.append(b);
   }
   root.append(item);
  }
 }else{
  if(x.job?.code)root.append(el('p','Код: '+x.job.code,'detail'));
  if(x.single?.recoverable)root.append(studioRecoveryButton(x.single.mid));
 }
 $('member-job').textContent=x.active?'Обработка: '+(x.job?.stage||'выполняется'):'Готов к новой обработке';
}
function studioPoll(immediate=false){
 clearTimeout(studioTimer);if(document.hidden||!memberMode)return;
 studioTimer=setTimeout(async()=>{
  if(studioBusy||memberBusy||studioPolling){studioPoll();return;}
  studioPolling=true;
  try{
   const x=await studioRpc({action:'member_studio_status',...(studioSelectedJob?{mid:studioSelectedJob}:{})});
   if(studioPending){
    const launch=await studioRpc({action:'member_studio_launch_status',session:studioPending});
    if(launch.terminal||launch.started&&!launch.unknown){setStudioPending(null);studioUncertain=false;}
   }
   const wasActive=studioLastActive||memberData?.active;studioLastActive=x.active;studioRenderProgress(x);
   if(memberData)memberData.active=x.active;
   if(wasActive&&!x.active){studioUncertain=!!studioPending;studioStatus(x.batch?(x.batch.success===x.batch.total?'Все '+x.batch.total+' PNG готовы.':'Получено '+x.batch.success+' из '+x.batch.total+' PNG. Проверь коды незавершённых задач и баланс. Не повторяй весь пакет.'):x.job?.stage==='Готово'?'Готово! Проверь галерею.':x.job?.stage==='Ошибка'?'Обработка завершилась ошибкой. Проверь код и сообщение в чате.':'Обработка завершила ожидание. Проверь результат в галерее.');loadMember();}
   if(studioRecoverMid){
    const recovered=x.batch?.rows?.find(r=>r.mid===studioRecoverMid)||(x.single?.mid===studioRecoverMid?{done:!x.single.recoverable,stage:x.job?.stage,code:x.job?.code}:null);
    if(recovered?.done&&recovered.stage==='Готово'&&recovered.code!=='PNG_HISTORY_UNCONFIRMED'){
     studioRecoverMid=null;studioRecoverChecks=0;studioStatus('PNG восстановлен. Проверь чат и галерею.');if(!memberBusy)loadMember();
    }else if(--studioRecoverChecks<=0){
     studioRecoverMid=null;studioRecoverChecks=0;studioStatus('Восстановление пока не подтверждено. Проверь статус позднее. Не запускай новую генерацию.');
    }
   }
   studioSyncAvailability();
   if(x.active||studioPending||studioUncertain||studioRecoverMid)studioPoll();
  }catch{if(studioRecoverMid&&--studioRecoverChecks<=0){studioRecoverMid=null;studioRecoverChecks=0;studioStatus('Не удалось подтвердить восстановление. Проверь статус позднее.');}if(memberData?.active||studioUncertain||studioRecoverMid)studioPoll();}
  finally{studioPolling=false;}
 },immediate?100:10000);
}
function initStudio(){
 initPromptHelper();
 initStudioMask();
 $('studio-shoot-name').oninput=studioInvalidate;
 $('studio-shoot-plan').oninput=()=>{$('studio-shoot-preview').replaceChildren(...studioShots().slice(0,5).map(shot=>el('li',shot)));studioInvalidate();};
 $('studio-draft-save').onclick=saveStudioFields;
 $('studio-ratio').onchange=studioInvalidate;
 $('studio-reference-pick').onclick=()=>memberTab('works');
 $('studio-draft-delete').onclick=()=>{
  if(!studioDraftReady||studioBusy)return;
  studioClearSource();$('studio-prompt').value='';$('studio-extras').replaceChildren();$('studio-prompt-count').textContent='0 / 500';
  studioRefs.length=0;studioRenderReferences();
  deleteStudioFields();
 };
 $('studio-create-portrait').onclick=()=>{if(studioBusy||memberBusy)return;memberTab('home');studioModeSet('ready');studioOpenWorkspace();if(!studioFiles.length&&!studioWork)$('studio-file').click();};
 $('studio-open-catalog').onclick=()=>memberTab('catalog');
 $('studio-continue').onclick=()=>{if(memberData)studioOpenWorkspace();};
 $('studio-workspace-back').onclick=()=>studioShowLanding();
 for(const b of document.querySelectorAll('[data-studio-mode]'))b.onclick=()=>{if(studioBusy||memberBusy)return;studioModeSet(b.dataset.studioMode);studioOpenWorkspace();};
 $('member-batch').onclick=()=>{if(studioBusy||memberBusy)return;if(['logo','sticker','shoot'].includes(studioMode))studioModeSet('ready');studioBatch=studioFiles.length>1||!studioBatch;studioInvalidate();studioRenderSources();studioStatus(studioBatch?'Добавь 2–5 фото по одному или сразу несколько.':'Можно выбрать одно фото.');studioOpenWorkspace();if(studioBatch&&!studioFiles.length&&!studioWork)$('studio-file').click();};
 $('studio-file').onchange=()=>{
  const files=Array.from($('studio-file').files||[]);$('studio-file').value='';
  if(!files.length||studioBusy||memberBusy)return;
  const merged=studioMergeFiles(studioMode==='logo'||studioWork?[]:studioFiles,files);
  if(studioMode==='logo'&&merged?.length!==1){studioStatus('Для логотипа выбери один референс.');return;}
  if(!merged){studioStatus('До пяти JPG/PNG/WEBP, максимум 10 МБ на фото и 20 МБ суммарно. Уже выбранные фото сохранены.');return;}
  for(const file of studioPhotoPhraseMap.keys())if(!merged.includes(file))studioPhotoPhraseMap.delete(file);studioWork=null;studioFiles=merged;studioBatch=merged.length>1||studioBatch;studioInvalidate();studioRenderSources();studioStatus(merged.length>1?'Выбрано '+merged.length+' фото. Каждый снимок обработается отдельно.':'');
 };
 $('studio-source-clear').onclick=studioClearSource;
 $('studio-style').onchange=()=>{studioPreset();studioInvalidate();};
 for(const id of ['studio-preset','studio-intensity','studio-personal-select','studio-sticker-outline'])$(id).onchange=studioInvalidate;
 $('studio-tool').onchange=()=>{$('studio-prompt').placeholder=studioToolHints[$('studio-tool').value];studioInvalidate();};
 $('studio-logo-action').onchange=()=>{studioInvalidate();studioLogoEditRender();studioRenderSources();};
 $('studio-logo-edit-scope').onchange=()=>{studioInvalidate();studioLogoEditRender();};$('studio-logo-edit-bg').onchange=studioInvalidate;
 for(const id of ['studio-logo-edit-name','studio-logo-name','studio-logo-tagline','studio-logo-palette','studio-logo-custom'])$(id).oninput=studioInvalidate;
 for(const id of ['studio-logo-layout','studio-logo-background','studio-logo-count'])$(id).onchange=studioInvalidate;
 $('studio-logo-look').onchange=()=>{$('studio-logo-custom-wrap').hidden=$('studio-logo-look').value!=='custom';studioInvalidate();};
 $('studio-sticker-composition').onchange=()=>{studioInvalidate();$('studio-sticker-phrase-label').textContent=$('studio-sticker-composition').value==='text'?'Фраза (обязательно)':'Фраза (необязательно)';};
 $('studio-sticker-phrase').oninput=studioInvalidate;
 $('studio-sticker-batch').onchange=()=>{studioInvalidate();studioRenderSources();if(studioPhotoPhraseBatch())studioStatus('Введи отдельную фразу под каждым из 2–5 фото.');else if(studioPhraseBatch())studioStatus('Введи 2–5 фраз или добавь 2–5 фото с отдельными подписями.');};
 $('studio-sticker-phrases').oninput=()=>{studioInvalidate();studioStickerBatchRender();};
 $('studio-sticker-custom-style').oninput=studioInvalidate;
 $('studio-sticker-look').onchange=()=>{$('studio-sticker-custom-wrap').hidden=$('studio-sticker-look').value!=='custom';studioInvalidate();};
 $('studio-prompt').oninput=()=>{$('studio-prompt-count').textContent=$('studio-prompt').value.length+' / 500';studioInvalidate();};
 $('studio-extra-add').onclick=()=>{
  const root=$('studio-extras');if(root.children.length>=6)return;
  const wrap=el('div','','studio-extra'),t=el('textarea','');t.maxLength=500;t.rows=2;t.placeholder='Дополнительное уточнение';t.setAttribute('aria-label','Дополнительное уточнение');t.oninput=studioInvalidate;
  const b=el('button','Убрать','secondary');b.type='button';b.onclick=()=>{wrap.remove();studioInvalidate();};wrap.append(t,b);root.append(wrap);studioInvalidate();
 };
 $('studio-prepare').onclick=()=>{$('studio-cancel-chat').hidden=true;studioPrepare();};$('studio-start').onclick=studioStart;
 $('studio-cancel-chat').onclick=()=>catalogConfirm('Отменить незапущенный черновик из старого меню? Активная генерация не будет остановлена.',async()=>{if(studioBusy||memberBusy)return;studioSetBusy(true);try{const x=await studioRpc({action:'member_studio_cancel_chat',confirmed:true});if(x.cancelled){$('studio-cancel-chat').hidden=true;studioStatus('Старый выбор отменён. Рассчитай стоимость заново.');}}catch(e){studioStatus(e?.message||'Отмена не подтверждена.');}finally{studioSetBusy(false);}});
 $('studio-quote-cancel').onclick=()=>{const session=studioSession;studioInvalidate();if(session)studioRpc({action:'member_studio_discard',session}).catch(()=>{});studioStatus('Измени настройки и рассчитай стоимость заново.');};
 $('studio-progress-refresh').onclick=()=>studioPoll(true);
 $('studio-progress-gallery').onclick=()=>{memberTab('works');loadMember();};
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(studioTimer);else if(memberData?.active||studioUncertain||studioRecoverMid)studioPoll(true);});
 studioModeSet('ready');studioRenderSources();
}
function initPromptHelper(){
 const mode=$('prompt-template'),suggestion=$('prompt-suggestion'),completeness=$('prompt-completeness');
 const fields=['subject','mood','purpose','preserve'];
 const groups={photo:['Создай портрет','custom'],edit:['Доработай фото','editor'],sticker:['Создай стикер','sticker'],logo:['Создай логотип','logo']};
 const update=()=>{
  const missing=fields.filter(id=>!$('prompt-'+id).value.trim()).length;
  completeness.textContent=missing?'Заполнено '+(fields.length-missing)+' из '+fields.length+' уточнений.':'Заполнены все четыре уточнения.';
 };
 for(const field of fields)$('prompt-'+field).oninput=update;
 $('prompt-build').onclick=()=>{
  const [subject,mood,purpose,preserve]=fields.map(id=>$('prompt-'+id).value.trim());
  suggestion.value=[groups[mode.value][0]+(subject?' — '+subject:'.'),mood?'Настроение — '+mood:'',
   purpose?'Назначение — '+purpose:'',preserve?'Обязательные детали — '+preserve:''].filter(Boolean).join('\n').slice(0,500);
  update();
 };
 $('prompt-apply').onclick=()=>{
  if(memberBusy||studioBusy||!suggestion.value.trim())return;
  const selected=groups[mode.value][1];
  if(selected==='editor')$('studio-tool').value='free';
  if(selected==='logo'&&!$('studio-logo-name').value)$('studio-logo-name').value=$('prompt-subject').value.trim().slice(0,80);
  studioModeSet(selected);$('studio-prompt').value=suggestion.value;$('studio-prompt').oninput();
  $('studio-config').scrollIntoView({block:'start'});$('studio-prompt').focus();
 };
 $('prompt-helper').ontoggle=()=>{
  if(!$('prompt-helper').open||!memberData)return;
  const balance=memberData.balance;
  $('prompt-balance').textContent=balance.admin?'Для твоего аккаунта доступны генерации без личного списания.':
   'Баланс: '+number(balance.total)+' кр. Студия покажет стоимость перед запуском.';
 };
 const select=$('studio-recommend-style'),status=$('studio-recommend-status'),result=$('studio-recommend-result');
 const render=p=>{
  const catalog=memberData?.catalog||[],style=catalog.find(s=>s.id===p?.style);
  studioSelectOptions(select,catalog.map(s=>({id:s.id,name:s.title})),style?.id??select.value);
  $('studio-recommend-disable').disabled=!p?.enabled;
  result.replaceChildren();
  status.textContent=p?.enabled?'Предпочтение сохранено.':'Рекомендации выключены.';
  if(style&&p.enabled){
   const use=el('button','Попробовать · '+style.title,'secondary');use.type='button';
   use.onclick=()=>studioChooseCatalog(style.id,style.presets[0]?.id);result.append(use);
  }
 };
 $('studio-recommend').ontoggle=async()=>{
  if(!$('studio-recommend').open||!memberData)return;
  try{render((await studioRpc({action:'member_preferences'})).recommendations);}catch{status.textContent='Не удалось загрузить настройку.';}
 };
 const change=async enabled=>{
  if(memberBusy||!memberData)return;
  try{render((await studioRpc({action:'member_recommendation_set',enabled,style:select.value})).recommendations);}
  catch{status.textContent='Не удалось сохранить настройку.';}
 };
 $('studio-recommend-enable').onclick=()=>change(true);
 $('studio-recommend-disable').onclick=()=>change(false);
}

function renderMember(x){
 memberData=x;
 if(!$('studio-home').hidden&&!$('studio-landing').hidden)renderStudioLandingPreview();
 studioPopulate();
 restoreStudioFields(x.profile.id);
 $('member-name').textContent=[x.profile.name,x.profile.username?'@'+x.profile.username:'','ID '+x.profile.id].filter(Boolean).join(' · ');
 $('member-total').textContent=x.balance.admin?'∞':number(x.balance.total);
 $('member-balance').textContent='Бесплатные и подарочные: '+number(x.balance.free)+' · Общий кошелёк: '+number(x.balance.paid);
 $('member-job').textContent=x.paused?'Студия временно приостановлена.':x.active?'Обработка: '+(x.lastJob?.stage||'выполняется'):'Готов к новой обработке';
 renderMemberGallery();renderPersonalStyles();
 if(document.querySelector('[data-member-tab="catalog"][aria-pressed="true"]'))renderStyleCatalog();
 $('member-operations').replaceChildren();
 for(const o of x.operations){
  const label=o.source==='automatic_technical'?'Автовозврат за сбой':memberLabels[o.kind]||o.kind;
  $('member-operations').append(logLine((o.delta>0?'+':'')+o.delta+' · '+label,new Date(o.created_at).toLocaleString('ru-RU')));
 }
 if(!x.operations.length)$('member-operations').append(el('p','Операций пока нет.','detail'));
 $('member-purchases').replaceChildren();
 for(const p of x.purchases)$('member-purchases').append(logLine((p.amount==null?'Покупка':money(p.source,p.amount))+' · '+p.delta+' ген.',new Date(p.created_at).toLocaleString('ru-RU')));
 if(!x.purchases.length)$('member-purchases').append(el('p','Покупок пока нет.','detail'));
 $('member-cabinet').hidden=false;$('status').textContent='Данные обновлены: '+new Date().toLocaleTimeString('ru-RU');
 memberButtons(false);studioSyncAvailability();if(document.querySelector('[data-member-tab="more"][aria-pressed="true"]'))loadMemberPreferences();if(document.querySelector('[data-member-tab="wallet"][aria-pressed="true"]')){if(walletMethod==='rub')loadRubShop();else loadWalletShop();}if(x.active||x.lastJob)studioPoll(true);
}
function loadMember(){
 if(memberBusy)return;
 resetMemberGallery();catalogSeq++;landingPreviewSeq++;landingPreviewKey=null;landingPreviewLoading=false;$('studio-landing-sample').hidden=true;$('studio-landing-hero').classList.remove('has-example');$('studio-landing-preview').replaceChildren();$('personal-list').replaceChildren();$('member-catalog').replaceChildren();$('member-works').replaceChildren();
 if(!tg?.initData||typeof tg.Serverless?.call!=='function'){$('status').textContent='Открой личный кабинет из Telegram. При необходимости обнови приложение.';return;}
 memberBusy=true;memberButtons(true);const seq=++memberSeq;$('status').textContent='Загружаем твой кабинет…';
 rpc('adminDashboard',{action:'member_profile'},(e,x)=>{
  if(seq!==memberSeq)return;
  memberBusy=false;
  if(e||!x){memberData=null;resetMemberGallery();$('member-works').replaceChildren();$('member-cabinet').hidden=true;$('status').textContent=e?.parameters?.code==='MEMBER_DENIED'?'Кабинет недоступен для этого аккаунта.':'Не удалось загрузить кабинет.';$('member-cabinet').hidden=false;memberButtons(true);$('member-refresh').disabled=false;return;}
  try{renderMember(x);}catch{memberData=null;$('status').textContent='Не удалось отобразить кабинет.';memberButtons(true);$('member-refresh').disabled=false;}
 });
}

let walletShop=null,walletChoice=null,walletRequest=null,walletBusy=false,walletOrder=null,walletPollTimer=null,walletPollCount=0,walletUncertain=false;
function walletMessage(text){$('wallet-status').textContent=text;}
function walletStateLabel(state){return ({credited:'Начислено',pending:'Ожидает подтверждения',issued:'Счёт создан',expired:'Срок счёта истёк'})[state]||'Неизвестный статус';}
function walletRender(){
 const root=$('wallet-packages');root.replaceChildren();
 if(!walletShop?.enabled)root.append(el('p','Продажи Stars сейчас недоступны.','detail'));
 for(const item of walletShop?.packages||[]){
  const b=el('button','','wallet-package secondary');b.type='button';b.disabled=walletBusy||memberBusy||walletUncertain||rubUncertain;
  b.append(el('strong',item.credits+' кредитов'),el('span',item.stars+' ⭐'),el('small',(item.stars/item.credits).toFixed(1)+' ⭐ за кредит'));
  b.onclick=()=>{if(walletBusy||memberBusy||walletUncertain)return;walletChoice=item;walletRequest=personalId();$('wallet-confirm-text').textContent=item.credits+' кредитов · '+item.stars+' ⭐';$('wallet-confirm').hidden=false;walletMessage('Проверь сумму перед оплатой.');};root.append(b);
 }
 const recent=$('wallet-recent');recent.replaceChildren();
 if(walletShop?.recent?.length)recent.append(el('h3','Последние счета Stars'));
 for(const o of walletShop?.recent||[]){const row=el('div','','wallet-order');row.append(el('strong',o.credits+' кр. · '+o.stars+' ⭐'),el('small',walletStateLabel(o.status)));if(o.status==='pending'){const b=el('button','Проверить','secondary');b.type='button';b.onclick=()=>{walletOrder=o.id;walletPollCount=0;checkWalletOrder();};row.append(b);}recent.append(row);}
}
async function loadWalletShop(){
 if(walletBusy||memberBusy||!memberData)return;
 walletBusy=true;walletMessage('Загружаем актуальные тарифы…');
 try{walletShop=await studioRpc({action:'member_payment_shop'});walletMessage('');}catch{walletMessage('Тарифы не загрузились. Обнови данные.');}
 finally{walletBusy=false;walletRender();}
}
async function checkWalletOrder(){
 clearTimeout(walletPollTimer);
 if(!walletOrder||walletBusy||memberBusy)return;
 walletBusy=true;
 try{
  const x=await studioRpc({action:'member_payment_status',order:walletOrder});
  const o=x.order;
  walletMessage(o.status==='credited'?'Оплата подтверждена! Начислено '+o.credits+' кредитов.':walletStateLabel(o.status)+'. Не оплачивай повторно, если звёзды списаны.');
  if(o.status==='credited'){walletUncertain=false;walletOrder=null;walletChoice=null;walletRequest=null;$('wallet-confirm').hidden=true;walletBusy=false;loadMember();return;}
  if(o.status==='expired'){walletUncertain=false;walletOrder=null;walletRender();}else if(['pending','issued'].includes(o.status)&&walletPollCount++<5)walletPollTimer=setTimeout(checkWalletOrder,5000);
 }catch{walletMessage('Статус платежа пока неизвестен. Проверь позже, не оплачивай повторно.');}
 finally{walletBusy=false;}
}
async function walletPay(){
 if(walletBusy||memberBusy||walletUncertain||rubUncertain||!walletChoice||!walletRequest)return;
 if(typeof tg?.openInvoice!=='function'){walletMessage('Обнови Telegram для оплаты внутри приложения.');return;}
 walletBusy=true;$('wallet-pay').disabled=true;walletMessage('Создаём защищённый счёт…');
 try{
  const x=await studioRpc({action:'member_payment_invoice',confirmed:true,request:walletRequest,packageId:walletChoice.id,tariffVersion:walletShop.tariffVersion,credits:walletChoice.credits,stars:walletChoice.stars});
  walletOrder=x.order.id;walletPollCount=0;
  if(!x.link){walletUncertain=true;walletBusy=false;walletRender();checkWalletOrder();return;}
  if(!/^https:\/\/t\.me\/(?:\$|invoice\/)[A-Za-z0-9_-]+$/.test(x.link))throw Error('PAY_LINK');
  $('wallet-confirm').hidden=true;
  tg.openInvoice(x.link,status=>{
   walletBusy=false;walletUncertain=status!=='cancelled'&&status!=='failed';$('wallet-pay').disabled=false;walletRender();
   walletMessage(status==='cancelled'?'Оплата отменена. Проверяем состояние счёта.':'Проверяем подтверждение платежа…');
   checkWalletOrder();
  });
  return;
 }catch(e){walletMessage(e?.parameters?.code==='PAY_PRICE'?'Тариф изменился. Обнови цены и выбери пакет заново.':'Счёт не подтверждён. Если уже было списание, не оплачивай повторно.');}
 walletBusy=false;$('wallet-pay').disabled=false;
}
let walletMethod='stars',rubShop=null,rubChoice=null,rubRequest=null,rubBusy=false,rubOrder=null,rubTimer=null,rubPollCount=0,rubUncertain=false;
function rubMessage(text){$('wallet-rub-status').textContent=text;}
function rubRender(){
 const root=$('wallet-rub-packages');root.replaceChildren();
 if(!rubShop?.enabled)root.append(el('p','Оплата ЮKassa сейчас недоступна.','detail'));
 for(const item of rubShop?.packages||[]){
  const b=el('button','','wallet-package secondary');b.type='button';b.disabled=rubBusy||memberBusy||rubUncertain||walletBusy||walletUncertain;
  b.append(el('strong',item.credits+' кредитов'),el('span',number(item.rub)+' ₽'),el('small',(item.rub/item.credits).toFixed(1)+' ₽ за кредит'));
  b.onclick=()=>{if(rubBusy||memberBusy||rubUncertain||walletBusy||walletUncertain)return;rubChoice=item;rubRequest=personalId();$('wallet-rub-confirm-text').textContent=item.credits+' кредитов · '+number(item.rub)+' ₽';$('wallet-rub-confirm').hidden=false;rubMessage('Проверь сумму перед оплатой.');};root.append(b);
 }
 const recent=$('wallet-rub-recent');recent.replaceChildren();
 if(rubShop?.recent?.length)recent.append(el('h3','Последние счета ЮKassa'));
 for(const o of rubShop?.recent||[]){const row=el('div','','wallet-order');row.append(el('strong',o.credits+' кр. · '+number(o.rub)+' ₽'),el('small',walletStateLabel(o.status)));if(['pending','issued'].includes(o.status)){const b=el('button','Проверить','secondary');b.type='button';b.onclick=()=>{if(rubBusy)return;rubOrder=o.id;rubPollCount=0;checkRubOrder();};row.append(b);}recent.append(row);}
}
async function loadRubShop(){
 if(rubBusy||memberBusy||!memberData)return;
 rubBusy=true;rubMessage('Загружаем рублёвые тарифы…');
 try{rubShop=await studioRpc({action:'member_payment_rub_shop'});rubMessage('');}catch{rubShop=null;rubMessage('Не удалось загрузить тарифы ЮKassa.');}
 finally{rubBusy=false;rubRender();}
}
async function checkRubOrder(){
 clearTimeout(rubTimer);if(!rubOrder||rubBusy||memberBusy)return;rubBusy=true;
 try{
  const x=await studioRpc({action:'member_payment_rub_status',order:rubOrder}),o=x.order;
  rubMessage(o.status==='credited'?'Оплата подтверждена! Начислено '+o.credits+' кредитов.':walletStateLabel(o.status)+'. Не оплачивай повторно, если деньги списаны.');
  if(o.status==='credited'){rubUncertain=false;rubOrder=null;rubChoice=null;rubRequest=null;$('wallet-rub-confirm').hidden=true;rubBusy=false;loadMember();return;}
  if(o.status==='expired'){rubUncertain=false;rubOrder=null;}else if(['pending','issued'].includes(o.status)&&rubPollCount++<5)rubTimer=setTimeout(checkRubOrder,5000);
 }catch{rubMessage('Статус платежа неизвестен. Проверь позже, не оплачивай повторно.');}
 finally{rubBusy=false;rubRender();}
}
async function rubPay(){
 if(rubBusy||memberBusy||rubUncertain||walletBusy||walletUncertain||!rubChoice||!rubRequest)return;
 if(typeof tg?.openInvoice!=='function'){rubMessage('Обнови Telegram для оплаты внутри приложения.');return;}
 rubBusy=true;$('wallet-rub-pay').disabled=true;rubMessage('Создаём защищённый счёт ЮKassa…');
 try{
  const x=await studioRpc({action:'member_payment_rub_invoice',confirmed:true,request:rubRequest,packageId:rubChoice.id,tariffVersion:rubShop.tariffVersion,credits:rubChoice.credits,rub:rubChoice.rub});
  rubOrder=x.order.id;rubPollCount=0;
  if(!x.link){rubUncertain=true;rubBusy=false;$('wallet-rub-pay').disabled=false;rubRender();checkRubOrder();return;}
  if(!/^https:\/\/t\.me\/(?:\$|invoice\/)[A-Za-z0-9_-]+$/.test(x.link))throw Error('PAY_LINK');
  $('wallet-rub-confirm').hidden=true;
  tg.openInvoice(x.link,status=>{
   rubBusy=false;rubUncertain=status!=='cancelled'&&status!=='failed';$('wallet-rub-pay').disabled=false;rubRender();
   rubMessage(status==='cancelled'?'Оплата отменена. Проверяем счёт.':'Проверяем подтверждение платежа…');checkRubOrder();
  });return;
 }catch(e){rubMessage(e?.parameters?.code==='PAY_PRICE'?'Тариф изменился. Обнови цены.':'Счёт не подтверждён. Не оплачивай повторно, если было списание.');}
 rubBusy=false;$('wallet-rub-pay').disabled=false;
}
function setWalletMethod(method){
 if(walletBusy||rubBusy)return;
 walletMethod=method;
 $('wallet-method-stars').setAttribute('aria-pressed',String(method==='stars'));
 $('wallet-method-rub').setAttribute('aria-pressed',String(method==='rub'));
 $('wallet-stars-panel').hidden=method!=='stars';$('wallet-rub-panel').hidden=method!=='rub';
 if(method==='rub')loadRubShop();else loadWalletShop();
}
function initWalletShop(){
 $('member-shop').onclick=()=>{memberTab('wallet');$('wallet-packages').scrollIntoView({block:'start',behavior:'smooth'});};
 $('wallet-pay').onclick=walletPay;$('wallet-cancel').onclick=()=>{if(walletBusy)return;walletChoice=null;walletRequest=null;$('wallet-confirm').hidden=true;};
 $('wallet-refresh').onclick=()=>{if(walletBusy||memberBusy)return;if(walletOrder)checkWalletOrder();else loadMember();};
 $('wallet-method-stars').onclick=()=>setWalletMethod('stars');$('wallet-method-rub').onclick=()=>setWalletMethod('rub');
 $('wallet-rub-pay').onclick=rubPay;$('wallet-rub-cancel').onclick=()=>{if(rubBusy)return;rubChoice=null;rubRequest=null;$('wallet-rub-confirm').hidden=true;};
 $('wallet-rub-refresh').onclick=()=>{if(rubBusy||memberBusy)return;if(rubOrder)checkRubOrder();else loadMember();};
}

let memberReferralBusy=false,memberPromoBusy=false;
async function loadMemberReferral(){
 if(memberReferralBusy||memberBusy||!memberData)return;
 memberReferralBusy=true;
 $('member-referral-panel').hidden=false;
 $('member-referral-status').textContent='Загружаем статистику…';
 $('member-referral-copy').disabled=true;$('member-referral-share').disabled=true;
 try{
  const x=await studioRpc({action:'member_referral'});
  if(!/^https:\/\/t\.me\/Neuromagic_by13th_bot\?start=ref_[1-9]\d*$/.test(x.link))throw Error('REFERRAL_LINK');
  $('member-referral-link').value=x.link;
  $('member-referral-stats').replaceChildren(...[['Приглашено',x.invited],['Купили',x.buyers],['Бонусы',x.earned]].map(([label,n])=>logLine(number(n),label)));
  $('member-referral-status').textContent='';$('member-referral-copy').disabled=false;$('member-referral-share').disabled=false;
 }catch{$('member-referral-link').value='';$('member-referral-stats').replaceChildren();$('member-referral-status').textContent='Не удалось загрузить. Нажми «Пригласить друзей» ещё раз.';}
 finally{memberReferralBusy=false;}
}
async function applyMemberPromo(){
 if(memberPromoBusy||memberBusy||!memberData)return;
 const code=$('member-promo-code').value.trim().toUpperCase(),status=$('member-promo-status');
 if(!/^[A-Z0-9_-]{4,32}$/.test(code)){status.textContent='Введи код из 4–32 латинских букв, цифр, дефисов или подчёркиваний.';return;}
 if(memberData.balance.admin){status.textContent='Промокоды доступны обычным участникам студии.';return;}
 memberPromoBusy=true;$('member-promo-apply').disabled=true;status.textContent='Проверяем промокод…';
 try{
  const x=await studioRpc({action:'member_promo',code});
  if(x.status==='credited'||x.status==='already'){
   status.textContent=x.status==='credited'?'Начислено '+number(x.credits)+' кр. в общий кошелёк.':'Промокод уже активирован. Повторного начисления нет.';
   $('member-promo-code').value='';loadMember();
  }else if(x.status==='unavailable')status.textContent='Промокод недоступен: проверь код, срок и лимит.';
  else throw Error('PROMO_STATUS');
 }catch(e){status.textContent=e?.parameters?.code==='MEMBER_PROMO_BUSY'?'Повтори через несколько секунд.':'Не удалось подтвердить активацию. Повтори тот же код — двойного начисления не будет.';}
 finally{memberPromoBusy=false;$('member-promo-apply').disabled=memberBusy;}
}
function initMemberGrowth(){
 $('member-referral').onclick=loadMemberReferral;
 $('member-referral-copy').onclick=async()=>{
  const field=$('member-referral-link');if(!field.value)return;
  try{await navigator.clipboard.writeText(field.value);$('member-referral-status').textContent='Ссылка скопирована.';}
  catch{field.focus();field.select();$('member-referral-status').textContent='Скопируй выделенную ссылку вручную.';}
 };
 $('member-referral-share').onclick=()=>{
  const link=$('member-referral-link').value;if(!link)return;
  if(typeof tg?.openTelegramLink==='function')tg.openTelegramLink('https://t.me/share/url?url='+encodeURIComponent(link)+'&text='+encodeURIComponent('Попробуй Нейромагию ✨'));
  else{$('member-referral-link').focus();$('member-referral-link').select();$('member-referral-status').textContent='Скопируй ссылку и отправь другу.';}
 };
 $('member-promo-apply').onclick=applyMemberPromo;
}
let memberPrefs=null,memberPrefBusy=false,memberPrefPending=null;
function prefStatus(text){$('member-pref-status').textContent=text;}
function renderMemberPreferences(){
 const x=memberPrefs;
 $('member-archive-state').textContent=!x?'Настройки недоступны.':x.archive==='enabled'?'Сохранение включено':x.archive==='disabled'?'Сохранение выключено':'Сохранение ещё не включено';
 $('member-privacy').textContent=x?.archive==='enabled'?'Отключить сохранение':'Включить сохранение';
 $('member-news-state').textContent=!x?'Настройки недоступны.':x.news?'Подписка включена':'Подписка выключена';
 $('member-news-toggle').textContent=x?.news?'Отписаться':'Подписаться';
 $('member-support-info').textContent=!x?'Настройки недоступны.':'Ответ появится в списке обращений.';
 $('member-offers').hidden=!x?.offersEnabled;
 for(const id of ['member-privacy','member-archive-delete','member-news-toggle'])$(id).disabled=!x||memberPrefBusy||memberBusy;
 $('member-support').disabled=!x?.supportAvailable||memberPrefBusy||memberBusy;
}
const retentionLabels={archive:'Облачный архив',gallery:'Галерея',all:'Архив и галерея'};
let supportRequest=null,retentionRequest=null;
async function loadSupport(){
 const root=$('member-support-tickets');
 try{
  const [x,tasks]=await Promise.all([studioRpc({action:'member_support_list'}),studioRpc({action:'member_studio_status'})]);
  root.replaceChildren();
  for(const t of x.tickets){
   const item=logLine(t.statusLabel,t.body);
   if(t.reply)item.append(el('p',t.reply));
   root.append(item);
  }
  const select=$('member-support-mid');
  studioSelectOptions(select,[{id:'',name:'Без привязки'},...tasks.activity.map(r=>({id:r.mid,name:r.stage+' · '+new Date(r.updated_at).toLocaleString('ru-RU')}))],select.value);
 }catch{root.replaceChildren(el('p','Не удалось загрузить обращения.','detail'));}
}
async function loadRetention(confirm=false){
 const scope=$('member-retention-scope').value,status=$('member-retention-status');
 status.textContent='Считаем записи…';
 try{
  const x=await studioRpc({action:'member_retention_estimate',scope});
  if(scope!==$('member-retention-scope').value)return;
  status.textContent='Записей в выбранной области: '+x.estimate+'. '+(x.plannedDays?'Проект срока хранения: '+x.plannedDays+' дн.':'Срок хранения ещё согласуется.');
  $('member-retention-list').replaceChildren(...x.requests.map(r=>el('li',retentionLabels[r.scope]+' · '+(r.status==='pending'?'Ожидает рассмотрения':'Рассмотрено'))));
  if(confirm){
   if(retentionRequest?.scope!==scope)retentionRequest={scope,id:randomId()};
   confirmMemberPreference({action:'member_retention_request',scope,requestId:retentionRequest.id},
    'Зарегистрировать запрос? Записей в выбранной области: '+x.estimate+'. Файлы в Telegram и действия сторонних сервисов обрабатываются отдельно.');
  }
 }catch{status.textContent='Оценка пока недоступна.';}
}
async function loadMemberPreferences(){
 if(memberPrefBusy||memberBusy||!memberData)return;
 memberPrefBusy=true;renderMemberPreferences();
 try{memberPrefs=await studioRpc({action:'member_preferences'});prefStatus('');}catch{memberPrefs=null;prefStatus('Не удалось загрузить настройки. Открой профиль снова.');}
 finally{memberPrefBusy=false;renderMemberPreferences();}
 if(memberPrefs){loadSupport();loadRetention();}
}
function confirmMemberPreference(input,text){
 if(!memberPrefs||memberPrefBusy||memberBusy)return;
 memberPrefPending=input;$('member-pref-confirm-text').textContent=text;$('member-pref-confirm').hidden=false;$('member-pref-confirm').scrollIntoView({block:'nearest'});
}
async function applyMemberPreference(){
 if(!memberPrefPending||memberPrefBusy||memberBusy)return;
 const input=memberPrefPending;memberPrefPending=null;$('member-pref-confirm').hidden=true;memberPrefBusy=true;renderMemberPreferences();
 const support=input.action==='member_support_send';
 if(support)$('member-support-status').textContent='Отправляем…';else prefStatus('Сохраняем…');
 try{
  const x=await studioRpc({...input,confirmed:true});
  if(support){
   $('member-support-status').textContent=x.status==='sent'?'Обращение отправлено.':x.status==='recent'?'Обращение уже отправлялось недавно.':x.status==='unavailable'?'Канал поддержки недоступен.':'Доставка не подтверждена. Не отправляй сообщение повторно сразу.';
   if(x.status==='sent'){$('member-support-text').value='';supportRequest=null;loadSupport();}
  }else if(input.action==='member_retention_request'){
   prefStatus(x.status==='recorded'?'Запрос зарегистрирован и ожидает рассмотрения.':'Статус запроса требует проверки.');
   if(x.status==='recorded')retentionRequest=null;
   memberPrefs=await studioRpc({action:'member_preferences'});
   loadRetention();
  }else{memberPrefs=x;prefStatus('Настройки сохранены.');}
 }catch{if(support)$('member-support-status').textContent='Доставка не подтверждена. Не отправляй повторно сразу.';else{memberPrefs=null;prefStatus('Изменение не подтверждено. Открой профиль снова.');}}
 finally{memberPrefBusy=false;renderMemberPreferences();}
}
function initMemberPreferences(){
 $('member-privacy').onclick=()=>{const enabled=memberPrefs?.archive!=='enabled';confirmMemberPreference({action:'member_archive_set',enabled},enabled?'Включить сохранение новых фото и результатов на Яндекс Диске?':'Отключить сохранение новых фото? Старые файлы останутся.');};
 $('member-news-toggle').onclick=()=>{const enabled=!memberPrefs?.news;confirmMemberPreference({action:'member_news_set',enabled},enabled?'Подписаться на новости и акции?':'Отписаться от новостей и акций?');};
 $('member-archive-delete').onclick=()=>loadRetention(true);
 $('member-retention-scope').onchange=()=>loadRetention();
 $('member-support').onclick=()=>{
  const text=$('member-support-text').value.trim(),mid=$('member-support-mid').value;
  if(!text||text.length>1500){$('member-support-status').textContent='Опиши проблему (до 1500 символов).';return;}
  if(supportRequest?.text!==text||supportRequest?.mid!==mid)supportRequest={text,mid,requestId:randomId()};
  confirmMemberPreference({action:'member_support_send',...supportRequest},'Зарегистрировать обращение?');
 };
 $('member-offer-redeem').onclick=()=>catalogConfirm('Активировать этот код?',async()=>{
  const status=$('member-offer-status'),code=$('member-offer-code').value.trim();
  try{
   const x=await studioRpc({action:'member_offer_redeem',code,confirmed:true});
   status.textContent=x.status==='credited'?'Начислено '+x.credits+' кр.':x.status==='already'?'Этот код уже активирован.':'Код сейчас недоступен.';
   if(x.status==='credited')loadMember();
  }catch{status.textContent='Активация пока не подтверждена.';}
 });
 $('member-pref-yes').onclick=applyMemberPreference;$('member-pref-no').onclick=()=>{memberPrefPending=null;$('member-pref-confirm').hidden=true;};
}
function initMember(){
 document.title='Нейромагия · AI-фотостудия';document.body.classList.add('member-mode');
 // Keep the readable text brand until the self-hosted artwork really loads.
 const brand=$('member-brand-logo'),brandHeader=$('app-brand-header');
 const showBrand=()=>{const ready=brand.naturalWidth>0;brand.hidden=!ready;brandHeader.classList.toggle('brand-ready',ready);};
 brand.addEventListener('load',showBrand);brand.addEventListener('error',()=>{brand.hidden=true;brandHeader.classList.remove('brand-ready');});
 if(brand.complete)showBrand();
 $('page-eyebrow').textContent='Твоя AI-фотостудия';$('page-title').replaceChildren(document.createTextNode('Твоя '),el('em','фотостудия'));
 for(const id of ['dashboard','refresh','back','admin-footer'])$(id).hidden=true;
 for(const b of document.querySelectorAll('[data-member-tab]'))b.onclick=()=>memberTab(b.dataset.memberTab);
 $('member-chat-profile').onclick=()=>memberSend({action:'member_menu',menu:'profile'},true);
 initStudio();initWalletShop();initPersonal();initMemberGrowth();initMemberPreferences();initGalleryFilters();initGalleryViewer();initStickerPacks();$('member-refresh').onclick=loadMember;$('member-back').onclick=()=>tg?.close();
 $('member-cabinet').hidden=false;memberButtons(true);const tab=new URLSearchParams(location.search).get('tab');memberTab(['home','catalog','works','wallet','more'].includes(tab)?tab:'home');loadMember();
}
// Sticker pack builder: private gallery source, browser resize, server validation,
// Telegram upload. No generation or wallet call is involved.
let packBusy=false,packWorks=[],packRows=[],packResultName=null,packLoadSeq=0,packTargetName='';
const PACK_SELECTION_LIMIT=10;
let packThumbQueue=[],packThumbActive=false,packThumbObserver=null,packViewSeq=0,packViewName=null;
const packThumbCache=new Map();
function mergePackWorks(items,work){return items.some(x=>x.mid===work.mid)||items.length>=PACK_SELECTION_LIMIT?items:[...items,work];}
function packLink(name){return typeof name==='string'&&/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(name)?'https://t.me/addstickers/'+name:null;}
function openPackLink(name){const url=packLink(name);if(!url)return;if(typeof tg?.openTelegramLink==='function')tg.openTelegramLink(url);else window.open(url,'_blank','noopener,noreferrer');}
function pumpPackThumbs(){
 if(packThumbActive)return;
 while(packThumbQueue.length){
  const job=packThumbQueue.shift(),target=job.target;
  if(!target.isConnected)continue;
  const cached=packThumbCache.get(job.key);
  if(cached){const img=el('img','');img.alt='Стикер';img.src=cached;target.replaceChildren(img);continue;}
  packThumbActive=true;
  loadPrivatePreview(job.input,target,()=>target.isConnected,()=>{
   const src=target.querySelector('img')?.src;
   if(target.isConnected&&src?.startsWith('data:image/')&&!src.startsWith('data:image/gif')){packThumbCache.set(job.key,src);while(packThumbCache.size>48)packThumbCache.delete(packThumbCache.keys().next().value);}
   packThumbActive=false;pumpPackThumbs();
  },false,160);
  return;
 }
}
function packThumb(input,key){
 const target=el('span','','pack-thumb');target.append(el('span','✦','pack-thumb-placeholder'));
 const cached=packThumbCache.get(key);
 if(cached){const img=el('img','');img.alt='Стикер';img.src=cached;target.replaceChildren(img);return target;}
 target._packThumb={target,input,key};
 if(typeof IntersectionObserver==='function'){
  if(!packThumbObserver)packThumbObserver=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){packThumbObserver.unobserve(entry.target);if(entry.target.isConnected){packThumbQueue.push(entry.target._packThumb);pumpPackThumbs();}}},{rootMargin:'80px'});
  packThumbObserver.observe(target);
 }else setTimeout(()=>{if(target.isConnected){packThumbQueue.push(target._packThumb);pumpPackThumbs();}},0);
 return target;
}
function clearPackContents(){
 packViewSeq++;packViewName=null;$('sticker-pack-contents').hidden=true;$('sticker-pack-grid').replaceChildren();$('sticker-pack-page').textContent='';
}
async function showPackContents(p,page=0){
 if(packBusy)return;const seq=++packViewSeq,session=personalId();packViewName=p.name;
 const panel=$('sticker-pack-contents'),grid=$('sticker-pack-grid');panel.hidden=false;grid.replaceChildren();
 $('sticker-pack-contents-title').textContent=p.title;$('sticker-pack-page').textContent='Загружаем набор…';
 $('sticker-pack-prev').disabled=$('sticker-pack-next').disabled=true;
 panel.scrollIntoView({block:'nearest'});
 try{
  const x=await studioRpc({action:'member_pack_contents',name:p.name,session,page});if(seq!==packViewSeq)return;
  if(!Array.isArray(x.items)||!Number.isInteger(x.count))throw Error('PACK_CONTENTS');
  for(const item of x.items){const cell=el('div','','pack-content-cell');
   if(item.static||item.preview)cell.append(packThumb({action:'member_pack_preview',name:p.name,session,index:item.index},'set:'+session+':'+item.index));
   else cell.append(el('span','Анимация','detail'));
   cell.append(el('span',item.emoji||'№'+(item.index+1),'detail'));grid.append(cell);
  }
  $('sticker-pack-page').textContent=x.count?'Стикеры '+(page*12+1)+'–'+Math.min((page+1)*12,x.count)+' из '+x.count+' · Telegram':'Набор пуст';
  packRows=packRows.map(v=>v.name===p.name?{...v,count:x.count,live:true}:v);renderStickerPacks();
  $('sticker-pack-prev').disabled=page===0;$('sticker-pack-next').disabled=(page+1)*12>=x.count;
  $('sticker-pack-prev').onclick=()=>showPackContents(p,page-1);$('sticker-pack-next').onclick=()=>showPackContents(p,page+1);
 }catch(e){if(seq===packViewSeq)$('sticker-pack-page').textContent=e?.message||'Не удалось загрузить содержимое набора.';}
}
function deletePack(p,button){
 if(packBusy||memberBusy)return;
 catalogConfirm('Удалить набор «'+p.title+'» из Telegram целиком? Ссылка перестанет работать. Исходные стикеры останутся в галерее. Отменить удаление нельзя.',async()=>{
  if(packBusy||memberBusy)return;
  packBusy=true;button.disabled=true;packControls(true);const status=$('sticker-pack-status');
  try{
   const x=await studioRpc({action:'member_pack_delete',name:p.name,confirmed:true},90000);
   if(!x.deleted||!Array.isArray(x.packs))throw Error('Удаление не подтверждено.');
   packLoadSeq++;packRows=x.packs;
   if(packTargetName===p.name){packTargetName='';$('sticker-pack-select').value='';}
   if(packResultName===p.name){packResultName=null;$('sticker-pack-result').hidden=true;}
   if(packViewName===p.name)clearPackContents();
   renderStickerPacks();await loadStickerPacks();status.textContent=x.alreadyAbsent?'Набор уже отсутствовал в Telegram. Устаревшая запись удалена. Исходные работы сохранены.':'Набор удалён из Telegram. Исходные работы сохранены.';
  }catch(e){status.textContent=e?.message||'Удаление не подтверждено. Проверь набор.';}
  finally{packBusy=false;button.disabled=false;packControls(false);renderPackSelection();}
 });
}
function renderStickerPacks(){
 const root=$('sticker-pack-list'),select=$('sticker-pack-select'),old=select.value;root.replaceChildren();select.replaceChildren(el('option','＋ Новый набор'));select.firstChild.value='';
 for(const p of packRows){
  const item=el('div','','user pack-list-item');item.append(el('strong',p.title));item.append(el('p',p.live===true&&Number.isInteger(p.count)?p.count+' стикеров · данные Telegram':p.readCode==='PACK_NOT_FOUND'?'Набор не найден в Telegram · можно удалить запись':p.readCode==='PACK_RATE_LIMIT'?'Telegram ограничил запросы · обнови позже':'Количество не подтверждено · обнови набор','detail'));
  if(p.status==='ready'){const opt=el('option',p.title);opt.value=p.name;select.append(opt);const open=el('button','Открыть в Telegram','secondary');open.type='button';open.onclick=()=>openPackLink(p.name);const choose=el('button','＋ Добавить стикеры','secondary');choose.type='button';choose.onclick=()=>{if(packBusy||memberBusy)return;packTargetName=p.name;select.value=p.name;$('sticker-pack-title-wrap').hidden=true;$('sticker-pack-form').hidden=false;renderPackSelection();$('sticker-pack-status').textContent='Выбери один или несколько стикеров ниже.';};const refresh=el('button','Проверить количество','secondary');refresh.type='button';refresh.onclick=async()=>{if(packBusy)return;refresh.disabled=true;try{const x=await studioRpc({action:'member_pack_check',name:p.name});packRows=x.packs;renderStickerPacks();$('sticker-pack-status').textContent='В Telegram: '+x.count+' стикеров.';}catch(e){$('sticker-pack-status').textContent=e?.message||'Проверка не удалась.';}finally{refresh.disabled=false;}};const contents=el('button','Посмотреть стикеры','secondary');contents.type='button';contents.onclick=()=>showPackContents(p);item.append(open,contents,choose,refresh);
   if(p.missing?.length){item.append(el('p','В Telegram отсутствует ранее подтверждённых работ: '+p.missing.length,'detail'));const restore=el('button','Выбрать отсутствующие','secondary');restore.type='button';restore.onclick=()=>{if(packBusy||memberBusy)return;packTargetName=p.name;select.value=p.name;$('sticker-pack-title-wrap').hidden=true;$('sticker-pack-form').hidden=false;for(const w of (memberData?.history||[]))if(w.kind==='sticker'&&p.missing.includes(w.mid))packWorks=mergePackWorks(packWorks,w);renderPackSelection();$('sticker-pack-status').textContent='Выбраны доступные исходники отсутствующих стикеров. Проверь превью и подтверди добавление.';};item.append(restore);}}
  else{item.append(el('p','Создание пока не подтверждено.','detail'));const check=el('button','Проверить набор','secondary');check.type='button';check.onclick=async()=>{if(packBusy)return;check.disabled=true;try{const x=await studioRpc({action:'member_pack_check',name:p.name});packRows=x.packs;renderStickerPacks();$('sticker-pack-status').textContent='Набор подтверждён: '+x.count+' стикеров.';}catch(e){$('sticker-pack-status').textContent=e?.message||'Набор пока не подтверждён.';}finally{check.disabled=false;}};item.append(check);}
  const del=el('button','Удалить набор','secondary pack-delete');del.type='button';del.onclick=()=>deletePack(p,del);item.append(del);root.append(item);
 }
 const preferred=packTargetName||old;select.value=Array.from(select.options).some(o=>o.value===preferred)?preferred:'';$('sticker-pack-title-wrap').hidden=!!select.value;
 if(!packRows.length)root.append(el('p','Пока нет наборов. Выбери «В стикерпак» на готовой работе.','detail'));
}
async function loadStickerPacks(){
 const seq=++packLoadSeq;packRows=packRows.map(p=>({...p,count:null,live:false}));renderStickerPacks();
 try{const x=await studioRpc({action:'member_pack_list'},90000);if(seq!==packLoadSeq)return;if(!Array.isArray(x.packs))throw Error('PACK_LIST');packRows=x.packs;renderStickerPacks();}
 catch{if(seq===packLoadSeq)$('sticker-pack-status').textContent='Не удалось получить список наборов. Обнови его.';}
}
function renderPackSelection(){
 const root=$('sticker-pack-selection');root.replaceChildren();
 $('sticker-pack-source').textContent='Выбрано: '+packWorks.length+' / '+PACK_SELECTION_LIMIT;
 $('sticker-pack-publish').textContent='Опубликовать · '+packWorks.length;
 $('sticker-pack-publish').disabled=packBusy||!packWorks.length;
 for(const work of packWorks){const row=el('div','','pack-selected-row'),label=el('span',work.title+' · '+new Date(work.at).toLocaleString('ru-RU'));const remove=el('button','Убрать','secondary');remove.type='button';remove.disabled=packBusy;remove.onclick=()=>{if(packBusy)return;packWorks=packWorks.filter(x=>x.mid!==work.mid);renderPackSelection();};row.append(packThumb({action:'member_preview',mid:work.mid,original:true},'work:'+work.mid),label,remove);root.append(row);}
 const choices=$('sticker-pack-choices');choices.replaceChildren();
 for(const work of (memberData?.history||[]).filter(w=>w.kind==='sticker')){
  const row=el('label','','pack-choice'),box=document.createElement('input');box.type='checkbox';box.checked=packWorks.some(x=>x.mid===work.mid);box.disabled=packBusy||(!box.checked&&packWorks.length>=PACK_SELECTION_LIMIT);
  box.onchange=()=>{if(packBusy)return;packWorks=box.checked?mergePackWorks(packWorks,work):packWorks.filter(x=>x.mid!==work.mid);renderPackSelection();};
  row.append(box,packThumb({action:'member_preview',mid:work.mid,original:true},'work:'+work.mid),el('span',work.title+' · '+new Date(work.at).toLocaleString('ru-RU')));choices.append(row);
 }
}
function openPackForm(work){
 if(work.kind!=='sticker'||packBusy||memberBusy)return;
 const first=$('sticker-pack-form').hidden,old=packWorks;
 packWorks=mergePackWorks(packWorks,work);packResultName=null;$('sticker-pack-result').hidden=true;$('sticker-pack-form').hidden=false;renderPackSelection();
 $('sticker-pack-status').textContent=packWorks===old?(packWorks.some(x=>x.mid===work.mid)?'Этот стикер уже выбран.':'Можно выбрать до 10 стикеров.'):'Выбрано '+packWorks.length+' стикеров. Можно добавить ещё.';
 if(first){$('sticker-pack-panel').scrollIntoView({block:'start',behavior:'smooth'});loadStickerPacks();}
}
async function readPackOriginal(work,current,status=$('sticker-pack-status')){
 const mime='image/png',limit=PREVIEW_MAX_BYTES;
 let offset=0,total=null;const parts=[];
 while(current()){
  let x;for(let retry=0;;retry++){try{x=await studioRpc({action:'member_preview',mid:work.mid,original:true,offset});break;}catch(e){if(e?.parameters?.code!=='MEMBER_PREVIEW_BUSY'||retry>=2)throw e;await new Promise(r=>setTimeout(r,1200));if(!current())throw Error('PACK_CANCELLED');}}
  const b=x?.base64;
  if(!x?.available||x.source!=='telegram_original'||typeof b!=='string'||b.length>524288||!/^[A-Za-z0-9+/]+={0,2}$/.test(b)||!Number.isSafeInteger(x.total)||x.total<12||x.total>limit||x.offset!==offset||(total!==null&&total!==x.total))throw Error('PACK_SOURCE');
  if(offset===0){total=x.total;if(x.mime!==mime)throw Error('PACK_SOURCE');}
  const bytes=Uint8Array.from(atob(b),c=>c.charCodeAt(0));
  if(bytes.length!==Math.min(PREVIEW_CHUNK_BYTES,total-offset)||offset===0&&![137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))throw Error('PACK_SOURCE');
  offset+=bytes.length;if(x.nextOffset!==(offset===total?null:offset))throw Error('PACK_SOURCE');parts.push(bytes);
  if(!current())throw Error('PACK_CANCELLED');status.textContent='Загружаем оригинал · '+Math.floor(100*offset/total)+'%';
  if(offset===total)return new Blob(parts,{type:mime});
 }
 throw Error('PACK_CANCELLED');
}
function packControls(disabled){for(const x of $('sticker-pack-form').querySelectorAll('button,input,select'))x.disabled=disabled;}
async function publishStickerPack(){
 if(!packWorks.length||packBusy||memberBusy||galleryDownloadBusy)return;
 const selected=packWorks.slice(),title=$('sticker-pack-title').value.trim(),emoji=$('sticker-pack-emoji').value;
 let name=$('sticker-pack-select').value,added=0,duplicates=0,committed=false,uncertain=false;
 if(packTargetName&&name!==packTargetName){$('sticker-pack-status').textContent='Сначала подтверди выбранный набор или явно выбери другой.';return;}
 if(!name&&(!title||title.length>64)){$('sticker-pack-status').textContent='Введи название от 1 до 64 символов.';return;}
 packBusy=true;packControls(true);const current=()=>packBusy,status=$('sticker-pack-status');
 const showResult=()=>{packResultName=name||null;$('sticker-pack-result').hidden=!packResultName;};
 try{
  for(const [index,work] of selected.entries()){
   committed=false;status.textContent='Стикер '+(index+1)+' / '+selected.length+' · подготовка';
   const original=await readPackOriginal(work,current),blob=await encodeStickerExport(original,'png',true),session=personalId();
   if(!current())return;
   const prepared=await studioRpc({action:'member_pack_prepare',session,mid:work.mid,bytes:blob.size,name,title,emoji});if(!prepared.ready)throw Error('PACK_PREPARE');
   for(let offset=0;offset<blob.size;offset+=STUDIO_CHUNK){
    const body=await studioBase64(blob,offset),x=await studioRpc({action:'member_pack_chunk',session,offset,body});
    if(x.received!==Math.min(blob.size,offset+STUDIO_CHUNK))throw Error('PACK_CHUNK');
    status.textContent='Стикер '+(index+1)+' / '+selected.length+' · загрузка '+Math.floor(100*x.received/blob.size)+'%';
   }
   committed=true;const x=await studioRpc({action:'member_pack_commit',session,confirmed:true},90000);
   if(!x.ok||!packLink(x.name)){
    if(packLink(x.name))name=x.name;
    uncertain=true;throw Error(x.code==='PACK_NO_CHANGE'?'Telegram не увеличил число стикеров в наборе. Проверь набор перед повтором.':'Telegram не подтвердил добавление. Проверь набор перед повтором.');
   }
   name=x.name;packTargetName=name;if(x.duplicate)duplicates++;else added++;
   packWorks=packWorks.filter(v=>v.mid!==work.mid);committed=false;
   status.textContent='Подтверждено '+(index+1)+' / '+selected.length+' · в наборе '+x.count;
  }
  showResult();await loadStickerPacks();const final=packRows.find(p=>p.name===name);status.textContent='Добавлено: '+added+' · уже в наборе: '+duplicates+'. '+(final?.live?'Сейчас в Telegram: '+final.count+'.':'Текущее количество не подтверждено.')+' Открой набор в Telegram.';
 }catch(e){
  uncertain=uncertain||committed;if(name){packTargetName=name;showResult();}
  const detail=e?.message==='STICKER_TOO_LARGE'?'Оптимизированный PNG превышает 512 КБ.':e?.message||'Не удалось подготовить стикер.';
  // An ambiguous mutation is never automatically repeated; keep remaining choices.
  if(uncertain&&committed){const attempted=selected[added+duplicates];if(attempted)packWorks=packWorks.filter(v=>v.mid!==attempted.mid);}
  await loadStickerPacks();status.textContent='Добавлено: '+added+' · уже в наборе: '+duplicates+'. '+(uncertain?'Проверь спорный стикер в Telegram. Остальные не отправлены. ': '')+detail;
 }finally{packBusy=false;packControls(false);renderPackSelection();}
}
function initStickerPacks(){
 $('sticker-pack-contents-close').onclick=clearPackContents;
 $('sticker-pack-refresh').onclick=()=>{if(!packBusy)loadStickerPacks();};
 $('sticker-pack-select').onchange=()=>{packTargetName=$('sticker-pack-select').value;$('sticker-pack-title-wrap').hidden=!!packTargetName;};
 $('sticker-pack-cancel').onclick=()=>{if(!packBusy){packWorks=[];$('sticker-pack-form').hidden=true;renderPackSelection();}};
 $('sticker-pack-publish').onclick=()=>{if(packBusy||!packWorks.length)return;catalogConfirm('Опубликовать выбранные стикеры ('+packWorks.length+') в наборе Telegram? Любой человек со ссылкой сможет установить набор. Убедись, что у тебя есть разрешение на публикацию изображений.',publishStickerPack);};
 $('sticker-pack-result').onclick=()=>{if(packResultName)openPackLink(packResultName);};
 $('sticker-pack-new').onclick=()=>{if(packBusy||memberBusy)return;packTargetName='';$('sticker-pack-select').value='';$('sticker-pack-title-wrap').hidden=false;$('sticker-pack-form').hidden=false;renderPackSelection();};
}





let heliState=null,heliBusy=false,heliSeq=0,heliTimer=null,heliPreviewUrl='',heliDraftId=null;
const heliLabels={local_queued:'Принято сервером',uploading:'Загрузка в Heli',submitting:'Создание задачи',queued:'В очереди Heli',in_progress:'Генерируется',completed:'Готово',failed:'Ошибка',expired:'Истёк срок',cancelled:'Отменено',unknown:'Неизвестный результат отправки',resolved:'Проверено вручную'};
const heliClosed=['completed','failed','expired','cancelled','resolved'];
const heliActive=()=>!!heliState?.job&&(!heliClosed.includes(heliState.job.status)||heliState.job.billingMode==='wallet'&&!heliState.job.walletSettled);
// A dedicated owner workspace: only the selected activity is shown.
let videoView='home',videoTrail=[],heliCatalogPage=0;
const videoTitles={home:'Видеостудия',projects:'Shorts / Reels',generate:'Создание видео',montage:'Монтаж',render:'Серверный монтаж',audio:'Аудиостудия',result:'Задачи и медиатека',settings:'Настройки',catalog:'Каталог Heli'};
function videoNavigate(view,{back=false,scroll=true}={}){
 if(!Object.hasOwn(videoTitles,view)||!can('video'))return;
 if(view!==videoView){if(view==='home')videoTrail=[];else if(!back)videoTrail.push(videoView);videoView=view;}
 for(const pane of document.querySelectorAll('#video-workspace [data-video-view]'))pane.hidden=pane.dataset.videoView!==view;
 $('video-subnav').hidden=view==='home';$('video-view-title').textContent=videoTitles[view];
 const prev=videoTrail.at(-1);$('video-back').textContent=prev&&prev!=='home'?'‹ '+videoTitles[prev]:'‹ Назад';
 if(view==='catalog')renderHeliCatalog();
 if(scroll)$('video-workspace').scrollIntoView({block:'start',behavior:'smooth'});
}
const videoModeLabels={text:'Видео из текста',image:'Видео из фото',keyframes:'Ключевые кадры',video:'Редактирование видео',motion:'Motion Control',lipsync:'Lip Sync',reference:'Видео по референсу',avatar:'Говорящий аватар',utility:'Обработка и субтитры',soundtrack:'Наложение аудио'};
const videoSlots={text:[],image:['first'],reference:['first'],keyframes:['first','last'],video:['video'],motion:['first','video'],lipsync:['video','audio'],avatar:['first','audio'],utility:['video'],soundtrack:['video','audio']};
const jobIsActive=j=>!!j&&(!heliClosed.includes(j.status)||j.billingMode==='wallet'&&!j.walletSettled);
const allVideoJobs=()=>heliState?.jobs??(heliState?.job?[heliState.job]:[]);
const canStartVideo=()=>{const active=allVideoJobs().filter(jobIsActive);return active.length<(heliState?.activeLimit??1)&&!active.some(x=>x.status==='unknown'||heliClosed.includes(x.status));};
const sourceMap=()=>heliState?.sources??{first:heliState?.source};
function sourceReady(model,duration){
 const sources=sourceMap(),slots=videoSlots[model?.inputKind||'image']??[];
 return slots.every(k=>!!sources[k]&&(!['video','audio'].includes(k)||sources[k].duration===duration));
}
function videoQuick(mode){
 if(!Object.hasOwn(videoModeLabels,mode))return;
 const old=$('heli-video-input-mode').value,wasLinked=!!shortsLink;
 shortsUnlink();$('heli-video-input-mode').value=mode;
 if(old!==mode||wasLinked)$('heli-video-prompt').value='';
 heliModeOptions();$('heli-video-form-status').textContent='';heliControls();videoNavigate('generate');
}
for(const b of document.querySelectorAll('#video-workspace [data-video-go]'))b.onclick=()=>videoNavigate(b.dataset.videoGo);
for(const b of document.querySelectorAll('#video-workspace [data-video-quick]'))b.onclick=()=>videoQuick(b.dataset.videoQuick);
$('video-back').onclick=()=>videoNavigate(videoTrail.pop()||'home',{back:true});
$('video-generation-catalog').onclick=async()=>{if(heliBusy)return;$('heli-video-form-status').textContent='Обновляем каталог…';await heliCatalog();$('heli-video-form-status').textContent=$('heli-video-key-status').textContent;heliControls();};
function videoViewControls(){
 const s=heliState,j=s?.job,mode=$('heli-video-input-mode').value,linked=!!shortsLink;
 $('video-generation-title').textContent=linked?'Генерация сцены':videoModeLabels[mode];
 $('video-generation-connection').hidden=!s||s.connected;$('video-generation-connection').textContent='Подключи Heli перед генерацией.';
 $('video-generation-settings').hidden=!s||s.connected;$('video-generation-catalog').hidden=!s?.connected||!!s.pricing?.catalogFresh;$('video-generation-catalog').disabled=heliBusy;
 $('video-generation-result').hidden=!s?.job;
 for(const id of ['heli-video-model','heli-video-duration','heli-video-aspect'])$(id).disabled=linked||heliBusy;
 if(heliSelected()?.sourceDuration){$('heli-video-aspect').disabled=true;$('heli-video-duration').disabled=linked||heliBusy||!!sourceMap().video?.duration;}
 $('heli-video-prompt').readOnly=linked;
 $('video-home-connection').textContent=s?(s.connected?(s.balance!=null?'Heli · '+number(s.balance)+' ₽':'Heli подключён'):'Heli не подключён · открой настройки'):'Проверяем подключение…';
 $('video-home-job-status').textContent=j?(heliLabels[j.status]||j.status)+(j.model?' · '+(s.models.find(m=>m.id===j.model)?.name||j.model):''):'Задач пока нет';
 $('video-result-project').hidden=!j?.projectId;$('video-result-montage').hidden=j?.status!=='completed'||j.mediaType==='audio';
}

// Short-form projects use the existing protected owner endpoint and confirmed paid scene path.
let shortsDraft=null,shortsDirty=false,shortsLink=null,shortsCreateId=null,shortsCreating=false,shortsOpenScene=null;
const shortsId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
const shortsProject=()=>heliState?.projects?.selected??null;
function shortsModels(s){return (heliState?.models||[]).filter(m=>(m.inputKind||'image')===s.inputKind&&m.durations.includes(s.duration)&&(!m.aspects||m.aspects.includes('9:16'))&&!m.sourceDuration);}
function shortsLinkedMatches(m,d){
 if(!shortsLink)return true;
 const p=shortsProject(),s=p?.scenes.find(x=>x.id===shortsLink.sceneId);
 return !!s&&!shortsDirty&&p.id===shortsLink.projectId&&p.version===shortsLink.projectVersion&&m?.id===s.model&&d===s.duration&&$('heli-video-prompt').value.trim()===s.prompt&&$('heli-video-aspect').value==='9:16';
}
function shortsUnlink(){shortsLink=null;$('shorts-linked').hidden=true;$('shorts-unlink').hidden=true;}
function shortsEstimate(){
 const p=shortsDraft;if(!p)return;
 const sec=p.scenes.reduce((n,s)=>n+s.duration,0),quotes=p.scenes.map(s=>{const m=heliState?.models.find(x=>x.id===s.model);return m?.available?heliQuote(m,s.duration,''):null;});
 const total=quotes.every(Boolean)?'Максимальная оценка новых сцен: '+number(quotes.reduce((n,q)=>n+q.max,0)/100)+' ₽ Heli · '+number(quotes.reduce((n,q)=>n+q.credits,0))+' кр. по клиентскому тарифу.':'Для полной оценки обнови каталог и выбери доступные модели.';
 const runs=(shortsProject()?.scenes||[]).flatMap(s=>s.runs||[]),paid=runs.reduce((n,r)=>n+(typeof r.cost==='number'?r.cost:0),0),done=(shortsProject()?.scenes||[]).filter(s=>s.runs?.some(r=>r.status==='completed'&&r.mediaType!=='audio')).length;
 $('shorts-estimate').textContent=sec+' сек. · '+p.scenes.length+' сцен · готово '+done+'/'+p.scenes.length+'\n'+total+'\nФакт по всем известным попыткам проекта: '+number(paid)+' ₽ Heli. Монтаж и озвучка в этой оценке не включены.';
}
function shortsControls(){
 const x=heliState?.projects,p=shortsDraft,editing=$('shorts-project');if(!editing)return;
 $('shorts-projects').disabled=heliBusy||shortsDirty;$('shorts-new-project').disabled=heliBusy||shortsDirty||!x||x.items.length>=x.limit;$('shorts-new').disabled=heliBusy||!x||x.items.length>=x.limit;
 $('shorts-length').disabled=heliBusy;$('shorts-add-scene').disabled=heliBusy||!p||p.scenes.length>=12||p.scenes.reduce((n,s)=>n+s.duration,0)+5>120;
 $('shorts-save').disabled=heliBusy||!p||!shortsDirty;$('shorts-discard').hidden=!shortsDirty;$('shorts-discard').disabled=heliBusy;
 $('shorts-delete').disabled=heliBusy||!p||allVideoJobs().some(j=>jobIsActive(j)&&j.projectId===p.id);
 $('shorts-export').disabled=!p;
 for(const b of editing.querySelectorAll('[data-shorts-generate]')){const sc=p?.scenes.find(s=>s.id===b.dataset.shortsGenerate);b.disabled=heliBusy||!canStartVideo()||shortsDirty||!heliState?.models.some(m=>m.id===sc?.model&&m.available&&(m.promptOptional||sc.prompt?.trim()));}
 if(shortsLink){$('shorts-linked').hidden=false;$('shorts-unlink').hidden=false;const s=shortsProject()?.scenes.find(x=>x.id===shortsLink.sceneId);$('shorts-linked').textContent='Сцена: '+(s?.name??shortsLink.sceneId)+(shortsLinkedMatches(heliSelected(),Number($('heli-video-duration').value))?'':' · параметры изменились. Сохрани и выбери сцену заново или отвяжи её.');}
 shortsEstimate();montageControls();
}
function shortsChanged(){shortsDirty=true;if(shortsLink)shortsUnlink();$('shorts-status').textContent='Есть несохранённые изменения.';heliControls();}
function shortsLoadScene(sceneId){
 const p=shortsProject(),s=p?.scenes.find(x=>x.id===sceneId);if(!s||shortsDirty||heliBusy||!canStartVideo())return;
 $('heli-video-input-mode').value=s.inputKind;heliModeOptions();$('heli-video-model').value=s.model;heliModelChanged();$('heli-video-duration').value=String(s.duration);$('heli-video-aspect').value='9:16';$('heli-video-prompt').value=s.prompt;
 shortsLink={projectId:p.id,projectVersion:p.version,sceneId:s.id};heliControls();videoNavigate('generate');
 $('heli-video-form-status').textContent='Сцена загружена. Проверь стоимость и исходник.';
}
function shortsTimeline(){
 const p=shortsDraft,list=$('shorts-timeline');list.replaceChildren();if(!p)return;
 let t=0;
 p.scenes.forEach((s,i)=>{
  const box=el('details','', 'shorts-scene');box.open=shortsOpenScene===s.id;box.dataset.scene=s.id;const start=t;t+=s.duration;
  const summary=el('summary',(i+1)+'. '+s.name+' · '+start+'–'+t+' сек.');summary.dataset.shortsSummary=s.id;summary.onclick=()=>{if(!box.open){shortsOpenScene=s.id;for(const other of list.querySelectorAll('.shorts-scene'))if(other!==box)other.open=false;}else shortsOpenScene=null;};box.append(summary);
  function field(label,key,max,rows){const id='shorts-'+s.id+'-'+key,l=el('label',label);l.htmlFor=id;const x=el(rows?'textarea':'input','');x.id=id;x.maxLength=max;if(rows)x.rows=rows;x.value=s[key];x.oninput=()=>{s[key]=x.value;shortsChanged();if(key==='name')shortsSummaries();};box.append(l,x);return x;}
  field('Название сцены','name',80);field('Что происходит в кадре','prompt',2000,4);const wording=el('details','','video-details');wording.append(el('summary','Озвучка и титры'));for(const [label,key,max] of [['Текст озвучки','voice',240],['Титр поверх кадра','caption',120]]){const x=field(label,key,max,2);wording.append(x.previousElementSibling,x);}box.append(wording);
  function select(label,key,options,value,change){const id='shorts-'+s.id+'-'+key,l=el('label',label);l.htmlFor=id;const x=el('select','');x.id=id;heliOptions(x,options,value);x.onchange=()=>change(x);box.append(l,x);return x;}
  let modelSelect;
  function updateModels(){const options=shortsModels(s);if(!options.some(m=>m.id===s.model))s.model=options[0]?.id??'';heliOptions(modelSelect,options.map(m=>[m.id,m.name+(heliState?.catalogAt&&!m.available?' · недоступна':'')]),s.model);}
  select('Источник','inputKind',Object.entries(videoModeLabels).filter(([id])=>!['utility','soundtrack'].includes(id)),s.inputKind,x=>{s.inputKind=x.value;updateModels();shortsChanged();});
  select('Длительность','duration',[...new Set([5,10,15,s.duration,...(heliState?.models||[]).filter(m=>!m.sourceDuration&&m.available).flatMap(m=>m.durations)])].sort((a,b)=>a-b).map(d=>[d,d+' сек.']),s.duration,x=>{s.duration=Number(x.value);updateModels();shortsChanged();shortsSummaries();});
  modelSelect=select('Модель','model',shortsModels(s).map(m=>[m.id,m.name+(heliState?.catalogAt&&!m.available?' · недоступна':'')]),s.model,x=>{s.model=x.value;shortsChanged();});
  const row=el('div','','shorts-order');for(const [dir,title] of [[-1,'↑ Выше'],[1,'↓ Ниже']]){const b=el('button',title,'secondary');b.type='button';b.disabled=i+dir<0||i+dir>=p.scenes.length;b.onclick=()=>{[p.scenes[i],p.scenes[i+dir]]=[p.scenes[i+dir],p.scenes[i]];shortsTimeline();shortsChanged();};row.append(b);}const remove=el('button','Удалить сцену','secondary');remove.type='button';remove.disabled=p.scenes.length<=1;remove.onclick=()=>{if(p.scenes.length<=1)return;catalogConfirm('Удалить сцену из сценария? Готовые клипы сохранятся в истории.',()=>{p.scenes.splice(i,1);shortsTimeline();shortsChanged();});};row.append(remove);box.append(row);
  const status=el('p','','detail shorts-run');status.dataset.shortsRun=s.id;box.append(status);const b=el('button','Создать эту сцену');b.type='button';b.dataset.shortsGenerate=s.id;b.onclick=()=>shortsLoadScene(s.id);box.append(b);const speak=el('button','Озвучить сцену','secondary');speak.type='button';speak.onclick=()=>{if(shortsDirty){$('shorts-status').textContent='Сначала сохрани сценарий.';return;}if(!s.voice.trim()){$('shorts-status').textContent='Добавь текст озвучки.';return;}audioSceneLink={projectId:p.id,projectVersion:p.version,sceneId:s.id};$('audio-text').value=s.voice;audioControls();videoNavigate('audio');};box.append(speak);list.append(box);
 });shortsRunLabels();shortsControls();
}
function shortsSummaries(){let t=0;for(const [i,s] of (shortsDraft?.scenes||[]).entries()){const e=$('shorts-timeline').querySelector('[data-shorts-summary="'+s.id+'"]');const r=shortsProject()?.scenes.find(x=>x.id===s.id)?.runs?.at(-1);if(e)e.textContent=(i+1)+'. '+s.name+' · '+t+'–'+(t+s.duration)+' сек.'+(r?' · '+(heliLabels[r.status]||r.status):'');t+=s.duration;}}
function shortsRunLabels(){shortsSummaries();const p=shortsProject();if(!p)return;for(const sc of p.scenes){const e=$('shorts-timeline').querySelector('[data-shorts-run="'+sc.id+'"]');if(!e)continue;const r=sc.runs?.at(-1);e.textContent=r?[heliLabels[r.status]||r.status,r.providerId?'ID: '+r.providerId:'',r.cost!=null?number(r.cost)+' ₽ Heli':'',r.delivery==='sent'?'Отправлено в чат · сообщение '+r.telegramMessageId:r.delivery==='failed'?'Доставка не удалась':'',r.sceneVersion!==p.version?'Версия сцены при запуске: '+r.sceneVersion:''].filter(Boolean).join('\n'):'Ещё не генерировалась.';}}
function shortsRender(){
 const data=heliState?.projects;if(!data){shortsControls();return;}
 const p=data.selected;heliOptions($('shorts-projects'),[['','＋ Новый проект'],...data.items.map(x=>[x.id,x.name])],shortsCreating?'':p?.id??'');

 if(!shortsDirty&&(!p||shortsDraft?.id!==p.id||shortsDraft?.version!==p.version)){
  if(shortsLink&&(shortsLink.projectId!==p?.id||shortsLink.projectVersion!==p?.version))shortsUnlink();
  if(!p||shortsDraft?.id&&shortsDraft.id!==p.id)shortsOpenScene=null;shortsDraft=p?JSON.parse(JSON.stringify(p)):null;
  if(p){for(const k of ['name','title','description'])$('shorts-'+k).value=p[k];shortsTimeline();}
 }
 $('shorts-project').hidden=shortsCreating||!p;$('shorts-create').hidden=!shortsCreating&&!!p;shortsRunLabels();shortsControls();
}
async function shortsAction(action,input,success){
 const result=await heliAction(action,input,success);$('shorts-status').textContent=result?success:($('heli-video-status').textContent||'Операция не подтверждена.');return result;
}
$('shorts-projects').onchange=async()=>{
 const id=$('shorts-projects').value;if(shortsDirty||heliBusy)return;
 if(!id){shortsCreating=true;shortsUnlink();shortsRender();heliControls();return;}shortsCreating=false;
 const p=await shortsAction('video_project_select',{projectId:id},'Проект открыт.');if(p){$('shorts-create').hidden=true;$('shorts-project').hidden=false;}
};
$('shorts-new-project').onclick=()=>{if(heliBusy||shortsDirty)return;shortsCreating=true;shortsUnlink();shortsRender();heliControls();};
$('shorts-new').onclick=async()=>{
 if(heliBusy||shortsDirty)return;shortsCreateId??=shortsId();const r=await shortsAction('video_project_create',{projectId:shortsCreateId,template:'custom',duration:Number($('shorts-length').value)},'Проект создан. Отредактируй сценарий и выбери модели.');if(r){shortsCreateId=null;shortsCreating=false;shortsRender();heliControls();}
};
$('shorts-add-scene').onclick=()=>{if(!shortsDraft||$('shorts-add-scene').disabled)return;const m=heliState?.models.find(x=>x.inputKind==='text'&&x.durations.includes(5));if(!m)return;const id='s_'+shortsId().slice(0,16);shortsDraft.scenes.push({id,name:'Сцена '+(shortsDraft.scenes.length+1),voice:'',caption:'',prompt:'',inputKind:'text',duration:5,model:m.id,runs:[]});shortsOpenScene=id;shortsTimeline();shortsChanged();};
for(const key of ['name','title','description'])$('shorts-'+key).oninput=()=>{if(shortsDraft){shortsDraft[key]=$('shorts-'+key).value;shortsChanged();}};
$('shorts-save').onclick=async()=>{
 if(!shortsDraft||!shortsDirty||heliBusy)return;const p=shortsDraft;const payload={projectId:p.id,version:p.version,name:p.name,title:p.title,description:p.description,scenes:p.scenes.map(({id,name,voice,caption,prompt,inputKind,model,duration})=>({id,name,voice,caption,prompt,inputKind,model,duration}))};
 const r=await shortsAction('video_project_save',payload,'Сценарий сохранён.');if(r){shortsDirty=false;shortsDraft=null;shortsUnlink();shortsRender();heliControls();}
};
$('shorts-discard').onclick=()=>{shortsDirty=false;shortsDraft=null;shortsUnlink();shortsRender();$('shorts-status').textContent='Несохранённые изменения отменены.';heliControls();};
$('shorts-delete').onclick=()=>{if(!shortsDraft||heliBusy)return;const id=shortsDraft.id;catalogConfirm('Удалить сценарий проекта? Уже отправленные видео и расходы Heli не изменятся.',async()=>{const r=await shortsAction('video_project_delete',{projectId:id,confirmed:true},'Проект удалён.');if(r){shortsDirty=false;shortsDraft=null;shortsUnlink();shortsRender();heliControls();}});};
function shortsScript(p){let t=0;return [p.title,p.description,'Формат: 9:16',...p.scenes.map(s=>{const start=t;t+=s.duration;return `${start}–${t} сек. · ${s.name}\nОзвучка: ${s.voice}\nТитр: ${s.caption}\nПромпт: ${s.prompt}\nМодель: ${s.model}`;})].join('\n\n');}
$('shorts-export').onclick=async()=>{if(!shortsDraft)return;const x=$('shorts-export-text');x.value=shortsScript(shortsDraft);x.hidden=false;try{await navigator.clipboard.writeText(x.value);$('shorts-status').textContent='Сценарий и описание скопированы.';}catch{x.focus();x.select();$('shorts-status').textContent='Выдели и скопируй сценарий вручную.';}};
$('shorts-srt').onclick=()=>{if(!shortsDraft)return;let t=0,n=0;const stamp=v=>new Date(v*1000).toISOString().slice(11,23).replace('.',',');const lines=shortsDraft.scenes.flatMap(sc=>{const start=t;t+=sc.duration;return sc.caption.trim()?[++n+'\n'+stamp(start)+' --> '+stamp(t)+'\n'+sc.caption.trim()+'\n']:[];});if(!lines.length){$('shorts-status').textContent='Добавь титры в сцены.';return;}const url=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/plain;charset=utf-8'})),a=el('a','');a.href=url;a.download='neuromagic-subtitles.srt';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);};
$('shorts-unlink').onclick=()=>{shortsUnlink();heliControls();videoNavigate('projects');};

// Local montage: no API, no upload, no wallet mutation. Clips are decoded in the browser.
let montageClips=[],montageBusy=false,montageLoading=false,montageCancelled=false,montageBlob=null,montageUrl='',montageName='';
const montageSupported=()=>!!(window.MediaRecorder&&HTMLCanvasElement.prototype.captureStream&&(window.AudioContext||window.webkitAudioContext));
function montageDuration(){return montageClips.reduce((n,c)=>n+c.end-c.start,0);}
function montageStatus(text){$('shorts-montage-status').textContent=text;}
function montageControls(){
 const d=montageDuration(),supported=montageSupported(),valid=montageClips.length&&montageClips.every(c=>Number.isFinite(c.start)&&Number.isFinite(c.end)&&c.start>=0&&c.end<=c.duration+.001&&c.end-c.start>=.25);
 $('shorts-montage-start').disabled=!supported||!valid||d>60.01||montageBusy||montageLoading;
 $('shorts-montage-cancel').hidden=!montageBusy;
 $('shorts-captions').disabled=montageBusy||!montageClips.length||!shortsDraft;
 for(const id of ['shorts-clips','shorts-fit','shorts-audiofile','shorts-loop','shorts-audio-volume','shorts-source-volume','shorts-brand'])$(id).disabled=montageBusy||montageLoading;
 for(const e of $('shorts-clips-list').querySelectorAll('input:not([type="file"]),button'))if(e.dataset.boundary!=='1')e.disabled=montageBusy||montageLoading;
 $('shorts-montage-info').textContent=(supported?'Экспорт 720 × 1280, до 60 сек.':'Запись видео в этом браузере недоступна.')+(montageClips.length?' · '+montageClips.length+' клипов · '+(Math.round(d*10)/10)+' сек.':' · выбери клипы.')+(d>60.01?' Сократи хронометраж до 60 сек.':'');
}
function waitMedia(v,event,ready,timeout=14000){
 if(ready())return Promise.resolve();
 return new Promise((resolve,reject)=>{let timer;const clean=()=>{clearTimeout(timer);v.removeEventListener(event,on);v.removeEventListener('error',bad);};const on=()=>{if(!ready())return;clean();resolve();};const bad=()=>{clean();reject(Error('Не удалось открыть медиафайл.'));};timer=setTimeout(()=>{clean();reject(Error('Медиафайл не загрузился вовремя.'));},timeout);v.addEventListener(event,on);v.addEventListener('error',bad);});
}
async function montageMetadata(file,url){const v=document.createElement('video');v.preload='metadata';v.src=url;try{await waitMedia(v,'loadedmetadata',()=>v.readyState>=1);if(!Number.isFinite(v.duration)||v.duration<.25||!v.videoWidth)throw Error('Не удалось определить длительность видео.');return v.duration;}finally{v.removeAttribute('src');v.load();}}
function montageRender(){
 const list=$('shorts-clips-list');list.replaceChildren();for(const [i,c] of montageClips.entries()){
  const box=el('div','','shorts-clip');box.append(el('strong',(i+1)+'. '+c.file.name));box.append(el('p','Исходник: '+(Math.round(c.duration*100)/100)+' сек.','detail'));
  const numbers=el('div','','shorts-clip-numbers');for(const [k,l] of [['start','Начало, сек.'],['end','Конец, сек.']]){const wrap=el('div',''),lab=el('label',l),x=el('input','');x.type='number';x.step='.1';x.min='0';x.max=String(c.duration);x.value=String(c[k]);x.setAttribute('aria-label',l+' · '+(i+1));x.oninput=()=>{c[k]=x.value===''?NaN:Number(x.value);montageControls();};wrap.append(lab,x);numbers.append(wrap);}box.append(numbers);
  const label=el('label','Титр'),cap=el('input','');cap.value=c.caption;cap.maxLength=120;cap.setAttribute('aria-label','Титр клипа '+(i+1));cap.oninput=()=>c.caption=cap.value;box.append(label,cap);
  const row=el('div','','shorts-clip-buttons');for(const [dir,txt] of [[-1,'↑ Выше'],[1,'↓ Ниже'],[0,'Удалить']]){const b=el('button',txt,'secondary');b.type='button';if(dir&&!(i+dir>=0&&i+dir<montageClips.length)){b.disabled=true;b.dataset.boundary='1';}b.onclick=()=>{if(montageBusy)return;if(dir){[montageClips[i],montageClips[i+dir]]=[montageClips[i+dir],montageClips[i]];}else{URL.revokeObjectURL(c.url);montageClips.splice(i,1);}montageRender();};row.append(b);}box.append(row);list.append(box);
 }montageControls();
}
$('shorts-clips').onchange=async e=>{
 if(montageBusy||montageLoading)return;const files=[...e.target.files];e.target.value='';if(!files.length)return;
 if(files.length+montageClips.length>6||files.some(f=>f.size>60*1024*1024||!(f.type.startsWith('video/')||/\.(mp4|webm|mov|m4v)$/i.test(f.name)))||[...montageClips.map(c=>c.file),...files].reduce((n,f)=>n+f.size,0)>200*1024*1024){montageStatus('До 6 видео, не более 60 МБ на файл и 200 МБ суммарно.');return;}
 montageLoading=true;montageControls();montageStatus('Читаем длительность клипов…');let errors=0;
 for(const f of files){const url=URL.createObjectURL(f);try{const duration=await montageMetadata(f,url);const i=montageClips.length;montageClips.push({file:f,url,duration,start:0,end:Math.min(duration,60),caption:shortsDraft?.scenes[i]?.caption??''});}catch{URL.revokeObjectURL(url);errors++;}}
 montageLoading=false;montageRender();montageStatus(errors?'Не удалось открыть '+errors+' файл(а). Остальные добавлены.':'Клипы готовы к монтажу.');
};
$('shorts-captions').onclick=()=>{if(!shortsDraft||montageBusy)return;montageClips.forEach((c,i)=>c.caption=shortsDraft.scenes[i]?.caption??'');montageRender();montageStatus('Титры проекта применены.');};
function montageLines(ctx,text,maxWidth){const lines=[];let line='';for(const word of String(text).trim().split(/\s+/)){if(!word)continue;const candidate=line?line+' '+word:word;if(ctx.measureText(candidate).width<=maxWidth){line=candidate;continue;}if(line){lines.push(line);line='';}let chunk='';for(const ch of word){if(ctx.measureText(chunk+ch).width>maxWidth&&chunk){lines.push(chunk);chunk='';}chunk+=ch;}line=chunk;}if(line)lines.push(line);if(lines.length>3){lines.length=3;let last=lines[2];while(last&&ctx.measureText(last+'…').width>maxWidth)last=last.slice(0,-1);lines[2]=last+'…';}return lines;}
function montagePaint(ctx,canvas,video,clip,fit,brand){
 const w=canvas.width,h=canvas.height;ctx.fillStyle='#100e16';ctx.fillRect(0,0,w,h);const vw=video.videoWidth,vh=video.videoHeight;if(!vw||!vh)return;
 const scale=fit==='cover'?Math.max(w/vw,h/vh):Math.min(w/vw,h/vh),dw=vw*scale,dh=vh*scale;ctx.drawImage(video,(w-dw)/2,(h-dh)/2,dw,dh);
 if(brand){ctx.font='500 24px system-ui, sans-serif';ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillStyle='rgba(16,14,22,.75)';ctx.fillRect(26,35,ctx.measureText('Нейромагия | by 13th').width+34,48);ctx.fillStyle='#e5c589';ctx.fillText('Нейромагия | by 13th',43,59);}
 if(clip.caption.trim()){
  ctx.font='700 39px system-ui, sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';const lines=montageLines(ctx,clip.caption,w-112),lineHeight=51,bh=lines.length*lineHeight+34,y=h-170-bh;
  ctx.fillStyle='rgba(16,14,22,.76)';ctx.fillRect(28,y,w-56,bh);ctx.fillStyle='#fff5e0';for(let i=0;i<lines.length;i++)ctx.fillText(lines[i],w/2,y+17+(i+.5)*lineHeight);
 }
}
function montageRecorder(stream){
 const types=['video/mp4;codecs=avc1.42001E,mp4a.40.2','video/mp4','video/webm;codecs=vp8,opus','video/webm'];
 for(const mimeType of types){try{if(MediaRecorder.isTypeSupported(mimeType))return new MediaRecorder(stream,{mimeType,videoBitsPerSecond:3000000,audioBitsPerSecond:128000});}catch{}}
 return new MediaRecorder(stream,{videoBitsPerSecond:3000000});
}
function montageClipPlayback(v,clip,draw,progress){return new Promise((resolve,reject)=>{let raf=0,last=v.currentTime,lastChange=performance.now();const finish=e=>{cancelAnimationFrame(raf);v.removeEventListener('error',bad);e?reject(e):resolve();};const bad=()=>finish(Error('Ошибка воспроизведения клипа.'));v.addEventListener('error',bad);const frame=()=>{try{if(montageCancelled||document.hidden){finish(Error('Монтаж отменён или приложение свёрнуто.'));return;}const now=performance.now();if(v.currentTime>last+.01){last=v.currentTime;lastChange=now;}if(v.readyState>=2)draw();progress(Math.max(0,Math.min(clip.end-clip.start,v.currentTime-clip.start)));if(v.ended||v.currentTime>=clip.end-.015){finish();return;}if(now-lastChange>10000){finish(Error('Воспроизведение остановилось.'));return;}raf=requestAnimationFrame(frame);}catch(e){finish(e);}};raf=requestAnimationFrame(frame);});}
async function montageStart(){
 if($('shorts-montage-start').disabled)return;
 montageBusy=true;montageCancelled=false;montageControls();$('shorts-montage-progress').hidden=false;$('shorts-montage-progress').value=0;montageStatus('Подготавливаем монтаж…');
 let ac,stream,rec,video,audio,audioUrl='',error=null,recorded=null;
 const clips=montageClips.map(c=>({...c})),duration=montageDuration(),fit=$('shorts-fit').value,brand=$('shorts-brand').checked,af=$('shorts-audiofile').files[0],loop=$('shorts-loop').checked;
 try{
  if(af&&af.size>50*1024*1024)throw Error('Аудиофайл должен быть до 50 МБ.');
  const Audio=window.AudioContext||window.webkitAudioContext;ac=new Audio();await ac.resume();if(ac.state!=='running')throw Error('Браузер заблокировал звук. Попробуй открыть видеостудию в другом браузере.');
  const canvas=document.createElement('canvas');canvas.width=720;canvas.height=1280;const ctx=canvas.getContext('2d',{alpha:false}),dest=ac.createMediaStreamDestination();stream=canvas.captureStream(30);for(const tr of dest.stream.getAudioTracks())stream.addTrack(tr);
  video=document.createElement('video');video.playsInline=true;video.preload='auto';video.className='shorts-render-video';document.body.append(video);
  const vg=ac.createGain();vg.gain.value=Number($('shorts-source-volume').value)/100;ac.createMediaElementSource(video).connect(vg).connect(dest);
  if(af){audio=document.createElement('audio');audio.preload='auto';audioUrl=URL.createObjectURL(af);audio.src=audioUrl;audio.loop=loop;const ag=ac.createGain();ag.gain.value=Number($('shorts-audio-volume').value)/100;ac.createMediaElementSource(audio).connect(ag).connect(dest);await waitMedia(audio,'loadedmetadata',()=>audio.readyState>=1);if(!Number.isFinite(audio.duration)||audio.duration<=0)throw Error('Не удалось прочитать аудиодорожку.');}
  rec=montageRecorder(stream);const chunks=[];recorded=new Promise(resolve=>{rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};rec.onstop=()=>resolve(new Blob(chunks,{type:rec.mimeType||chunks[0]?.type||'video/webm'}));rec.onerror=e=>{error=e.error||Error('Не удалось записать видео.');montageCancelled=true;};});
  let elapsed=0;
  for(const [i,c] of clips.entries()){
   if(montageCancelled||document.hidden)throw Error('Монтаж отменён.');
   video.pause();audio?.pause();video.src=c.url;video.load();await waitMedia(video,'loadeddata',()=>video.readyState>=2);if(c.start>.01){video.currentTime=c.start;await waitMedia(video,'seeked',()=>!video.seeking&&Math.abs(video.currentTime-c.start)<.2);}
   if(montageCancelled)throw Error('Монтаж отменён.');montagePaint(ctx,canvas,video,c,fit,brand);
   if(i===0)rec.start(250);else rec.resume();
   if(audio&&(loop||elapsed<audio.duration-.01)){audio.currentTime=loop?elapsed%audio.duration:elapsed;await audio.play();}
   await video.play();montageStatus('Собираем сцену '+(i+1)+' из '+clips.length+'…');
   await montageClipPlayback(video,c,()=>montagePaint(ctx,canvas,video,c,fit,brand),d=>{$('shorts-montage-progress').value=Math.min(100,(elapsed+d)/duration*100);});
   video.pause();audio?.pause();elapsed+=c.end-c.start;if(i<clips.length-1)rec.pause();
  }
  if(rec.state!=='inactive')rec.stop();const blob=await Promise.race([recorded,new Promise((_,reject)=>setTimeout(()=>reject(Error('Браузер не завершил запись.')),15000))]);if(error)throw error;if(montageCancelled||!blob.size)throw Error('Монтаж отменён или результат пуст.');
  if(montageUrl)URL.revokeObjectURL(montageUrl);montageBlob=blob;montageUrl=URL.createObjectURL(blob);const ext=blob.type.includes('mp4')?'mp4':'webm';montageName='neuromagic-short-'+Date.now()+'.'+ext;
  const preview=$('shorts-montage-preview'),link=$('shorts-montage-download');preview.src=montageUrl;preview.hidden=false;link.href=montageUrl;link.download=montageName;link.textContent='Скачать '+ext.toUpperCase()+' · '+(blob.size/1024/1024).toFixed(1)+' МБ';link.hidden=false;try{$('shorts-montage-share').hidden=!navigator.canShare?.({files:[new File([blob],montageName,{type:blob.type})]});}catch{$('shorts-montage-share').hidden=true;}$('shorts-montage-progress').value=100;montageStatus('Ролик готов. Проверь титры, звук и длительность перед публикацией.');
 }catch(e){montageStatus(error?.message||e.message||'Не удалось собрать ролик.');}
 finally{if(rec&&rec.state!=='inactive')try{rec.stop();}catch{}video?.pause();audio?.pause();if(video){video.removeAttribute('src');video.load();video.remove();}if(audioUrl)URL.revokeObjectURL(audioUrl);stream?.getTracks().forEach(x=>x.stop());try{await ac?.close();}catch{}montageBusy=false;montageControls();}
}
$('shorts-montage-start').onclick=()=>void montageStart();$('shorts-montage-cancel').onclick=()=>{montageCancelled=true;montageStatus('Останавливаем монтаж…');};
$('shorts-montage-share').onclick=async()=>{if(!montageBlob)return;try{await navigator.share({files:[new File([montageBlob],montageName,{type:montageBlob.type})]});}catch(e){if(e.name!=='AbortError')montageStatus('Не удалось поделиться файлом. Используй скачивание.');}};

function heliExplain(code){
 const labels={SHORTS_INVALID:'Проверь поля проекта и выбранную сцену.',SHORTS_STALE:'Проект изменился. Обнови данные и попробуй снова.',SHORTS_LIMIT:'Достигнут лимит проектов.',VIDEO_PRICE:'Обнови список моделей: актуальный тариф нужен перед запуском.',VIDEO_PRICE_CHANGED:'Цена изменилась. Обнови каталог и подтверди её заново.',VIDEO_WALLET_EMPTY:'Недостаточно оплаченных/бонусных кредитов. Бесплатные не используются.',VIDEO_WALLET_PENDING:'Резерв кошелька требует сверки.',VIDEO_WALLET_COST_UNKNOWN:'Фактическая цена ещё не подтверждена.',VIDEO_TRANSPORT:'Требуется прямой ключ Heli.',VIDEO_SOURCE_DURATION:'Проверь длительность исходных медиа.',AUDIO_PRICE:'Обнови аудиокаталог.',AUDIO_INVALID:'Проверь модель, текст и настройки звука.',AUDIO_VOICE:'Проверь голосовой профиль и согласие.',RENDER_CONFIG:'Проверь HTTPS-сервер рендера и токен.',RENDER_INVALID:'Проверь монтажный план.',RENDER_ASSET:'Готовый медиафайл не найден.',RENDER_UNKNOWN:'Отправка монтажа не подтверждена. Продолжи проверку этой задачи.',VIDEO_KEY_FORMAT:'Проверь формат: nmbridge-… для n8n или sk-heli-… для прямого подключения.',ADMIN_DENIED:'Видеотесты доступны только владельцу бота.',VIDEO_BUSY:'Предыдущий запрос ещё выполняется. Дождись ответа или обнови статус.',VIDEO_ACTIVE:'Сначала заверши текущий тест.',VIDEO_KEY:'Подключи действующий ключ Heli.',HELI_HTTP_401:'Доступ отклонён (401). Проверь ключ Heli или секрет моста n8n.',HELI_HTTP_404:'Адрес не найден (404). Для n8n проверь публикацию workflow.',HELI_HTTP_403:'Heli отказал в доступе (403). Проверь настройки ключа.',HELI_HTTP_429:'Heli ограничил частоту запросов (429). Повтори проверку позже.',HELI_HTTP_402:'Недостаточный баланс Heli (402).',HELI_NETWORK:'Сервер Telegram не смог связаться с выбранным сервисом.',HELI_NETWORK_TIMEOUT:'Heli не ответил вовремя.',HELI_NETWORK_TLS:'Ошибка защищённого соединения с Heli.',HELI_NETWORK_DNS:'Не удалось разрешить адрес Heli.',HELI_NETWORK_BLOCKED:'Сервер заблокировал внешний запрос к Heli.',HELI_BAD_RESPONSE:'Heli вернул неожиданный ответ API.',HELI_VIDEO_SIZE:'Файл превышает лимит доставки. Скачай его в кабинете Heli по ID задачи.',HELI_VIDEO_CONTENT:'Скачивание MP4 не подтверждено. Повтори доставку, не запускай новую генерацию.'};
 const phase=code.startsWith('KEY_')?'Проверка ключа: ':code.startsWith('CATALOG_')?'Каталог моделей: ':'';
 const inner=code.replace(/^(KEY_|CATALOG_)/,'');
 return phase+(labels[inner]||'Операция не подтверждена.')+' Код: '+code;
}
function heliRpc(input,timeout=45000){return new Promise((resolve,reject)=>{
 let settled=false;const finish=(e,x)=>{if(settled)return;settled=true;clearTimeout(timer);if(e||!x){const raw=e?.parameters?.code??e?.code;const c=typeof raw==='string'&&/^[A-Z0-9_]{2,100}$/.test(raw)?raw:'';reject(Error(c?heliExplain(c):'Нет ответа от сервера Telegram. Обнови данные и проверь ещё раз. Если уже запускал платный тест, не повторяй его.'));}else resolve(x);};
 const timer=setTimeout(()=>finish(null,null),timeout);try{tg.Serverless.call('adminInsights',input,finish);}catch(e){finish(e);}
});}
function heliSelected(){return heliState?.models.find(m=>m.id===$('heli-video-model').value);}
function heliOptions(select,items,value){select.replaceChildren();for(const [v,label,disabled] of items){const o=el('option',label);o.value=String(v);o.disabled=!!disabled;select.append(o);}if([...select.options].some(o=>o.value===String(value)&&!o.disabled))select.value=String(value);else{const o=[...select.options].find(o=>!o.disabled);if(o)select.value=o.value;}}
function heliModelChanged(){
 const m=heliSelected();if(!m){$('heli-video-duration').replaceChildren();$('heli-video-resolution').replaceChildren();return;}
 const sourceDuration=m.sourceDuration?sourceMap().video?.duration:null;
 heliOptions($('heli-video-duration'),m.durations.map(d=>[d,d+' сек.']),sourceDuration??($('heli-video-duration').value||5));
 heliOptions($('heli-video-aspect'),(m.aspects??['9:16','16:9','1:1']).map(a=>[a,a]),$('heli-video-aspect').value||'9:16');
 $('heli-video-aspect').disabled=!!m.sourceDuration;$('heli-video-duration').disabled=!!m.sourceDuration&&!!sourceDuration;
 heliOptions($('heli-video-resolution'),[...(m.requireResolution?[]:[['','Авто']]),...m.resolutions.map(r=>[r,r])],$('heli-video-resolution').value);
 $('video-generation-advanced').hidden=!m.resolutions.length&&!m.audio;$('heli-video-resolution-wrap').hidden=!m.resolutions.length;$('heli-video-audio-wrap').hidden=!m.audio;if(!m.audio)$('heli-video-audio').checked=false;heliControls();
}
function heliQuote(m,d,res=$('heli-video-resolution').value){
 const r=m?.rate,p=heliState?.pricing;
 if(!p?.catalogFresh||!r||!m.durations.includes(d)||!Number.isSafeInteger(r.min)||!Number.isSafeInteger(r.max)||!Number.isSafeInteger(r.image))return null;
 const units=r.unit==='generation'?1:r.unit==='minute'?Math.ceil(d/60):d,selected=r.resolutions?.[res],min=Math.ceil((Number.isSafeInteger(selected)?selected:r.min)*units)+r.image,max=Math.ceil(r.max*units)+r.image;
 return {min,max,credits:Math.ceil(max*p.multiplier/p.creditRubMinor)};
}
function heliControls(){
 const s=heliState,m=heliSelected(),j=s?.job,active=heliActive(),d=Number($('heli-video-duration').value);
 const q=heliQuote(m,d);
 $('heli-catalog-refresh').disabled=heliBusy||!s?.connected;
 $('heli-video-price').textContent=q?'Heli: '+number(q.min/100)+(q.min!==q.max?'–'+number(q.max/100):'')+' ₽':'Обнови список моделей для расчёта актуальной цены.';
 $('heli-video-client-price').textContent=q?'Клиентский резерв: '+number(q.credits)+' кр.':'Клиентский тариф не рассчитан.';
 const wallet=$('heli-wallet-test').checked,availableWallet=Number.isSafeInteger(s?.walletBalance)&&q&&s.walletBalance>=q.credits;
 $('heli-wallet-info').textContent=s?.walletBalance==null?'Общий кошелёк недоступен.':('Общий оплаченный/бонусный баланс: '+number(s.walletBalance)+' кр.');
 $('heli-wallet-test').disabled=heliBusy||s?.walletBalance==null;
 $('heli-video-start').disabled=heliBusy||!s?.connected||!sourceReady(m,d)||!m?.available||!q||!canStartVideo()||s.paused||(!m.promptOptional&&!$('heli-video-prompt').value.trim())||!shortsLinkedMatches(m,d)||wallet&&!availableWallet;
 const slots=videoSlots[m?.inputKind||$('heli-video-input-mode').value]??[],sources=sourceMap();
 const extra=slots.filter(x=>x!=='first');
 $('video-extra-sources').hidden=!extra.length;
 const labels={first:'Первый кадр',last:'Последний кадр',video:'Видео',audio:'Аудио'},commands={last:'/video_last',video:'/video_reference',audio:'/video_audio'};
 $('video-sources-help').textContent=extra.length?'Пришли в личный чат бота: '+extra.map(k=>labels[k]+' с подписью '+commands[k]).join('; ')+'. Для видео и аудио нужна выбранная длительность '+d+' сек.':'';
 $('video-sources-status').textContent=extra.map(k=>labels[k]+': '+(sources[k]?'принят'+(sources[k].duration?' · '+sources[k].duration+' сек.':''):'не загружен')).join(' · ');
 $('video-media-refresh').disabled=heliBusy;
 $('video-job-limit').textContent='Активные тесты: '+allVideoJobs().filter(jobIsActive).length+' / '+(s?.activeLimit??1);
 $('video-job-select').disabled=heliBusy||!allVideoJobs().length;
 audioControls();renderControls();
 const bridge=$('heli-video-transport').value==='bridge',key=$('heli-video-key').value.trim();
 $('heli-video-connect').disabled=heliBusy||!(bridge?/^nmbridge-[A-Za-z0-9_-]{32,120}$/.test(key):/^sk-heli-[A-Za-z0-9._-]{8,240}$/.test(key));
 $('heli-video-transport').disabled=heliBusy;
 $('heli-video-generate').disabled=heliBusy;
 $('heli-video-copy').disabled=heliBusy||!bridge||!/^nmbridge-[A-Za-z0-9_-]{32,120}$/.test(key);
 $('heli-video-reveal').disabled=$('heli-video-copy').disabled;
 $('heli-video-balance').disabled=heliBusy||!s?.connected;
 $('heli-video-catalog').disabled=heliBusy||!s?.connected;
 $('heli-video-disconnect').hidden=!s?.connected;$('heli-video-disconnect').disabled=heliBusy||allVideoJobs().some(jobIsActive);
 $('heli-video-file').disabled=heliBusy;
 $('heli-video-resume').hidden=!j||j.status==='unknown'&&!j.providerId||heliClosed.includes(j.status)&&!(j.billingMode==='wallet'&&!j.walletSettled)&&!(j.status==='completed'&&!['sent','unknown'].includes(j.delivery));
 $('heli-video-resume').disabled=heliBusy||(j?.mediaType==='render'?!s?.rendererConnected:!s?.connected);
 $('heli-video-cancel').hidden=j?.mediaType==='render'||!j?.providerId||!['queued','in_progress'].includes(j.status);$('heli-video-cancel').disabled=heliBusy||!s?.connected;
 $('heli-video-recovery').hidden=j?.mediaType==='render'||j?.status!=='unknown'||!!j?.providerId;
 $('heli-video-recover').disabled=heliBusy||!s?.connected;$('heli-video-resolve').disabled=heliBusy||!s?.connected;
 $('heli-video-refresh').disabled=heliBusy;$('heli-video-source-refresh').disabled=heliBusy;shortsControls();videoViewControls();
}
function heliModeOptions(){
 if(!heliState)return;
 const mode=$('heli-video-input-mode').value,existing=$('heli-video-model').value;
 $('heli-video-source-wrap').hidden=!(videoSlots[mode]??[]).includes('first');
 heliOptions($('heli-video-model'),heliState.models.filter(m=>(m.inputKind||'image')===mode&&(!heliState.catalogAt||m.available||m.id===existing)).map(m=>[m.id,m.name+(heliState.connected&&!m.available?(heliState.catalogAt?' · недоступна':' · проверяем') :''),heliState.connected&&!m.available]),existing||'kling-video/v2.5-turbo/pro/image-to-video');

 heliModelChanged();
}
function heliRender(s){
 const catalogChanged=heliState?.catalogAt!==s.catalogAt;heliState=s;renderHeliCatalog();shortsRender();if(catalogChanged&&!shortsDirty&&shortsDraft)shortsTimeline();const j=s.job;if(j?.requestId===heliDraftId)heliDraftId=null;const existing=$('heli-video-model').value;
 $('heli-video-connection').textContent=s.connected?'Heli подключён'+(s.transport==='bridge'?' через n8n (v'+(s.bridgeProtocol??1)+')':'')+' · '+(s.balance===null?'баланс скрыт или недоступен':'остаток '+number(s.balance)+' ₽')+(s.balanceAt?' · '+new Date(s.balanceAt).toLocaleTimeString('ru-RU'):''):'Heli не подключён';
 $('heli-video-source').textContent=s.source?'Исходник принят · сообщение '+s.source.messageId+' · '+new Date(s.source.at).toLocaleTimeString('ru-RU'):'Фото не выбрано или срок 1 час истёк.';
 heliModeOptions();
 heliOptions($('video-job-select'),allVideoJobs().length?allVideoJobs().map(x=>[x.requestId,(((s.models||[]).find(m=>m.id===x.model)||(s.audioModels||[]).find(m=>m.id===x.model))?.name||(x.mediaType==='render'?'Монтаж FFmpeg':x.model))+' · '+(heliLabels[x.status]||x.status)]):[['','Задач пока нет']],j?.requestId??'');
 audioRender();renderAssets();
 heliControls();
 $('heli-video-job').textContent=j?[heliLabels[j.status]||j.status,[...s.models,...(s.audioModels||[])].find(m=>m.id===j.model)?.name||j.model,j.duration?j.duration+' сек.':null,j.providerId?'ID: '+j.providerId:'',j.cost!=null?'Списание Heli: '+number(j.cost)+' ₽':'',j.billingMode==='wallet'?(j.walletSettled?'Списано с общего кошелька: '+number(j.walletSettlement?.chargedCredits??0)+' кр.':'Кошелёк: '+(j.walletHeld?'резерв удержан':'ожидает резерва')+(j.walletError?' · нужна сверка':'')):j.clientCredits!=null?'Клиентский тариф: '+number(j.clientCredits)+' кр. (без списания)':'',j.delivery==='sent'?'Файл отправлен в Telegram':j.delivery==='unknown'?'Доставка не подтверждена: проверь чат':j.delivery==='failed'?'Доставка не удалась, можно повторить проверку':'',j.code?heliExplain(j.code):''].filter(Boolean).join('\n'):'Задач пока нет.';
 heliControls();
 clearTimeout(heliTimer);heliTimer=null;
 if((allVideoJobs().some(jobIsActive)||j?.status==='completed'&&!j.delivery)&&can('video'))heliTimer=setTimeout(()=>{if(document.querySelector('[data-tab="video"][aria-pressed="true"]'))heliLoad(true);},15000);
}
async function heliLoad(quiet=false){
 if(!can('video')||heliBusy)return;
 const seq=++heliSeq;try{const s=await heliRpc({action:'video_state'});if(seq===heliSeq&&can('video'))heliRender(s);}catch(e){if(!quiet&&seq===heliSeq){$('heli-video-status').textContent=e.message;$('heli-video-key-status').textContent=e.message;$('heli-video-form-status').textContent=e.message;$('video-home-connection').textContent='Не удалось обновить состояние. Открой настройки.';}}
}
async function heliAction(action,input={},success=''){
 if(!can('video')||heliBusy)return;
 const keyAction=['video_connect','video_catalog','video_balance','video_disconnect'].includes(action);
 const statusBox=$(keyAction?'heli-video-key-status':'heli-video-status');
 heliSeq++;heliBusy=true;heliControls();statusBox.textContent=action==='video_connect'?'Проверяем ключ и баланс Heli…':action==='video_catalog'?'Загружаем доступные модели…':'Выполняем…';
 try{const s=await heliRpc({action,...input});heliRender(s);statusBox.textContent=success;return s;}
 catch(e){statusBox.textContent=e.message;}
 finally{heliBusy=false;heliControls();if(heliActive()&&!heliTimer)heliTimer=setTimeout(()=>heliLoad(true),15000);}
}
async function heliPhoto(file){
 if(!file||heliBusy||!can('video'))return;
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10*1024*1024){$('heli-video-form-status').textContent='Выбери JPG, PNG или WebP до 10 МБ.';return;}
 heliBusy=true;heliControls();$('heli-video-form-status').textContent='Подготавливаем фото…';
 const url=URL.createObjectURL(file);
 try{
  const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=url;});
  let b='';const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{alpha:false});
  for(const max of [1200,1000,800,640]){
   const scale=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
   for(const q of [.9,.8,.68,.55]){b=canvas.toDataURL('image/jpeg',q).split(',')[1]||'';if(b.length<=192*1024*4/3)break;}if(b.length&&b.length<=192*1024*4/3)break;
  }
  if(!b||b.length>192*1024*4/3)throw Error('Фото слишком большое. Пришли оригинал с /lab_photo.');
  heliSeq++;const s=await heliRpc({action:'video_source',body:b});if(heliPreviewUrl)URL.revokeObjectURL(heliPreviewUrl);heliPreviewUrl=url;$('heli-video-preview').src=url;$('heli-video-preview').hidden=false;heliRender(s);$('heli-video-form-status').textContent='Фото загружено. Генерация ещё не началась.';
 }catch(e){URL.revokeObjectURL(url);$('heli-video-form-status').textContent=e?.message||'Ошибка загрузки. Используй /lab_photo.';}
 finally{heliBusy=false;heliControls();}
}
function heliTransportChanged(){
 const bridge=$('heli-video-transport').value==='bridge',field=$('heli-video-key');
 field.type='password';field.value='';field.placeholder=bridge?'nmbridge-…':'sk-heli-…';
 $('heli-video-key-label').textContent=bridge?'Секрет моста n8n':'Ключ Heli';
 $('heli-video-bridge-setup').hidden=!bridge;
 $('heli-video-key-help').textContent=bridge?'Секрет моста сохраняется на сервере на 48 часов. Ключ Heli остаётся в Credentials n8n.':'Ключ Heli сохраняется на сервере на 48 часов. Не отправляй ключ в сообщения.';
 $('heli-video-reveal').textContent='Показать секрет';$('heli-video-key-status').textContent='';heliControls();
}
$('heli-video-transport').onchange=heliTransportChanged;
$('heli-video-key').oninput=heliControls;
$('heli-video-generate').onclick=()=>{
 if(heliBusy||$('heli-video-transport').value!=='bridge')return;
 const field=$('heli-video-key');field.value='nmbridge-'+Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');field.type='password';$('heli-video-reveal').textContent='Показать секрет';
 $('heli-video-key-status').textContent='Секрет создан. Скопируй его в Header Auth в n8n, затем подключи мост.';heliControls();
};
$('heli-video-copy').onclick=async()=>{
 if($('heli-video-copy').disabled)return;
 try{await navigator.clipboard.writeText($('heli-video-key').value);$('heli-video-key-status').textContent='Секрет скопирован.';}
 catch{$('heli-video-key-status').textContent='Копирование недоступно. Нажми «Показать секрет» и скопируй вручную.';}
};
$('heli-video-reveal').onclick=()=>{
 if($('heli-video-reveal').disabled)return;
 const field=$('heli-video-key');field.type=field.type==='password'?'text':'password';$('heli-video-reveal').textContent=field.type==='password'?'Показать секрет':'Скрыть секрет';
};
async function heliCatalog(){
 const s=await heliAction('video_catalog',{},'Каталог обновлён.');
 if(s){const count=s.models.filter(m=>m.available).length;$('heli-video-key-status').textContent=count?'Ключ подтверждён. Доступно моделей: '+count+' из '+s.models.length+'.':'Ключ подтверждён, но ни одна модель не готова к запуску с текущими параметрами.';}
 return s;
}
$('heli-video-connect').onclick=async()=>{
 if(heliBusy||!can('video'))return;
 const key=$('heli-video-key').value.trim();
 if(!($('heli-video-transport').value==='bridge'?/^nmbridge-[A-Za-z0-9_-]{32,120}$/.test(key):/^sk-heli-[A-Za-z0-9._-]{8,240}$/.test(key))){$('heli-video-key-status').textContent=heliExplain('VIDEO_KEY_FORMAT');return;}
 const s=await heliAction('video_connect',{key,confirmed:true},'Ключ подтверждён, проверяем модели…');
 if(s?.connected){$('heli-video-key').type='password';$('heli-video-key').value='';$('heli-video-reveal').textContent='Показать секрет';heliControls();await heliCatalog();}
};
$('heli-video-catalog').onclick=()=>heliCatalog();
$('heli-video-disconnect').onclick=()=>catalogConfirm('Удалить сохранённый ключ Heli?',()=>heliAction('video_disconnect',{},'Ключ удалён.'));
$('heli-video-balance').onclick=()=>heliAction('video_balance',{},'Баланс обновлён.');
$('heli-video-file').onchange=e=>{const f=e.target.files?.[0];e.target.value='';void heliPhoto(f);};
$('heli-video-source-refresh').onclick=$('video-media-refresh').onclick=()=>heliLoad();
$('video-job-select').onchange=()=>heliAction('video_job_select',{requestId:$('video-job-select').value},'Задача открыта.');
$('heli-wallet-test').onchange=heliControls;
$('heli-video-input-mode').onchange=()=>{shortsUnlink();heliModeOptions();heliControls();};$('heli-video-model').onchange=heliModelChanged;$('heli-video-duration').onchange=heliControls;$('heli-video-resolution').onchange=heliControls;$('heli-video-audio').onchange=heliControls;$('heli-video-prompt').oninput=heliControls;
$('heli-video-start').onclick=()=>{
 const m=heliSelected(),s=heliState,d=Number($('heli-video-duration').value);if(!m||!s||$('heli-video-start').disabled)return;
 const input={model:m.id,duration:d,aspect:$('heli-video-aspect').value,resolution:m.resolutions.length?$('heli-video-resolution').value:'',audio:m.audio&&$('heli-video-audio').checked,prompt:$('heli-video-prompt').value,sourceMessage:s.source?.messageId??null,sourceMessages:Object.fromEntries(Object.entries(sourceMap()).map(([k,v])=>[k,v?.messageId??null])),parallel:true,billingMode:$('heli-wallet-test').checked?'wallet':'estimate',...(shortsLink||{}),confirmed:true};
 const q=heliQuote(m,d);if(!q)return;
 input.expectedMaxMinor=q.max;input.expectedCredits=q.credits;
 catalogConfirm('Запустить '+m.name+' на '+d+' сек.? Оценка Heli до '+number(q.max/100)+' ₽. '+(input.billingMode==='wallet'?'Будет зарезервировано до '+number(q.credits)+' кр. из твоего общего кошелька.':'Кредиты не списываются.'),async()=>{
  if(heliBusy||!canStartVideo())return;
  // Retain ID after uncertain RPC; refreshing the persisted state is safe.
  heliDraftId??=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
  $('heli-video-form-status').textContent='Запускаем генерацию…';const x=await heliAction('video_start',{...input,requestId:heliDraftId},'Задача принята. MP4 придёт в личный чат.');if(x){heliDraftId=null;$('heli-video-form-status').textContent='';videoNavigate('result');}else{$('heli-video-form-status').textContent=$('heli-video-status').textContent;await heliLoad();if(heliActive())videoNavigate('result');}
 });
};
$('heli-video-refresh').onclick=()=>heliLoad();
$('heli-video-resume').onclick=()=>heliAction('video_resume',{requestId:heliState.job.requestId},'Проверка запущена.');
$('heli-video-cancel').onclick=()=>catalogConfirm('Отменить задачу Heli?',()=>heliAction('video_cancel',{requestId:heliState.job.requestId,confirmed:true},'Статус отмены проверен.'));
$('heli-video-recover').onclick=()=>catalogConfirm('Привязать найденную задачу Heli к этому тесту?',()=>heliAction('video_recover',{requestId:heliState.job.requestId,providerId:$('heli-video-recover-id').value.trim(),confirmed:true},'Задача восстановлена.'));
$('heli-video-resolve').onclick=()=>catalogConfirm('Ты проверил кабинет Heli и убедился, что платная задача не создана? Только после этого разблокируется новый тест.',()=>heliAction('video_resolve',{requestId:heliState.job.requestId,confirmed:true},'Неопределённая попытка закрыта вручную.'));

tg?.ready();tg?.expand();if(memberMode)initMember();else load(0);

$('lab-catalog-draft').onchange=labPresetChanged;




// Owner-only Heli audio jobs use the same persistent jobs and cost confirmation.
let audioDraftId=null,voiceDraftId=null,audioLastModel='',audioSceneLink=null;
function audioSelected(){return heliState?.audioModels?.find(m=>m.id===$('audio-model').value);}
function audioQuote(){
 const m=audioSelected(),r=m?.rate,text=$('audio-text').value.trim(),d=Number($('audio-duration').value);
 if(!heliState?.audioCatalogFresh||!m?.available||!r||!text)return null;
 const units=m.kind==='speech'?text.length/1000:r.unit==='per_generation'?1:d;
 const max=Math.ceil(r.rate*units);if(!Number.isSafeInteger(max)||max<1)return null;
 return {max,credits:Math.ceil(max*heliState.pricing.multiplier/heliState.pricing.creditRubMinor)};
}
function audioControls(){
 const s=heliState,m=audioSelected(),q=audioQuote(),direct=s?.connected&&s.transport==='direct',wallet=$('audio-wallet-test').checked,voice=$('audio-voice').value;
 $('audio-connection').textContent=direct?'Прямое подключение Heli · закрытый тест':'Для аудио требуется прямой ключ Heli; текущий мост n8n не поддерживает новые операции.';
 $('audio-catalog').disabled=heliBusy||!direct;
 $('audio-start').disabled=heliBusy||!direct||!canStartVideo()||s.paused||!q||m.kind==='speech'&&(!voice||m.customVoice&&!$('audio-consent').checked)||wallet&&(!Number.isSafeInteger(s.walletBalance)||s.walletBalance<q.credits);
 $('audio-wallet-test').disabled=heliBusy||s?.walletBalance==null;
 $('audio-price').textContent=q?'Оценка Heli: '+number(q.max/100)+' ₽ · '+number(q.credits)+' кр. по клиентскому тарифу.':'Выбери модель с актуальной ценой и введи запрос.';
 const src=sourceMap().audio;
 $('audio-source-status').textContent=src?'Запись принята · '+src.duration+' сек.':'Запись не загружена.';
 $('audio-profile-create').disabled=heliBusy||!direct||!src||src.duration<10||src.duration>30||!$('audio-profile-name').value.trim()||!$('audio-profile-consent').checked;
 $('audio-profile-delete').disabled=heliBusy||!direct||!$('audio-profile-select').value;
}
function audioModelOptions(){
 const m=audioSelected(),speech=m?.kind==='speech';
 $('audio-voice-wrap').hidden=!speech;$('audio-duration-wrap').hidden=speech||!m;$('audio-consent-wrap').hidden=!m?.customVoice;
 if(m?.id!==audioLastModel){$('audio-consent').checked=false;audioLastModel=m?.id??'';}
 heliOptions($('audio-voice'),m?.customVoice?(heliState?.voices??[]).map(v=>[v.id,v.name]):(m?.voices??[]).map(v=>[v,v]),$('audio-voice').value);
 heliOptions($('audio-duration'),(m?.durations??[]).map(d=>[d,d+' сек.']),$('audio-duration').value||30);
 $('audio-text-label').textContent=speech?'Текст озвучки':m?.kind==='music'?'Описание музыки':'Описание звукового эффекта';
 audioControls();
}
function audioRender(){
 heliOptions($('audio-model'),(heliState?.audioModels??[]).map(m=>[m.id,m.name+(m.available?'':' · недоступно'),!m.available]),$('audio-model').value);
 heliOptions($('audio-profile-select'),(heliState?.voices??[]).map(v=>[v.id,v.name]),$('audio-profile-select').value);
 audioModelOptions();
}
$('audio-model').onchange=audioModelOptions;
for(const id of ['audio-voice','audio-duration','audio-consent','audio-wallet-test','audio-profile-select','audio-profile-consent'])$(id).onchange=audioControls;
for(const id of ['audio-text','audio-profile-name'])$(id).oninput=audioControls;
$('audio-catalog').onclick=async()=>{const s=await heliAction('video_audio_catalog',{},'Аудиокаталог обновлён.');$('audio-status').textContent=s?'Аудиокаталог обновлён.':$('heli-video-status').textContent;};
$('audio-source-refresh').onclick=()=>heliLoad();
$('audio-start').onclick=()=>{
 if($('audio-start').disabled)return;
 const m=audioSelected(),q=audioQuote();if(!m||!q)return;
 const input={model:m.id,text:$('audio-text').value,voice:$('audio-voice').value,duration:Number($('audio-duration').value),consent:$('audio-consent').checked,expectedMaxMinor:q.max,expectedCredits:q.credits,billingMode:$('audio-wallet-test').checked?'wallet':'estimate',...(audioSceneLink||{}),parallel:true,confirmed:true};
 catalogConfirm('Создать аудио? Оценка Heli '+number(q.max/100)+' ₽. '+(input.billingMode==='wallet'?'Резерв общего кошелька: '+q.credits+' кр.':'Кредиты не списываются.'),async()=>{
  if(heliBusy||!canStartVideo())return;
  audioDraftId??=shortsId();const result=await heliAction('video_audio_start',{...input,requestId:audioDraftId},'Аудиозадача создана.');
  if(result){audioDraftId=null;audioSceneLink=null;videoNavigate('result');}else{$('audio-status').textContent=$('heli-video-status').textContent;await heliLoad();if(heliState?.job?.requestId===audioDraftId){audioDraftId=null;videoNavigate('result');}}
 });
};
$('audio-profile-create').onclick=()=>{
 if($('audio-profile-create').disabled)return;
 catalogConfirm('Создать приватный голосовой профиль Heli из предоставленной записи? Подтверждаешь права на этот голос?',async()=>{
  voiceDraftId??=shortsId();const s=await heliAction('video_voice_create',{requestId:voiceDraftId,name:$('audio-profile-name').value,sourceMessage:sourceMap().audio?.messageId,consent:$('audio-profile-consent').checked,confirmed:true},'Голосовой профиль создан.');
  $('audio-status').textContent=s?'Голосовой профиль создан.':$('heli-video-status').textContent;if(s){voiceDraftId=null;$('audio-profile-name').value='';$('audio-profile-consent').checked=false;audioControls();}
 });
};
$('audio-profile-delete').onclick=()=>{const id=$('audio-profile-select').value;if(!id)return;catalogConfirm('Удалить этот голосовой профиль и образец из Heli?',async()=>{const s=await heliAction('video_voice_delete',{voiceId:id,confirmed:true},'Профиль удалён.');$('audio-status').textContent=s?'Профиль удалён.':$('heli-video-status').textContent;});};

// Server montage is only available after the owner's renderer passes its health check.
let renderClips=[],renderTracks=[],renderDraftId=null;
const renderDuration=()=>renderClips.reduce((n,x)=>n+x.end-x.start,0);
const completedAssets=audio=>allVideoJobs().filter(x=>x.assetReady&&x.status==='completed'&&(audio?x.mediaType==='audio':x.mediaType!=='audio'));
function renderControls(){
 const s=heliState,d=renderDuration(),valid=renderClips.length&&d>0&&d<=120&&renderClips.every(c=>Number.isFinite(c.start)&&Number.isFinite(c.end)&&c.start>=0&&c.end<=120&&c.end-c.start>=.25)&&renderTracks.every(c=>Number.isFinite(c.offset)&&c.offset>=0&&c.offset<d);
 $('render-connection').textContent=s?.rendererConnected?'FFmpeg подключён · экспорт не расходует кредиты Heli':'FFmpeg-сервер не подключён. Локальный монтаж доступен отдельно.';
 $('render-start').disabled=heliBusy||!s?.rendererConnected||!canStartVideo()||!valid||s.paused;
 $('render-connect').disabled=heliBusy;$('render-disconnect').hidden=!s?.rendererConnected;$('render-disconnect').disabled=heliBusy||allVideoJobs().some(j=>j.mediaType==='render'&&jobIsActive(j));
 $('render-add-clip').disabled=heliBusy||!$('render-clip-picker').value||renderClips.length>=12;
 $('render-add-track').disabled=heliBusy||!$('render-audio-picker').value||renderTracks.length>=12;
 $('render-from-project').disabled=heliBusy||!shortsProject();
 $('render-info').textContent=renderClips.length+' клипов · '+(Math.round(d*10)/10)+' сек. · '+renderTracks.length+' аудиодорожек. До 120 сек.';
}
function renderAssets(){
 const label=x=>(x.mediaType==='render'?'Монтаж FFmpeg':x.model)+' · сообщение '+(x.telegramMessageId??'—');
 heliOptions($('render-clip-picker'),completedAssets(false).map(x=>[x.requestId,label(x)]),$('render-clip-picker').value);
 heliOptions($('render-audio-picker'),completedAssets(true).map(x=>[x.requestId,label(x)]),$('render-audio-picker').value);
 renderControls();
}
function renderTimelineEditor(){
 const create=(items,audio)=>{
  const area=$(audio?'render-tracks':'render-clips');area.replaceChildren();
  items.forEach((c,i)=>{
   const box=el('div','','shorts-clip');box.append(el('strong',(i+1)+'. '+c.name));
   const fields=audio?[['offset','Начало дорожки, сек.',0,120],['volume','Громкость 0–1',0,1]]:[['start','Начало, сек.',0,120],['end','Конец, сек.',0,120],['volume','Звук клипа 0–1',0,1]];
   for(const [k,label,min,max] of fields){const l=el('label',label),n=el('input','');n.type='number';n.step='.1';n.min=String(min);n.max=String(max);n.value=String(c[k]);n.oninput=()=>{c[k]=n.value===''?NaN:Number(n.value);renderControls();};box.append(l,n);}
   if(audio){const l=el('label','Зациклить дорожку','lab-check'),ck=el('input','');ck.type='checkbox';ck.checked=c.loop;ck.onchange=()=>c.loop=ck.checked;l.prepend(ck);box.append(l);}
   else{const l=el('label','Титр'),n=el('textarea','');n.rows=2;n.maxLength=240;n.value=c.caption;n.oninput=()=>c.caption=n.value;box.append(l,n);}
   const row=el('div','','shorts-order');
   for(const [dir,txt] of [[-1,'↑ Выше'],[1,'↓ Ниже'],[0,'Удалить']]){const b=el('button',txt,'secondary');b.type='button';b.disabled=!!dir&&(i+dir<0||i+dir>=items.length);b.onclick=()=>{if(dir)[items[i],items[i+dir]]=[items[i+dir],items[i]];else items.splice(i,1);renderTimelineEditor();};row.append(b);}box.append(row);area.append(box);
  });
 };
 create(renderClips,false);create(renderTracks,true);renderControls();
}
function renderAddClip(job,caption=''){if(job&&renderClips.length<12)renderClips.push({requestId:job.requestId,name:job.model,start:0,end:job.duration??5,volume:1,caption});}
$('render-add-clip').onclick=()=>{renderAddClip(completedAssets(false).find(x=>x.requestId===$('render-clip-picker').value));renderTimelineEditor();};
$('render-add-track').onclick=()=>{const j=completedAssets(true).find(x=>x.requestId===$('render-audio-picker').value);if(j&&renderTracks.length<12)renderTracks.push({requestId:j.requestId,name:j.model,offset:0,volume:.8,loop:false});renderTimelineEditor();};
$('render-from-project').onclick=()=>{const p=shortsProject();if(!p)return;catalogConfirm('Заменить текущий монтажный список последними доставленными клипами и озвучкой проекта?',()=>{renderClips=[];renderTracks=[];let offset=0;for(const scene of p.scenes){const clips=completedAssets(false).filter(x=>x.sceneId===scene.id&&x.projectId===p.id),voice=completedAssets(true).find(x=>x.sceneId===scene.id&&x.projectId===p.id);if(clips[0]){renderAddClip(clips[0],scene.caption);if(voice)renderTracks.push({requestId:voice.requestId,name:voice.model,offset,volume:1,loop:false});offset+=clips[0].duration??5;}}renderTimelineEditor();$('render-status').textContent=renderClips.length?'Медиа проекта добавлены.':'Нет доставленных медиа проекта в медиатеке.';});};
$('render-connect').onclick=async()=>{if(heliBusy)return;const s=await heliAction('video_renderer_connect',{url:$('render-url').value,token:$('render-token').value,confirmed:true},'FFmpeg подключён.');$('render-status').textContent=s?'FFmpeg подключён.':$('heli-video-status').textContent;if(s)$('render-token').value='';};
$('render-disconnect').onclick=()=>catalogConfirm('Отключить сервер рендера?',async()=>{const s=await heliAction('video_renderer_disconnect',{confirmed:true},'Сервер отключён.');$('render-status').textContent=s?'Сервер отключён.':$('heli-video-status').textContent;});
$('render-start').onclick=()=>{if($('render-start').disabled)return;const payload={aspect:$('render-aspect').value,resolution:Number($('render-res').value),fit:$('render-fit').value,clips:renderClips.map(({requestId,start,end,volume,caption})=>({requestId,start,end,volume,caption})),tracks:renderTracks.map(({requestId,offset,volume,loop})=>({requestId,offset,volume,loop})),confirmed:true};catalogConfirm('Собрать MP4 на собственном сервере? Кредиты Heli не расходуются.',async()=>{renderDraftId??=shortsId();const s=await heliAction('video_render_start',{...payload,requestId:renderDraftId},'Монтаж поставлен в очередь.');if(s){renderDraftId=null;videoNavigate('result');}else{$('render-status').textContent=$('heli-video-status').textContent;await heliLoad();}});};

function renderHeliCatalog(){
 const all=heliState?.models??[],live=!!heliState?.catalogAt,total=all.filter(m=>m.available).length,filter=$('heli-catalog-filter').value,q=$('heli-catalog-search').value.trim().toLowerCase();
 $('heli-catalog-summary').textContent=live?'Моделей в реестре '+all.length+' · готовы к тесту '+total+' · требуют проверки '+(all.length-total):'Подключи Heli или шлюз n8n и обнови официальный каталог.';
 const rows=all.filter(m=>(!q||[m.name,m.id,m.provider,m.category].some(x=>String(x??'').toLowerCase().includes(q)))&&(filter==='ready'?m.available:filter==='blocked'?!m.available:filter?((m.inputKind||'image')===filter):true));
 const pageCount=Math.max(1,Math.ceil(rows.length/24));heliCatalogPage=Math.min(heliCatalogPage,pageCount-1);
 const area=$('heli-catalog-list');area.replaceChildren();
 for(const m of rows.slice(heliCatalogPage*24,heliCatalogPage*24+24)){
  const box=el('div','','shorts-clip');box.append(el('strong',m.name),el('p',m.id,'detail'));
  const r=m.rate;box.append(el('p',(videoModeLabels[m.inputKind||'image']??m.category??'Другая операция')+' · '+(r?number(r.min/100)+(r.min!==r.max?'–'+number(r.max/100):'')+' ₽ / '+(r.unit==='generation'?'задачу':r.unit==='minute'?'мин.':'сек.'):'цена не подтверждена'),'detail'));
  if(m.available){const b=el('button','Выбрать','secondary');b.type='button';b.onclick=()=>{videoQuick(m.inputKind||'image');$('heli-video-model').value=m.id;heliModelChanged();};box.append(b);}
  else box.append(el('p',m.reason??'Недоступно для текущего подключения','detail'));
  area.append(box);
 }
 if(!rows.length)area.append(el('p','Ничего не найдено.','detail'));
 $('heli-catalog-page').textContent=(heliCatalogPage+1)+' / '+pageCount+' · '+rows.length;
 $('heli-catalog-prev').disabled=heliCatalogPage===0;$('heli-catalog-next').disabled=heliCatalogPage+1>=pageCount;
}
for(const [id,label] of Object.entries(videoModeLabels)){const o=el('option',label);o.value=id;$('heli-catalog-filter').append(o);}
$('heli-catalog-search').oninput=()=>{heliCatalogPage=0;renderHeliCatalog();};
$('heli-catalog-filter').onchange=()=>{heliCatalogPage=0;renderHeliCatalog();};
$('heli-catalog-prev').onclick=()=>{if(heliCatalogPage>0)heliCatalogPage--;renderHeliCatalog();};
$('heli-catalog-next').onclick=()=>{heliCatalogPage++;renderHeliCatalog();};
$('heli-catalog-refresh').onclick=async()=>{if(heliBusy||!heliState?.connected)return;$('heli-catalog-summary').textContent='Загружаем официальный каталог…';const s=await heliCatalog();renderHeliCatalog();if(!s)$('heli-catalog-summary').textContent=$('heli-video-key-status').textContent;};
