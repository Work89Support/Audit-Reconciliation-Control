const assert=require('node:assert/strict');
const {fixture}=require('./fixtures/late-bbl-display.cjs');
const L=require('../late-bbl-display.js'),S=require('../mc8-live-sheets.js'),schema=require('../mc8-sheet-schema.js');
for(const [company,total,linked] of [['AT4',22,9],['SK8',14,14]]){
 const data=fixture(company),before=JSON.stringify(data),rows=S.rowsOf(data,company),late=rows.filter(r=>r.lateBbl);
 assert.equal(late.length,total,'each physical statement row appears once');
 assert.equal(late.filter(r=>r.lateBblResolved).length,linked);
 assert.equal(late.filter(r=>r.lateBblUnpaired).length,total-linked);
 assert.equal(S.summarize(rows).pmCount,total,'repeated descriptions/amounts must not collapse distinct source rows');
 assert.equal(S.summarize(rows).boCount,data.cases.length,'supplementary STM never adds BO');
 assert.equal(S.summarize(rows).pmCents,data.lateBbl.files[0].rows.reduce((n,r)=>n+r.amount*100,0));
 assert.equal(rows.filter(r=>r.isPair).length,linked,'only persisted resolution links can become display pairs');
 assert.ok(late.filter(r=>r.lateBblUnpaired).every(r=>!r.case&&!S.canOpenRealCase(r,true)));
 assert.ok(late.filter(r=>r.lateBblResolved).every(r=>r.case.status==='closed'&&!S.canOpenRealCase(r,true)));
 assert.ok(rows.filter(r=>r.lateBblPending&&r.case.status==='open').every(r=>S.canOpenRealCase(r,true)));
 assert.equal(JSON.stringify(data),before,'stored primary, cases, amounts and source evidence are immutable');
 const groups=S.accountReviewGroups(rows);assert.equal(groups.length,2,'same BO account pages, split deposit/withdrawal');
 const sheets=S.buildAuditExportSheets(rows,company,data.run.business_date,true,schema,data.run.summary.bo_first);
 assert.ok(!sheets.some(s=>s.name==='รอ STM'),'arrived BBL must not remain in missing-file sheet');
 const ledger=sheets.find(s=>s.name==='หลักฐาน BBL ภายหลัง');assert.equal(ledger.rows.length,total);
 assert.equal(ledger.rows.filter(r=>r[7]==='ผูกกับเคสเดิมที่ปิดแล้ว').length,linked);
 const detail=sheets.filter(s=>!['ข้อมูลทั้งหมด','สรุป','หลักฐาน BBL ภายหลัง'].includes(s.name));
 assert.equal(detail.flatMap(s=>s.rows).length,rows.length,'account exports are a disjoint row partition');
 assert.equal(S.summarize(S.rowsOf(data,company)).pmCount,total,'repeated reads never accumulate overlay rows');
 assert.equal(data.run.matched,5,'primary matching count stays original');
}
const baseline=fixture(),baseRows=S.rowsOf({...baseline,lateBbl:null},'AT4');
for(const mutate of [
 d=>d.lateBbl.company='SK8',d=>d.lateBbl.business_date='2026-10-03',d=>d.lateBbl.run_id='different',
 d=>d.lateBbl.primary_id='different',d=>d.lateBbl.files[0].row_count--,
 d=>d.lateBbl.files[0].rows[0].date='2026-10-03',d=>d.lateBbl.files[0].rows[0].company='SK8',
 d=>d.lateBbl.files[0].rows[1].rowNo=d.lateBbl.files[0].rows[0].rowNo,
 d=>d.lateBbl.files[0].rows[0].amount='not-a-number',d=>d.lateBbl.files[0].rows[0].raw='',
 d=>d.lateBbl.files={},d=>d.lateBbl.items={},d=>d.lateBbl.files[0].rows[0].direction='constructor'
]){const d=structuredClone(baseline);mutate(d);assert.ok(L.evidence(d,'AT4').error);assert.equal(L.project(d,baseRows,'AT4').filter(r=>r.lateBbl).length,0);}
for(const mutate of [
 d=>d.lateBbl.items[0].exception_id='wrong-case',d=>d.lateBbl.items[0].source_row=999,
 d=>d.lateBbl.items[0].evidence.raw='different source',d=>d.cases[0].status='open',
 d=>d.lateBbl.items.push({...d.lateBbl.items[0]}),d=>d.cases[0].late_bbl_source_file_id='wrong-file'
]){const d=structuredClone(baseline);mutate(d);const rows=S.rowsOf(d,'AT4');assert.equal(rows.filter(r=>r.lateBblResolved).length,8);assert.equal(S.summarize(rows).pmCount,22);}
const manual=fixture();manual.primaryResult={id:'accepted-manual',case_set:{items:[]}};manual.lateBbl.primary_id='accepted-manual';
assert.equal(S.rowsOf(manual,'AT4').filter(r=>r.lateBblResolved).length,9,'same persisted evidence works for an accepted manual primary');
const unrelated=fixture();unrelated.run.summary.bo_first.missing.push({company:'AT4',kind:'STM',identity:'9876543210',direction:'withdraw',rows:1,amount:100});
const unrelatedSheets=S.buildAuditExportSheets(S.rowsOf(unrelated,'AT4'),'AT4',unrelated.run.business_date,true,schema,unrelated.run.summary.bo_first);
assert.equal(unrelatedSheets.find(s=>s.name==='รอ STM').rows.length,1,'do not hide another account waiting for STM');
console.log('PASS late BBL display/export: AT4/SK8 physical rows, saved links only, repeated values, immutable primary/cases, manual primary, source guards and unrelated waiting accounts.');
