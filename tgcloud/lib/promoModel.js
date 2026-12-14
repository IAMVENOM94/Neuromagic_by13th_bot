export const BOT_LINK='https://t.me/Neuromagic_by13th_bot';
export const PROMO_TEXT='✨ <b>НЕЙРОМАГИЯ | by 13th — теперь доступна каждому!</b>\n\nА что, если обычная фотография может стать началом совершенно другой истории?\n\nМистические тотемы, сказочные персонажи, кинематографические образы, тёмное фэнтези или что-то совершенно уникальное, созданное по твоей фантазии.\n\nТеперь для этого есть собственный AI-бот.\n\n🎁 5 бесплатных генераций каждому — попробуй без оплаты.\n🎨 Авторские коллекции образов.\n🪄 Обработка по твоему запросу.\n🖼 Портреты высокого качества.\n⭐ Удобная оплата Telegram Stars.\n🎁 Реферальные бонусы за покупки приглашённых друзей.\n\nНе нужно разбираться в нейросетях и писать сложные промпты. Просто отправь фотографию и выбери, кем хочешь стать сегодня.\n\n<b>Твоя фантазия. Твои правила. Твоя магия.</b>\n\n#Нейромагия #by13th #нейропортрет #нейросети #AIArt';
export const GROUP_TEXT='✨ Нейромагия | by 13th\n\nПреврати фотографию в уникальный AI-портрет: авторские стили или твой собственный запрос. 5 бесплатных генераций один раз на аккаунт!\n\nНажми кнопку ниже, чтобы открыть личный чат с ботом. Фото и оплата — только там.';
export const promoKeyboard=()=>({inline_keyboard:[[{text:'🪄 Открыть Нейромагию',url:BOT_LINK+'?start=promo'}]]});
export function groupPromoRequest(m){
 if(!['group','supergroup'].includes(m?.chat?.type)||!m.from||m.from.is_bot)return false;
 return /^\/(?:magic(?:@Neuromagic_by13th_bot)?|start@Neuromagic_by13th_bot\s+promo)$/i.test(String(m.text||'').trim());
}
export function channelTarget(text){
 const m=/^\/publish_bot\s+(@[A-Za-z][A-Za-z0-9_]{4,31}|-100[0-9]{6,14})$/.exec(String(text||'').trim());
 if(!m)return null;
 if(m[1].startsWith('@'))return m[1];
 const id=Number(m[1]);return Number.isSafeInteger(id)?id:null;
}
