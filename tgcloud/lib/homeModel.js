import {normalizeAccount} from './accountModel.js';
import {balanceSummary} from './balanceModel.js';
import {ARCHIVE_NOTICE} from './archiveModel.js';
import {ADMIN_WEB_URL} from './nativeAdminModel.js';

export const BRAND_BANNER_URL=ADMIN_WEB_URL+'neuromagic-welcome.jpg?v=1';
// Separate from the legacy disk banner so a cached old file_id cannot hide a new release.
export const BRAND_BANNER_KEY='studio:brand-banner:v1';

export function welcomeText({member=false,account=null,paid=null,admin=false}={}){
 const heading='✦ Нейромагия | by 13th\nТвоя AI-фотостудия';
 if(!member)return heading+'\n\nАвторские стили, ретушь, фоторедактор, стикеры и логотипы.\n\nОткрыта витрина. Генерации пока доступны участникам тестирования; оплата недоступна.';
 const a=normalizeAccount(account),b=balanceSummary(a,paid,admin);
 const status=admin?'👑 Администратор · генерации бесплатно':
  '💎 Баланс: '+(b.total===null?'не удалось загрузить':b.total+' кр.')+'\nБесплатные и подарочные: '+b.free+' · Кошелёк: '+(b.paid===null?'недоступен':b.paid);
 return heading+'\n\n'+status+'\nГотовых работ: '+a.completed+
  '\n\nСоздавай образы, редактируй фото, делай стикеры и логотипы — всё в студии.\n\n'+
  '🔒 '+ARCHIVE_NOTICE+'\n\n'+
  'Не открывается студия? /photo — фото · /shop — оплата\n/status — прогресс · /paysupport — помощь\n/commands — все команды.';
}
