export const styles = {
 magic: { name: '🐺 by_13th_magic', prompt: 'Cinematic photorealistic fantasy portrait in an enchanted night forest, full moon, mist, luminous magical currents and sparks, translucent spirit animal beside or behind the subject. Elegant embroidered magical clothing only if requested. Palette follows the chosen animal.' },
 art1: { name: '🐉 by_13th_magic_art1', prompt: 'Detailed painterly fantasy digital art, subtle brush textures, fine expressive contours, dimensional chiaroscuro, restrained grain, realistic facial proportions, no cartoon or oversized anime eyes. Mystical spirit animal, energy streams, moon, forest and mist. Optional delicate gold ornament.' },
 winter: { name: '❄️ Зимняя нежность', prompt: 'Tender winter portrait, gentle snowfall, luminous soft cold daylight, pastel silver and blue, natural skin tones, warm subtle emotion, elegant winter fairy-tale atmosphere.' },
 fairy: { name: '👑 Сказочные персонажи', prompt: 'Cinematic fairy tale character portrait. Apply the requested character styling while retaining the actual person’s identity, realistic proportions and expression.' },
 cinema: { name: '🎬 Кинематограф', prompt: 'Cinematic realistic editorial portrait with motivated lighting, natural skin texture, depth and restrained color grading.' },
 dark: { name: '🌑 Тёмное фэнтези', prompt: 'Dark fantasy cinematic portrait, mystical atmosphere, dramatic lighting, ethereal shadows and subtle supernatural details.' },
 mafia: { name: '🎭 Мафия', prompt: 'Classic cinematic gangster-inspired editorial aesthetic, vintage atmosphere, moody light, elegant styling, no violence.' },
 custom: { name: '✨ Свой стиль', prompt: 'Apply the user’s requested artistic treatment to the supplied photograph.' }
};
export const size = '1008x1792';
export function buildPrompt(style, details = '') {
 if (!Object.hasOwn(styles, style)) throw new Error('Unknown style');
 return styles[style].prompt + '\nAdditional creative direction: ' + String(details).slice(0,1000) + '\nMandatory: preserve the original person’s identity, facial geometry, eyes, nose, lips, eyebrows, jawline, expression and realistic anatomy. Do not beautify, reshape or replace the face. Preserve pose, body proportions and clothing unless specifically requested. Match light naturally, no unsolicited text or watermark. Vertical 9:16. These preservation constraints take precedence over artistic direction.';
}
export function styleKeyboard(messageId) {
 return {inline_keyboard: Object.entries(styles).map(([id,s]) => [{text:s.name,callback_data:'s:'+messageId+':'+id}])};
}
