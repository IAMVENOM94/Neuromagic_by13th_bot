const common=[
 ['start','Открыть главное меню'],['menu','Главное меню'],['guide','Гайд по работе со студией'],['styles','Коллекции образов'],
 ['shop','Тарифы и пополнение'],['purchases','История покупок'],['orders','Мои заявки'],
 ['about','О студии'],['terms','Условия покупки'],['paysupport','Помощь с оплатой'],['stars_recover','Проверить и восстановить оплату Stars'],['commands','Все быстрые команды'],['news_on','Подписаться на новости и акции'],['news_off','Отписаться от новостей']
];
const member=[
 ['promo','Активировать промокод'],['photo','Работа с фото'],['editor','Умный фоторедактор'],['batch','Пакетная обработка 2–5 фото'],['profile','Личный кабинет'],['history','Мои работы'],
 ['balance','Остаток генераций'],['wallet','Баланс генераций'],['status','Статус обработки'],
 ['cancel','Отменить текущий выбор'],['reset','Сброс генерации'],['archive','Облачный архив'],['bonus','Проверить 5 бесплатных генераций'],['referral','Пригласить друзей'],['id','Мой Telegram ID']
];
const admin=[
 ['publish_bot','Опубликовать пост в канале: @адрес'],['admin','Управление студией'],['admin_web','Веб-панель администратора'],['users','Пользователи и остатки генераций'],['economy','Экономика и лимиты'],['payments','Журнал платежей'],['stars_recover_all','Сверить все платежи Stars'],
 ['admin_orders','Заявки пользователей'],['referral_admin','Реферальная статистика'],['diagnose','Диагностика генерации'],['gift','Подарить генерации: ID и количество'],['launch_stars','Открыть продажи Stars'],['pause_stars','Приостановить продажи Stars'],['economy_starstest','Тест Stars: on или off'],['rub_payments','Журнал ЮKassa'],['launch_rub','Включить ЮKassa'],['pause_rub','Приостановить ЮKassa'],['stars_tester','Добавить тестовый аккаунт']
];
const toCommands=rows=>rows.map(([command,description])=>({command,description}));
export function commandsFor(role){
 return toCommands([...common,...(role==='member'||role==='admin'?member:[]),...(role==='admin'?admin:[])]);
}
export function commandText(role){
 const list=rows=>rows.map(([name,desc])=>'/'+name+' — '+desc).join('\n');
 return '✦ БЫСТРЫЕ КОМАНДЫ\n━━━━━━━━━━━━━━━━\n\nОсновные\n'+list(common)
 +(role==='member'||role==='admin'?'\n\nМастерская и кабинет\n'+list(member):'')
 +(role==='admin'?'\n\n👑 Управление студией\n'+list(admin)+'\n\nПример: /gift 123456789 3':'');
}
// Only exact navigation/control commands; never remove messages with payment
// evidence, source photos, free-form prompts, support tickets or admin arguments.
const removable=new Set(['start','menu','help','guide','commands','styles','shop','purchases','orders','about','photo','editor','batch','profile','history','balance','limit','wallet','id','admin','users','admin_orders','payments','status','diagnose','cancel','referral','referral_admin']);
export function disposableCommand(message){
 if(!message||message.chat?.type!=='private'||message.photo||message.document||message.successful_payment||!Number.isSafeInteger(message.message_id))return false;
 const match=/^\/([a-z_]+)(?:@Neuromagic_by13th_bot)?$/i.exec(String(message.text||''));
 return !!match&&removable.has(match[1].toLowerCase());
}

