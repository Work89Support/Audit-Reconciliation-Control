import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {patchCatpayTimeWindowWorkflow,patchCatpayTimeWindowCode} from '../scripts/patch-3xb-catpay-time-window.mjs';
const require=createRequire(import.meta.url);
const sheets=require('../mc8-live-sheets.js');
const paths=['n8n/audit-headless-worker.json','n8n/audit-round-worker.json','n8n/audit-account-recheck.json'];
if(process.env.CATPAY_TIME_WORKFLOW)paths.push(process.env.CATPAY_TIME_WORKFLOW);
const copies=[{label:'browser',code:null}];
for(const path of paths){
  const workflow=JSON.parse(fs.readFileSync(path));
  assert.deepEqual(patchCatpayTimeWindowWorkflow(workflow),workflow,'Installed patch must be idempotent');
  for(const node of workflow.nodes.filter(n=>['แปลงรายการเป็นมาตรฐาน','กระทบยอดและสร้าง Exception'].includes(n.name)))copies.push({label:path+':'+node.name,code:node.parameters.jsCode});
}
const date='2026-12-10';
const defaults={toleranceDeposit:90,toleranceWithdraw:180,exactUniqueTolerance:600,providerNearTimeTolerance:600,rules:{crossDay:true,pmSuccessOnly:true,filterCarryForward:true}};
const headers=['id','provider','status','customerId','realAmount','paymentTime','transactionId','transferredAmount','updateTime'];
for(const {label,code} of copies){
  const module=name=>{if(!code)return fs.readFileSync(name.toLowerCase()+'.js','utf8');const a=code.indexOf('const '+name+' ='),b=code.indexOf('\n})();',a);assert(a>=0&&b>a);return code.slice(a,b+7);};
  const context=vm.createContext({console,performance});
  vm.runInContext(['Registry','Formats','Engine'].map(module).join('\n')+'\nglobalThis.api={Formats,Engine}',context);
  const {Formats,Engine}=context.api;
  const rec=(pm,bo,settings={})=>Engine.reconcile(pm,bo,{...defaults,...settings},[],null);
  const pm=(direction='deposit',patch={})=>({rowNo:1,source:'stm',formatCode:'pm_provider',company:'CATPAY',subco:'3XB',account:'CATPAY',channel:'CATPAY',isPmChannel:true,date,sec:49139,minutePrecision:false,amount:321,direction,memberCode:'SYNTHETIC-USER',transactionId:'00001234',ref:'00001234',raw:'SYNTHETIC PM',...patch});
  const bo=(direction='deposit',patch={})=>({rowNo:1,source:'bo',formatCode:'bo_transaction_export',company:'3XB',account:'CATPAY',channel:'CATPAY',isPmChannel:true,date,sec:49140,minutePrecision:true,amount:321,direction,memberCode:'SYNTHETIC-USER',ref:'00001234',raw:'SYNTHETIC BO',...patch});
  for(const direction of ['deposit','withdraw']){
    const limit=direction==='deposit'?90:180;
    for(const minutePrecision of [true,false])for(const delta of [0,1,2,limit]){
      const result=await rec([pm(direction)],[bo(direction,{sec:49139+delta,minutePrecision})]);
      assert.equal(result.matched,1,`${label}: ${direction} ${delta}s`);
      assert.equal(result.matchEvidence[0].catpayTimeToleranceSec,limit);
    }
    const outside=await rec([pm(direction)],[bo(direction,{sec:49139+limit+1})]);
    assert.equal(outside.matched,0,'600s rescue cannot override CATPAY window');
    assert(outside.exceptions.every(e=>e.customerDetails.matchingCheck.code==='time_window_exceeded'));
    assert(outside.exceptions.every(e=>e.detail.includes(`${limit+1} วินาที`)&&e.detail.includes(`กรอบ ${limit} วินาที`)));
    const zero={toleranceDeposit:0,toleranceWithdraw:0};
    assert.equal((await rec([pm(direction)],[bo(direction)],zero)).matched,0,'Minute precision cannot widen configured zero');
    assert.equal((await rec([pm(direction)],[bo(direction,{sec:49139})],zero)).matched,1);
    assert.equal((await rec([pm(direction)],[bo(direction,{sec:49149})],{toleranceDeposit:10,toleranceWithdraw:10})).matched,1);
    assert.equal((await rec([pm(direction)],[bo(direction,{sec:49150})],{toleranceDeposit:10,toleranceWithdraw:10})).matched,0);
    for(const patch of [{date:'2026-12-11'},{company:'MR9'},{account:'JINLIPAY',channel:'JINLIPAY'},{direction:direction==='deposit'?'withdraw':'deposit'},{noTime:true}])assert.equal((await rec([pm(direction)],[bo(direction,patch)])).matched,0);
    const identity=direction==='deposit'?{memberCode:'OTHER'}:{ref:'1234'};
    const wrong=await rec([pm(direction)],[bo(direction,identity)]);
    assert.equal(wrong.matched,0);
    assert(wrong.exceptions.every(e=>e.customerDetails.matchingCheck.code==='identity_not_found'));
    const amount=await rec([pm(direction)],[bo(direction,{amount:322})]);
    assert.equal(amount.matched,0);
    assert(amount.exceptions.every(e=>e.customerDetails.matchingCheck.code==='amount_mismatch'));
    const ambiguous=await rec([pm(direction)],[bo(direction),bo(direction,{rowNo:2,sec:49141})]);
    assert.equal(ambiguous.matched,0);
    assert(ambiguous.exceptions.every(e=>e.customerDetails.matchingCheck.code==='ambiguous'));
    assert.equal((await rec([pm(direction),pm(direction,{rowNo:2})],[bo(direction)])).matched,0);
  }
  const pmRows=[],boRows=[];
  for(const [direction,count] of [['deposit',13],['withdraw',4]])for(let i=0;i<count;i++){
    const sec=3600+i*300+59,identity={memberCode:'SYNTHETIC-'+i,transactionId:'SYNTHETIC-'+i,ref:'SYNTHETIC-'+i};
    pmRows.push(pm(direction,{...identity,rowNo:pmRows.length+1,sec}));boRows.push(bo(direction,{...identity,rowNo:boRows.length+1,sec:sec+1}));
  }
  boRows.push(bo('withdraw',{rowNo:99,amount:900,ref:'SYNTHETIC-NO-PM'}));
  const before=JSON.stringify({pmRows,boRows}),result=await rec(pmRows,boRows);
  assert.equal(result.matched,17,'All unambiguous one-second minute-boundary pairs match once');
  assert.equal(result.exceptions.length,1);
  assert.equal(result.exceptions[0].systemAmount,900);
  assert.equal(result.exceptions[0].type,'missing_stm');
  assert.notEqual(result.exceptions[0].customerDetails.matchingCheck.code,'time_window_exceeded');
  assert.equal(JSON.stringify({pmRows,boRows}),before,'Evidence inputs are unchanged');
  const parsed=Formats.parse(`3XB_PM_CATPAY_D_${date}.csv`,[headers,['SYNTHETIC','catpay','successed','SYNTHETIC-USER',321,date+' 13:38:59','00001234',321,date+' 13:38:59']],date).records;
  assert.equal((await rec(parsed,[bo()])).matched,1,'Shared parser and matcher handle real export time precision');
  const jpm=pm('deposit',{account:'JINLIPAY',channel:'JINLIPAY'}),jbo=bo('deposit',{account:'JINLIPAY',channel:'JINLIPAY'});
  assert.equal((await rec([jpm],[jbo])).matched,0,'JINLIPAY minute rule is unchanged');
}
const legacy={id:'SYNTHETIC-CLOSED',company:'3XB',account:'CATPAY',direction:'ฝาก',status:'closed',ex_type:'missing_stm',resolution_note:'APPROVED HISTORY',system_amount:321,bo_date:date,bo_time:'13:39:00'};
const open={...legacy,id:'SYNTHETIC-900',status:'clarifying',direction:'ถอน',resolution_note:null,system_amount:900};
const history=JSON.stringify([legacy,open]);
assert(!sheets.catpayCaseExplanation(open).includes('เกิน 90'));
assert(sheets.catpayCaseExplanation(open).includes('transferredAmount'));
assert(sheets.catpayCaseExplanation(open).includes('ยังสรุปว่าเวลาเกินกรอบไม่ได้'));
const rows=sheets.rowsOf({run:{business_date:date,summary:{}},cases:[legacy,open]},'3XB');
const view=sheets.tableView(rows,'3XB',date,true,'all');
assert(view.rows.some(r=>r.includes('APPROVED HISTORY')),'Approved resolution remains visible');
assert(view.rows.some(r=>r.some(v=>String(v).includes('transferredAmount'))));
assert.equal(JSON.stringify([legacy,open]),history,'Display and workbook do not mutate saved cases');
assert(sheets.catpayCaseExplanation({...open,company:'MR9'}).includes('transferredAmount'));
assert.equal(sheets.catpayCaseExplanation({...open,company:'MC8'}),'');
assert.throws(()=>patchCatpayTimeWindowCode('unknown engine'),/anchor drifted/);
console.log('PASS CATPAY configured windows: browser and worker copies, boundaries, scope, identities, ambiguity, truthful diagnostics, preserved closed history and unresolved 900.');
