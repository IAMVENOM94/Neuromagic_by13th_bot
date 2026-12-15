const tg=window.Telegram?.WebApp;
const $=id=>document.getElementById(id);
let data=null,expiryTimer;
function clearDashboard(){clearTimeout(expiryTimer);data=null;$('dashboard').hidden=true;$('metrics').replaceChildren();$('users').replaceChildren();$('coverage').textContent='';}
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
 $('coverage').textContent='Загружено '+data.users.length+' из '+data.userCount+' пользователей.';
 $('status').textContent=(data.paused?'Генерация приостановлена. ':'Генерация разрешена. ')+'Сводка: '+new Date(data.generatedAt).toLocaleTimeString('ru-RU');
 $('dashboard').hidden=false;renderUsers();
}
async function load(){
 clearDashboard();
 if(!tg?.initData){$('status').textContent='Открой панель кнопкой из Telegram. Доступ только администраторам.';return;}
 $('refresh').disabled=true;$('status').textContent='Проверяем доступ…';
 try{
  const r=await fetch('/api/admin/dashboard',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:tg.initData})});
  if(!r.ok){$('status').textContent=r.status===409?'Сводка устарела. Вернись в бот и снова открой /admin_web.':'Доступ не подтверждён. Открой панель заново.';return;}
  data=await r.json();render();
  expiryTimer=setTimeout(()=>{clearDashboard();$('status').textContent='Сводка устарела. Вернись в бот и снова открой /admin_web.';},Math.max(0,300000-(Date.now()-data.generatedAt)));
 }catch{$('status').textContent='Не удалось загрузить данные.';}
 finally{$('refresh').disabled=false;}
}
$('search').addEventListener('input',()=>{if(data)renderUsers();});
$('refresh').addEventListener('click',load);
$('back').addEventListener('click',()=>{if(tg)tg.close();});
tg?.ready();tg?.expand();load();
