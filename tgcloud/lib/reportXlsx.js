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
