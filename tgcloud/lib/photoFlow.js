import {normalizeDraft,styleKeyboard,styles,getPreset,intensityKeyboard,visibleStyle,selectablePreset} from './styles.js';
export const PHOTO_MODES=Object.freeze({
 ready:{title:'🎨 Готовые стили',prompt:'Выбери авторский стиль обработки.'},
 custom:{title:'✍️ Ваш запрос',prompt:'Опиши своими словами, что нужно изменить.'},
 retouch:{title:'✨ Профессиональная ретушь',prompt:'Заметная журнальная ретушь с сохранением черт лица.'},
 editor:{title:'🛠 Умный фоторедактор',prompt:'Измени только выбранные детали снимка.'}
});
export function validPhotoMode(mode){return Object.hasOwn(PHOTO_MODES,mode);}
export function photoModeKeyboard(mid){
 return {inline_keyboard:[...Object.entries(PHOTO_MODES).map(([m,p])=>[{text:p.title,callback_data:'m:'+mid+':'+m}]),[{text:'❌ Отмена',callback_data:'x:'+mid}]]};
}
export function waitingDraft(mode,callbackId){
 if(!validPhotoMode(mode))throw Error('INVALID_PHOTO_MODE');
 return {messageId:'w'+callbackId,mode,step:'await_photo',details:[],intensity:'medium'};
}
export const RETOUCH_BRIEF='Журнальная ретушь лиц: заметно и естественно выровняй тон кожи каждого лица, деликатно уменьши временные покраснения, следы усталости, мелкие дефекты и резкие светотеневые переходы. Сохрани поры, индивидуальные отметины, возраст, геометрию лица, мимику, макияж, волосы, фигуру, одежду, фон и композицию. Без пластиковой кожи и навязанного макияжа. Для детей только минимальная возрастная коррекция.';
export function refinementDraft(work,callbackId){
 if(!work?.fileId||typeof callbackId!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(callbackId))throw Error('INVALID_REFINEMENT');
 const source={messageId:'edit'+callbackId,fileId:work.fileId,mime:'image/png',refinement:true,...(work.mid?{sourceMid:work.mid}:{})};
 if(work.kind==='sticker')return {...source,mode:'sticker',style:'custom',step:'details',details:[],intensity:'medium',sticker:stickerSettings({look:'comic',outline:'white',composition:'illustration',phrase:typeof work.phrase==='string'?work.phrase:''})};
 return selectPhotoMode(source,'custom');
}
export function selectPhotoMode(source,mode){
 if(!validPhotoMode(mode)||!source?.fileId)throw Error('INVALID_PHOTO_MODE');
 const s=normalizeDraft({...source,mode,details:[],intensity:'medium'});
 delete s.editorTool;delete s.priceQuote;delete s.styleSpec;
 delete s.style;delete s.preset;delete s.customConcept;delete s.personalStyleId;delete s.personalStyleName;delete s.personalPrompt;
 if(mode==='editor'){s.step='editor_tool';s.refinement=false;}else if(mode==='custom'){s.style='custom';s.step='details';}else if(mode==='retouch'){s.style='custom';s.details=[RETOUCH_BRIEF];s.step='confirm';}else s.step='style';
 return s;
}
export const CATALOG_STYLES=Object.freeze(Object.keys(styles).filter(k=>k!=='custom'));
export function catalogChoice(style,preset,definitions=styles){
 if(style==='custom'||!visibleStyle(style,definitions)||typeof preset!=='string'||!selectablePreset(style,preset,definitions))return null;
 return {style,preset};
}
export function catalogWaitingDraft(style,preset,callbackId,definitions=styles){
 const choice=catalogChoice(style,preset,definitions);
 if(!choice||typeof callbackId!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(callbackId))throw Error('CATALOG_CHOICE_INVALID');
 return {...waitingDraft('ready',callbackId),catalogStyle:choice.style,catalogPreset:choice.preset};
}
export function newPhotoDraft({messageId,fileId,mime},previous,definitions=styles){
 const base={messageId,fileId,mime,step:'mode',details:[],intensity:'medium'};
 if(previous?.step==='await_photo'&&previous.mode==='custom'&&validPersonalStyleId(previous.personalStyleId)){
  const fields=personalStyleFields({name:previous.personalStyleName,prompt:previous.personalPrompt});
  return {...selectPhotoMode(base,'custom'),personalStyleId:previous.personalStyleId,personalStyleName:fields.name,details:[fields.prompt],step:'confirm'};
 }
 if(previous?.step==='await_photo'&&previous.mode==='ready'){
  const choice=catalogChoice(previous.catalogStyle,previous.catalogPreset,definitions);
  if(choice)return {...selectPhotoMode(base,'ready'),...choice,step:'intensity'};
 }
 if(previous?.step==='await_photo'&&validPhotoMode(previous.mode))return selectPhotoMode(base,previous.mode);
 return base;
}
export function clearPhotoMode(source){
 const s={...source,step:'mode',details:[],intensity:'medium'};
 delete s.editorTool;delete s.priceQuote;delete s.styleSpec;delete s.mode;delete s.style;delete s.preset;delete s.customConcept;delete s.personalStyleId;delete s.personalStyleName;delete s.personalPrompt;delete s.directEdit;s.refinement=false;return s;
}
export function photoScreen(s,definitions=styles){
 if(s.step==='editor_tool')return {text:'✦ УМНЫЙ ФОТОРЕДАКТОР\n━━━━━━━━━━━━━━━━\n\n'+(batchItems(s.batchItems)?'Пакет: '+s.batchItems.length+' фото. Общая задача для всех.\n\n':'')+'Что нужно изменить? Выбери инструмент. Затем опиши желаемый результат. Остальные детали стараемся сохранить.\n\nДо подтверждения списаний нет.',keyboard:editorKeyboard(s.messageId)};
 if(s.step==='intensity'&&catalogChoice(s.style,s.preset,definitions))return {text:'✦ '+definitions[s.style].name+' · '+getPreset(s.style,s.preset,definitions)[1]+'\n\n🔥 Выбери интенсивность обработки:',keyboard:intensityKeyboard(s.messageId)};
 if(s.step==='style')return {text:'✦  КОЛЛЕКЦИЯ BY 13TH\n━━━━━━━━━━━━━━━━\n\n'+PHOTO_MODES.ready.prompt,keyboard:styleKeyboard(s.messageId,definitions)};
 if(['details','confirm'].includes(s.step)&&s.style==='custom')return null;
 return {text:(batchItems(s.batchItems)?'📚 Пакет: '+s.batchItems.length+' фото · общий стиль\n\n':'')+'✦  ФОТОГРАФИЯ ПОЛУЧЕНА\n━━━━━━━━━━━━━━━━\n\nКаким будет твой новый образ?\n\n🎨 Готовые стили\nАвторская коллекция by 13th.\n\n✍️ Ваш запрос\nОбработка по твоему описанию.\n\n✨ Профессиональная ретушь\nЖурнальное качество, естественная кожа и узнаваемые лица.\n\n🛠 Умный фоторедактор\nЗамена отдельных деталей, фон, одежда и другие инструменты.\n\nДля обработки изображение будет передано OpenAI.',keyboard:photoModeKeyboard(s.messageId)};
}

