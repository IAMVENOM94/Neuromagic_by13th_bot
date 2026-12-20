// Read-only sales are matched to the actual credited wallet event. Monetary
// units remain separate. Use Moscow calendar dates and wallet credit timestamp.
export const PERIODS=Object.freeze([1,7,30,0]);
export const ERROR_TTL_MS=30*86400000;
export function salesWindow(days,now=Date.now()){
 if(!PERIODS.includes(days))throw Error('INVALID_PERIOD');
 const day=Math.floor((now+10800000)/86400000)*86400000-10800000;
 return {since:days===0?0:day-(days-1)*86400000,until:now};
}
const stars="SELECT 'stars' AS channel,o.package_id,o.user_id,o.stars AS amount,o.credits,w.created_at AS credited_at,w.id AS event_id FROM payment_orders o JOIN payment_receipts r ON r.order_id=o.id JOIN wallet_events w ON w.id='purchase:stars:'||o.id AND w.reference=r.charge_id AND w.user_id=o.user_id AND w.delta=o.credits AND w.kind='purchase' AND w.source='stars' WHERE o.status='paid' AND r.status='verified' AND r.user_id=o.user_id AND r.currency='XTR' AND r.stars=o.stars AND r.credits=o.credits";
const rub="SELECT 'rub' AS channel,o.package_id,o.user_id,o.amount_minor AS amount,o.credits,w.created_at AS credited_at,w.id AS event_id FROM external_orders o JOIN external_receipts r ON r.order_id=o.id JOIN wallet_events w ON w.id='purchase:rub:'||o.id AND w.reference=r.provider_payment_id AND w.user_id=o.user_id AND w.delta=o.credits AND w.kind='purchase' AND w.source='rub' WHERE o.status='paid' AND r.status='verified' AND r.amount_minor=o.amount_minor AND o.currency='RUB' AND r.currency=o.currency AND r.provider=o.provider";
export const VERIFIED_PURCHASES=stars+' UNION ALL '+rub;
const paid='('+VERIFIED_PURCHASES+') AS paid';
export const SALES_GROUP_SQL="SELECT channel,package_id,count(*) AS purchases,coalesce(sum(amount),0) AS amount,coalesce(sum(credits),0) AS credits FROM "+paid+" WHERE credited_at BETWEEN :since AND :until GROUP BY channel,package_id ORDER BY channel,package_id";
export const SALES_RECENT_SQL="SELECT channel,package_id,user_id,amount,credits,credited_at FROM "+paid+" WHERE credited_at BETWEEN :since AND :until ORDER BY credited_at DESC,user_id DESC LIMIT 20";
export const ERROR_INSERT_SQL="INSERT INTO generation_errors(id,user_id,mid,code,created_at) VALUES(:id,:uid,:mid,:code,:now) ON CONFLICT(id) DO NOTHING";
export const ERROR_PRUNE_SQL="DELETE FROM generation_errors WHERE created_at<:since";
export const ERROR_RECENT_SQL="SELECT user_id,mid,code,created_at FROM generation_errors WHERE created_at>=:since ORDER BY created_at DESC LIMIT 30";
export const ERROR_COUNT_SQL="SELECT count(*) AS n FROM generation_errors WHERE created_at>=:since";
export function errorEntry(uid,mid,code,now=Date.now()){
 if(!Number.isSafeInteger(uid)||uid<=0||!Number.isSafeInteger(now)||now<0||typeof mid!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(mid))return null;
 return {':id':uid+':'+mid,':uid':uid,':mid':mid,':code':typeof code==='string'&&/^[A-Z0-9_]{1,120}$/.test(code)?code:'UNKNOWN',':now':now};
}
export function normalizePauseAudit(raw){
 const a=raw?.pauseAudit;
 if(!a||!Number.isSafeInteger(a.version)||a.version<1||!Number.isSafeInteger(a.at)||a.at<0||!Number.isSafeInteger(a.admin)||a.admin<0||!['bot','miniapp','maintenance'].includes(a.source))return {version:0};
 return {version:a.version,at:a.at,admin:a.admin,source:a.source};
}
export function pauseView(p){return {paused:p.paused===true,cap:p.cap, budgetCents:p.budgetCents,audit:normalizePauseAudit(p)};}
export function changePause(p,desired,{admin=0,source='maintenance',now=Date.now(),expectedVersion,expectedPaused}={}){
 if(typeof desired!=='boolean'||!Number.isSafeInteger(admin)||admin<0||!['bot','miniapp','maintenance'].includes(source)||!Number.isSafeInteger(now))throw Error('PAUSE_INVALID');
 const audit=normalizePauseAudit(p);
 if(source==='miniapp'&&(!Number.isSafeInteger(expectedVersion)||typeof expectedPaused!=='boolean'||admin<=0))throw Error('PAUSE_INVALID');
 // An exact already-applied action is harmless, but stale opposing actions
 // must not overwrite a newer operator decision.
 if(expectedVersion!==undefined&&(expectedVersion!==audit.version||expectedPaused!==p.paused))throw Error('PAUSE_STALE');
 if(p.paused===desired)return p;
 return {...p,paused:desired,pauseAudit:{version:audit.version+1,at:now,admin,source}};
}
export function summarizeSales(rows){
 const out={stars:{purchases:0,amount:0,credits:0},rub:{purchases:0,amount:0,credits:0},testStars:{purchases:0,amount:0,credits:0},testRub:{purchases:0,amount:0,credits:0}};
 const packages=[];
 for(const r of rows){
  if(!['stars','rub'].includes(r.channel)||typeof r.package_id!=='string'||![r.purchases,r.amount,r.credits].every(x=>Number.isSafeInteger(x)&&x>=0))throw Error('SALES_DATA_INVALID');
  const test=/test|trial/i.test(r.package_id),key=test?(r.channel==='stars'?'testStars':'testRub'):r.channel;
  for(const k of ['purchases','amount','credits'])out[key][k]+=r[k];
  packages.push({channel:r.channel,package:r.package_id,purchases:r.purchases,amount:r.amount,credits:r.credits,test});
 }
 return {...out,packages};
}

