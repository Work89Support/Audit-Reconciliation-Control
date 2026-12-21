import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {patchAmbWorkflow} from '../scripts/patch-3nf-amb.mjs';
const paths=['n8n/audit-headless-worker.json','n8n/audit-round-worker.json','n8n/audit-account-recheck.json',process.env.AMB_LIVE_AUTO,process.env.AMB_LIVE_MANUAL].filter(Boolean);
const copies=[null];
for(const path of paths){const wf=JSON.parse(fs.readFileSync(path));assert.deepEqual(patchAmbWorkflow(wf),wf);copies.push(...wf.nodes.filter(n=>['แปลงรายการเป็นมาตรฐาน','กระทบยอดและสร้าง Exception'].includes(n.name)).map(n=>n.parameters.jsCode));}
for(const code of copies){
 const module=name=>{const s=code||fs.readFileSync(name.toLowerCase()+'.js','utf8'),a=s.indexOf('const '+name+' ='),b=s.indexOf('\n})();',a);return s.slice(a,b+7);};
 const ctx=vm.createContext({console,performance});vm.runInContext(['Registry','Formats','Engine'].map(module).join('\n')+'\nglobalThis.api={Formats,Engine}',ctx);
 const {Formats:F,Engine:E}=ctx.api;
 const header=['payer_username','amount','update_date','status','username','order_id'];
 const time='2026-12-20T06:00:00Z';
 const row=(user,amount,status='SUCCESS',date=time)=>[user,amount,date,status,'MERCHANT-ONLY','ORDER-NOT-CUSTOMER'];
 const missing=[310,210,110,160].map(a=>row('',a));
 const valid=Array.from({length:8},(_,i)=>row('CUSTOMER-'+i,500+i));
 const parsed=F.parse('3NF_PM_ASKMEPAY_D_2026-12-20.xlsx',[header,...missing,...valid,row('',80,'PENDING'),row('',90,'SUCCESSED')],'2026-12-20');
 assert.equal(parsed.records.length,12,'SUCCESS rows are all retained, including four review rows');
 assert.equal(parsed.records.filter(r=>r.sourceReview).length,4);
 assert.equal(parsed.records.filter(r=>r.memberCode).length,8);
 assert.equal(parsed.records.filter(r=>r.sourceReview).reduce((sum,r)=>sum+r.amount,0),790);
 assert.deepEqual(Array.from(parsed.records.slice(0,4),r=>r.rowNo),[2,3,4,5]);
 assert(parsed.records.slice(0,4).every(r=>r.memberCode===''&&r.sourceReview.field==='payer_username'&&r.raw.includes('MERCHANT-ONLY')));
 const bo=F.parse('3NF_BO_D_2026-12-20.xlsx',[
  ['Bank','Username','Date','Slip Date','Amount','Finance Type'],
  ...valid.map(r=>['( 0 ) ASKMEPAY',r[0],'2026-12-20T13:00:01+07:00','',r[1],'AUTO']),
  ...missing.map(r=>['( 0 ) ASKMEPAY','MERCHANT-ONLY','2026-12-20T13:00:00+07:00','',r[1],'AUTO'])
 ],'2026-12-20');
 const attach=(rows,file)=>rows.map(r=>({...r,source_file_id:file}));
 const settings={toleranceDeposit:90,toleranceWithdraw:180,exactUniqueTolerance:86400,rules:{crossDay:true}};
 const result=await E.reconcile(attach(parsed.records,'SYNTHETIC-PM'),attach(bo.records,'SYNTHETIC-BO'),settings,[],null);
 assert.equal(result.matched,8,'all complete rows still reconcile');
 const held=result.exceptions.filter(e=>e.stmSource?.fileId==='SYNTHETIC-PM');
 assert.equal(held.length,4,'each missing-user physical row is reviewable exactly once');
 assert(held.every(e=>e.customerDetails.matchingCheck.code==='identity_missing'&&e.cause.includes('payer_username')));
 assert.equal(held.reduce((sum,e)=>sum+e.bankAmount,0),790);
 assert(!result.matchEvidence.some(e=>e.stm?.user==='MERCHANT-ONLY'));
 const allMissing=F.parse('3NF_PM_THPAY_D.xlsx',[header,...missing],'2026-12-20');assert.equal(allMissing.records.length,4);
 assert(allMissing.records.every(r=>r.memberCode===''));
 for(const bad of [row('',0),row('',100,'SUCCESS','bad-time')])assert.throws(()=>F.parse('3NF_PM_ASKMEPAY_D.xlsx',[header,bad],'2026-12-20'),/3NF PM/);
 assert.throws(()=>F.parse('3NF_PM_ASKMEPAY_W.xlsx',[header,row('',100)],'2026-12-20'),/orderId/,'withdrawal order identity still required');
 assert.throws(()=>F.parse('3NF_PM_AUTOPEER_D.xlsx',[['Username','Amount','Updated Date','Status'],['',100,time,'SUCCESS']],'2026-12-20'),/Username/,'policy is limited to ASKMEPAY deposits');
 const wrongDate=F.parse('3NF_PM_ASKMEPAY_D.xlsx',[header,row('',100,'SUCCESS','2026-12-19T06:00:00Z')],'2026-12-20');assert.equal(wrongDate.records.length,0);
}
console.log('PASS 3NF ASKMEPAY deposit: 8 complete SUCCESS rows reconcile, 4 missing-user rows stay reviewable, no guessed identities, strict amount/time/provider/date guards and worker parity.');
