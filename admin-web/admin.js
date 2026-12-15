const tg=window.Telegram?.WebApp;
const $=id=>document.getElementById(id);
let data=null,currentPage=0,loading=false;
function clearDashboard(){data=null;$('dashboard').hidden=true;$('metrics').replaceChildren();$('users').replaceChildren();$('coverage').textContent='';}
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
 currentPage=data.page;$('dashboard').hidden=false;renderUsers();
}
function load(page=currentPage){
 if(loading)return;
 clearDashboard();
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
$('search').addEventListener('input',()=>{if(data)renderUsers();});
$('refresh').addEventListener('click',()=>load());
$('prev').addEventListener('click',()=>load(Math.max(0,currentPage-1)));
$('next').addEventListener('click',()=>load(currentPage+1));
$('back').addEventListener('click',()=>{if(tg)tg.close();});
tg?.ready();tg?.expand();load(0);
