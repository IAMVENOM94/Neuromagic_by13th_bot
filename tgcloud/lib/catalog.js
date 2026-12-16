import {visibleStyle} from './styles.js';
import {styles} from './styles.js';
import {balanceLines} from './balanceModel.js';
import {paidBalance} from './wallet.js';
import {ARCHIVE_NOTICE} from './archiveModel.js';
import {markArchiveNotice} from './archive.js';
import {publicRows} from './catalogModel.js';
import {packageDefinition,starsLabel} from './paymentModel.js';
import {economyPolicy,studioSettings,publishedStyles} from './economy.js';
import {effectivePackages} from './economyModel.js';
import {packageRows} from './shopModel.js';
import {allowed} from './state.js';
import {account,isAdmin,balanceText,tryWelcome} from './accounts.js';
import {screen,homeScreen} from './ui.js';
import {STYLE_INFO,styleInfo,memberRows,photoMenuRows,uiButton as btn,homeRow,section} from './uiModel.js';
export async function publicMenu(id,mid){
 const member=await allowed(id);
 if(!member)return homeScreen(id,section('✦  Н Е Й Р О М А Г И Я','by 13th · творческая AI-студия\n\nПреврати фотографию в историю, которой ещё не было.\n\nКоллекции образов · индивидуальные детали · PNG 9:16\n\nВитрина открыта. Оплата пока недоступна, генерации — только для участников тестирования.'),publicRows(),mid);
 await tryWelcome(id);
 const [a,admin,paid]=await Promise.all([account(id),isAdmin(id),paidBalance(id).catch(()=>null)]);
 const sent=await homeScreen(id,section('✦  Н Е Й Р О М А Г И Я','by 13th · творческая AI-студия\n\nТвоя фантазия. Твои правила. Твоя магия.\n\n'+(admin?'👑 Администратор · бесплатная генерация':balanceLines(a,paid,false))+'\nГотовых портретов: '+a.completed+'\n\n✧ Открой студию: стили, обработка, галерея, баланс и настройки — в одном приложении.\n\n'+ARCHIVE_NOTICE+'\n\nЕсли приложение не открывается: /photo — обработка в чате, /shop — оплата, /status — прогресс, /paysupport — помощь. Все команды: /commands.'),memberRows(admin),mid);
 await markArchiveNotice(id);return sent;
}
export async function publicStyles(id,mid){
 const definitions=await publishedStyles();
 const rows=Object.keys(definitions).filter(key=>key!=='custom'&&visibleStyle(key,definitions)&&styleInfo(key,definitions)).map(key=>[btn(definitions[key].name+' · '+(definitions[key].price??1)+' кр.','style_info:'+key)]);
 rows.push(homeRow());
 return screen(id,section('✧  КОЛЛЕКЦИИ','Авторские направления обработки.\n\nВыбери образ, чтобы узнать его особенности. Свой запрос доступен отдельно в разделе «Работа с фото».\n\nКаждый портрет: индивидуальные уточнения, три степени интенсивности, формат 9:16 и оригинал PNG.'),rows,mid);
}
export async function publicStyleInfo(id,key,mid){
 const definitions=await publishedStyles(),info=styleInfo(key,definitions);
 if(!info||!visibleStyle(key,definitions))return publicStyles(id,mid);
 const rows=[];
 if(await allowed(id))rows.push([btn('🖼 Работа с фото','create')]);
 rows.push([btn('💎 Тарифы','shop')],[btn('‹ Все коллекции','styles')],homeRow());
 return screen(id,section('✧  '+info.title,definitions[key].name+'\n\n'+info.description+'\n\nСтоимость: '+(definitions[key].price??1)+' кр. за фото'+(definitions[key].exclusive?' · только общий кошелёк':'')+'\n\nЛицо и пропорции стараемся сохранить максимально близко к исходнику. AI не гарантирует абсолютного совпадения.\n\n9:16 · PNG · индивидуальные пожелания'),rows,mid);
}
export function publicAbout(id,mid){
 return screen(id,section('✦  О СТУДИИ','Нейромагия | by 13th — авторская художественная обработка фото с помощью AI.\n\nКак это работает\n1. Отправляешь фото.\n2. Выбираешь готовый стиль или описываешь собственный запрос.\n3. Получаешь цифровой портрет PNG.\n\nПервые 5 генераций — в подарок один раз на аккаунт. Обычно один портрет стоит один кредит; стоимость отдельных коллекций указана перед подтверждением. Физической доставки нет. Можно использовать все доступные генерации без суточного лимита.\n\nОтправляй только фото, которые имеешь право обрабатывать. При генерации фото передаётся OpenAI. Исходники и готовые PNG автоматически сохраняются в закрытом облачном хранилище студии (Яндекс Диск) после уведомления пользователя. Сохранение можно отключить без отказа от генерации. Запрос удаления: /archive или /payhelp Удалить архив.\n\nУсловия покупки: /terms. Поддержка платежей: /paysupport.'),[[btn('🎨 Коллекции','styles'),btn('🛟 Помощь','support')],homeRow()],mid);
}
export async function showPackage(id,key,mid){
 const s=await studioSettings(),p=effectivePackages(s,'stars').find(p=>p.id===key);
 if(!p)return screen(id,'Этот пакет пока не доступен за Stars.',publicRows(),mid);
 const [policy,access,admin]=await Promise.all([economyPolicy(),allowed(id),isAdmin(id)]);
 const enabled=policy.starsEnabled&&policy.creditMode&&!policy.paused&&access;
 const text=section('✦  '+p.id.toUpperCase(),starsLabel(p)+'\n\n• Все доступные стили\n• Индивидуальные детали\n• Оригинал PNG · 9:16\n• Без суточного лимита\n\nКупленные генерации не сгорают.\n\n'+(enabled?'Оплата Telegram Stars. Если не хватает звёзд, нажми «Купить звёзды в Telegram». Затем вернись сюда и оплати пакет. Также можно пополнить баланс через Настройки → Мои звёзды или @PremiumBot. После оплаты генерации автоматически поступят на баланс. Условия: /terms.'+(admin?'\n\n👑 Для администратора обработка бесплатна. Это настоящая покупка; начисленные кредиты сохранятся, но при админской генерации не расходуются.':''):'Покупка сейчас недоступна.'));
 try{return await screen(id,text,packageRows(p,enabled,false,s.tariffVersion),mid);}
 catch(e){
  // Keep the existing payment callback usable if a transport rejects tg: URLs.
  if(!enabled||!/BUTTON_URL_INVALID|wrong http url|invalid.*url|unsupported.*url/i.test(String(e?.message||e)))throw e;
  return screen(id,text,packageRows(p,enabled,true,s.tariffVersion),mid);
 }
}

export function photoMenu(id,mid){
 return screen(id,section('✦  МАСТЕРСКАЯ ОБРАЗОВ','Каким будет твоё преображение?\n\n🎨 Готовые стили\nАвторские коллекции by 13th — от мистики до кинематографа.\n\n✍️ Ваш запрос\nТвоя идея, твой стиль: от деликатной ретуши до нового образа.\n\n🛠 Умный фоторедактор\nФон, одежда, причёска, макияж, объекты, свет и цвет.\n\n📚 Пакетная обработка\n2–5 снимков, общий стиль и отдельные результаты.\n\n📷 Можно также сразу отправить фотографию.'),photoMenuRows(),mid);
}
