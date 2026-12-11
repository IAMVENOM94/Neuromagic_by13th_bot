import {api} from 'sdk';
import {styles} from './styles.js';
import {publicPackage,packageLabel,publicRows} from './catalogModel.js';
const send=(id,text,rows)=>api.sendMessage({chat_id:id,text,...(rows?{reply_markup:{inline_keyboard:rows}}:{})});
export function publicMenu(id){return send(id,'✨ Нейромагия | by 13th\n\nАвторская AI-фотостудия. Создание персональных цифровых нейропортретов по фотографии.\n\nКаталог открыт для всех. Генерации пока доступны участникам закрытого тестирования. Оплата ещё не подключена. Можешь познакомиться с услугами и выбрать будущий пакет.',publicRows());}
export function publicStyles(id){return send(id,'🎨 Каталог стилей\n\n'+Object.values(styles).map(x=>x.name).join('\n')+'\n\nПерсональные уточнения образа, три степени интенсивности, вертикальный формат 9:16 и оригинал PNG. AI стремится сохранить внешность, но абсолютное совпадение не гарантируется.',[[{text:'💎 Тарифы и заказ',callback_data:'shop'}],[{text:'🏠 Меню',callback_data:'public_menu'}]]);}
export function publicAbout(id){return send(id,'ℹ️ Об услуге\n\nНейромагия | by 13th — художественная обработка фотографий с помощью AI. Результат — цифровой файл PNG, без физической доставки. Одна генерация — один портрет. После открытия продаж обычный пользователь сможет запускать до 5 генераций в сутки.\n\nЗагружай только фотографии, на обработку которых имеешь право. При генерации фото передаётся OpenAI. Сейчас витрина открыта, оплата отключена, заказ не создаёт обязательства оплаты.\n\nВопросы: /paysupport. Данные продавца и окончательные условия будут опубликованы до запуска продаж.',publicRows());}
export function showPackage(id,key){
 const p=publicPackage(key);
 if(!p)return send(id,'Пакет не найден.',publicRows());
 return send(id,'💎 '+packageLabel(p)+'\n\nПакет цифровых нейропортретов. До 5 генераций в сутки. После запуска оплаченные генерации не сгорают.\n\nПредварительная цена в рублях. Можно оставить предварительную заявку без оплаты и обязательств. Счёт не выставляется, деньги не принимаются, генерации не начисляются. Продажи будут открыты после завершения подключения и тестирования.',[[{text:'📝 Оставить заявку без оплаты',callback_data:'request:'+p.id}],[{text:'🛟 Вопрос по заказу',callback_data:'support'}],[{text:'⬅️ Все тарифы',callback_data:'shop'}],[{text:'🏠 Меню',callback_data:'public_menu'}]]);
}
