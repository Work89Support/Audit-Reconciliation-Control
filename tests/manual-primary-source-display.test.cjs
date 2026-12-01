const assert=require('node:assert/strict');
const api=require('../mc8-live-sheets.js');
const schema=require('../mc8-sheet-schema.js');
global.ManualPrimary={noticeInfo:()=>''};
const tick=()=>new Promise(resolve=>setImmediate(resolve));

async function check(company,runId,{failFiles=false,manifest=true}={}){
  const date='2026-11-30',heading='พร้อมเพย์-12P(12pay)(P2P)',fileId='accepted-bo';
  const file={id:fileId,company,kind:'bo_main',file_name:company+'_BO.xlsx',parsed:!!runId};
  const pair={company,account:'12PAY',direction:'deposit',amount:100,
    bo:{fileId,row:17,date,sec:36000},stm:{fileId:'accepted-pm',row:2,date,sec:36000},customer:{bo:{bank:'12PAY'}}};
  const closed={id:'closed-case',code:'CLOSED-1',company,business_date:date,account:'12PAY',direction:'ฝาก',
    status:'closed',system_amount:50,bank_amount:50,bo_date:date,bo_time:'11:00:00',stm_date:date,stm_time:'11:00:00',
    customer_details:{source_rows:{bo:{fileId,row:18},stm:{fileId:'accepted-pm',row:3}},bo:{bank:'12PAY'}}};
  const report={source_files:manifest?[{id:fileId,parsed:true,row_count:2}]:[]};
  const data={complete:true,primaryResult:runId?null:{id:'accepted-primary',report,case_set:{}},
    run:{id:runId,company,business_date:date,jobStatus:'completed',matched:1,summary:{match_evidence:[pair]}},cases:[closed]};
  const baseline=JSON.stringify({run:data.run,report,cases:data.cases});
  const nodes=new Map(),container={innerHTML:'',querySelector(s){if(!nodes.has(s))nodes.set(s,{});return nodes.get(s);},querySelectorAll(){return [];}};
  const reads=[];
  api.mount(container,{signedIn:()=>true,company,date,load:async()=>data,
    loadFiles:async(id,ids)=>{reads.push({id,ids});if(failFiles)throw Error('source unavailable');return [file];},
    readBoRecords:async(f,d)=>{assert.equal(f.id,fileId);assert.equal(d,date);return [
      {company,date,boDate:date,boIdentityRaw:heading,account:'12PAY',direction:'deposit',amount:100,rowNo:17,sec:36000},
      {company,date,boDate:date,boIdentityRaw:heading,account:'12PAY',direction:'deposit',amount:50,rowNo:18,sec:39600}
    ];}});
  await tick();await tick();
  assert.equal(JSON.stringify({run:data.run,report,cases:data.cases}),baseline,'display loading must preserve accepted matches, amounts, cases and manifest');
  if(!runId&&!manifest){assert.equal(reads.length,0,'no broad fallback lookup without an accepted manifest');return;}
  assert.deepEqual(reads,[{id:runId,ids:runId?[]:[fileId]}],'read exact accepted files even without an auto run');
  if(failFiles){assert.match(container.innerHTML,/โหลดทะเบียนไฟล์ไม่ได้: source unavailable/);return;}
  assert.match(container.innerHTML,/ไฟล์ต้นทางของผลรอบนี้ \(1\)/);
  assert.ok(container.innerHTML.includes(heading),'mounted manual summary must show the original BO heading');
  const rows=api.rowsOf(data,company),groups=api.accountReviewGroups(rows);
  assert.equal(groups.length,1);assert.equal(groups[0].label,heading+' · ฝาก');
  assert.equal(rows.length,2);assert.equal(rows.filter(r=>r.case?.status==='closed').length,1);
  const totals=api.summarize(rows);assert.equal(totals.boCents,15000);assert.equal(totals.pmCents,15000);
  const sheets=api.buildAuditExportSheets(rows,company,date,true,schema);
  assert.ok(sheets.find(s=>s.name==='สรุป').rows.some(row=>row.includes(heading+' · ฝาก')),'Excel must use the same original BO heading');
}
(async()=>{
  for(const company of ['3XB','MR9']){
    await check(company,null);
    await check(company,'automatic-run');
    await check(company,null,{failFiles:true});
    await check(company,null,{manifest:false});
  }
  console.log('PASS manual primary without auto run: exact manifest BO display, screen/export headings, auto parity, retained amounts and closed cases, failed reads and no unscoped fallback.');
})().catch(error=>{console.error(error);process.exitCode=1;});
