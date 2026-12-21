import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import {createShortsProject,editShortsProject,SHORTS_TEMPLATES,recordShortsRun} from '../tgcloud/lib/nativeAdminModel.js';

const assets=new Map([['/',['index.html','text/html']],['/admin.js',['admin.js','text/javascript']],['/admin.css',['admin.css','text/css']],['/neuromagic-brand.webp',['neuromagic-brand.webp','image/webp']]]);
const server=createServer(async (req,res)=>{
 const asset=assets.get(new URL(req.url,'http://127.0.0.1').pathname);
 if(!asset){res.writeHead(404).end();return;}
 res.setHeader('content-type',asset[1]+(asset[1].startsWith('image/')?'':'; charset=utf-8'));
 res.end(await readFile(new URL('../admin-web/'+asset[0],import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const roles={
 owner:['overview','members','finance','marketing','technical','settings','lab','video','quality','quality_close','quality_compensate','notices','staff','gift','pause','export','casework'],
 support:['quality','technical','casework']
};
let browser;
try{
 browser=await chromium.launch(process.env.PLAYWRIGHT_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE,args:["--no-sandbox"]}:process.env.PLAYWRIGHT_CHANNEL?{channel:process.env.PLAYWRIGHT_CHANNEL}:{});
 const png='iVBORw0KGgoAAAANSUhEUgAAABgAAAAoCAYAAADkDTpVAAAALUlEQVR4nO3NIQ0AAAgAMEIQio6EhRQItovrR1bPpRAIBAKBQCAQCAQCgeBPsF9hWuon+3LYAAAAAElFTkSuQmCC';
 const pngBytes=Buffer.from(png,'base64').length;
 const work={mid:'sample',title:'Зимний портрет',style:'magic',kind:'photo',rootMid:'sample',version:1,
  at:Date.now(),favorite:false,activeVersion:true,versionCount:1};
 const another={...work,mid:'older',title:'Старый портрет',rootMid:'older'};
 const catalog=[{id:'magic',title:'Сказка',price:1,description:'Синтетический стиль',presets:[{id:'auto',name:'Случайный образ'}]}];
 const profile={profile:{id:31,name:'Тестовый профиль',username:''},balance:{free:4,paid:2,total:6,admin:false},started:0,completed:0,
  paused:false,active:false,lastJob:null,catalog,catalogOwner:false,personalStyles:[],history:[],favorites:[],
  operations:[],purchases:[],photoFormats:['9:16','1:1','4:5','16:9']};
 const prefs={archive:'disabled',news:false,supportAvailable:true,recommendations:{enabled:false}};
 const errors=[];
 async function open(width,mode='profile',opts={}){
  const page=await browser.newPage({viewport:{width,height:820},hasTouch:true,isMobile:true});
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>{
   const url=route.request().url();
   if(opts.brandUnavailable&&url.startsWith(origin+'/neuromagic-brand.webp'))return route.abort();
   if(url.startsWith(origin+'/'))return route.continue();
   return route.fulfill({body:'',contentType:'text/javascript'});
  });
  let galleryCount=0,searchFailed=false,saved=null;
  const covers=new Map(),costs=new Map();
  const presets=[{id:'auto',name:'Авто'},{id:'wolf',name:'Волк'}],lab={activeModel:'gpt-image-1',version:1,catalogVersion:0,source:null,session:null,remaining:2,paused:false,styleNewLimit:10,styles:[{id:'magic',name:'Сказка',extra:'',published:true,presets,publishedPresets:presets}],intensities:[{id:'medium',name:'Средняя'}],collection:[{id:'magic',name:'Сказка',published:true,publishedName:'Сказка',prompt:'prompt',variants:presets,coverChoices:[]}]};
  const actions=[];
  const heli={connected:false,balance:null,balanceAt:null,models:[{id:'kling-video/v2.5-turbo/pro/image-to-video',name:'Kling 2.5 Turbo Pro',durations:[5,10],resolutions:[],audio:false,min:10,max:10,rate:{min:1000,max:1000,image:0,resolutions:{}},available:false},{id:'minimax/h3-max-turbo/text-to-video',name:'Hailuo H3 Max Turbo',inputKind:'text',durations:[5,10],resolutions:[],audio:false,rate:{min:349,max:349,image:0,resolutions:{}},available:false}],source:{messageId:20,at:Date.now()},preset:'',pricing:{multiplier:2,creditRubMinor:3000,catalogFresh:false},styles:[],job:null,paused:false,projects:{items:[],selected:null,templates:SHORTS_TEMPLATES.map(({id,name})=>({id,name})),limit:12}};
  if(opts.fullHeliCatalog){
   for(let i=0;i<30;i++)heli.models.push({id:'fixture/model-'+i+'/text-to-video',name:'Test model '+i,inputKind:'text',durations:[4,8],aspects:['16:9','9:16'],resolutions:['720p'],requireResolution:true,audio:false,rate:{min:200,max:200,image:0,resolutions:{}},available:false});
   heli.models.push({id:'ffmpeg-api/compose',name:'Compose',inputKind:'catalog',durations:[],aspects:[],resolutions:[],reason:'Требуется отдельная схема входных параметров',available:false});
  }
  await page.exposeFunction('fixtureRPC',async (endpoint,input)=>{
   const {action}=input;
   actions.push(action??endpoint);
   if(endpoint==='adminDashboard'&&!action){
    if(mode==='denied')return {error:{parameters:{code:'ADMIN_DENIED'}}};
    return {body:{access:{role:mode,rights:roles[mode]},users:[],page:0,pages:1,userCount:0,stars:0,rubMinor:0,
     starsPurchases:0,rubPurchases:0,control:{paused:false,audit:{version:0}},generatedAt:Date.now()}};
   }
   if(endpoint==='adminInsights'&&action?.startsWith('video_')){
    assert.equal(mode,'owner');
    if(action==='video_connect'){assert.equal(input.confirmed,true);heli.connected=true;heli.balance=1000;}
    if(action==='video_catalog'){for(const m of heli.models)m.available=!m.reason;heli.catalogAt=Date.now();heli.pricing.catalogFresh=true;}
    if(action==='video_project_create'){const p=createShortsProject(input.projectId,input.template,input.duration);heli.projects.items=[{id:p.id,name:p.name}];heli.projects.selected=p;}
    if(action==='video_project_save'){heli.projects.selected=editShortsProject(heli.projects.selected,input);}
    if(action==='video_start'){assert.equal(input.confirmed,true);assert.equal(input.duration,5);assert.equal(input.aspect,'9:16');heli.job={requestId:input.requestId,model:input.model,status:'queued',duration:5,providerId:'video_fixture',projectId:input.projectId,sceneId:input.sceneId,projectVersion:input.projectVersion};if(input.projectId)heli.projects.selected=recordShortsRun(heli.projects.selected,heli.job);}
    return {body:heli};
   }
   if(endpoint==='adminInsights'){
    if(action==='cost_missing')return {body:{items:[{id:'31:sample',style:'magic',status:'completed',created_at:Date.now(),base_tokens:6,image_tokens:8}],cursor:null}};
    if(action==='cost_preview'||action==='cost_commit'){
     assert.equal(mode,'owner');assert.match(input.rows,/^31:sample;12,50$/);assert.equal(input.source,'Тестовый отчёт');
     const state=costs.has('31:sample')?'same':'new';
     if(action==='cost_commit'){assert.equal(input.confirmed,true);costs.set('31:sample',1250);return {body:{saved:true,inserted:state==='new'?1:0,ready:true,newCount:0,sameCount:1,newRubMinor:0,rows:[{id:'31:sample',rub_minor:1250,state:'same'}]}};}
     return {body:{ready:true,newCount:state==='new'?1:0,sameCount:state==='same'?1:0,newRubMinor:state==='new'?1250:0,rows:[{id:'31:sample',rub_minor:1250,state}]}};
    }
    if(action==='lab_state')return {body:lab};
    if(action==='lab_style_cover_state')return {body:{coverAvailable:covers.has(input.preset)}};
    if(action==='lab_style_cover_upload'){
     assert.equal(input.id,'magic');assert.equal(input.confirmed,true);assert.equal(input.expectedCatalogVersion,0);
     const bytes=Buffer.from(input.body,'base64');assert.ok(bytes.length<=192*1024);assert.equal(bytes[0],255);assert.equal(bytes[1],216);
     covers.set(input.preset,input.body);return {body:{saved:true}};
    }
    if(action==='lab_style_cover_remove'){covers.delete(input.preset);return {body:{saved:true}};}
    if(action==='lab_style_cover_preview')return {body:{available:covers.has(input.preset),mime:'image/jpeg',base64:covers.get(input.preset)}};
   }
   if(endpoint==='adminDashboard'){
    if(action==='member_profile')return {body:{...profile,paused:opts.paused===true,catalog:opts.publishedSample?catalog.map(x=>({...x,sampleAvailable:true})):catalog}};
    if(action==='member_catalog_preview')return {body:{available:true,mime:'image/png',base64:png,source:'published_cover'}};
    if(action==='member_gallery'){
     if(++galleryCount===1)await new Promise(resolve=>setTimeout(resolve,900));
     if(input.search==='ошибка'&&!searchFailed){searchFailed=true;return {error:{type:'FIXTURE'}};}
     const items=input.search?[]:input.cursor?[another]:[work];
     return {body:{items,projects:[],styles:['magic'],cursor:input.search||input.cursor?null:{at:work.at,mid:work.mid}}};
    }
    if(action==='member_preview')return {body:{available:true,mime:'image/png',base64:png,source:input.original?'telegram_original':'telegram_preview',
     ...(input.original?{offset:0,total:pngBytes,nextOffset:null}:{})}};
    if(action==='member_pack_list')return {body:{packs:[]}};
    if(action==='member_studio_prepare'){
     assert.equal(input.sources.length,1);return {body:{session:input.session,quote:{count:1,total:1,affordable:true,charged:true,free:1,paid:0}}};
    }
    if(action==='member_studio_draft_get')return {body:{draft:saved}};
    if(action==='member_studio_draft_save'){saved=input.draft;return {body:{saved:true}};}
    if(action==='member_preferences')return {body:prefs};
    if(action==='member_support_list')return {body:{tickets:[]}};
    if(action==='member_studio_status')return {body:{active:false,activity:[]}};
    if(action==='member_retention_estimate')return {body:{archive:0,gallery:1,plannedDays:null,estimate:1,requests:[]}};
    if(action==='admin_casework_list')return {body:{tickets:[],requests:[]}};
   }
   return {error:{type:'FIXTURE_UNAVAILABLE'}};
  });
  await page.addInitScript(()=>{
   window.Telegram={WebApp:{initData:'fixture',ready(){},expand(){},close(){},showConfirm(_msg,cb){cb(true);},
    Serverless:{call(endpoint,input,done){window.fixtureRPC(endpoint,input).then(x=>done(x.error??null,x.body));}}}};
  });
  await page.goto(origin+(mode==='profile'?'/?view=profile&tab=works':'/'));
  return {page,actions,covers,costs};
 }
 for(const width of [360,390,430]){
  const {page,actions}=await open(width);
  await page.locator('#member-gallery-status').getByText('Загружаем галерею…').waitFor();
  await page.getByText('Зимний портрет',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  await page.locator('#member-gallery-next').click();
  await page.getByText('Старый портрет',{exact:true}).waitFor();
  if(width===360){
   for(const box of await page.getByRole('checkbox',{name:'Выбрать работу'}).all())await box.check();
   await page.locator('#member-gallery-bulk summary').click();
   await page.locator('#member-gallery-collage').click();
   await page.locator('#gallery-collage-canvas').waitFor();
   await page.locator('#gallery-collage-layout').selectOption('1');
   await page.getByText('676 × 1334 px').waitFor();
   const downloaded=page.waitForEvent('download');
   await page.locator('#gallery-collage-save').click();
   assert.equal((await downloaded).suggestedFilename(),'neuromagic-collage.png');
   await page.locator('#gallery-collage-close').click();
   await page.locator('#member-gallery-search').fill('ошибка');
   await page.getByText('Не удалось загрузить галерею.').waitFor();
   await page.locator('#member-gallery-status').getByRole('button',{name:'Повторить'}).click();
   await page.getByText('Работ по этому запросу пока нет.').waitFor();
   await page.locator('#member-gallery-clear').click();
   await page.getByText('Зимний портрет',{exact:true}).waitFor();
  }
  await page.getByRole('button',{name:'На весь экран'}).first().click();
  await page.locator('#gallery-viewer-image img').waitFor();
  await page.locator('#gallery-viewer-close').click();
  await page.getByRole('button',{name:'Доработать'}).first().click();
  await page.locator('#studio-editor-assets').waitFor();
  assert.equal(await page.locator('#studio-ratio').inputValue(),'9:16');
  await page.locator('#studio-mask-open').click();
  await page.locator('#studio-mask-canvas').waitFor();
  assert.equal(await page.locator('#studio-mask-canvas').evaluate(canvas=>canvas.width/canvas.height),24/40);
  assert.equal(await page.getByRole('button',{name:'Обработка с маской недоступна'}).isDisabled(),true);
  const box=await page.locator('#studio-mask-canvas').boundingBox();
  await page.mouse.move(box.x+box.width*.3,box.y+box.height*.3);
  await page.mouse.down();await page.mouse.move(box.x+box.width*.5,box.y+box.height*.5);await page.mouse.up();
  const maskPixels=()=>page.locator('#studio-mask-canvas').evaluate(canvas=>canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data.some((v,i)=>i%4===3&&v>0));
  assert.equal(await maskPixels(),true);
  await page.locator('#studio-mask-undo').click();
  assert.equal(await maskPixels(),false);
  await page.locator('#studio-mask-close').click();
  await page.locator('#prompt-helper summary').click();
  await page.locator('#prompt-subject').fill('Лес на рассвете');
  await page.locator('#prompt-build').click();
  assert.match(await page.locator('#prompt-suggestion').inputValue(),/Лес на рассвете/);
  await page.locator('#prompt-apply').click();
  assert.match(await page.locator('#studio-prompt').inputValue(),/Лес на рассвете/);
  await page.locator('#studio-draft-save').waitFor({state:'attached'});
  await page.locator('#studio-draft-save').evaluate(button=>button.closest('details').open=true);
  await page.locator('#studio-draft-save').click();
  await page.getByText('Черновик сохранён.').waitFor();
  await page.reload();
  await page.locator('[data-member-tab="home"]').click();
  await page.waitForFunction(()=>document.querySelector('#studio-prompt').value.includes('Лес на рассвете'));
  await page.locator('#studio-continue').click();
  assert.equal(await page.locator('#studio-workspace').isVisible(),true);
  assert.match(await page.locator('#studio-prompt').inputValue(),/Лес на рассвете/);
  assert.ok(actions.every(action=>!(/start|apply_invoice|CampaignSend/.test(action))));
  await page.close();
  console.log('Mini App, '+width+' px: gallery, editor, mask preview and local prompt/draft passed');
 }
 for(const width of [360,390,430]){
  const {page,actions,covers}=await open(width,'owner');
  await page.locator('[data-tab="lab"]').click();
  await page.locator('#style-registry-list').getByRole('button',{name:'Изменить'}).click();
  await page.locator('#style-cover-section summary').click();
  await page.locator('#style-cover-target').selectOption('wolf');
  await page.locator('#style-cover-file').setInputFiles({name:'portrait.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await page.locator('#style-cover-canvas').waitFor();
  assert.equal(await page.locator('#style-cover-canvas').evaluate(c=>c.width/c.height),9/16);
  await page.locator('#style-cover-save').click();
  await page.locator('#style-cover-current img').waitFor();
  assert.ok(covers.has('wolf'));assert.equal(covers.has(''),false);
  assert.deepEqual(await page.locator('#style-cover-current img').evaluate(i=>[i.naturalWidth,i.naturalHeight]),[540,960]);
  await page.locator('#style-cover-target').selectOption('');
  await page.locator('#style-cover-more').click();
  await page.locator('#style-cover-select option[value="sample"]').waitFor({state:'attached'});
  await page.locator('#style-cover-select').selectOption('sample');
  await page.locator('#style-cover-canvas').waitFor();
  await page.locator('#style-cover-save').click();
  await page.locator('#style-cover-current img').waitFor();
  assert.ok(covers.has(''));assert.ok(covers.has('wolf'));
  await page.locator('#style-cover-remove').click();
  await page.locator('#style-cover-status').getByText('Обложка ещё не назначена.').waitFor();
  assert.equal(covers.has(''),false);assert.ok(covers.has('wolf'));
  assert.ok(actions.every(action=>!(/start|apply_invoice|CampaignSend/.test(action))));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  await page.close();
  console.log('Admin cover editor, '+width+' px: upload, crop, gallery, scopes and removal passed');
 }
 // Public cover only, catalog navigation and responsive landing without starting any processing.
 for(const width of [360,390,430]){
  const {page,actions}=await open(width,'profile',{publishedSample:true});
  await page.getByText('Зимний портрет',{exact:true}).waitFor();
  await page.locator('[data-member-tab="home"]').click();
  await page.locator('#member-brand-logo').waitFor();
  assert.ok(await page.locator('#member-brand-logo').evaluate(img=>img.complete&&img.naturalWidth===960&&img.naturalHeight===320));
  assert.equal(await page.locator('#app-brand-header .brand-fallback').first().isVisible(),false);
  await page.locator('#studio-landing-preview img').waitFor();
  assert.equal(await page.locator('#studio-landing-sample').isVisible(),true);
  assert.equal(await page.locator('#studio-landing-caption').textContent(),'Сказка');
  assert.equal(await page.locator('#studio-workspace').isVisible(),false);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  await page.locator('#studio-open-catalog').click();
  await page.locator('#member-catalog .catalog-cover img').waitFor();
  await page.locator('#member-catalog').getByRole('button',{name:'Выбрать образ'}).click();
  assert.equal(await page.locator('#studio-workspace').isVisible(),true);
  assert.equal(await page.locator('#studio-style').inputValue(),'magic');
  assert.equal(await page.locator('#studio-preset').inputValue(),'auto');
  assert.equal(await page.locator('#studio-ratio').inputValue(),'9:16');
  assert.ok(actions.every(action=>!(/start|apply_invoice|CampaignSend|member_studio_chunk|member_studio_seal/.test(action))));
  await page.close();
  console.log('Photo landing, '+width+' px: published cover, catalog selection and workspace passed');
 }
 {
  const {page}=await open(390,'profile',{brandUnavailable:true});
  await page.getByText('Зимний портрет',{exact:true}).waitFor();
  assert.equal(await page.locator('#member-brand-logo').isVisible(),false);
  assert.equal(await page.locator('#app-brand-header .brand-fallback').first().isVisible(),true);
  await page.close();
 }
 // Safe quote-only path: no uploads or provider calls, even after an invalidation.
 for(const width of [360,390,430]){
  const {page,actions}=await open(width);
  await page.getByText('Зимний портрет',{exact:true}).waitFor();
  await page.locator('[data-member-tab="home"]').click();
  assert.ok(await page.locator('#studio-more-tools').evaluate(x=>!x.open));
  assert.equal(await page.locator('#studio-landing').isVisible(),true);
  assert.equal(await page.locator('#studio-workspace').isVisible(),false);
  assert.equal(await page.locator('#studio-landing-sample').isVisible(),false);
  assert.equal(actions.includes('member_catalog_preview'),false);
  const picker=page.waitForEvent('filechooser');await page.locator('#studio-create-portrait').click();await (await picker).setFiles([]);
  assert.equal(await page.locator('#studio-workspace').isVisible(),true);
  assert.equal(await page.locator('#studio-landing').isVisible(),false);
  assert.equal(await page.locator('#studio-start').isDisabled(),true);
  assert.ok(await page.locator('#studio-photo-format').evaluate(e=>!!(e.compareDocumentPosition(document.querySelector('#studio-prepare'))&Node.DOCUMENT_POSITION_FOLLOWING)));
  const upload=name=>page.locator('#studio-file').setInputFiles({name,mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await upload('one.png');await upload('two.png');
  assert.equal(await page.locator('#studio-photos .studio-source-card').count(),2);
  await page.locator('#studio-workspace-back').click();
  assert.equal(await page.locator('#studio-landing').isVisible(),true);
  await page.locator('#studio-continue').click();
  assert.equal(await page.locator('#studio-photos .studio-source-card').count(),2);
  await page.getByRole('button',{name:'Убрать фото 2'}).click();
  assert.equal(await page.locator('#studio-photos .studio-source-card').count(),1);
  assert.equal(await page.locator('#member-batch').getAttribute('aria-pressed'),'false');
  await page.locator('#studio-prepare').click();
  await page.locator('#studio-quote').waitFor();
  await page.waitForFunction(()=>!document.querySelector('#studio-start').disabled);
  await page.locator('#studio-ratio').selectOption('1:1');
  assert.equal(await page.locator('#studio-start').isDisabled(),true);
  assert.equal(await page.locator('#studio-quote').isVisible(),false);
  assert.ok(actions.every(action=>!(/start|apply_invoice|CampaignSend|member_studio_chunk|member_studio_seal/.test(action))));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  await page.close();
  console.log('Compact studio, '+width+' px: sequential files, safe single quote, invalidation and no paid action passed');
 }
 {
  const {page,actions}=await open(390,'profile',{paused:true});
  await page.getByText('Зимний портрет',{exact:true}).waitFor();
  await page.locator('[data-member-tab="home"]').click();
  assert.equal(await page.locator('#studio-prepare').isDisabled(),true);
  assert.equal(await page.locator('#studio-start').isDisabled(),true);
  assert.ok(!actions.includes('member_studio_prepare'));await page.close();
 }
 {
  const {page,actions,costs}=await open(390,'owner');
  await page.locator('[data-tab="finance"]').click();
  await page.locator('#api-cost-reconcile summary').click();
  await page.locator('#api-cost-missing').click();
  await page.locator('#api-cost-list').getByRole('button',{name:'Добавить ID в список'}).click();
  assert.equal(await page.locator('#api-cost-rows').inputValue(),'31:sample;');
  await page.locator('#api-cost-rows').fill('31:sample;12,50');
  await page.locator('#api-cost-source').fill('Тестовый отчёт');
  await page.locator('#api-cost-preview').click();
  await page.locator('#api-cost-status').getByText('Сверка готова. Подтверди запись.').waitFor();
  await page.locator('#api-cost-rows').fill('31:sample;13');
  assert.equal(await page.locator('#api-cost-save').isDisabled(),true);
  await page.locator('#api-cost-rows').fill('31:sample;12,50');
  await page.locator('#api-cost-preview').click();
  await page.locator('#api-cost-status').getByText('Сверка готова. Подтверди запись.').waitFor();
  await page.locator('#api-cost-save').click();
  await page.locator('#api-cost-status').getByText('Сохранено новых записей: 1.').waitFor();
  assert.equal(costs.get('31:sample'),1250);assert.equal(actions.filter(a=>a==='cost_commit').length,1);
  assert.ok(actions.every(a=>!(/member_studio_start|apply_invoice|CampaignSend/.test(a))));
  await page.close();
  console.log('Cost reconciliation: owner preview, invalidation and confirmed commit passed');
 }
 {
  const {page,actions}=await open(390,'owner');
  await page.locator('[data-tab="video"]').click();
  await page.locator('#video-home-connection').getByText(/Heli не подключён/).waitFor();assert.equal(await page.locator('[data-video-view="home"]').isVisible(),true);assert.equal(await page.locator('#shorts-studio').isVisible(),false);assert.equal(await page.locator('#shorts-montage').isVisible(),false);assert.equal(await page.locator('#heli-video-connect').isVisible(),false);await page.locator('#video-settings-open').click();
  assert.equal(await page.locator('#heli-video-start').isDisabled(),true);
  await page.locator('#heli-video-generate').click();
  assert.match(await page.locator('#heli-video-key').inputValue(),/^nmbridge-[a-f0-9]{64}$/);
  await page.locator('#heli-video-reveal').click();
  assert.equal(await page.locator('#heli-video-key').getAttribute('type'),'text');
  await page.locator('#heli-video-reveal').click();
  assert.equal(await page.locator('#heli-video-key').getAttribute('type'),'password');
  await page.locator('#heli-video-transport').selectOption('direct');
  assert.equal(await page.locator('#heli-video-key').inputValue(),'');
  await page.locator('#heli-video-key').fill('sk-heli-fixture-12345678');
  await page.locator('#heli-video-connect').click();
  await page.getByText(/Heli подключён/).waitFor();
  await page.getByText('Ключ подтверждён. Доступно моделей: 2 из 2.').waitFor();await page.locator('#video-back').click();await page.locator('[data-video-quick="image"]').click();
  await page.getByText('Heli: 50 ₽',{exact:true}).waitFor();
  await page.getByText('Клиентский резерв: 4 кр.').waitFor();
  assert.equal(await page.locator('#heli-video-style').count(),0);
  await page.locator('#heli-video-prompt').fill('Slow dolly');
  assert.equal(await page.locator('#heli-video-prompt').inputValue(),'Slow dolly');
  await page.locator('#heli-video-start').click();
  await page.getByText(/ID: video_fixture/).waitFor();
  assert.equal(await page.locator('#heli-video-start').isDisabled(),true);
  assert.equal(actions.filter(a=>a==='video_start').length,1);
  await page.close();
  console.log('Heli Video: owner connect, estimate, confirmed start passed');
 }
 {
  const {page,actions}=await open(390,'owner');await page.locator('[data-tab="video"]').click();
  await page.locator('[data-video-go="projects"]').first().click();await page.locator('#shorts-length').selectOption('15');await page.locator('#shorts-new').click();
  await page.locator('#shorts-status').getByText(/Проект создан/).waitFor();assert.equal(await page.locator('.shorts-scene').count(),3);
  await page.locator('[data-shorts-summary="s1"]').click();await page.locator('.shorts-scene[data-scene="s1"] .video-details summary').click();await page.locator('#shorts-s1-caption').fill('Новый рекламный титр');await page.locator('#shorts-s1-prompt').fill('A cinematic forest');await page.locator('#shorts-save').click();await page.locator('#shorts-status').getByText('Сценарий сохранён.').waitFor();
  await page.locator('#video-home-button').click();await page.locator('#video-settings-open').click();await page.locator('#heli-video-transport').selectOption('direct');await page.locator('#heli-video-key').fill('sk-heli-fixture-12345678');await page.locator('#heli-video-connect').click();await page.getByText('Ключ подтверждён. Доступно моделей: 2 из 2.').waitFor();await page.locator('#video-back').click();await page.locator('[data-video-go="projects"]').first().click();
  if(!await page.locator('[data-shorts-generate="s1"]').isVisible())await page.locator('[data-shorts-summary="s1"]').click();await page.locator('[data-shorts-generate="s1"]').click();await page.locator('#shorts-linked').getByText(/Сцена: Сцена 1/).waitFor();assert.equal(await page.locator('#heli-video-input-mode').inputValue(),'text');
  await page.locator('#heli-video-start').click();await page.locator('#heli-video-job').getByText(/ID: video_fixture/).waitFor();assert.equal(actions.filter(a=>a==='video_start').length,1);
  assert.equal(await page.locator('#shorts-montage-start').isDisabled(),true);assert.equal(await page.locator('[data-video-view="result"]').isVisible(),true);assert.equal(await page.locator('[data-video-view="generate"]').isVisible(),false);await page.close();console.log('Shorts: project edit, linked scene and empty montage guard passed');
 }
 {
  const {page,actions}=await open(390,'owner',{fullHeliCatalog:true});
  await page.locator('[data-tab="video"]').click();
  await page.locator('#video-settings-open').click();
  await page.locator('#heli-video-transport').selectOption('direct');
  await page.locator('#heli-video-key').fill('sk-heli-fixture-12345678');
  await page.locator('#heli-video-connect').click();
  await page.getByText('Ключ подтверждён. Доступно моделей: 32 из 33.').waitFor();
  await page.locator('#video-back').click();await page.locator('[data-video-go="catalog"]').click();
  await page.locator('#heli-catalog-summary').getByText(/33.*32.*1/).waitFor();
  assert.equal(await page.locator('#heli-catalog-list .shorts-clip').count(),24);
  await page.locator('#heli-catalog-next').click();assert.equal(await page.locator('#heli-catalog-list .shorts-clip').count(),9);
  await page.locator('#heli-catalog-filter').selectOption('blocked');
  await page.locator('#heli-catalog-list').getByText('Требуется отдельная схема входных параметров').waitFor();
  assert.equal(await page.locator('#heli-catalog-list button').count(),0);
  await page.locator('#heli-catalog-filter').selectOption('ready');
  await page.locator('#heli-catalog-search').fill('fixture/model-29/');
  await page.locator('#heli-catalog-list').getByRole('button',{name:'Выбрать'}).click();
  assert.equal(await page.locator('#heli-video-input-mode').inputValue(),'text');
  assert.equal(await page.locator('#heli-video-model').inputValue(),'fixture/model-29/text-to-video');
  assert.equal(await page.locator('#heli-video-duration').inputValue(),'4');
  assert.equal(await page.locator('#heli-video-resolution').inputValue(),'720p');
  await page.getByText('Heli: 8 ₽',{exact:true}).waitFor();
  assert.equal(actions.filter(a=>a==='video_start').length,0);
  await page.close();console.log('Heli full catalog: page, search, blocked model and dynamic form passed');
 }
 for(const role of ['owner','support','denied']){
  const {page}=await open(430,role);
  if(role==='denied')await page.getByText('Доступ только администраторам.').waitFor();
  else{
   const tab=page.locator('[data-tab="casework"]');
   await tab.waitFor();
   assert.equal(await page.locator('[data-tab="finance"]').isVisible(),role==='owner');
   assert.equal(await page.locator('[data-tab="video"]').isVisible(),role==='owner');
   if(role!=='owner')assert.equal(await page.locator('#api-cost-reconcile').isVisible(),false);
   await tab.click();
   await page.getByText('Обращений пока нет.').waitFor();
  }
  await page.close();
  console.log('Admin Mini App: '+role+' passed');
 }
 assert.deepEqual(errors,[]);
}finally{
 await browser?.close();
 await new Promise(resolve=>server.close(resolve));
}

