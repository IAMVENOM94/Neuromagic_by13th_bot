const $=id=>document.getElementById(id);
let current=null,busy=false;
const pendingKeys=new Map();
async function request(path,body){
 const options=body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)};
 const r=await fetch(path,options);const data=await r.json();if(!r.ok)throw Error(data.error||'REQUEST_FAILED');return data;
}
function renderOrders(data){
 $('balance').textContent=String(data.balance);
 $('orders').replaceChildren();
 for(const o of data.orders){const p=document.createElement('p');p.textContent=o.credits+' ген. · '+o.price.toLocaleString('ru-RU')+' ₽ · '+(o.status==='paid'?'тест оплачен':'не оплачен');$('orders').append(p);}
 if(!data.orders.length)$('orders').textContent='Пока нет заказов.';
}
async function refresh(){const data=await request('/api/session');renderOrders(data);return data;}
async function choose(p){
 if(busy)return;busy=true;$('message').textContent='';$('simulate').disabled=true;
 try{
  const key=pendingKeys.get(p.id)||crypto.randomUUID();pendingKeys.set(p.id,key);
  const data=await request('/api/orders',{packageId:p.id,requestKey:key});pendingKeys.delete(p.id);current=data.order;
  $('order-panel').hidden=false;$('order-description').textContent=current.credits+' генераций · '+current.price.toLocaleString('ru-RU')+' ₽ (тестовый заказ)';
  $('order-result').textContent='Реальный счёт не выставлен.';$('simulate').disabled=false;
  await refresh();
  $('order-panel').scrollIntoView({block:'nearest'});
 }catch{$('message').textContent='Не удалось создать тестовый заказ. Повтори попытку.';}finally{busy=false;}
}
$('simulate').addEventListener('click',async()=>{
 if(!current||busy)return;busy=true;$('simulate').disabled=true;
 try{
  const result=await request('/api/orders/'+current.id+'/simulate',{});
  $('order-result').textContent='Тест успешно завершён. Начислено '+result.order.credits+' демонстрационных генераций. Денег не списано.';
  await refresh();
 }catch{$('order-result').textContent='Не удалось подтвердить тест. Повтори — повторного начисления не будет.';$('simulate').disabled=false;}finally{busy=false;}
});
refresh().then(data=>{
 for(const p of data.catalog){
  const card=document.createElement('article');card.className='plan';
  const qty=document.createElement('small');qty.textContent=p.credits+' ген.';
  const price=document.createElement('strong');price.textContent=p.price.toLocaleString('ru-RU')+' ₽';
  const button=document.createElement('button');button.type='button';button.textContent='Выбрать';button.addEventListener('click',()=>choose(p));
  card.append(qty,price,button);$('plans').append(card);
 }
}).catch(()=>{$('message').textContent='Демонстрационный сервер недоступен.';});