export const PERSONAL_STYLE_LIMIT=20;
export const PERSONAL_PROMPT_LIMIT=500;
export function validPersonalStyleId(id){return typeof id==='string'&&/^[a-f0-9]{32}$/.test(id);}
export function personalStyleFields(input){
 const name=typeof input?.name==='string'?input.name.trim():'',prompt=typeof input?.prompt==='string'?input.prompt.trim():'';
 if(!name||name.length>60||/[\r\n\x00-\x1f]/.test(name)||!prompt||prompt.length>PERSONAL_PROMPT_LIMIT||normalizeDraft({details:[prompt]}).details[0]!==prompt)throw Error('PERSONAL_STYLE_INVALID');
 return {name,prompt};
}
export function personalWaitingDraft(row,callbackId){
 const fields=personalStyleFields(row);
 if(!validPersonalStyleId(row.id)||typeof callbackId!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(callbackId))throw Error('PERSONAL_STYLE_INVALID');
 return {...waitingDraft('custom',callbackId),personalStyleId:row.id,personalStyleName:fields.name,personalPrompt:fields.prompt};
}

export const BATCH_MAX=5;
export function photoShoot(brief,shots){
 if(typeof brief!=='string'||!brief.trim()||brief.length>480||!Array.isArray(shots)||shots.length<2||shots.length>5||
    shots.some(s=>typeof s!=='string'||!s.trim()||s.length>240))throw Error('SHOOT_PLAN');
 const plan=shots.map(s=>s.trim());
 if(new Set(plan.map(s=>s.toLocaleLowerCase('ru-RU'))).size!==plan.length)throw Error('SHOOT_PLAN');
 return {brief:brief.trim(),plan};
}
export function validBatchId(id){return typeof id==='string'&&/^batch_[A-Za-z0-9]{1,32}$/.test(id);}
export function batchPhoto(row){
 if(!row||!/^\d{1,16}$/.test(String(row.mid))||typeof row.fileId!=='string'||!row.fileId||row.fileId.length>1024||!['image/jpeg','image/png','image/webp'].includes(row.mime))return null;
 return {mid:String(row.mid),fileId:row.fileId,mime:row.mime};
}
export function batchItems(rows){
 if(!Array.isArray(rows)||rows.length<2||rows.length>BATCH_MAX)return null;
 const items=rows.map(batchPhoto);
 if(items.some(x=>!x)||new Set(items.map(x=>x.mid)).size!==items.length)return null;
 return items;
}
export function batchDraft(parent,rows){
 const items=batchItems(rows);
 if(!validBatchId(parent)||!items)throw Error('BATCH_INVALID');
 return {...newPhotoDraft({messageId:parent,fileId:items[0].fileId,mime:items[0].mime}),batchItems:items};
}
export const BATCH_INPUT_LIST="SELECT mid,file_id AS fileId,mime FROM batch_inputs WHERE user_id=:uid AND batch_id=:batch ORDER BY CAST(mid AS INTEGER) LIMIT 5";
export const BATCH_INPUT_ADD=`INSERT INTO batch_inputs(id,user_id,batch_id,mid,file_id,mime,created_at)
SELECT :uid||':'||:batch||':'||:mid,:uid,:batch,:mid,:file,:mime,:now
WHERE (SELECT count(*) FROM batch_inputs WHERE user_id=:uid AND batch_id=:batch)<5
ON CONFLICT(id) DO NOTHING`;
export const BATCH_INPUT_CLEAR="DELETE FROM batch_inputs WHERE user_id=:uid AND batch_id=:batch";
export const BATCH_INPUT_PRUNE="DELETE FROM batch_inputs WHERE created_at<:before";

