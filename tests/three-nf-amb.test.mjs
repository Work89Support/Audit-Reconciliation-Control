import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {patchAmbWorkflow} from '../scripts/patch-3nf-amb.mjs';
const settings={toleranceDeposit:90,toleranceWithdraw:180,exactUniqueTolerance:600,rules:{crossDay:true}};
const paths=['n8n/audit-headless-worker.json','n8n/audit-round-worker.json','n8n/audit-account-recheck.json'];
for(const path of [process.env.AMB_LIVE_AUTO,process.env.AMB_LIVE_MANUAL])if(path)paths.push(path);
const copies=[null];
for(const path of paths){
 const wf=JSON.parse(fs.readFileSync(path));assert.ok(JSON.stringify(patchAmbWorkflow(wf))===JSON.stringify(wf),'AMB workflow is current and patching is idempotent: '+path);
 copies.push(...wf.nodes.filter(n=>['แปลงรายการเป็นมาตรฐาน','กระทบยอดและสร้าง Exception'].includes(n.name)).map(n=>n.parameters.jsCode));
}
for(const code of copies){
 const module=name=>{const src=code||fs.readFileSync(name.toLowerCase()+'.js','utf8');const a=src.indexOf('const '+name+' ='),b=src.indexOf('\n})();',a);return src.slice(a,b+7);};
 const ctx=vm.createContext({console,performance});vm.runInContext(['Registry','Formats','Engine'].map(module).join('\n')+'\nglobalThis.api={Formats,Engine}',ctx);
 const {Formats:F,Engine:E}=ctx.api;
 assert.deepEqual(Array.from(F.ambMissingBoDirections([{file:{file_name:'3NF_BO_D.xlsx'},format:{source:'bo'}}],{company:'3NF'})),['withdraw']);
 assert.equal(F.ambMissingBoDirections([{file:{file_name:'3NF_BO_D.xlsx'},format:{source:'bo'}}],{company:'3NF',direction:'deposit'}).length,0);
 const boHeaders=['Bank','Username','Date','Slip Date','Amount','Finance Type','Bank Account'];
 const pmHeaders=['Username','Base Amount','Amount','Updated Date','Status','Ref'];
 const stamp='2026-12-17T13:00:00+07:00';
 const parse=(name,rows)=>F.parse(name,rows,'2026-12-17');
 const bo=(label='( 0 ) AUTOPEER',user='0123456789',date=stamp,slip='')=>[label,user,date,slip,100,'AUTO','SYNTHETIC'];
 const pm=(status='SUCCESS',user=123456789)=>[user,100,60,stamp,status,'SYNTHETIC-REF'];
 const wit=parse('3NF_PM_AUTOPEER_W.xlsx',[pmHeaders,pm(),pm('PARTIAL'),pm('SUCCESSED'),pm('PENDING')]);
 assert.equal(wit.records.length,1);assert.equal(wit.records[0].amount,100);assert.equal(wit.records[0].amountColumn,'Base Amount');
 assert.equal(wit.records[0].memberCode,'0123456789');
 const dep=parse('3NF_PM_AUTOPEER_D.xlsx',[pmHeaders,pm()]);assert.equal(dep.records[0].amount,60);
 const back=parse('3NF_BO_W.xlsx',[boHeaders,bo()]);assert.equal(back.code,'bo_amb');
 const rec=(s,b,opts={})=>E.reconcile(s,b,{...settings,...opts},[],null);
 assert.equal((await rec(wit.records,back.records)).matched,1);
 for(const update of [{memberCode:'OTHER'},{memberCode:''},{amount:100.01},{sec:13*3600+10801},{direction:'deposit'},{company:'AT4',subco:'AT4'},{noTime:true}])assert.equal((await rec(wit.records,back.records.map(r=>({...r,...update})))).matched,0);
 assert.equal((await rec(wit.records,[...back.records,{...back.records[0],rowNo:3}])).matched,0,'Tied duplicates stay unresolved');
 assert.equal((await rec(wit.records,back.records.map(r=>({...r,sec:r.sec+180})))).matched,1);
 assert.equal((await rec(wit.records,back.records.map(r=>({...r,sec:r.sec+181})))).matched,1,'PM now accepts more than the old withdrawal window');
 const th=parse('3NF_PM_THPAY_D.xlsx',[['payer_username','amount','update_date','status'],[123456789,100,'2026-12-17T06:00:00Z','SUCCESS']]);
 const ask=parse('3NF_BO_D.xlsx',[boHeaders,bo('( 0 ) ASKMEPAY','0123456789','2026-12-17T13:00:01+07:00')]);
 assert.equal(th.records[0].account,'ASKMEPAY');assert.equal(th.records[0].sec,13*3600);
 assert.equal((await rec(th.records,ask.records)).matched,1,'UTC is converted once to Bangkok');
 const pmScopes=[
  [wit.records,back.records],
  [dep.records,back.records.map(r=>({...r,direction:'deposit',amount:60}))],
  [th.records,ask.records],
 ];
 for(const [stm,boRows] of pmScopes){
  const at=stm[0].sec;
  for(const delta of [-10800,-10799,0,10799,10800]){
   const result=await rec(stm,boRows.map(r=>({...r,sec:at+delta})),{toleranceDeposit:0,toleranceWithdraw:0});
   assert.equal(result.matched,1,'PM uses the inclusive three-hour window in both time directions');
   assert.equal(result.matchEvidence[0].ambTimeToleranceSec,10800);
   assert.equal(result.matchEvidence[0].ambPolicy,'3nf-amb-pm-3h-v2');
   assert.equal(result.matchEvidence[0].timeDifferenceSeconds,Math.abs(delta));
  }
  for(const delta of [-10801,10801]){
   const outside=await rec(stm,boRows.map(r=>({...r,sec:at+delta})),{toleranceDeposit:86400,toleranceWithdraw:86400,exactUniqueTolerance:86400});
   assert.equal(outside.matched,0,'Generic settings/rescue cannot exceed three hours');
   assert(outside.exceptions.length>=2,'Both unpaired source rows remain reviewable');
   for(const e of outside.exceptions){
    assert.equal(e.customerDetails.matchingCheck.policy,'3nf-amb-pm-3h-v2');
    assert.equal(e.customerDetails.matchingCheck.code,'time_window_exceeded');
    assert.equal(e.customerDetails.matchingCheck.differenceSec,10801);
    assert(e.cause.includes('10800'));
   }
  }
  assert.equal((await rec(stm,boRows.map(r=>({...r,account:r.account==='AUTOPEER'?'ASKMEPAY':'AUTOPEER'})))).matched,0,'Provider identity remains mandatory');
  assert.equal((await rec(stm,boRows.map(r=>({...r,date:'2026-12-18'})))).matched,0,'Business-date boundary is not expanded');
  const tied=await rec(stm,[-3600,3600].map((delta,i)=>({...boRows[0],rowNo:10+i,sec:at+delta})));
  assert.equal(tied.matched,0,'Equidistant BO candidates stay under review');
  assert(tied.exceptions.some(e=>e.customerDetails.matchingCheck.code==='ambiguous_or_reserved'));
  assert(tied.exceptions.every(e=>!e.cause.includes('เกินกรอบ')),'Ties must not be described as exceeding the time window');
  assert.equal((await rec([-3600,3600].map((delta,i)=>({...stm[0],rowNo:10+i,sec:at+delta})),boRows.map(r=>({...r,sec:at})))).matched,0,'Equidistant STM candidates stay under review');
 }
 const repeatedStm=[{...wit.records[0],rowNo:10,sec:10*3600},{...wit.records[0],rowNo:11,sec:14*3600}];
 const repeatedBo=[{...back.records[0],rowNo:20,sec:11*3600},{...back.records[0],rowNo:21,sec:15*3600}];
 const repeated=await rec(repeatedStm,repeatedBo);
 assert.equal(repeated.matched,2,'Repeated user/amounts require distinct reciprocal nearest pairs');
 assert.equal(new Set(repeated.matchEvidence.map(e=>e.bo.row)).size,2,'Never reuse a BO transaction');
 assert.equal((await rec([...repeatedStm].reverse(),[...repeatedBo].reverse())).matched,2,'Pairing does not depend on source iteration order');
 const bank=parse('3NF_BO_D.xlsx',[boHeaders,bo('( 1 ) KBANK','0123456789','2026-12-17T14:00:00+07:00',stamp)]).records;
 assert.equal(bank[0].sec,13*3600);assert.equal(bank[0].matchTimeColumn,'Slip Date');
 const sb={company:'3NF',account:'9999990001',bank:'KBANK',date:'2026-12-17',sec:13*3600,amount:100,direction:'deposit',source:'stm',rowNo:1};
 assert.equal((await rec([sb],bank)).matched,1);
 assert.equal((await rec([sb],bank.map(r=>({...r,sec:sb.sec+10800})))).matched,1);
 assert.equal((await rec([sb],bank.map(r=>({...r,sec:sb.sec+10801})))).matched,0,'KBANK deposit uses the approved three-hour window');
 assert.equal(F.resolveAmbAccounts([sb,{...sb,account:'9999990002'}],bank)[0].account,'KBANK','Ambiguous bank labels never choose an account');
 const kw=parse('3NF_BO_W.xlsx',[boHeaders,bo('( 1 ) KPLUS_ADB')]);assert.equal(kw.records[0].bank,'KBANK');assert.equal(kw.records[0].timeColumn,'Date');
 assert.equal((await rec([{...sb,direction:'withdraw'}],kw.records.map(r=>({...r,sec:sb.sec+10800})))).matched,1);
 assert.equal((await rec([{...sb,direction:'withdraw'}],kw.records.map(r=>({...r,sec:sb.sec+10801})))).matched,0,'KBANK withdrawal uses the approved three-hour window');
 const wrongAmount=await rec(wit.records,back.records.map(r=>({...r,amount:101})));
 assert(wrongAmount.exceptions.every(e=>e.customerDetails.matchingCheck.code==='amount_mismatch'));
 const info=parse('3NF_BO_D.xlsx',[boHeaders,bo('( 0 ) BONUS')]);assert.equal(info.records.length,0);assert.equal(info.aux.length,1);
 assert.throws(()=>parse('3NF_BO_D.xlsx',[boHeaders,bo('( 1 ) KBANK')]),/Slip Date/,'Missing bank slip time cannot fall back to BO processing time');
 assert.throws(()=>parse('3NF_PM_AUTOPEER_W.xlsx',[pmHeaders,[...pm().slice(0,1),'',...pm().slice(2)]]),/Base Amount/);
}
console.log('3NF AMB: browser + six worker modules passed');
const require=createRequire(import.meta.url),ui=require('../mc8-live-sheets.js'),schema=require('../mc8-sheet-schema.js');
const row=(account,direction,key,amount)=>({key,company:'3NF',account,direction,isPair:true,kind:'matched',boAmount:amount,pmAmount:amount,
 pmTime:'2026-12-17 13:00:00',boTime:'2026-12-17 13:00:01',pmDate:'2026-12-17',boDate:'2026-12-17',
 bo:{user:'0123456789'},pm:{user:'0123456789'},pmSource:{amountColumn:direction==='withdraw'?'Base Amount':'Amount',timeColumn:'Updated Date'}});