// Consolidated analytics (Serverless module quota).
const commercial="instr(lower(package_id),'test')=0 AND instr(lower(package_id),'trial')=0";
const purchases="WITH purchases AS ("+VERIFIED_PURCHASES+"), commercial AS (SELECT * FROM purchases WHERE "+commercial+" AND credited_at<=:until) ";
const day="CAST((credited_at+10800000)/86400000 AS INTEGER)";
export const TREND_SQL=purchases+"SELECT "+day+" AS day,channel,count(*) AS purchases,sum(amount) AS amount,sum(credits) AS credits FROM commercial WHERE credited_at>=:since GROUP BY day,channel ORDER BY day";
export const MONTH_TREND_SQL=purchases+"SELECT strftime('%Y-%m',(credited_at+10800000)/1000,'unixepoch') AS month,channel,count(*) AS purchases,sum(amount) AS amount,sum(credits) AS credits FROM commercial WHERE credited_at>=:since GROUP BY month,channel ORDER BY month";
export const REPEAT_PURCHASE_SQL=purchases+"SELECT count(*) AS buyers,coalesce(sum(CASE WHEN lifetime>=2 THEN 1 ELSE 0 END),0) AS repeat_buyers FROM (SELECT user_id,count(*) AS lifetime,sum(CASE WHEN credited_at>=:since THEN 1 ELSE 0 END) AS in_period FROM commercial GROUP BY user_id HAVING in_period>0)";
const generationDays="WITH activity AS (SELECT DISTINCT substr(id,1,instr(id,':')-1) AS uid,CAST((created_at+10800000)/86400000 AS INTEGER) AS day FROM generation_metrics WHERE delivered=1 AND created_at<=:until AND instr(id,':')>1), firsts AS (SELECT uid,min(day) AS first_day FROM activity GROUP BY uid) ";
export const REPEAT_GENERATION_SQL=generationDays+"SELECT count(*) AS active,coalesce(sum(CASE WHEN active_days>=2 THEN 1 ELSE 0 END),0) AS returning_users FROM (SELECT uid,count(*) AS active_days FROM activity WHERE day>=:firstday GROUP BY uid)";
export const D7_SQL=generationDays+"SELECT count(*) AS eligible,coalesce(sum(CASE WHEN EXISTS(SELECT 1 FROM activity a WHERE a.uid=f.uid AND a.day=f.first_day+7) THEN 1 ELSE 0 END),0) AS returned FROM firsts f WHERE f.first_day>=:firstday AND f.first_day+7<:today";
export const METRIC_START_SQL="SELECT min(created_at) AS first_at FROM generation_metrics WHERE delivered=1";
export const ACTIVATION_SQL=`WITH first_generation AS (
 SELECT substr(id,1,instr(id,':')-1) AS uid,min(created_at) AS first_at FROM generation_metrics
 WHERE delivered=1 AND instr(id,':')>1 AND created_at<=:until GROUP BY uid
 ) SELECT count(*) AS firsts FROM first_generation WHERE first_at>=:since`;