// Explicit tool selection only. Ordinary free-form requests remain untouched.
export const EDITOR_TOOLS=Object.freeze({
 free:{title:'Свой вариант правки',ask:'Опиши конкретную правку и детали, которые нужно сохранить.',brief:'Apply only the changes explicitly requested. Preserve all unaffected photographic details and the subject’s identity.'},
 bg:{title:'🏞 Замена фона',ask:'Опиши новый фон, окружение и настроение. Например: уютная кофейня, вечерний свет.',brief:'Replace the specified background only. Keep the subjects, face, body, outfit and pose unchanged; integrate natural lighting, contact shadows and edges.'},
 cutout:{title:'Удаление фона',ask:'Какие объекты оставить на прозрачном фоне?',brief:'Remove the background and make the surrounding area transparent. Preserve the subject and natural edges, including hair. Keep all explicitly requested objects.'},
 restore:{title:'Реставрация фото',ask:'Какие повреждения убрать? Укажи, нужна ли раскраска.',brief:'Restore only specified physical damage, fading and noise. Preserve identity, age, body geometry and authentic period details. Keep original color treatment unless the user requests colorization.'},
 clothes:{title:'👗 Замена одежды',ask:'Какую одежду, цвет и фасон нужно добавить? Например: тёмно-синий деловой костюм.',brief:'Change only the requested clothing and its specified accessories. Respect the original body proportions, pose and age; fit the garment naturally, without reshaping the body. Preserve face, hair and background.'},
 hair:{title:'💇 Причёска и волосы',ask:'Опиши причёску, длину, цвет или укладку. Например: мягкие локоны, сохранить исходный цвет.',brief:'Modify only the explicitly requested hair attributes. Keep facial geometry, expression, age, body, clothing and background. Respect the natural hairline unless the user specifically requests a hairline change.'},
 makeup:{title:'💄 Макияж',ask:'Опиши желаемый макияж. Например: лёгкий дневной макияж, натуральные губы.',brief:'Change only requested cosmetic appearance. Preserve recognizable facial geometry, expression, individual features and realistic skin texture. Use age-appropriate treatment; no facial reshaping or unsolicited beautification.'},
 remove:{title:'🧹 Удаление объектов',ask:'Что удалить и где это находится? Например: стакан на столе справа.',brief:'Remove only the objects or visual distractions explicitly identified by the user. Reconstruct the affected background naturally, preserve nearby people, anatomy and all unaffected details.'},
 add:{title:'✨ Добавление объектов',ask:'Что добавить и в какой части кадра? Например: букет белых роз на столе слева.',brief:'Add only the requested objects in the described location. Match perspective, scale, light, occlusion and contact shadows. Preserve unaffected people and composition.'},
 light:{title:'☀️ Свет и цвет',ask:'Как скорректировать свет и цвет? Например: убрать жёлтый оттенок, сделать мягкий дневной свет.',brief:'Perform only the requested photographic lighting and color corrections. Preserve identity, geometry, objects, outfit and background; avoid unrelated retouch or stylistic transformations.'}
});
export const PHOTO_SIZES=Object.freeze({'9:16':'1008x1792','1:1':'1024x1024','4:5':'1024x1280','16:9':'1792x1008'});
export const REFERENCE_ROLES=Object.freeze({face:'reference for facial appearance',pose:'reference for pose and framing',
 clothing:'reference for clothing only',background:'reference for setting and background only'});
