import {ARCHIVE_NOTICE} from './archiveModel.js';
import {markArchiveNotice} from './archive.js';
import {panel,askDetails,confirm} from './state.js';
import {photoScreen,PHOTO_MODES} from './photoFlow.js';
const PHOTO_RETOUCH_TITLE=PHOTO_MODES.retouch.title;
export async function showPhotoDraft(id,s,{forceNew=false,notice=false}={}){
 const suffix=notice?'\n\n'+ARCHIVE_NOTICE:'';
 const screen=photoScreen(s);
 if(s.step==='confirm'&&s.mode==='custom'&&s.personalStyleId)await confirm(id,s,'✦ '+s.personalStyleName,forceNew,suffix);
 else if(s.step==='confirm'&&s.mode==='retouch')await confirm(id,s,PHOTO_RETOUCH_TITLE,forceNew,suffix);
 else if(screen)await panel(id,s,screen.text+suffix,screen.keyboard,forceNew);
 else await askDetails(id,s,forceNew,suffix);
 if(notice)await markArchiveNotice(id);
}
