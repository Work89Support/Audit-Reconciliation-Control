import fs from 'node:fs';import assert from 'node:assert/strict';
async function main(){
 const {Window}=await import(process.argv[2]||'happy-dom');
 const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
 const tick=async()=>{for(let i=0;i<7;i++)await new Promise(r=>setImmediate(r));};
 function fixture(company='MR9',manual=false){
  const date='2027-01-01',file=id(2),run=id(1),primary=manual?id(3):null;
  const waiting={company,account:'SYNTHETIC',direction:'withdraw',boDate:date,boTime:'12:30:00',systemAmount:250,bankAmount:null,boSource:{fileId:file,row:10},boRaw:`999001 | ${date} 12:30 | ถอน | ถอน | SYNTHETIC | บัญชีPM บ้านอื่น SYNTHETIC | 250.00 | 0 | 0 | ${date} 12:30 | | SYNTHETIC`,customerDetails:{bo:{user:'SYNTHETIC',reference:'999001',performedBy:'SYNTHETIC'},stm:null}};
  const state={complete:true,cases:[],waitingHistory:[],run:{id:run,company,business_date:date,jobStatus:'completed',matched:0,bo_count:1,stm_count:0,exception_count:0,summary:{waiting_bo:[waiting],match_evidence:[]}},...(manual?{primaryResult:{id:primary,case_set:{items:[]}}}:{})};
  const caseRecord=status=>({id:id(4),code:'SYNTHETIC-WAIT',run_id:run,company,business_date:date,account:'SYNTHETIC',status,direction:'ถอน',system_amount:250,bank_amount:null,bo_date:date,bo_time:waiting.boTime,bo_raw:waiting.boRaw,ex_type:'missing_stm',customer_details:{waiting_source:true,bo:waiting.customerDetails.bo,source_rows:{bo:waiting.boSource}}});
  const storeCase=status=>{const e=caseRecord(status);if(manual){state.waitingHistory=[e];state.primaryResult.case_set.items=status==='closed'?[]:[{primary_id:primary,row_kind:'waiting',row_index:0,exception_id:e.id}];}else state.cases=[e];state.run.exception_count=1;return e;};
  return {company,date,file,run,primary,state,waiting,storeCase};
 }
 async function mount(f,handler,{allowed=true}={}){
  const w=new Window({url:'https://example.test/'});w.structuredClone=structuredClone;w.ManualPrimary={noticeInfo:()=>''};
  for(const file of ['mc8-sheet-schema.js','late-bbl-display.js','mc8-live-sheets.js'])w.eval(fs.readFileSync(file,'utf8'));
  const host=w.document.createElement('main');w.document.body.append(host);let loads=0,actor='SYNTHETIC-A';const opened=[];
  w.MC8LiveSheets.mount(host,{company:f.company,companies:['MR9','3XB'],date:f.date,signedIn:()=>true,waitingCaseActor:()=>actor,load:async company=>{loads++;return company===f.company?structuredClone(f.state):{complete:true,run:null,cases:[]};},
    loadFiles:async()=>[{id:f.file,file_name:'MR9_BO_SYNTHETIC.xlsx',kind:'bo_main',company:f.company,parsed:true}],
    readBoRecords:async()=>[{company:f.company,account:'SYNTHETIC',boIdentityRaw:'บัญชีPM บ้านอื่น SYNTHETIC',direction:'withdraw',amount:250,boDate:f.date,boSec:45000,bankDate:f.date,bankSec:45000,rowNo:10,raw:f.waiting.boRaw,ref:'999001',memberCode:'SYNTHETIC',performedBy:'SYNTHETIC'}],openBorrowedWaitingCase:allowed?handler:null,onCase:async e=>{opened.push(e);}});
  await tick();const tab=[...host.querySelectorAll('[data-live-sheet]')].find(x=>x.textContent.includes('บ้านอื่น'));assert.ok(tab);tab.click();
  return {w,host,opened,loads:()=>loads,setActor:value=>{actor=value;}};
 }
 const receipt=(f,patch={})=>({case_id:id(4),created:1,status:'open',company:'MR9',date:f.date,run_id:f.run,primary_id:f.primary,file_id:f.file,source_row:10,...patch});
 for(const manual of [false,true]){
  const f=fixture('MR9',manual),before=JSON.stringify(f.waiting);let resolve;const requests=[];const p=new Promise(r=>resolve=r);
  const t=await mount(f,async request=>{requests.push(request);return p;});const b=t.host.querySelector('[data-live-waiting-case]');assert.ok(b);assert.equal(b.textContent,'เปิดเคสจริง');assert.equal(requests.length,0,'loading never creates cases');
  b.click();b.dispatchEvent(new t.w.MouseEvent('click'));await tick();assert.equal(requests.length,1,'double click is single flight');assert.ok(t.host.querySelector('[data-live-waiting-case]').disabled);
  assert.deepEqual(JSON.parse(JSON.stringify(requests[0])),{date:f.date,runId:f.run,primaryId:f.primary,fileId:f.file,sourceRow:10});
  f.storeCase('open');resolve(receipt(f));await tick();assert.equal(t.opened.length,1,'opens saved drawer '+manual);assert.equal(t.opened[0].id,id(4));assert.equal(t.host.querySelectorAll('[data-live-waiting-case]').length,0);assert.equal(t.host.querySelectorAll('[data-live-case]').length,1,'existing case button '+manual+' '+t.host.textContent.slice(-450));assert.equal(JSON.stringify(f.waiting),before,'waiting financial source remains exact');
  const rows=t.w.MC8LiveSheets.rowsOf(f.state,'MR9');assert.equal(rows.length,1);assert.equal(rows[0].boAmount,250);assert.equal(rows[0].pmAmount,null);
  t.host.querySelector('[data-live-case]').click();await tick();assert.equal(t.opened.length,2);assert.equal(requests.length,1,'existing case opens without creating again');await t.w.happyDOM.close();
 }
 for(const f of [fixture('3XB'),fixture('MR9')]){let requests=0;const t=await mount(f,async()=>{requests++;},{allowed:f.company==='3XB'});assert.equal(t.host.querySelectorAll('[data-live-waiting-case]').length,0);assert.equal(requests,0);await t.w.happyDOM.close();}
 // Uncertain response: reload saved records; never send a second write automatically.
 {const f=fixture();let requests=0;const t=await mount(f,async()=>{requests++;f.storeCase('open');throw Error('Synthetic lost response');});t.host.querySelector('[data-live-waiting-case]').click();await tick();assert.equal(requests,1);assert.equal(t.opened.length,0);assert.equal(t.host.querySelectorAll('[data-live-case]').length,1);assert.equal(t.host.querySelectorAll('[data-live-waiting-case]').length,0);await t.w.happyDOM.close();}
 // A closed source row is never recreated or reopened, including a manual primary.
 for(const manual of [false,true]){const f=fixture('MR9',manual);const t=await mount(f,async()=>{f.storeCase('closed');return receipt(f,{created:0,status:'closed'});});t.host.querySelector('[data-live-waiting-case]').click();await tick();assert.equal(t.opened[0].status,'closed');assert.equal(t.host.querySelectorAll('[data-live-waiting-case]').length,0);assert.equal(t.host.querySelectorAll('[data-live-case]').length,0);await t.w.happyDOM.close();}
 // Stale completion must not open a drawer over the newly selected company.
 {const f=fixture();let resolve;const p=new Promise(r=>resolve=r),t=await mount(f,()=>p);t.host.querySelector('[data-live-waiting-case]').click();const select=t.host.querySelector('#mc8-live-company');select.value='3XB';select.dispatchEvent(new t.w.Event('change'));await tick();resolve(receipt(f));await tick();assert.equal(t.opened.length,0);assert.equal(t.host.querySelector('#mc8-live-company').value,'3XB');await t.w.happyDOM.close();}
 // Actor changes while a write is in flight must not open the old actor's drawer.
 {const f=fixture();let resolve;const p=new Promise(r=>resolve=r),t=await mount(f,()=>p);t.host.querySelector('[data-live-waiting-case]').click();t.setActor('SYNTHETIC-B');resolve(receipt(f));await tick();assert.equal(t.opened.length,0);await t.w.happyDOM.close();}
 // Changing the selected date also invalidates an old response.
 {const f=fixture();let resolve;const p=new Promise(r=>resolve=r),t=await mount(f,()=>p);t.host.querySelector('[data-live-waiting-case]').click();const date=t.host.querySelector('#mc8-live-date');date.value='2027-01-02';t.host.querySelector('#mc8-live-load').click();await tick();resolve(receipt(f));await tick();assert.equal(t.opened.length,0);assert.equal(t.host.querySelector('#mc8-live-date').value,'2027-01-02');await t.w.happyDOM.close();}
 // A mismatched receipt cannot open an arbitrary case in another scope.
 {const f=fixture(),t=await mount(f,async()=>receipt(f,{company:'3XB'}));t.host.querySelector('[data-live-waiting-case]').click();await tick();assert.equal(t.opened.length,0);await t.w.happyDOM.close();}
 console.log('PASS MR9 waiting-case UI: explicit clicks, automatic/manual results, existing and closed cases, role/company boundaries, double-click single flight, uncertain-response refresh, stale company race and receipt validation. Synthetic DOM only.');
}
main().catch(e=>{console.error(e.stack?.split('\n').slice(0,6).join('\n')||e.message);process.exitCode=1;});