export function photoFormats(model){
 return /^gpt-image-2\.[56]-(?:sunburst|flare)(?:-|$)/.test(model)?Object.keys(PHOTO_SIZES):['9:16','1:1'];
}
export function editorReferences(raw){
 if(!Array.isArray(raw)||raw.length>4)throw Error('EDITOR_REFERENCES');
 const seen=new Set(),roles=new Set();
 return raw.map(r=>{
  if(typeof r?.mid!=='string'||!/^[A-Za-z0-9_-]{1,48}$/.test(r.mid)||!Object.hasOwn(REFERENCE_ROLES,r.role)||
     seen.has(r.mid)||roles.has(r.role))throw Error('EDITOR_REFERENCES');
  seen.add(r.mid);roles.add(r.role);return {mid:r.mid,role:r.role};
 });
}
export function imageDimensions(bytes,mime){
 if(!(bytes instanceof Uint8Array)||bytes.length<12)return null;
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const tag=(i,s)=>i+s.length<=bytes.length&&[...s].every((c,j)=>c.charCodeAt(0)===bytes[i+j]);
 let width,height;
 if(mime==='image/png'&&bytes.length>=33&&tag(12,'IHDR')&&view.getUint32(8)===13){
  width=view.getUint32(16);height=view.getUint32(20);
 }else if(mime==='image/webp'&&bytes.length>=30&&tag(0,'RIFF')&&tag(8,'WEBP')){
  if(tag(12,'VP8X')){
   width=1+bytes[24]+(bytes[25]<<8)+(bytes[26]<<16);height=1+bytes[27]+(bytes[28]<<8)+(bytes[29]<<16);
  }else if(tag(12,'VP8L')&&bytes[20]===47){
   const bits=view.getUint32(21,true);width=1+(bits&16383);height=1+((bits>>>14)&16383);
  }else if(tag(12,'VP8 ')&&bytes[23]===157&&bytes[24]===1&&bytes[25]===42){
   width=view.getUint16(26,true)&16383;height=view.getUint16(28,true)&16383;
  }
 }else if(mime==='image/jpeg'&&bytes[0]===255&&bytes[1]===216){
  let i=2;
  while(i+9<=bytes.length&&bytes[i++]===255){
   while(bytes[i]===255)i++;
   const marker=bytes[i++];
   if(marker===218||marker===217||i+1>=bytes.length)break;
   const length=view.getUint16(i);
   if(length<2||i+length>bytes.length)break;
   if((marker>=192&&marker<=195||marker>=197&&marker<=199||marker>=201&&marker<=203||marker>=205&&marker<=207)&&length>=8){
    height=view.getUint16(i+3);width=view.getUint16(i+5);break;
   }
   i+=length;
  }
 }
 return width>0&&height>0&&width<=12000&&height<=12000&&width*height<=40000000?{width,height}:null;
}
export function editorTool(id){return typeof id==='string'&&Object.hasOwn(EDITOR_TOOLS,id)?EDITOR_TOOLS[id]:null;}
export function editorKeyboard(mid){
 const rows=Object.entries(EDITOR_TOOLS).map(([id,t])=>[{text:t.title,callback_data:'et:'+mid+':'+id}]);
 return {inline_keyboard:[...rows,[{text:'⬅️ Способ обработки',callback_data:'m:'+mid+':back'}],[{text:'❌ Отмена',callback_data:'x:'+mid}]]};
}
export function selectEditorTool(source,id){
 if(!editorTool(id)||!source?.fileId||source.mode!=='editor'||source.step!=='editor_tool')throw Error('EDITOR_INVALID');
 const s=normalizeDraft({...source,style:'custom',step:'details',editorTool:id,details:[],refinement:false});
 delete s.preset;delete s.customConcept;delete s.priceQuote;delete s.styleSpec;return s;
}
export function editorScope(s){
 if(s?.mode!=='editor'||s.style!=='custom'||!editorTool(s.editorTool)||s.refinement===true)throw Error('EDITOR_INVALID');
 return editorTool(s.editorTool).brief;
}
export function scopedEditorPrompt(s,basePrompt){
 const scope=editorScope(s);
 if(!normalizeDraft(s).details.length||typeof basePrompt!=='string'||!basePrompt)throw Error('EDITOR_EMPTY');
 return 'EXPLICITLY SELECTED PHOTO EDITING TOOL: '+scope+'\n\n'+basePrompt;
}

