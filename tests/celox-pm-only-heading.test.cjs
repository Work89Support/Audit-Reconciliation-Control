const assert=require('node:assert/strict');
const api=require('../mc8-live-sheets.js'),schema=require('../mc8-sheet-schema.js');
global.ManualPrimary={noticeInfo:()=>''};
const company='3XB',date='2026-11-30',label='พร้อมเพย์-CLX(celox)(P2P) · ถอน';
const deposit={company,account:'CELOX',direction:'deposit',amount:100,customer:{bo:{bank:'พร้อมเพย์-CLX(celox)(P2P)'}},
 bo:{fileId:'bo',row:2,date,sec:36000},stm:{fileId:'pm-deposit',row:2,date,sec:36000}};
const pending={id:'pending-withdrawal',code:'PENDING-1',company,business_date:date,account:'CELOX',direction:'ถอน',
 status:'pending_next_day',ex_type:'cross_day',bank_amount:300,system_amount:null,stm_date:date,stm_time:'00:44:55',
 customer_details:{source_rows:{bo:null,stm:{fileId:'pm-withdrawal',row:2}}}};
(async()=>{
 for(const manual of [false,true]){
  const data={complete:true,run:{id:manual?null:'automatic',company,business_date:date,jobStatus:'completed',matched:1,summary:{match_evidence:[structuredClone(deposit)]}},
   primaryResult:manual?{id:'accepted',report:{source_files:[]},case_set:{}}:null,cases:[structuredClone(pending)]};
  const before=JSON.stringify(data),rows=api.rowsOf(data,company),rowBefore=JSON.stringify(rows),totals=api.summarize(rows);
  const groups=api.accountReviewGroups(rows),withdrawal=groups.find(g=>g.key==='unassigned-pm:CELOX:withdraw');
  assert.equal(withdrawal.label,label);assert.equal(withdrawal.labelHint,'STM/PM รอ BO');
  assert.equal(groups.indexOf(withdrawal)+1,groups.findIndex(g=>g.rows.some(r=>r.isPair&&r.direction==='deposit')),'withdrawal is adjacent to CELOX deposit without merging the rows');
  assert.equal(withdrawal.rows.length,1);assert.equal(withdrawal.rows[0].boAmount,null);assert.equal(withdrawal.rows[0].pmAmount,300);
  assert.equal(withdrawal.rows[0].case.id,pending.id);assert.equal(withdrawal.rows[0].case.status,'pending_next_day');
  assert.deepEqual(api.filter(rows,'all','all','all',withdrawal.key),withdrawal.rows);
  assert.deepEqual(api.summarize(groups.flatMap(g=>g.rows)),totals);
  assert.equal(api.summarize(withdrawal.rows).matchedCount,0);assert.equal(api.summarize(withdrawal.rows).boCount,0);
  assert.equal(JSON.stringify(rows),rowBefore);assert.equal(JSON.stringify(data),before);
  const sheets=api.buildAuditExportSheets(rows,company,date,true,schema),summary=sheets.find(s=>s.name==='สรุป'),line=summary.rows.find(r=>r[1]===label);
  assert(line);assert.equal(line[3],1);assert.equal(line[4],300);assert.equal(line[5],0);assert.match(line[8],/STM\/PM รอ BO/);
  assert.match(line[0],/ถอน/);assert.equal(new Set(sheets.map(s=>s.name)).size,sheets.length);
  const nodes=new Map(),host={innerHTML:'',querySelector(s){if(!nodes.has(s))nodes.set(s,{});return nodes.get(s);},querySelectorAll(){return [];}};
  api.mount(host,{company,date,signedIn:()=>true,load:async()=>data});await new Promise(r=>setImmediate(r));
  assert(host.innerHTML.includes(label));assert.match(host.innerHTML,/unassigned-pm:CELOX:withdraw/);assert.match(host.innerHTML,/<small class="sub">STM\/PM รอ BO<\/small>/);
  assert(!host.innerHTML.includes('STM/PM ไม่มี BO · CELOX · ถอน'));
 }
 // A real BO withdrawal, when supplied, remains the owner of the same PM row.
 const real={key:'pair',company,account:'CELOX',boAccountLabel:'BO account chosen by source',direction:'withdraw',isPair:true,boAmount:300,pmAmount:300,boDate:date,pmDate:date,bo:{reference:'real'},pm:{reference:'pm'}};
 assert.equal(api.accountReviewGroups([real])[0].label,'BO account chosen by source · ถอน');
 for(const other of api.COMPANIES.filter(c=>c!==company)){
  const rows=api.rowsOf({run:{summary:{}},cases:[{...structuredClone(pending),company:other}]},other);
  assert.equal(api.accountReviewGroups(rows)[0].label,'STM/PM ไม่มี BO · CELOX · ถอน','3XB display alias must not leak into other companies');
 }
 console.log('PASS 3XB CELOX PM-only withdrawal heading: manual/auto screen and Excel, missing-BO hint, orphan key and case retained, no match/amount/status mutation, real BO and other companies unchanged.');
})().catch(e=>{console.error(e);process.exitCode=1;});
