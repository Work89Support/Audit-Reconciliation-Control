import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {patchAmbWorkflow} from '../scripts/patch-3nf-amb.mjs';
const paths=['n8n/audit-headless-worker.json','n8n/audit-round-worker.json','n8n/audit-account-recheck.json'];
for(const p of [process.env.AMB_LIVE_AUTO,process.env.AMB_LIVE_MANUAL])if(p)paths.push(p);
const copies=[null];
for(const p of paths){
 const wf=JSON.parse(fs.readFileSync(p));assert.deepEqual(patchAmbWorkflow(wf),wf,'installed modules are current and patch is idempotent');
 copies.push(...wf.nodes.filter(n=>['แปลงรายการเป็นมาตรฐาน','กระทบยอดและสร้าง Exception'].includes(n.name)).map(n=>n.parameters.jsCode));
}
for(const code of copies){
 const module=name=>{const src=code||fs.readFileSync(name.toLowerCase()+'.js','utf8'),a=src.indexOf('const '+name+' ='),b=src.indexOf('\n})();',a);return src.slice(a,b+7);};
 const c=vm.createContext({console,performance});vm.runInContext(['Registry','Formats','Engine'].map(module).join('\n')+'\nglobalThis.api={Formats,Engine}',c);
 const {Formats:F,Engine:E}=c.api;
 const parse=(n,r)=>F.parse(n,r,'2026-12-17');
 const pmHeader=['order_id','orderId','transaction_id','username','amount','amount_dw','amount_inc_fee','update_date','status'];
 const boHeader=['Bank','Username','Date','Slip Date','Amount','THPAY Order ID','Finance Type','Bank Account'];
 const pm=(id='ORDER-001',status='SUCCESS',time='2026-12-17T06:00:00.505Z')=>['OTHER-ORDER-ID',id,'OTHER-TRANSACTION','SYNTHETIC-MERCHANT',120,0,125,time,status];
 const bo=(id='ORDER-001',time='2026-12-17T13:00:00+07:00')=>['( 0 ) ASKMEPAY','SYNTHETIC-CUSTOMER',time,'',120,id,'AUTO','SYNTHETIC'];
 const s=parse('3NF_PM_ASKMEPAY_W.xlsx',[pmHeader,pm(),pm('R','REJECT'),pm('P','PENDING'),pm('S','SUCCESSED')]);
 const b=parse('3NF_BO_W.xlsx',[boHeader,bo()]);
 assert.equal(s.records.length,1,'only SUCCESS is eligible');assert.equal(s.records[0].amount,120,'fees and amount_dw must not replace amount');
 assert.equal(s.records[0].sec,13*3600,'explicit UTC with milliseconds is converted exactly once');
 assert.equal(s.records[0].memberCode,'','merchant username is not a customer identity');
 assert.equal(s.records[0].providerOrderId,'ORDER-001');assert.equal(s.records[0].memberColumn,'orderId');
 assert.equal(b.records[0].providerOrderId,'ORDER-001');assert.equal(b.records[0].memberCode,'SYNTHETIC-CUSTOMER');
 const rec=(stm=s.records,back=b.records)=>E.reconcile(stm,back,{toleranceDeposit:90,toleranceWithdraw:180,exactUniqueTolerance:86400,rules:{crossDay:true}},[],null);
 const matched=await rec();assert.equal(matched.matched,1);assert.equal(matched.matchEvidence[0].ambPolicy,'3nf-amb-askmepay-withdraw-v1');
 assert.equal(matched.matchEvidence[0].ambOrderId,'ORDER-001');assert.equal(matched.matchEvidence[0].ambIdentityField,'orderId / THPAY Order ID');
 for(const d of [-10800,10800])assert.equal((await rec(s.records,b.records.map(x=>({...x,sec:s.records[0].sec+d})))).matched,1);
 for(const d of [-10801,10801]){
  const r=await rec(s.records,b.records.map(x=>({...x,sec:s.records[0].sec+d})));assert.equal(r.matched,0);assert(r.exceptions.every(e=>e.customerDetails.matchingCheck.code==='time_window_exceeded'));
 }
 for(const update of [{providerOrderId:'OTHER-ORDER-ID'},{providerOrderId:''},{amount:120.01},{date:'2026-12-18'},{noTime:true},{direction:'deposit'},{company:'AT4',subco:'AT4'}])assert.equal((await rec(s.records,b.records.map(x=>({...x,...update})))).matched,0,'all three fields and source scope are mandatory');
 assert.equal((await rec(s.records,[...b.records,{...b.records[0],rowNo:3,sec:b.records[0].sec+5}])).matched,0,'duplicate BO candidates remain ambiguous even when one is nearer');
 assert.equal((await rec([...s.records,{...s.records[0],rowNo:3,sec:s.records[0].sec+5}],b.records)).matched,0,'duplicate PM candidates remain ambiguous');
 assert.throws(()=>parse('3NF_PM_ASKMEPAY_W.xlsx',[pmHeader,pm('')]),/orderId/,'never fall back to merchant/transaction_id/order_id');
 const unmatched=await rec(s.records,b.records.map(x=>({...x,providerOrderId:'OTHER-ORDER-ID'})));
 assert(unmatched.exceptions.every(e=>e.cause.includes('รหัสอ้างอิง')&&!e.cause.includes('เกินกรอบ')),'reason explains the actual failed condition');
 const th=parse('3NF_PM_THPAY_W.xlsx',[pmHeader,pm()]);assert.equal((await rec(th.records,b.records)).matched,1,'old/new statement names share one provider identity');
}
console.log('PASS 3NF ASKMEPAY withdrawal: exact orderId, amount, Bangkok timestamp, SUCCESS-only, inclusive 3h, strict 1:1 ambiguity and all worker modules.');
