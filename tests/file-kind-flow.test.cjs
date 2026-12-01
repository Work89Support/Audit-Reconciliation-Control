const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const ui=require('../file-run-management.js');
const tick=()=>new Promise(resolve=>setImmediate(resolve));

function fixture({duplicate=true,held=false,failedReload=false,badReceipt=false}={}){
 let html='',nodes=new Map(),loads=0,writes=0,confirmations=0,updates=0,actor='admin',confirm=async()=>true;
 const focus=[],file={id:'selected-source',revision:1,file_name:'STM.pdf',company:'PS8',business_date:'2026-11-27',kind:'stm_pdf',parsed:false};
 const protectedData={result:{matched:123,amount:900},cases:[{id:'closed',status:'closed',amount:200}],evidence:[{id:'evidence',file:'original.pdf'}]};
 const state={files:[file,{...file,id:'keeper'}],job:{status:'queued'},hold:held?{paused:true,reason:'พักไว้ก่อนแก้ไฟล์'}:null,manualOnly:false};
 const node=s=>{if(!nodes.has(s))nodes.set(s,{value:'',focus(){focus.push(s);},scrollIntoView(){},dataset:{}});return nodes.get(s);};
 const host={get innerHTML(){return html;},set innerHTML(v){html=v;nodes=new Map();},querySelector:node,querySelectorAll:()=>[]};
 const opts={company:file.company,date:file.business_date,initialFileId:file.id,focusKind:true,
  actor:()=>actor,role:()=>actor==='admin'?'admin':'monitor',load:async()=>{loads++;if(failedReload&&loads>1)throw Error('refresh failed');return state;},
  confirmCorrection:async b=>{confirmations++;return confirm(b);},
  correct:async b=>{writes++;Object.assign(file,{revision:2,kind:b.kind});if(!duplicate)state.hold={paused:true,reason:'พักหลังแก้ข้อมูลไฟล์'};
   return {source_file_id:badReceipt?'wrong-source':b.fileId,revision:2,effective_name:b.name,kind:b.kind,pre_run_duplicate:duplicate};},
  setHold:()=>{throw Error('must not change holds directly');},onRun:()=>{throw Error('must not run');},onUpdated:()=>updates++};
 const before=JSON.stringify(protectedData);const dispose=ui.mount(host,opts);
 return {host,node,focus,file,opts,dispose,get writes(){return writes;},get confirmations(){return confirmations;},get updates(){return updates;},
  get protectedUnchanged(){return JSON.stringify(protectedData)===before;},setConfirm:fn=>confirm=fn,setActor:v=>actor=v};
}
const input=(f,key,value)=>f.node('[data-'+key+']').oninput({target:{value}});
(async()=>{
 for(const scenario of [{duplicate:true},{duplicate:true,held:true},{duplicate:false},{duplicate:true,failedReload:true}]){
  const f=fixture(scenario);await tick();
  assert.equal(f.writes,0,'opening the selected file never saves or changes a hold');
  assert.match(f.host.innerHTML,/แก้ข้อมูลไฟล์: STM.pdf/);assert.deepEqual(f.focus,['[data-kind]']);
  input(f,'kind','doc_clarify');input(f,'reason','ตรวจแล้วเป็นไฟล์ซ้ำ เก็บเป็นหลักฐาน');
  await f.node('[data-save]').onclick();
  assert.equal(f.writes,1);assert.equal(f.updates,1);assert(f.protectedUnchanged);
  assert.equal(f.file.kind,'doc_clarify');assert.match(f.host.innerHTML,/data-correction-receipt/);
  assert.match(f.host.innerHTML,scenario.failedReload?/ยังตรวจสถานะคิวล่าสุดไม่ได้/:scenario.held?/ยังพักตามเงื่อนไขเดิม/:!scenario.duplicate?/พักรอบบริษัท–วันที่นี้รอทบทวน/:/บริษัทดำเนินการตามคิวปกติ/);
  if(scenario.held)assert.match(f.host.innerHTML,/พักไว้ก่อนแก้ไฟล์/);
  f.dispose();
 }
 const noChange=fixture();await tick();input(noChange,'reason','ทบทวนไฟล์เดิมอย่างเดียว');await noChange.node('[data-save]').onclick();
 assert.equal(noChange.writes,0);assert.equal(noChange.confirmations,0);assert.match(noChange.host.innerHTML,/ยังไม่ได้เปลี่ยนข้อมูลไฟล์/);noChange.dispose();
 const cancelled=fixture();await tick();input(cancelled,'kind','doc_clarify');input(cancelled,'reason','ตรวจไฟล์ซ้ำก่อนเริ่มรอบ');cancelled.setConfirm(async()=>false);await cancelled.node('[data-save]').onclick();assert.equal(cancelled.writes,0);cancelled.dispose();
 const denied=fixture();await tick();input(denied,'kind','doc_clarify');input(denied,'reason','ตรวจไฟล์ซ้ำก่อนเริ่มรอบ');denied.setConfirm(async()=>{denied.setActor('other');return true;});await denied.node('[data-save]').onclick();assert.equal(denied.writes,0);denied.dispose();
 const missing=fixture({badReceipt:true});await tick();input(missing,'kind','doc_clarify');input(missing,'reason','ตรวจไฟล์ซ้ำก่อนเริ่มรอบ');await missing.node('[data-save]').onclick();assert.equal(missing.updates,0);assert.doesNotMatch(missing.host.innerHTML,/data-correction-receipt/);assert.match(missing.host.innerHTML,/โหลดประวัติไฟล์ก่อนลองซ้ำ/);missing.dispose();
 const twice=fixture();await tick();input(twice,'kind','doc_clarify');input(twice,'reason','ตรวจไฟล์ซ้ำก่อนเริ่มรอบ');let release;twice.setConfirm(()=>new Promise(r=>release=r));const save=twice.node('[data-save]').onclick;const first=save();await save();assert.equal(twice.confirmations,1);release(true);await first;assert.equal(twice.writes,1);twice.dispose();

 // The summary file button preserves its own row's company and selected day.
 const app=fs.readFileSync('app.js','utf8'),start=app.indexOf('  root.querySelectorAll("[data-sheet-files]")'),end=app.indexOf('  $("#dailyGoExceptions")',start);
 for(const company of ['3XB','AT4','FR8','MC8','MR9','PS8','SK8','UFABET7M','UR9']){
  let click,opened;const ctx={state:{dailySummary:{date:'2026-11-27',company:'OTHER'}},root:{querySelectorAll:()=>[{dataset:{sheetFiles:company},addEventListener:(event,fn)=>{click=fn;}}]},go:(...args)=>opened=args};
  vm.createContext(ctx);vm.runInContext(app.slice(start,end),ctx);click();assert.equal(opened[0],'cloud');assert.equal(opened[1].filters.company,company);assert.equal(opened[1].filters.from,'2026-11-27');assert.equal(opened[1].filters.to,'2026-11-27');
 }
 const launch=app.slice(app.indexOf('  const managePreviewFile=focusKind'),app.indexOf('  $("#filePreviewClose")',app.indexOf('  const managePreviewFile=focusKind')));
 for(const route of ['cloud','daily-summary']){
  const callbacks={},calls=[];let request;const meta={id:'selected-source',company:'PS8',date:'2026-11-27'};
  const ctx={meta,state:{route},canManageVersion:true,canChangeKind:true,$:s=>({addEventListener:(event,fn)=>callbacks[s]=fn}),openFileRunManagement:b=>request=b,cloudLoad:()=>calls.push('cloud'),loadDailyCompanySummary:()=>calls.push('daily-summary')};
  vm.createContext(ctx);vm.runInContext(launch,ctx);callbacks['#filePreviewChangeKind']();assert.equal(request.fileId,meta.id);assert.equal(request.focusKind,true);assert.equal(request.company,meta.company);assert.equal(request.date,meta.date);assert.equal(calls.length,0);request.onUpdated();assert.deepEqual(calls,[route]);
 }
 assert.match(app,/id="filePreviewChangeKind" type="button">เปลี่ยนประเภทไฟล์/);
 assert.match(app,/const canChangeKind = canManageVersion && FileRunManagement.canManage\(state.role\)/);
 console.log('PASS summary-to-preview type flow: all nine scopes, exact file and focus, no save on open/cancel/no-op, checked server receipt and refreshed hold status, existing holds retained, no duplicate submissions/run/case writes. Mock UI only.');
})().catch(e=>{console.error(e);process.exitCode=1;});
