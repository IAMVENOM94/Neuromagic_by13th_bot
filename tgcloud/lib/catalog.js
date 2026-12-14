import {styles} from './styles.js';
import {ARCHIVE_NOTICE} from './archiveModel.js';
import {markArchiveNotice} from './archive.js';
import {publicRows} from './catalogModel.js';
import {packageDefinition,starsLabel,LIVE_SALES} from './paymentModel.js';
import {allowed} from './state.js';
import {account,isAdmin,balanceText} from './accounts.js';
import {screen} from './ui.js';
import {STYLE_INFO,styleInfo,memberRows,uiButton as btn,homeRow,section} from './uiModel.js';
export async function publicMenu(id,mid){
 const member=await allowed(id);
 if(!member)return screen(id,section('✦  Н Е Й Р О М А Г И Я','by 13th · авторская AI-фотостудия\n\nПреврати фотографию в историю, которой ещё не было.\n\nКоллекции образов · индивидуальные детали · PNG 9:16\n\nВитрина открыта. Оплата пока недоступна, генерации — только для участников тестирования.'),publicRows(),mid);
 const [a,admin]=await Promise.all([account(id),isAdmin(id)]);
 const sent=await screen(id,section('✦  Н Е Й Р О М А Г И Я','by 13th · авторская AI-фотостудия\n\nТвой образ. Твоя история. Твоя магия.\n\n'+(admin?'👑 Администратор · бесплатная генерация':'Доступно сегодня: '+balanceText(a,false))+'\nГотовых портретов: '+a.completed+'\n\nВыбери раздел или отправь фотографию.\n\n'+ARCHIVE_NOTICE+'\n\nОплата Stars пока отключена.'),memberRows(admin),mid);
 await markArchiveNotice(id);return sent;
}
export function publicStyles(id,mid){
 const rows=Object.keys(styles).filter(key=>styleInfo(key)).map(key=>[btn(styles[key].name,'style_info:'+key)]);
 rows.push(homeRow());
 return screen(id,section('✧  КОЛЛЕКЦИИ','Восемь направлений авторской обработки.\n\nВыбери образ, чтобы узнать его особенности.\n\nКаждый портрет: индивидуальные уточнения, три степени интенсивности, формат 9:16 и оригинал PNG.'),rows,mid);
}
export async function publicStyleInfo(id,key,mid){
 const info=styleInfo(key);
 if(!info||!Object.hasOwn(styles,key))return publicStyles(id,mid);
 const rows=[];
 if(await allowed(id))rows.push([btn('✨ Создать портрет','create')]);
 rows.push([btn('💎 Тарифы','shop')],[btn('‹ Все коллекции','styles')],homeRow());
 return screen(id,section('✧  '+info.title,styles[key].name+'\n\n'+info.description+'\n\nЛицо и пропорции стараемся сохранить максимально близко к исходнику. AI не гарантирует абсолютного совпадения.\n\n9:16 · PNG · индивидуальные пожелания'),rows,mid);
}
export function publicAbout(id,mid){
 return screen(id,section('✦  О СТУДИИ','Нейромагия | by 13th — авторская художественная обработка фото с помощью AI.\n\nКак это работает\n1. Отправляешь фото.\n2. Выбираешь стиль и детали.\n3. Получаешь цифровой портрет PNG.\n\nОдна генерация — один портрет. Физической доставки нет. Обычный лимит — 5 в сутки.\n\nОтправляй только фото, которые имеешь право обрабатывать. При генерации фото передаётся OpenAI. Исходники и готовые PNG автоматически сохраняются в закрытом облачном хранилище студии (Яндекс Диск) после уведомления участника тестирования. Сохранение можно отключить без отказа от генерации. Запрос удаления: /archive или /payhelp Удалить архив.\n\nПродажи ещё не открыты; тарифы Stars предварительные. Данные продавца и окончательные условия будут опубликованы до запуска.'),[[btn('🎨 Коллекции','styles'),btn('🛟 Помощь','support')],homeRow()],mid);
}
export function showPackage(id,key,mid){
 const p=packageDefinition(key);
 if(!p)return screen(id,'Этот пакет пока не доступен за Stars.',publicRows(),mid);
 return screen(id,section('✦  '+p.id.toUpperCase(),starsLabel(p)+'\n\n• Все доступные стили\n• Индивидуальные детали\n• Оригинал PNG · 9:16\n• До 5 генераций в сутки\n\nКупленные генерации не сгорают.\n\n'+(LIVE_SALES?'Оплата Telegram Stars.':'Цена предварительная. Списание Stars отключено.')),[[btn(LIVE_SALES?'⭐ Оплатить Stars':'⭐ Stars · оплата закрыта','stars_buy:'+p.id)],[btn('‹ Все тарифы','shop_stars'),btn('🛟 Помощь','support')],homeRow()],mid);
}
