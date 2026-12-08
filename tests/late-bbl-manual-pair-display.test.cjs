const assert=require('node:assert/strict');
const S=require('../mc8-live-sheets.js'),schema=require('../mc8-sheet-schema.js');
const {fixture,id}=require('./fixtures/late-bbl-display.cjs');
for(const primary of [false,true]){
 const d=fixture('AT4'),file=d.lateBbl.files[0],day=d.run.business_date,account=file.rows[0].account;
 file.rows=[100,50,50,100].map((amount,i)=>({company:'AT4',bank:'BBL',account,date:day,direction:'deposit',noTime:true,amount,rowNo:16+i,raw:'SYNTHETIC STM '+i}));file.row_count=4;file.outcome='review';d.lateBbl.items=[];
 d.cases=file.rows.map((row,i)=>({id:id(100+i),company:'AT4',business_date:day,run_id:d.run.id,account,direction:'ฝาก',ex_type:'missing_stm',status:'closed',system_amount:row.amount,bank_amount:null,bo_raw:'SYNTHETIC BO '+i,bo_date:day,bo_time:['21:25:00','22:05:00','22:25:00','22:59:00'][i],manual_pair_id:id(200+i),approved_by:id(900),approved_at:day+'T23:59:00Z',customer_details:{bo:{reference:'BO-'+i},source_rows:{bo:{fileId:id(3),row:30+i}}}}));
 d.lateBbl.reviews=file.rows.map((row,i)=>({source_file_id:file.id,source_row:row.rowNo,exception:{id:id(300+i),company:'AT4',business_date:day,run_id:d.run.id,account,direction:'ฝาก',ex_type:'missing_bo',status:'closed',system_amount:null,bank_amount:row.amount,stm_raw:row.raw,manual_pair_id:id(200+i),approved_by:id(900),approved_at:day+'T23:59:00Z',customer_details:{source_rows:{stm:{fileId:file.id,row:row.rowNo,noTime:true},bo:null}}}}));
 if(!primary)d.cases.push(...d.lateBbl.reviews.map(v=>v.exception));
 const remaining={...d.cases[0],id:id(999),system_amount:100,status:'open',manual_pair_id:null,approved_by:null,approved_at:null,bo_time:'23:47:00',customer_details:{source_rows:{bo:{fileId:id(3),row:99}}}};d.cases.push(remaining);
 if(primary){d.primaryResult={id:id(800),case_set:{items:[]}};d.lateBbl.primary_id=d.primaryResult.id;}
 const before=JSON.stringify(d),rows=S.rowsOf(d,'AT4');
 assert.equal(rows.length,5,'four stored pairs plus one unpaired BO, no duplicated STM review');
 assert.equal(rows.filter(r=>r.lateBblManualPair&&r.isPair).length,4);
 assert.equal(rows.filter(r=>r.lateBblUnpaired).length,0);
 assert.equal(rows.find(r=>r.case?.id===remaining.id).lateBblPending,true,'other BO stays unpaired');
 const physical=rows.filter(r=>r.pmSource).sort((a,b)=>a.pmSource.row-b.pmSource.row);
 assert.deepEqual(physical.map(r=>r.boTime.slice(-8)),['21:25:00','22:05:00','22:25:00','22:59:00']);
 const book=S.buildAuditExportSheets(rows,'AT4',day,true,schema,d.run.summary.bo_first),detail=book.find(s=>s.name===account+' ฝาก');
 assert.ok(detail);assert.equal(detail.rows.length,5);const stmCol=detail.headers.indexOf('STM/PM · ยอด');assert.deepEqual(detail.rows.slice(0,4).map(r=>Number(r[stmCol])),[100,50,50,100]);
 assert.equal(JSON.stringify(d),before,'read projection never changes source/case data');
 d.lateBbl.reviews[0].exception.approved_by=id(901);assert.equal(S.rowsOf(d,'AT4').filter(r=>r.lateBblManualPair).length,3,'different approver blocks projection');
 d.lateBbl.reviews[0].exception.approved_by=id(900);d.cases[0].status='pair_pending';assert.equal(S.rowsOf(d,'AT4').filter(r=>r.lateBblManualPair).length,3,'pending pair is not an approved match');
 d.cases[0].status='closed';d.lateBbl.reviews[0].exception.stm_raw='changed';assert.equal(S.rowsOf(d,'AT4').filter(r=>r.lateBblManualPair).length,3,'changed source row blocks projection');
}
console.log('PASS approved late BBL manual pairs: four exact stored relationships in STM order, shared web/Excel, remaining BO preserved, no input changes; pending/mismatched evidence blocked.');
