import {ARCHIVE_NOTICE} from './archiveModel.js';
import {markArchiveNotice} from './archive.js';
import {panel,askDetails} from './state.js';
import {photoScreen} from './photoFlow.js';
export async function showPhotoDraft(id,s,{forceNew=false,notice=false}={}){
 const suffix=notice?'\n\n'+ARCHIVE_NOTICE:'';
 const screen=photoScreen(s);
 if(screen)await panel(id,s,screen.text+suffix,screen.keyboard,forceNew);
 else await askDetails(id,s,forceNew,suffix);
 if(notice)await markArchiveNotice(id);
}