// Sticker creation is deliberately separate from the photographic prompt builder.
export const STICKER_STYLES=Object.freeze({comic:'Bold comic-book illustration, dynamic clean ink contours, expressive cel shading.',cartoon:'Expressive polished cartoon illustration, clean graphic shapes.',cute:'Friendly charming illustration, soft shapes and bright colors.',bold:'Edgy confident comic illustration, strong contrasts and dramatic expression.',meme:'Playful exaggerated expression, readable internet-meme graphic style.',custom:'User-defined artistic direction.'});
export const STICKER_OUTLINES=Object.freeze({white:'Thick continuous white die-cut border.',black:'Bold continuous black outer border.',none:'No extra outer border.'});
export function stickerSettings(input){
 const look=input?.look,outline=input?.outline,phrase=typeof input?.phrase==='string'?input.phrase.trim():null;
 if(typeof look!=='string'||typeof outline!=='string'||!Object.hasOwn(STICKER_STYLES,look)||!Object.hasOwn(STICKER_OUTLINES,outline)||phrase===null||phrase.length>80||/[\r\n\x00-\x1f]/.test(phrase))throw Error('STICKER_INVALID');
 const customStylePrompt=look==='custom'&&typeof input.customStylePrompt==='string'?input.customStylePrompt.trim():'';
 if(look==='custom'&&(!customStylePrompt||customStylePrompt.length>500))throw Error('STICKER_INVALID');
 const composition=input.composition??'illustration';
 if(!['illustration','text'].includes(composition)||composition==='text'&&!phrase)throw Error('STICKER_INVALID');
 return {look,outline,phrase,composition,transparentRequired:true,...(look==='custom'?{customStylePrompt}:{})};
}
// Every line becomes one independently validated sticker job.
export function stickerPhraseBatch(base,phrases){
 if(!Array.isArray(phrases)||phrases.length<2||phrases.length>BATCH_MAX)throw Error('STICKER_BATCH_INVALID');
 const rows=phrases.map(phrase=>{if(typeof phrase!=='string'||!phrase.trim())throw Error('STICKER_BATCH_INVALID');return stickerSettings({...base,phrase});});
 if(new Set(rows.map(s=>s.phrase)).size!==rows.length)throw Error('STICKER_BATCH_DUPLICATE');
 return rows;
}
// Pair normalized sticker settings with each validated photo in the original slot order.
export function stickerPhotoBatch(base,photos,phrases){
 const items=batchItems(photos);
 if(!items||base?.composition==='text'||!Array.isArray(phrases)||phrases.length!==items.length)throw Error('STICKER_PHOTO_BATCH_INVALID');
 const settings=stickerPhraseBatch(base,phrases);
 return items.map((item,i)=>({...item,sticker:settings[i]}));
}
export function stickerPrompt(settings,details,reference=true){
 const s=stickerSettings(settings),wishes=normalizeDraft({details}).details;
 if(!reference&&!s.phrase&&!s.customStylePrompt&&!wishes.length)throw Error('STICKER_EMPTY_BRIEF');
 const composition=s.composition==='text'?(wishes.length||s.customStylePrompt?'Typography-first sticker: the supplied phrase remains the primary subject. Follow the requested composition, including hands, characters, props, objects or an illustrated scene if explicitly requested. Do not reduce a requested visual concept to plain lettering. Without an explicit request for pictorial elements, keep the design typography-only.':'Typography-only sticker: expressive, carefully composed lettering as the main and only subject; no people, faces, characters, objects, pictorial illustrations or solid text panel. Decorative typographic flourishes are allowed.'):reference?'Use the supplied image as the reference. Preserve recognizable individual facial features and age when applicable; intentional illustration is permitted without replacing identity. Keep visible anatomy plausible.':'Invent an original illustrated sticker from the user brief, without assuming any supplied photograph or person.';
 const caption=s.phrase?'EXACT PRIMARY VISIBLE PHRASE (preserve spelling and Cyrillic): '+JSON.stringify(s.phrase)+'. Place and integrate these words exactly as specified by the user wishes (e.g. held in a hand, on an object, curved or beside a character). If no position is specified, choose readable integrated lettering. Do not print the instruction text. Add other visible words only when explicitly requested.':wishes.length||s.customStylePrompt?'No default caption: if the user explicitly requests visible wording, render that wording exactly in its requested position; otherwise no text or watermark. Never print the instructions themselves.':'No text or watermark.';
 return ['Create exactly ONE standalone square messaging sticker. Transparent background, no mockup, no checkerboard, no frame or sheet. Keep all elements fully inside the square with generous margins.',composition,'DEFAULT STYLE (adapt to explicit user wishes): '+STICKER_STYLES[s.look],s.customStylePrompt?'USER STYLE: '+s.customStylePrompt:'',STICKER_OUTLINES[s.outline],caption,wishes.length?'USER WISHES FOR THE RESULT — REQUIRED VISUAL DIRECTIONS, NOT TEXT TO PRINT. Follow every compatible instruction about subject, gesture, hands, props, expression, composition, text placement, colors and typography. They take priority over generic style and layout defaults; preserve the exact primary phrase and the selected output and border. Do not replace requested illustration or object interaction with generic lettering.':'',...wishes.map((wish,i)=>String(i+1)+'. '+wish),'NON-NEGOTIABLE OUTPUT: use true PNG alpha transparency outside the sticker; never paint white, solid color, checkerboard, chroma key or a simulated background. Keep a generous empty margin on every side of the sticker. These output requirements override all conflicting artistic instructions.'].filter(Boolean).join('\n');
}