export const SERVICE_USAGE_SQL=`SELECT coalesce(s.mode,'unknown') AS mode,m.style,count(*) AS terminal,sum(m.delivered) AS delivered
 FROM generation_metrics m LEFT JOIN generation_services s ON s.id=m.id
 WHERE m.created_at BETWEEN :since AND :until GROUP BY coalesce(s.mode,'unknown'),m.style ORDER BY delivered DESC,m.style`;
export const COMMERCIAL_WALLET_SQL=`SELECT kind,source,count(*) AS events,sum(delta) AS credits FROM wallet_events
 WHERE created_at BETWEEN :since AND :until AND kind IN ('purchase','generation','preflight_restore','quality_compensation','payment_refund')
 GROUP BY kind,source ORDER BY kind,source`;
export const PAYMENT_RECONCILIATION_SQL=`WITH verified AS (${VERIFIED_PURCHASES}), orders AS (
 SELECT 'stars' AS channel,id,status,created_at FROM payment_orders UNION ALL
 SELECT 'rub' AS channel,id,status,created_at FROM external_orders
 ) SELECT o.channel,CASE
  WHEN v.event_id IS NOT NULL THEN 'credited'
  WHEN o.status='paid' OR o.status LIKE 'approved:%' THEN 'unconfirmed'
  WHEN o.status IN ('issued','pending','cancelled','expired','failed') THEN o.status
  ELSE 'other' END AS state,count(*) AS count
 FROM orders o LEFT JOIN verified v ON v.event_id='purchase:'||o.channel||':'||o.id
 WHERE o.created_at BETWEEN :since AND :until GROUP BY o.channel,state`;
export const API_COST_SQL=`SELECT count(*) AS measured_calls,count(c.id) AS priced_calls,sum(c.rub_minor) AS known_rub_minor
 FROM generation_metrics m LEFT JOIN generation_costs c ON c.id=m.id
 WHERE m.created_at BETWEEN :since AND :until`;
