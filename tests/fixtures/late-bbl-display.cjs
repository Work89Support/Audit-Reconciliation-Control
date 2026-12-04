const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
function fixture(company='AT4'){
 const day='2026-10-02',account=company==='AT4'?'1234567890':'2345678901',file=id(1),run=id(2),bo=id(3);
 const amounts=company==='AT4'?[20,30,...Array(13).fill(10),11,12,13,14,15,16,17]:[51,101,102,103,104,105,106,107,108,109,110,111,112,113];
 const split=company==='AT4'?15:1;
 const records=amounts.map((amount,i)=>({company,bank:'BBL',account,date:day,amount,rowNo:i+2,noTime:true,sec:0,
  direction:i<split?'deposit':'withdraw',raw:`SYNTHETIC ${day} ROW ${i+2} AMOUNT ${amount}`,ref:i<split?'REPEATED-DESCRIPTION':'',balance:1000+i}));
 const closed=company==='AT4'?[0,1,15,16,17,18,19,20,21]:records.map((_,i)=>i);
 const boRecords=company==='AT4'?[...records.slice(0,15),{...records[2],raw:'SYNTHETIC EXTRA BO',rowNo:100},...records.slice(15),{...records[15],amount:5,raw:'SYNTHETIC EXTRA WITHDRAWAL',rowNo:101}]:[...records,{...records[1],amount:5,raw:'SYNTHETIC EXTRA BO',rowNo:100}];
 const cases=boRecords.map((r,i)=>{const ri=records.indexOf(r),linked=closed.includes(ri);return {id:id(100+i),code:'EX-'+i,company,business_date:day,run_id:run,account,direction:r.direction==='deposit'?'ฝาก':'ถอน',status:linked?'closed':'open',ex_type:'missing_stm',system_amount:r.amount,bank_amount:null,stm_raw:'',bo_raw:`SYNTHETIC BO ${i}`,bo_date:day,bo_time:'09:00:00',closure_rule:linked?'late-bbl-exact-open-case-v1':null,late_bbl_source_file_id:linked?file:null,customer_details:{bo:{bank:account,user:'SYNTHETIC-'+i,reference:'BO-'+i},source_rows:{bo:{fileId:bo,row:i+1}}}};});
 const items=records.flatMap((row,i)=>{if(!closed.includes(i))return [];const e=cases.find(c=>c.closure_rule&&c.system_amount===row.amount&&c.direction===(row.direction==='deposit'?'ฝาก':'ถอน'));return [{source_file_id:file,source_row:row.rowNo,exception_id:e.id,amount:row.amount,account,direction:row.direction,evidence:{...row}}];});
 const coverage={missing:[{company,kind:'STM',identity:account,direction:'deposit',rows:16,amount:190},{company,kind:'STM',identity:account,direction:'withdraw',rows:8,amount:103}]};
 return {run:{id:run,company,business_date:day,matched:5,jobStatus:'completed',summary:{bo_first:coverage,match_evidence:[]}},complete:true,cases,
  lateBbl:{company,business_date:day,run_id:run,primary_id:null,read_only:true,files:[{id:file,file_name:company+'_STM_BBL_SYNTHETIC.pdf',company,business_date:day,row_count:records.length,outcome:company==='AT4'?'review':'completed',rows:records}],items,issues:[]}};
}
module.exports={id,fixture};