const rows=[row('AUTOPEER','withdraw','w',100),row('ASKMEPAY','deposit','a',1000),row('9999990001','deposit','d',50),row('9999990001','withdraw','b',60)];
const before=JSON.stringify(rows),sheets=ui.buildAuditExportSheets(rows,'3NF','2026-12-17',true,schema);
const savedCase={company:'3NF',account:'AUTOPEER',customer_details:{matchingCheck:{policy:'3nf-amb-pm-3h-v2',toleranceSec:10800,message:'SYNTHETIC 3NF PM: 10800 seconds'}}};
assert.equal(ui.ambCaseExplanation(savedCase),savedCase.customer_details.matchingCheck.message);
assert(ui.ambCaseExplanation({company:'3NF',account:'AUTOPEER'}).includes('ยังไม่ได้รันประเมินใหม่'));
assert.equal(ui.ambCaseExplanation({company:'3NF',account:'9999990001'}),'','Bank cases keep their original time rules');
assert.equal(ui.ambCaseExplanation({company:'3XB',account:'AUTOPEER'}),'','Other company messages remain unchanged');
assert.equal(ui.accountReviewGroups(rows).length,4,'Bank directions must stay separate');
const ask=sheets.find(s=>s.name.includes('ASKMEPAY'));
assert(ask,'ASKMEPAY must be exported');assert.equal(ask.rows[0][ask.headers.indexOf('STM/PM · ยอด')],1000);
const auto=sheets.find(s=>s.name.includes('AUTOPEER'));
assert(auto);assert.equal(auto.rows[0][auto.headers.indexOf('STM/PM · ยอด')],100);
const askView=ui.tableView([rows[1]],'3NF','2026-12-17',true,'ASKMEPAY ฝ',schema);
assert(askView.headers.includes('payer_username'));
const autoView=ui.tableView([rows[0]],'3NF','2026-12-17',true,'AT ถ',schema);
assert.equal(autoView.rows[0][autoView.headers.indexOf('Base Amount')],100);
assert.equal(JSON.stringify(rows),before,'Display/export cannot mutate results or cases');
const registry=require('../registry.js');
assert.equal(registry.matchFile('3NF_STM_KB_SYNTHETIC_DW.pdf').match.subco,'3NF');
assert.equal(registry.matchFile('3NF_STM_KB_SYNTHETIC_DW.pdf').match.account,'','Never borrow another company account');
assert.equal(registry.matchFile('3NF_PM_THPAY_D.xlsx').match.provider,'ASKMEPAY');
console.log('3NF AMB: web/Excel amounts, bank direction grouping and registry isolation passed');