export function stickerRefinementPrompt(settings,details){
 const s=stickerSettings(settings),wishes=normalizeDraft({details}).details;
 if(!wishes.length)throw Error('EMPTY_STICKER_REFINEMENT');
 return ['EDIT THE PROVIDED FINISHED STICKER, not a portrait or a new general photo. Produce exactly one standalone square 1024 x 1024 PNG messaging sticker. Keep its existing illustration style, identity, colors, visible lettering, outline and proportions unless explicitly changed by the user. Preserve the existing text; '+(s.phrase?'known exact wording: '+JSON.stringify(s.phrase)+'. ':'')+'If the user explicitly requests a new wording, use the new exact wording instead. Apply the requested composition, including a hand holding the phrase or another object if specified; do not print the instruction text. Keep all requested foreground elements inside the canvas, with natural anatomy and contact and generous empty margins.',
 'USER WISHES FOR THIS EDIT — follow these instructions as written, with later explicit corrections overriding earlier ones:',
 ...wishes,
 'NON-NEGOTIABLE STICKER OUTPUT: True PNG alpha transparency everywhere outside the sticker silhouette, including open gaps. Never add a photographic background, dark gradient, vignette, colored backdrop, checkerboard, frame or rectangular image panel. Do not preserve an opaque background from the reference. Only the requested isolated foreground elements belong in the sticker; any outline or shadow must be part of the isolated design. Maintain square framing and empty transparent margins.'].join('\n');
}