export function apiEconomics(row,rubMinor,wallet,stars=0){
 const cost=row.measured_calls>0&&row.measured_calls===row.priced_calls?row.known_rub_minor:null;
 return {measuredCalls:row.measured_calls,pricedCalls:row.priced_calls,knownRubMinor:row.known_rub_minor??null,
  rubBeforeFees:cost!==null&&!stars&&!wallet.some(w=>w.kind==='payment_refund')?rubMinor-cost:null};
}
// Reconciled costs are entered in RUB, not estimated from tokens.
// Bounded CSV-like rows are already matched by the owner to recorded generation IDs.
export function parseApiCostImport(text,source){
 if(typeof text!=='string'||text.length>10000||typeof source!=='string')throw Error('COST_INVALID');
 source=source.trim();
 if(!source||source.length>80||/[\u0000-\u001f\u007f]/.test(source))throw Error('COST_INVALID');
 const rows=text.replace(/^\uFEFF/,'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 if(rows[0]?.toLowerCase()==='id;rub')rows.shift();
 if(rows.length<1||rows.length>50)throw Error('COST_INVALID');
 const seen=new Set(),entries=[];
 for(const line of rows){
  const m=/^([1-9]\d{0,15}:[A-Za-z0-9_-]{1,100});\s*(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(line);
  if(!m||!Number.isSafeInteger(Number(m[1].split(':')[0]))||seen.has(m[1]))throw Error('COST_INVALID');
  const rubMinor=Number(m[2])*100+Number((m[3]||'').padEnd(2,'0'));
  if(!Number.isSafeInteger(rubMinor)||rubMinor>100000000)throw Error('COST_INVALID');
  seen.add(m[1]);entries.push({id:m[1],rubMinor,source});
 }
 return entries;
}
export function apiCostImportSql(entries){
 if(!Array.isArray(entries)||!entries.length||entries.length>50)throw Error('COST_INVALID');
 const params={},values=entries.map((e,i)=>{
  params[':id'+i]=e.id;params[':cost'+i]=e.rubMinor;params[':source'+i]=e.source;
  return '(:id'+i+',:cost'+i+',:source'+i+')';
 });
 const withRows='WITH incoming(id,rub_minor,source) AS (VALUES '+values.join(',')+') ';
 // A conflicting or unknown ID blocks the entire single SQLite statement.
 // Existing identical records are safe to replay; never overwrite a settled cost.
 const flags="SELECT i.id,i.rub_minor,i.source,CASE WHEN m.id IS NULL THEN 'unknown' WHEN c.id IS NULL THEN 'new' WHEN c.rub_minor=i.rub_minor AND c.source=i.source THEN 'same' ELSE 'conflict' END AS state FROM incoming i LEFT JOIN generation_metrics m ON m.id=i.id LEFT JOIN generation_costs c ON c.id=i.id";
 return {params,preview:withRows+flags+' ORDER BY i.id',
  commit:withRows+", checked AS ("+flags+") INSERT INTO generation_costs(id,rub_minor,source) SELECT id,rub_minor,source FROM checked WHERE state='new' AND NOT EXISTS (SELECT 1 FROM checked WHERE state IN ('unknown','conflict')) ON CONFLICT(id) DO NOTHING"};
}
export const API_COST_MISSING_SQL=`SELECT m.id,m.style,m.status,m.created_at,m.base_tokens,m.image_tokens
 FROM generation_metrics m LEFT JOIN generation_costs c ON c.id=m.id
 WHERE c.id IS NULL AND m.created_at BETWEEN :since AND :until
 AND (:at IS NULL OR m.created_at<:at OR (m.created_at=:at AND m.id<:id))
 ORDER BY m.created_at DESC,m.id DESC LIMIT 51`;
const ref=purchases+" , cohort AS (SELECT r.user_id,r.referrer_id,r.created_at,CASE WHEN EXISTS(SELECT 1 FROM commercial c WHERE c.user_id=r.user_id AND c.credited_at>=r.created_at) THEN 1 ELSE 0 END AS buyer FROM referral_users r WHERE r.created_at BETWEEN :since AND :until), bonuses AS (SELECT user_id,sum(delta) AS earned FROM wallet_events WHERE kind='referral_bonus' AND source='referral' AND created_at BETWEEN :since AND :until GROUP BY user_id) ";
export const REF_SUMMARY_SQL=ref+"SELECT count(*) AS registered,coalesce(sum(CASE WHEN referrer_id>0 THEN 1 ELSE 0 END),0) AS invited,coalesce(sum(CASE WHEN referrer_id>0 THEN buyer ELSE 0 END),0) AS buyers,(SELECT coalesce(sum(earned),0) FROM bonuses) AS bonuses FROM cohort";
export const REF_LEADERS_SQL=ref+"SELECT c.referrer_id,count(*) AS invited,sum(c.buyer) AS buyers,coalesce((SELECT b.earned FROM bonuses b WHERE b.user_id=c.referrer_id),0) AS bonuses FROM cohort c WHERE c.referrer_id>0 GROUP BY c.referrer_id ORDER BY buyers DESC,invited DESC,c.referrer_id LIMIT 20";
export const dayIndex=t=>Math.floor((t+10800000)/86400000);
export function reportWindow(days,now=Date.now()){
 const {since,until}=salesWindow(days,now);
 return {since,until,firstday:dayIndex(since),today:dayIndex(now)};
}
export function normalizeTrend(rows,days,now=Date.now()){
 const window=reportWindow(days,now),by=new Map();
 function item(key){if(!by.has(key))by.set(key,{date:key,stars:0,rubMinor:0,purchases:0,credits:0});return by.get(key);}
 if(days!==0)for(let d=window.firstday;d<=window.today;d++)item(new Date(d*86400000).toISOString().slice(0,10));
 for(const r of rows){
  const key=days===0?r.month:new Date(r.day*86400000).toISOString().slice(0,10);
  if(!/^\d{4}-\d{2}(?:-\d{2})?$/.test(key)||!['stars','rub'].includes(r.channel)||![r.amount,r.purchases,r.credits].every(x=>Number.isSafeInteger(x)&&x>=0))throw Error('TREND_INVALID');
  const x=item(key);x[r.channel==='stars'?'stars':'rubMinor']+=r.amount;x.purchases+=r.purchases;x.credits+=r.credits;
 }
 // Fill missing months only between first recorded month and today. No invented earlier history.
 if(days===0&&by.size){
  const first=[...by.keys()].sort()[0],end=new Date(now+10800000).toISOString().slice(0,7);
  let y=Number(first.slice(0,4)),m=Number(first.slice(5,7));
  for(let n=0;n<1200;n++){const key=String(y).padStart(4,'0')+'-'+String(m).padStart(2,'0');if(key>end)break;item(key);if(++m===13){m=1;y++;}}
 }
 return [...by.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
export function ratio(n,d){return d>0?Math.round(n/d*1000)/10:null;}

// Small deterministic XLSX writer: OOXML with uncompressed ZIP entries.
// No external libraries or network; all values are numbers or inline strings.
const xml=s=>String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
const encoder=s=>{const out=[];for(const c of s){const p=c.codePointAt(0);if(p<128)out.push(p);else if(p<2048)out.push(192|p>>6,128|p&63);else if(p<65536)out.push(224|p>>12,128|p>>6&63,128|p&63);else out.push(240|p>>18,128|p>>12&63,128|p>>6&63,128|p&63);}return Uint8Array.from(out);};
const crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function zip(entries){
 const local=[],central=[];let offset=0,centralSize=0;
 for(const [name,value] of entries){
  const n=encoder(name),b=encoder(value),crc=crc32(b);
  const a=new Uint8Array(30+n.length),v=new DataView(a.buffer);
  v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(12,33,true);v.setUint32(14,crc,true);v.setUint32(18,b.length,true);v.setUint32(22,b.length,true);v.setUint16(26,n.length,true);a.set(n,30);
  const c=new Uint8Array(46+n.length),w=new DataView(c.buffer);
  w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint16(8,0x800,true);w.setUint16(14,33,true);w.setUint32(16,crc,true);w.setUint32(20,b.length,true);w.setUint32(24,b.length,true);w.setUint16(28,n.length,true);w.setUint32(42,offset,true);c.set(n,46);
  local.push(a,b);central.push(c);offset+=a.length+b.length;centralSize+=c.length;
 }
 const e=new Uint8Array(22),d=new DataView(e.buffer);d.setUint32(0,0x06054b50,true);d.setUint16(8,entries.length,true);d.setUint16(10,entries.length,true);d.setUint32(12,centralSize,true);d.setUint32(16,offset,true);
 const out=new Uint8Array(offset+centralSize+22);let p=0;for(const b of [...local,...central,e]){out.set(b,p);p+=b.length;}return out;
}
const head='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships',pkg='http://schemas.openxmlformats.org/package/2006/relationships';
function column(i){let s='';for(i++;i;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s;}
function sheetXml(rows){
 const width=Math.max(1,...rows.map(r=>r.length));
 const cols=Array.from({length:width},(_,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+(i===0?36:20)+'" customWidth="1"/>').join('');
 const data=rows.map((r,i)=>'<row r="'+(i+1)+'">'+r.map((v,j)=>{if(v===null||v===undefined)return '';const pos=column(j)+(i+1),style=i===0?' s="1"':'';return typeof v==='number'&&Number.isFinite(v)?'<c r="'+pos+'"'+style+'><v>'+v+'</v></c>':'<c r="'+pos+'" t="inlineStr"'+style+'><is><t xml:space="preserve">'+xml(v)+'</t></is></c>';}).join('')+'</row>').join('');
 return head+'<worksheet xmlns="'+ns+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+cols+'</cols><sheetData>'+data+'</sheetData></worksheet>';
}
export function createXlsx(sheets){
 if(!Array.isArray(sheets)||!sheets.length||sheets.length>10)throw Error('XLSX_SHEETS');
 const paths=sheets.map((s,i)=>'xl/worksheets/sheet'+(i+1)+'.xml');
 const types=head+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+paths.map(p=>'<Override PartName="/'+p+'" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>';
 const workbook=head+'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><bookViews><workbookView/></bookViews><sheets>'+sheets.map((s,i)=>'<sheet name="'+xml(s.name.slice(0,31))+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>';
 const wbRels=head+'<Relationships xmlns="'+pkg+'">'+paths.map((p,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/worksheet" Target="'+p.slice(3)+'"/>').join('')+'<Relationship Id="rId'+(paths.length+1)+'" Type="'+rel+'/styles" Target="styles.xml"/></Relationships>';
 const styles=head+'<styleSheet xmlns="'+ns+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF33294A"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
 return zip([['[Content_Types].xml',types],['_rels/.rels',head+'<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>'],['xl/workbook.xml',workbook],['xl/_rels/workbook.xml.rels',wbRels],['xl/styles.xml',styles],...sheets.map((s,i)=>[paths[i],sheetXml(s.rows)])]);
}
export function analyticsWorkbook(x,styleRows){
 const r=x.retention,f=x.referral,period=x.days===0?'Всё время':x.days+' дн.';
 return createXlsx([
 {name:'Сводка',rows:[['Показатель','Значение'],['Период (МСК)',period],['Дата формирования UTC',new Date(x.generatedAt).toISOString()],['Выручка Stars (без тестов)',x.trend.reduce((s,d)=>s+d.stars,0)],['Выручка ₽ (без тестов)',x.trend.reduce((s,d)=>s+d.rubMinor,0)/100],['Покупатели',r.buyers],['Повторные покупатели',r.repeatBuyers],['Повторные покупатели, %',r.repeatPurchaseRate],['Создатели (доставленный PNG)',r.active],['Создавали в разные дни',r.returning],['D7: доступная когорта',r.eligible],['D7: вернулись',r.returned],['D7, %',r.d7Rate],['Первая учтённая доставка UTC',r.firstRecordedAt===null?'Нет данных':new Date(r.firstRecordedAt).toISOString()],['Реферальные регистрации',f.invited],['Реферальные покупатели',f.buyers],['Реферальная конверсия, %',f.conversion],['Реферальные бонусы за период',f.bonuses],['Примечание','Брутто, без комиссий и возвратов. Расходы API не включены.'],['Удержание','По зарегистрированным доставкам, не всей истории посещений.']]},
 {name:'Динамика',rows:[['Дата / месяц МСК','Stars','Рубли','Покупки','Генерации'],...x.trend.map(d=>[d.date,d.stars,d.rubMinor/100,d.purchases,d.credits])]},
 {name:'Рефералы',rows:[['ID пригласившего','Приглашено за период','Купили без тестов','Бонусы за период'],...f.leaders.map(d=>[String(d.referrer_id),d.invited,d.buyers,d.bonuses])]},
 {name:'Генерации',rows:[['Стиль','Терминальные ответы','Готовые ответы','Доставки','Токены модели','Отчётов модели','Токены изображения','Отчётов изображения'],...styleRows.map(d=>[d.style,d.terminal,d.completed,d.delivered,d.base_reported?d.base_tokens:null,d.base_reported,d.image_reported?d.image_tokens:null,d.image_reported])]}
 ]);
}


// The feed derives from authoritative business records, not fragile hooks
// in the generation/payment critical path. Only complaint opening time needs
// its own immutable timestamp, because ratings and decisions can change.
export const NOTICE_TYPES=Object.freeze(['purchase','registration','complaint','error']);
export const NOTICE_WINDOW=30*86400000;
export const NOTICE_QUALITY_OPEN_SQL="INSERT INTO admin_quality_opened(id,opened_at) VALUES(:id,:now) ON CONFLICT(id) DO NOTHING";
const critical="(code LIKE '%INSUFFICIENT_QUOTA%' OR code LIKE '%INVALID_API_KEY%' OR code LIKE '%HTTP_401%' OR code LIKE '%HTTP_403%' OR code LIKE '%HTTP_5__%' OR code LIKE '%SUBMIT_%' OR code LIKE '%POLL_LIMIT%' OR code LIKE '%PNG_DELIVERY%' OR code LIKE '%ACCOUNT_%' OR code LIKE '%PAID_DEBIT_%' OR code LIKE '%FILE_UPLOAD_%')";
const noticeUnion="SELECT 'purchase:'||event_id AS id,'purchase' AS type,user_id,credited_at AS at,channel AS detail,package_id AS subject,amount,credits,0 AS critical FROM ("+VERIFIED_PURCHASES+") UNION ALL SELECT 'registration:'||user_id,'registration',user_id,created_at,'','',0,0,0 FROM referral_users UNION ALL SELECT 'complaint:'||q.id,'complaint',q.user_id,coalesce(o.opened_at,q.created_at),q.reason,q.mid,0,0,0 FROM quality_cases q LEFT JOIN admin_quality_opened o ON o.id=q.id WHERE q.status<>'none' UNION ALL SELECT 'error:'||id,'error',user_id,created_at,code,mid,0,0,CASE WHEN "+critical+" THEN 1 ELSE 0 END FROM generation_errors";
const noticeFrom=" FROM ("+noticeUnion+") n LEFT JOIN admin_notice_state s ON s.id=CAST(CAST(:admin AS INTEGER) AS TEXT)||':'||n.id WHERE n.at>=:since AND n.at<=:until";
const noticeFilter=" AND (:type='all' OR n.type=:type) AND (:unread=0 OR coalesce(s.read_at,0)=0)";
export const NOTICE_LIST_SQL="SELECT n.*,coalesce(s.read_at,0) AS read_at,coalesce(s.push_status,'') AS push_status"+noticeFrom+noticeFilter+" ORDER BY n.at DESC,n.id DESC LIMIT 20 OFFSET :offset";
export const NOTICE_COUNT_SQL="SELECT count(*) AS n"+noticeFrom+noticeFilter;
export const NOTICE_ONE_SQL="SELECT n.id"+noticeFrom+" AND n.id=:event";
export const NOTICE_UNREAD_SQL="SELECT count(*) AS n"+noticeFrom+" AND coalesce(s.read_at,0)=0";
export const NOTICE_READ_SQL="INSERT INTO admin_notice_state(id,read_at,push_status,push_at) VALUES(:id,:now,'',0) ON CONFLICT(id) DO UPDATE SET read_at=excluded.read_at WHERE admin_notice_state.read_at=0";
export const NOTICE_CLAIM_SQL="INSERT INTO admin_notice_state(id,read_at,push_status,push_at) VALUES(:id,0,'claimed',:now) ON CONFLICT(id) DO UPDATE SET push_status='claimed',push_at=excluded.push_at WHERE admin_notice_state.push_status=''";
export const NOTICE_SENT_SQL="UPDATE admin_notice_state SET push_status='sent' WHERE id=:id AND push_status='claimed'";
export const NOTICE_PUSH_SQL="SELECT n.*"+noticeFrom+" AND coalesce(s.push_status,'')='' AND ((n.type='purchase' AND n.at>=:purchase) OR (n.type='registration' AND n.at>=:registration) OR (n.type='complaint' AND n.at>=:complaint) OR (n.type='error' AND n.critical=1 AND n.at>=:error)) ORDER BY n.at,n.id LIMIT 10";
export const NOTICE_DAILY_SQL="SELECT type,count(*) AS n FROM ("+noticeUnion+") WHERE at>=:since AND at<:until GROUP BY type";
export const NOTICE_DAILY_METRICS_SQL="SELECT count(*) AS terminal,coalesce(sum(delivered),0) AS delivered FROM generation_metrics WHERE created_at>=:since AND created_at<:until";
export function noticePrefs(raw){
 const out={version:0,purchase:0,registration:0,complaint:0,error:0,daily:0};
 if(Number.isSafeInteger(raw?.version)&&raw.version>=0)out.version=raw.version;
 for(const k of [...NOTICE_TYPES,'daily'])if(Number.isSafeInteger(raw?.[k])&&raw[k]>0)out[k]=raw[k];
 return out;
}
export function changeNoticePrefs(raw,input,now=Date.now()){
 const p=noticePrefs(raw);
 if(input?.confirmed!==true||input.expectedVersion!==p.version||![...NOTICE_TYPES,'daily'].every(k=>typeof input[k]==='boolean'))throw Error('NOTICE_STALE');
 for(const k of [...NOTICE_TYPES,'daily'])p[k]=input[k]?(p[k]||now):0;
 p.version++;return p;
}
export function noticeDay(now=Date.now()){
 const day=Math.floor((now+10800000)/86400000)*86400000-10800000;
 return {due:now>=day+9*3600000,day:new Date(day-86400000+10800000).toISOString().slice(0,10),since:day-86400000,until:day};
}
export function noticeText(r){
 const safe=(v,limit)=>typeof v==='string'?v.replace(/[\r\n\u0000-\u001f]/g,' ').slice(0,limit):'';
 const uid=Number.isSafeInteger(r.user_id)?r.user_id:'—';
 if(r.type==='purchase')return '💳 Покупка '+safe(r.subject,32).toUpperCase()+': '+(r.detail==='stars'?r.amount+' ⭐':(r.amount/100).toFixed(2)+' ₽')+' · '+r.credits+' ген. · ID '+uid;
 if(r.type==='registration')return '👤 Первая учтённая регистрация · ID '+uid;
 if(r.type==='complaint')return '💬 Жалоба '+safe(r.detail,32)+' · ID '+uid+' · задача '+safe(r.subject,48);
 return '⚠️ '+safe(r.detail,120)+' · ID '+uid+' · задача '+safe(r.subject,48);
}
