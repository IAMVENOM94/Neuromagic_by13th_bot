import {publishedStyles} from './economy.js';
import {db} from 'sdk';
import {ARCHIVE_NOTICE} from './archiveModel.js';
import {markArchiveNotice} from './archive.js';
import {panel,askDetails,confirm,busy,state,say} from './state.js';
import {photoScreen,PHOTO_MODES,BATCH_INPUT_PRUNE} from './photoFlow.js';
const PHOTO_RETOUCH_TITLE=PHOTO_MODES.retouch.title;
export async function showPhotoDraft(id,s,{forceNew=false,notice=false}={}){
 const suffix=notice?'\n\n'+ARCHIVE_NOTICE:'';
 const screen=photoScreen(s,await publishedStyles());
 if(s.step==='confirm'&&s.mode==='editor')await confirm(id,s,'Умный фоторедактор',forceNew,suffix);
 else if(s.step==='confirm'&&s.mode==='custom'&&s.personalStyleId)await confirm(id,s,'✦ '+s.personalStyleName,forceNew,suffix);
 else if(s.step==='confirm'&&s.mode==='retouch')await confirm(id,s,PHOTO_RETOUCH_TITLE,forceNew,suffix);
 else if(screen)await panel(id,s,screen.text+suffix,screen.keyboard,forceNew);
 else await askDetails(id,s,forceNew,suffix);
 if(notice)await markArchiveNotice(id);
}

export async function beginBatchIntake(id){
 if(await busy(id)||await state(id))return say(id,'Сначала заверши или отмени текущий выбор (/cancel).');
 const mid='batch_'+Date.now().toString(36)+Math.floor(Math.random()*1e10).toString(36);
 await db.run(BATCH_INPUT_PRUNE,{':before':Date.now()-7200000});
 const result=await panel(id,{messageId:mid,step:'batch_collect',details:[],intensity:'medium'},'📚 ПАКЕТНАЯ ОБРАБОТКА\n\nОтправь от 2 до 5 фотографий по одной или альбомом. Каждая до 10 МБ. Затем нажми «Далее».\nОдин стиль и уточнения для всех. Каждое фото — отдельная генерация.\n\nДо подтверждения списаний нет. Для обработки фото будут переданы OpenAI.\n\n'+ARCHIVE_NOTICE,{inline_keyboard:[[{text:'Далее · выбрать стиль',callback_data:'bn:'+mid}],[{text:'❌ Отмена',callback_data:'x:'+mid}]]},true);
 await markArchiveNotice(id);return result;
}