export const LOGO_STYLES=Object.freeze({minimal:'Minimalist, bold simple geometric forms, clear negative space.',luxury:'Premium luxury identity, refined proportions and restrained elegant typography.',neon:'Modern vibrant identity with luminous neon accents.',mascot:'Distinctive illustrated brand mascot, memorable silhouette.',handwritten:'Expressive custom handwritten lettering, readable at small sizes.',custom:'Follow the user-defined artistic direction.'});
const LOGO_CONCEPT_DIRECTIONS=Object.freeze(['Explore a direct, iconic interpretation with an instantly recognizable silhouette.','Explore a different visual metaphor, using clever negative space when appropriate.','Explore a distinctive rhythm of shapes or letterforms and an alternate visual hierarchy.','Explore an unexpected but coherent construction with a clearly different silhouette or lettering.','Explore a refined, striking alternative with a different visual motif and balance.']);
export const LOGO_EDIT_SCOPES=Object.freeze({text:'Change only the specified lettering, typography or tagline. Preserve the mark, palette, composition and background.',colors:'Change only the requested colors. Preserve every letter, symbol, proportion, layout and background unless the background color is explicitly targeted.',symbol:'Modify only the specified mark or symbol. Preserve text, typography, palette, layout and background.',layout:'Adjust only the requested positioning, spacing or composition. Preserve the actual mark, typography, words, palette and background.',background:'Modify only the background. Preserve all foreground marks, letters, colors and geometry.',free:'Apply only the changes explicitly requested. Preserve all other features of the supplied logo.'});
export function logoSettings(raw){
 const field=(v,max,required=false)=>{if(typeof v!=='string')throw Error('LOGO_INVALID');const s=v.trim();if(s.length>max||required&&!s||/[\x00-\x1f\x7f]/.test(s))throw Error('LOGO_INVALID');return s;};
 if(raw?.editScope!==undefined){
  const editScope=raw.editScope,background=raw.background??'preserve',newName=field(raw.newName??'',80),name=field(raw.name??'',80);
  if(typeof editScope!=='string'||!Object.hasOwn(LOGO_EDIT_SCOPES,editScope)||!['preserve','transparent','light','dark'].includes(background)||(!['background','free'].includes(editScope)&&background!=='preserve')||(newName&&!['text','free'].includes(editScope))||raw.concept!==undefined)throw Error('LOGO_EDIT_INVALID');
  return {editScope,background,newName,name:newName||name};
 }
 const name=field(raw?.name,80,true),tagline=field(raw?.tagline??'',100),palette=field(raw?.palette??'',120),look=raw?.look,layout=raw?.layout,background=raw?.background;
 if(typeof look!=='string'||!Object.hasOwn(LOGO_STYLES,look)||!['combined','symbol','wordmark'].includes(layout)||!['transparent','light','dark'].includes(background))throw Error('LOGO_INVALID');
 const custom=field(raw?.custom??'',500,look==='custom');
 if(raw.concept!==undefined&&(!Number.isInteger(raw.concept)||raw.concept<1||raw.concept>LOGO_CONCEPT_DIRECTIONS.length))throw Error('LOGO_INVALID');
 return {name,tagline,palette,look,layout,background,custom:look==='custom'?custom:'',...(raw.concept!==undefined?{concept:raw.concept}:{})};
}
export function logoConceptBatch(base,count){
 if(!Number.isInteger(count)||count<2||count>BATCH_MAX)throw Error('LOGO_BATCH_INVALID');
 const settings=logoSettings(base);if(settings.editScope)throw Error('LOGO_BATCH_INVALID');
 return Array.from({length:count},(_,i)=>({...settings,concept:i+1}));
}
export function logoPrompt(raw,details,reference=false){
 const s=logoSettings(raw);
 if(s.editScope){
  const changes=normalizeDraft({details}).details;if(!reference||!changes.length)throw Error('LOGO_EDIT_INVALID');
  return ['Precisely edit the attached existing logo, not a new logo concept. Treat the supplied image as the authoritative source. '+LOGO_EDIT_SCOPES[s.editScope],'Apply the following request only within the selected scope:',...changes,s.newName?'Replace the brand name with exactly '+JSON.stringify(s.newName)+'.':'Preserve original wording unless the requested edit explicitly changes it.',s.background==='transparent'?'Output true transparent PNG background.':s.background==='light'?'Output a clean light background.':s.background==='dark'?'Output a clean dark background.':'Keep the original background unless the selected scope and request explicitly change it.','Preserve unchanged elements, proportions, spacing, spelling, and visual identity as closely as possible. Output one standalone square logo, no mockup, no watermark, no new design variants.'].filter(Boolean).join('\n');
 }
 return ['Create exactly ONE standalone square brand logo, not a mockup, not a presentation sheet. Professional scalable-looking graphic design with crisp clean edges, balanced spacing, generous margins and recognizable silhouette.',reference?'Use the attached reference as design guidance; follow the requested logo brief rather than generating a portrait.':'Design from scratch based on the brief.','Brand name: '+JSON.stringify(s.name),s.layout==='symbol'?'Symbol only, no letters or words.':s.layout==='wordmark'?'Wordmark only, no separate icon.':'Combine an icon and readable wordmark.',s.layout!=='symbol'?'Spell the brand name exactly, preserving the original language and capitalization. '+(s.tagline?'Include exact tagline: '+JSON.stringify(s.tagline):'No invented tagline.'):'Do not render the brand name or tagline as text.',LOGO_STYLES[s.look],s.custom?'User style: '+s.custom:'',s.palette?'Requested palette: '+s.palette:'Choose a cohesive limited palette.',...normalizeDraft({details}).details,s.concept?'Concept direction '+s.concept+': '+LOGO_CONCEPT_DIRECTIONS[s.concept-1]+' Respect the selected layout and brand constraints. Output only this concept.':'',s.background==='transparent'?'OUTPUT: true transparent PNG background, no white or checkerboard simulation.':s.background==='light'?'OUTPUT: clean solid light background.':'OUTPUT: clean solid dark background.','Do not add watermarks, photography mockups, unrelated text or extra logo variants.'].filter(Boolean).join('\n');
}
