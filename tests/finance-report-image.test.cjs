const assert=require('node:assert/strict'),fs=require('node:fs');
global.FinanceReport=require('../finance-report.js');const F=global.FinanceReport,B=require('../finance-bo-analysis.js'),I=require('../finance-report-image.js');
const companies=['3XB','AT4','FR8','MC8','MR9','PS8','SK8','UFABET7M','UR9'],days=F.dates('2026-11-01','2026-11-30'),rows=days.flatMap((date,i)=>companies.map((company,j)=>({company,date,scopeKey:company+'|'+date,complete:i<17,deposit:i===29&&j===8?null:100.15,withdraw:i===29&&j===8?null:200.25,count:3,expected:3,deposits:1,withdrawals:2,reason:'ตรวจจำนวนอ้างอิงและเวอร์ชันต้นทาง ยังไม่ถือว่ารายงานครบทุกแถว',source_mode:'legacy_reconciliation_reference',hours:[{hour:21,count:3}],channels:[],user_keys:[]})));
const d={companies,from:days[0],to:days.at(-1),boRows:rows,bo:{rows},previous:{from:'2026-10-02',to:'2026-10-31'},equalDays:true};
const v=B.view(d,'overview'),m=v.model,coverage=I.coverageSheet(m),sheets=[...v.sheets,coverage],pages=I.tablePages(sheets);
assert.equal(coverage.rows.length,270);assert.equal(coverage.rows.filter(r=>r[2]==='ผ่านเกณฑ์ครบ').length,153);assert.match(coverage.rows.at(-1)[2],/ยังไม่มี/);
assert.ok(pages.length>40);assert.equal(new Set(pages.map(p=>p.name)).size,pages.length);
for(let si=0;si<sheets.length;si++){
 const sheet=sheets[si],pp=pages.filter(p=>p.table===si+1),seen=new Map();
 for(const p of pp){assert.ok(p.height<2200);assert.ok(p.end-p.start<=24);assert.equal(p.total,pages.length);for(let row=p.start;row<p.end;row++)for(const col of p.columns)seen.set(row+'|'+col,(seen.get(row+'|'+col)||0)+1);const svg=I.tableSvg(p,{scope:companies.join(', '),period:F.periodLabel(d.from,d.to)});assert.doesNotMatch(svg,/NaN|Infinity|foreignObject|<script|<image/);}
 for(let row=0;row<sheet.rows.length;row++)for(let col=0;col<sheet.headers.length;col++){const n=seen.get(row+'|'+col);assert.ok(n>0,'No omitted cell '+si+' '+row+' '+col);if(col>=2||sheet.headers.length<=8)assert.equal(n,1,'Only identity columns repeat between parts');}
}
const svg=I.summarySvg(m,{analysis:v.analysis,readAt:'4 ธ.ค. 2026 11:01 น.',exportedAt:'4 ธ.ค. 2026 11:02 น.'});
for(const c of companies)assert.ok(svg.includes(c));for(const t of ['153 / 270','117','2026-11-01 00:00','2026-11-30 23:59','21:00','ไม่ใช่รายได้หรือกำไร','26,940.35','53,867.25','-26,926.90'])assert.ok(svg.includes(t),t);
assert.ok(Number(svg.match(/height="(\d+)"/)[1])<2200);assert.doesNotMatch(svg,/NaN|Infinity|foreignObject|<script|<image|user_keys/);
assert.equal(I.tablePages([{name:'ว่าง',headers:['คอลัมน์'],rows:[]}]).length,1);
assert.match(I.tableSvg(I.tablePages([{name:'<img>',headers:['หัว'],rows:[['<script>&"']]}])[0]),/&lt;script&gt;&amp;&quot;/);
const ui=fs.readFileSync('finance-executive.js','utf8');assert.match(ui,/task.optional/);assert.match(ui,/completePng/);assert.match(ui,/currentView!==capturedView/);assert.doesNotMatch(ui,/acceptBoReport\(/);console.log('PASS finance PNG: 270 company-days, every cell exported once except repeated identity, bounded pages, negative amounts, coverage reasons, date scope, masking and cancellation guards');
