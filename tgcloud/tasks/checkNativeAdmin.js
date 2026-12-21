import {kv,fetch,db} from 'sdk';
import {adminIds} from '../lib/accountModel.js';
import {readAdminDashboard,readMemberCabinet,memberCabinetAction,readMemberPreview,readCatalogPreview,manageCatalogSample,managePersonalStyle,memberStudio,memberPayment} from '../lib/nativeAdminData.js';
import {issueAdminGift,readGiftHistory} from '../lib/nativeAdminGift.js';
import {readAdminInsights,changeAdminPause} from '../lib/nativeAdminOps.js';
import {readCampaigns,managePromo,createCampaign,sendCampaignBatch} from '../lib/campaigns.js';
import {readMetrics} from '../lib/generationMetrics.js';
import {readAnalytics,exportAnalytics,checkReport,readStudioSettings,updateStudioSettings,adminLab,adminQuality,adminNotices,runAdminNotices,adminStaff,supportErrors,adminBackups} from '../lib/nativeAdminOps.js';
import {readDirectory,readUserCard,backfillAdminIdentity} from '../lib/nativeAdminDirectory.js';
import {configuredUsers} from '../lib/adminUsersModel.js';
import {policy} from '../lib/economyModel.js';
import {studioSettings,studioSettingsView,saveStudioSettings} from '../lib/economy.js';
import {probeWelcomeBanner} from '../lib/ui.js';
export default async function(input={}){
 if(input?.notifications===true)return runAdminNotices({dryRun:input.dryRun===true});
 const cfg=await kv.get('private:config',{consistent:true}),ids=adminIds(cfg);
 if(!ids.length)throw Error('ADMIN_MISSING');
 if(input?.scope==='welcome_banner')return probeWelcomeBanner(ids[0]);
 if(input?.backups===true){
  const ctx={initData:{user:{id:ids[0]}}},settings=await studioSettingsView();
  const backups=await adminBackups({action:'backup_list'},ctx);
  if(!Array.isArray(backups.rows)||!Number.isSafeInteger(backups.count)||backups.currentVersion!==settings.version)throw Error('ADMIN_BACKUPS_INVALID');
  return {backupsReady:true};
 }
 // Trusted CLI maintenance only. Preserve all other settings and existing keys.
 if(input?.selectSunburst===true){
  const model='gpt-image-2.6-sunburst';
  if(!cfg?.openaiKey)throw Error('AI_CONFIG_MISSING');
  const response=await fetch('https://api.openai.com/v1/models/'+encodeURIComponent(model),{headers:{Authorization:'Bearer '+cfg.openaiKey}});
  if(!response.ok||(await response.json())?.id!==model)throw Error('SUNBURST_UNAVAILABLE');
  const before=await studioSettings(),view=await studioSettingsView();
  if(view.effectiveModel!==model)await saveStudioSettings(ids[0],{section:'model',model,confirmed:true,expectedVersion:before.version});
  const after=await studioSettingsView();
  if(after.effectiveModel!==model)throw Error('MODEL_SELECTION_NOT_CONFIRMED');
  return {effectiveImageModel:after.effectiveModel,baseModel:after.baseModel,modelAccessVerified:true,settingsChanged:view.effectiveModel!==model,paidGeneration:false};
 }

 // Separate bounded checks avoid exhausting the shared KV API quota.
 const scope=input.scope||'all',ctx={initData:{user:{id:ids[0]}}},out={};
 if(scope==='all'||scope==='auth'){
 let denied=false;
 try{await readAdminDashboard({userId:ids[0]},{});}catch(e){if(e?.parameters?.code==='ADMIN_DENIED'||e?.message==='Доступ только администраторам.')denied=true;else throw e;}
 if(!denied)throw Error('ADMIN_AUTH_FAILED');
 for(const fn of [issueAdminGift,readGiftHistory,readAdminInsights,changeAdminPause,readCampaigns,managePromo,createCampaign,sendCampaignBatch,readMetrics,readDirectory,readUserCard,readAnalytics,exportAnalytics,readStudioSettings,updateStudioSettings,adminLab,adminQuality,adminNotices,adminStaff,supportErrors,adminBackups]){
  let blocked=false;try{await fn({target:ids[0],count:1},{});}catch(e){blocked=e?.parameters?.code==='ADMIN_DENIED'||e?.message==='Доступ только администраторам.';}
  if(!blocked)throw Error('GIFT_AUTH_FAILED');
 }
  out.unauthenticatedDenied=denied;out.giftAuthReady=true;
 }
 if(scope==='all'||scope==='dashboard'){
 // Simulated authenticated context from the trusted CLI smoke test, never a public input.
 const result=await readAdminDashboard({page:0},{initData:{user:{id:ids[0]}}});
 if(!Number.isSafeInteger(result.userCount)||!Array.isArray(result.users)||result.users.length>20)throw Error('ADMIN_DATA_INVALID');
 const stats=await readAdminInsights({days:7},{initData:{user:{id:ids[0]}}});
 if(!Number.isSafeInteger(stats.errorCount)||!Array.isArray(stats.recent)||!result.control?.audit)throw Error('ADMIN_INSIGHTS_INVALID');
  if(result.access?.role!=='owner')throw Error('ADMIN_STAFF_INVALID');
  Object.assign(out,{nativeAdminReady:true,insightsReady:true,userCount:result.userCount,rows:result.users.length});
 }
 if(scope==='all'||scope==='member'){
 const batchSchema=await db.get('SELECT count(*) AS n FROM batch_inputs WHERE user_id=:uid',{':uid':ids[0]});
 const studioSchema=await db.get('SELECT count(*) AS n FROM studio_upload_chunks WHERE user_id=:uid',{':uid':ids[0]});
 if(!Number.isSafeInteger(studioSchema?.n))throw Error('STUDIO_SCHEMA_INVALID');
 if(!Number.isSafeInteger(batchSchema?.n))throw Error('BATCH_SCHEMA_INVALID');
 const member=await readMemberCabinet({action:'member_profile',userId:1},ctx);
 if(member.profile.id!==ids[0]||!Array.isArray(member.history)||!Array.isArray(member.operations)||!Array.isArray(member.purchases)||(!Array.isArray(member.catalog)||member.catalog.length>19)||!Array.isArray(member.personalStyles))throw Error('MEMBER_CABINET_INVALID');
 for(const fn of [readMemberCabinet,memberCabinetAction,readMemberPreview,readCatalogPreview,manageCatalogSample,managePersonalStyle,memberStudio,memberPayment]){let blocked=false;try{await fn({action:'member_work',userId:ids[0],mid:'missing'},{});}catch(e){blocked=e?.parameters?.code==='MEMBER_DENIED'||e?.message==='Открой кабинет из своего Telegram.';}if(!blocked)throw Error('MEMBER_AUTH_FAILED');}
 let previewProbe={checked:0,available:0,chunked:0,archive:0,telegramPreview:0,telegramOriginal:0};
 for(const work of [...member.history.filter(w=>!w.previewAvailable).slice(0,1),...member.history.filter(w=>w.previewAvailable).slice(0,1)]){
  previewProbe.checked++;
  try{const p=await readMemberPreview({mid:work.mid,offset:0},ctx);if(p.available&&typeof p.base64==='string'&&p.base64.length){previewProbe.available++;if(p.nextOffset!=null)previewProbe.chunked++;if(p.source==='archive_preview')previewProbe.archive++;if(p.source==='telegram_preview')previewProbe.telegramPreview++;if(p.source==='telegram_original')previewProbe.telegramOriginal++;}}catch{}
 }
  const studio=await memberStudio({action:'member_studio_status'},ctx);
 const shop=await memberPayment({action:'member_payment_shop'},ctx);if(!Array.isArray(shop.packages)||typeof shop.enabled!=='boolean')throw Error('PAYMENT_SHOP_INVALID');
 if(typeof studio.active!=='boolean')throw Error('STUDIO_STATUS_INVALID');
 Object.assign(out,{studioSchemaReady:true,studioStatusReady:true,batchIntakeReady:true,memberCabinetReady:true,previewProbe});
 }
 if(scope==='all'||scope==='analytics'){
 const campaigns=await readCampaigns({},ctx),metrics=await readMetrics({days:7},ctx);
 if(!Array.isArray(campaigns.promos)||!Array.isArray(metrics.rows)||!Number.isSafeInteger(campaigns.audience))throw Error('ADMIN_CAMPAIGNS_INVALID');
 const coverage=await backfillAdminIdentity(configuredUsers(cfg,policy(await kv.get('economy:policy:v1',{consistent:true}))));
 const directory=await readDirectory({query:String(ids[0]),page:0},ctx),card=await readUserCard({target:ids[0]},ctx);
 if(directory.count!==1||card.user.id!==ids[0]||!Array.isArray(card.wallet))throw Error('ADMIN_DIRECTORY_INVALID');
 const analytics=await readAnalytics({days:7},ctx),report=await checkReport({days:7},ctx);
 if(analytics.trend.length!==7||!report.ready||report.bytes<1000)throw Error('ADMIN_REPORT_INVALID');
  Object.assign(out,{campaignsReady:true,metricsReady:true,directoryReady:true,analyticsReady:true,reportReady:report.ready,identityCoverage:coverage});
 }
 if(scope==='all'||scope==='lab'){
 const settings=await readStudioSettings({},ctx);
 if(settings.tariffs.length!==4||settings.styles.length!==7||typeof settings.effectiveModel!=='string')throw Error('ADMIN_SETTINGS_INVALID');
 const lab=await adminLab({action:'lab_state'},ctx),preview=await adminLab({action:'lab_preview',style:'magic',preset:'auto',intensity:'medium',details:'',extra:'',compareStyle:false,modelA:settings.effectiveModel,modelB:settings.effectiveModel},ctx);
 if(!Array.isArray(lab.styles)||lab.styles.length<8||lab.styles.length>20||!Array.isArray(lab.collection)||!Number.isSafeInteger(lab.catalogVersion)||preview.samePrompt!==true||!preview.promptA.includes('IDENTITY LOCK'))throw Error('ADMIN_LAB_INVALID');
  const variants=await adminLab({action:'lab_style_stats',days:30},ctx);
  if(!Array.isArray(variants.rows)||lab.collection.some(x=>!Number.isInteger(x.price)||x.price<1||x.price>5||typeof x.exclusive!=='boolean'))throw Error('STYLE_PRICING_INVALID');
  Object.assign(out,{styleRegistryReady:true,styleRegistryVersion:lab.catalogVersion,styleCollectionCount:lab.collection.length,settingsReady:true,labReady:true,stylePricingReady:true,styleStatsReady:true});
 }
 if(scope==='all'||scope==='ops'){
 const quality=await adminQuality({action:'quality_list',filter:'open'},ctx);
 if(!Array.isArray(quality.rows)||!Number.isSafeInteger(quality.count)||!quality.automatic||!Number.isSafeInteger(quality.automatic.settings.limit)||!Array.isArray(quality.automatic.rows))throw Error('ADMIN_QUALITY_INVALID');
 const notice=await adminNotices({action:'notice_list'},ctx),scheduler=await runAdminNotices({dryRun:true});
 if(!Array.isArray(notice.rows)||!Number.isSafeInteger(notice.unread)||scheduler.sent!==0)throw Error('ADMIN_NOTICE_INVALID');
 const staff=await adminStaff({action:'staff_list'},ctx),tech=await supportErrors({},ctx);
 if(!staff.owners.includes(ids[0])||!Array.isArray(staff.staff)||!Array.isArray(tech.errors))throw Error('ADMIN_STAFF_INVALID');
  Object.assign(out,{qualityReady:true,noticeReady:true,staffReady:true});
 }
 if(!Object.keys(out).length)throw Error('ADMIN_CHECK_SCOPE_INVALID');
 return out;
}
