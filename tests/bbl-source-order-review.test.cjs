const assert=require('node:assert/strict');
const S=require('../mc8-live-sheets.js'),schema=require('../mc8-sheet-schema.js');
const {fixture,id}=require('./fixtures/late-bbl-display.cjs');
for(const manual of [false,true]){
 const d=fixture('SK8'),day=d.run.business_date,file=d.lateBbl.files[0],account=file.rows[0].account;
 file.rows=[50,1500,100].map((amount,i)=>({company:'SK8',bank:'BBL',account,date:day,direction:'deposit',noTime:true,amount,rowNo:[29,36,37][i],raw:`SYNTHETIC ROW ${i} ${amount}`,balance:1000+amount}));file.row_count=3;file.outcome='review';
 d.cases=[50,1500,100,100].map((amount,i)=>({id:id(100+i),code:'SYNTHETIC-'+i,company:'SK8',business_date:day,run_id:d.run.id,account,direction:'ฝาก',system_amount:amount,bank_amount:null,ex_type:'missing_stm',status:i===3?'open':'closed',bo_date:day,bo_time:['00:02:00','22:25:00','22:51:00','23:39:00'][i],closure_rule:i<2?'late-bbl-exact-open-case-v1':null,late_bbl_source_file_id:i<2?file.id:null,customer_details:{bo:{bank:account,reference:'BO-'+i},source_rows:{bo:{fileId:id(3),row:i+1}}}}));
 d.lateBbl.items=file.rows.slice(0,2).map((r,i)=>({source_file_id:file.id,source_row:r.rowNo,exception_id:d.cases[i].id,amount:r.amount,account,direction:'deposit',evidence:r}));
 const r=file.rows[2],review={id:id(999),code:'BBL-REVIEW-SYNTHETIC',company:'SK8',business_date:day,run_id:d.run.id,account,direction:'ฝาก',status:'open',ex_type:'missing_bo',system_amount:null,bank_amount:100,stm_date:day,stm_raw:r.raw,customer_details:{source_rows:{stm:{fileId:file.id,row:r.rowNo,noTime:true},bo:null}}};
 d.lateBbl.reviews=[{source_file_id:file.id,source_row:r.rowNo,exception:review}];
 if(manual){d.primaryResult={id:id(800),case_set:{items:[]}};d.lateBbl.primary_id=d.primaryResult.id;}else d.cases.push(review);
 const before=JSON.stringify(d),rows=S.rowsOf(d,'SK8'),physical=rows.filter(x=>x.pmAmount!=null);
 assert.equal(physical.length,3,require('../late-bbl-display.js').evidence(d,'SK8').error||'new persisted review does not duplicate its statement occurrence');
 assert.equal(rows.filter(x=>x.case?.id===review.id).length,1);assert.ok(S.canOpenRealCase(rows.find(x=>x.case?.id===review.id),true));
 const view=S.tableView(rows,'SK8',day,true,'statement:'+account,schema),pm=view.headers.indexOf('ยอด Statement');
 assert.ok(pm>=0);assert.deepEqual(view.rows.slice(0,3).map(r=>Number(r[pm])),[50,1500,100]);
 assert.equal(view.rows.slice(3).every(r=>!r[pm]),true,'unpaired BO retained after physical statement rows');
 const book=S.buildAuditExportSheets(rows,'SK8',day,true,schema,d.run.summary.bo_first);
 const detail=book.find(x=>x.name===account+' ฝาก');
 assert.ok(detail);assert.deepEqual(detail.rows.slice(0,3).map(r=>Number(r[detail.headers.indexOf('STM/PM · ยอด')])),[50,1500,100]);
 assert.equal(rows.filter(x=>x.lateBblResolved).length,2,'ambiguous 100 never becomes a saved match');
 assert.equal(rows.filter(x=>x.case?.system_amount===100).length,2,'both BO candidates retained');
 assert.equal(JSON.stringify(d),before,'no case status/source/amount mutation');
 review.status='closed';const closed=S.rowsOf(d,'SK8').find(x=>x.case?.id===review.id);
 assert.match(S.auditStatus(closed,true),/^ปิดเคสแล้ว/);assert.equal(S.canOpenRealCase(closed,true),false);
}
console.log('PASS BBL source order and real source-linked review: auto/manual primary, web/Excel, ambiguous 100 retained, no duplicate rows, closed review immutable');
