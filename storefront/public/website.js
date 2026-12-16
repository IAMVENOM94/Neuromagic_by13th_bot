const $=id=>document.getElementById(id);
let data=null,selected=null,busy=false,key=null;
async function api(path,body){
 const r=await fetch(path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const x=await r.json();if(!r.ok)throw Error(x.error||'REQUEST_FAILED');return x;
}
function el(tag,text){const e=document.createElement(tag);e.textContent=text;return e;}
function msg(t){$('message').textContent=t;}
async function refresh(){
 data=await api('/api/session');$('sales').textContent=data.enabled?'Оплата доступна. Кредиты поступят в общий кошелёк после сверки.':'Витрина готовится к запуску. Оплата пока отключена, деньги не списываются.';
 $('account').textContent=data.authenticated?'Telegram ID: '+data.userId:'Войди через Telegram';
 $('login').hidden=data.authenticated;$('logout').hidden=!data.authenticated;
 $('plans').replaceChildren();$('orders').replaceChildren();
 for(const p of data.catalog){
  const card=el('article','');card.className='plan';
  const b=el('button',data.enabled?'Выбрать':'Скоро');b.disabled=!data.enabled||!data.authenticated;b.onclick=()=>{selected=p;key=crypto.randomUUID();$('order-description').textContent=p.credits+' генераций · '+p.price+' ₽';$('order-panel').hidden=false;};
  card.append(el('small',p.credits+' генераций'),el('strong',p.price.toLocaleString('ru-RU')+' ₽'),b);$('plans').append(card);
 }
 const labels={draft:'Не оплачен',pending:'Ожидает подтверждения',paid:'Начислено',cancelled:'Отменён'};
 for(const o of data.orders){const row=el('p',o.credits+' ген. · '+o.price+' ₽ · '+(labels[o.status]||'Требуется проверка'));if(o.status==='pending'){const b=el('button','Проверить оплату');b.disabled=!data.enabled;b.onclick=()=>check(o.id);row.append(b);} $('orders').append(row);}
 if(!data.orders.length)$('orders').textContent=data.authenticated?'Заказов пока нет.':'Войди для просмотра заказов.';
}
async function check(id){
 if(busy)return;busy=true;try{const x=await api('/api/orders/'+id+'/verify',{});msg(['credited','already_credited'].includes(x.status)?'Оплата подтверждена, генерации начислены.':'Начисление пока не подтверждено. Не оплачивай повторно.');await refresh();}catch{msg('Не удалось подтвердить статус. Не оплачивай повторно.');}finally{busy=false;}
}
$('login').onclick=()=>location.assign('/auth/login');
$('logout').onclick=async()=>{try{await api('/auth/logout',{});location.assign('/');}catch{msg('Не удалось выйти.');}};
$('pay').onclick=async()=>{if(busy||!selected||!key||!data?.enabled)return;busy=true;$('pay').disabled=true;try{
 const {order}=await api('/api/orders',{packageId:selected.id,requestKey:key});const x=await api('/api/orders/'+order.id+'/checkout',{});
 if(x.status==='pending'&&x.url){location.assign(x.url);return;}msg('Счёт требует проверки. Не оплачивай повторно.');await refresh();
 }catch{msg('Ответ не подтверждён. Не создавай повторный заказ, если деньги уже списаны.');}finally{busy=false;$('pay').disabled=false;}};
refresh().then(()=>{const m=/^\/orders\/([0-9a-f-]{36})$/.exec(location.pathname);if(m&&data.authenticated&&data.enabled)check(m[1]);}).catch(()=>msg('Витрина недоступна.'));
