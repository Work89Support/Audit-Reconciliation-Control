import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),sheets=require('../mc8-live-sheets.js'),schema=require('../mc8-sheet-schema.js');
const menuContext=vm.createContext({console});vm.runInContext(fs.readFileSync('cross-day-workbench.js','utf8')+'\nglobalThis.api=CrossDayWorkbench',menuContext);
const paths=['n8n/audit-headless-worker.json','n8n/audit-round-worker.json','n8n/audit-account-recheck.json',process.env.AMB_LIVE_AUTO,process.env.AMB_LIVE_MANUAL].filter(Boolean);
const copies=[null,...paths.flatMap(p=>JSON.parse(fs.readFileSync(p)).nodes.filter(n=>['แปลงรายการเป็นมาตรฐาน','กระทบยอดและสร้าง Exception'].includes(n.name)).map(n=>n.parameters.jsCode))];
for(const code of copies){
 const module=name=>{const src=(code&&code.includes('const '+name+' =')?code:null)||fs.readFileSync(name==='PdfStm'?'pdf-stm.js':name.toLowerCase()+'.js','utf8');const a=src.indexOf('const '+name+' ='),b=src.indexOf('\n})();',a);assert(a>=0&&b>a);return src.slice(a,b+7);};
 const ctx=vm.createContext({console,performance});vm.runInContext(['Registry','Formats','Engine','PdfStm'].map(module).join('\n')+'\nglobalThis.api={Registry,Formats,Engine,PdfStm}',ctx);
 const {Formats:F,Engine:E,PdfStm:P,Registry:R}=ctx.api;
 const headers=['Bank','Username','Date','Slip Date','Amount','Finance Type','Bank Account'];
 const bo=(direction,date,slip,amount=100)=>F.parse('3NF_BO_'+(direction==='deposit'?'D':'W')+'_2026-12-18.xlsx',[headers,['( 1 ) SCB','SYNTHETIC',date,slip,amount,'AUTO','']], '2026-12-18').records;
 const source=(sec,amount=100,direction='deposit',extra={})=>({company:'3NF',subco:'3NF',account:'9999990002',bank:'SCB',direction,source:'stm',date:'2026-12-18',sec,amount,rowNo:1,source_file_id:'synthetic-stm',...extra});
 const rec=(s,b)=>E.reconcile(s,b,{toleranceDeposit:90,toleranceWithdraw:180,exactUniqueTolerance:86400,rules:{crossDay:true}},[],null);
 const dep=bo('deposit','2026-12-18T19:00:00+07:00','2026-12-18T13:00:00+07:00');
 assert.equal(dep[0].sec,13*3600,'SCB deposits match Slip Date, not BO processing Date');
 let result=await rec([source(13*3600)],dep);assert.equal(result.matched,1);assert.equal(result.matchEvidence[0].ambPolicy,'3nf-amb-bank-3h-v1');assert.equal(result.matchEvidence[0].account,'9999990002');
 const wit=bo('withdraw','2026-12-18T13:00:00+07:00','2026-12-18T19:00:00+07:00');
 assert.equal(wit[0].sec,13*3600,'SCB withdrawals match Date');
 assert.equal((await rec([source(13*3600,100,'withdraw')],wit)).matched,1);
 for(const direction of ['deposit','withdraw'])for(const time of ['22:59:59','23:00:00','23:59:59']){
  const stamp='2026-12-18T'+time+'+07:00',rows=bo(direction,stamp,stamp),late=time.startsWith('23:');
  const before=JSON.stringify(rows),result=await rec([source(12*3600,999,direction)],rows);
  const e=result.exceptions.find(e=>e.systemAmount===100);
  assert.equal(e.type,late?'cross_day':'missing_stm','Only unmatched final-hour SCB BO rows wait cross-day');
  assert.equal(JSON.stringify(rows),before,'Classification does not change original records');
  if(late){
   const item={id:'SYNTHETIC-LATE',company:'3NF',account:'9999990002',direction:e.direction,status:'pending_next_day',ex_type:e.type,
    system_amount:e.systemAmount,bank_amount:e.bankAmount,bo_date:rows[0].date,bo_time:time,customer_details:e.customerDetails};
   assert(menuContext.api.eligible({type:e.type,status:item.status}),'Existing cross-day menu accepts the correctly classified case');
   const exportRows=sheets.rowsOf({run:{business_date:'2026-12-18',summary:{}},cases:[item]},'3NF');
   const exported=sheets.buildAuditExportSheets(exportRows,'3NF','2026-12-18',true,schema)[0];
   assert.equal(exported.rowTones[0],'warning','Web/Excel use the yellow cross-day state');
   const exact=await rec([source(rows[0].sec,100,direction)],rows);
   assert.equal(exact.matched,1,'A valid same-day final-hour pair remains matched');
   assert.equal(exact.exceptions.length,0,'Never turn a successful pair into a waiting case');
  }
 }
 const lateDate='2026-12-18T23:10:00+07:00',earlyDate='2026-12-18T12:10:00+07:00';
 assert(!bo('deposit',lateDate,earlyDate)[0].lateNight,'Deposits classify by Slip Date, not processing Date');
 assert(bo('deposit',earlyDate,lateDate)[0].lateNight);
 assert(bo('withdraw',lateDate,earlyDate)[0].lateNight,'Withdrawals classify by Date');
 assert(!bo('withdraw',earlyDate,lateDate)[0].lateNight);
 for(const label of ['( 1 ) KBANK','( 0 ) AUTOPEER','( 0 ) ASKMEPAY']){
  const rows=F.parse('3NF_BO_W.xlsx',[headers,[label,'SYNTHETIC',lateDate,'',100,'AUTO','']], '2026-12-18').records;
  assert(!rows[0].lateNight,'Other banks and PM providers retain their existing policy');
 }
 for(const [direction,rows,tolerance] of [['deposit',dep,10800],['withdraw',wit,10800]]){
  assert.equal((await rec([source(13*3600+tolerance,100,direction)],rows)).matched,1);
  const outside=await rec([source(13*3600+tolerance+1,100,direction)],rows);
  assert.equal(outside.matched,0,'SCB uses the approved inclusive three-hour window');
  assert(outside.exceptions.every(e=>e.customerDetails.matchingCheck.policy==='3nf-amb-bank-3h-v1'&&e.customerDetails.matchingCheck.toleranceSec===10800));
  assert(outside.exceptions.every(e=>sheets.ambCaseExplanation(e).includes('10800 วินาที')),'Drawer and Excel reasons describe the saved bank policy, not global 90/180 defaults');
 }
 assert.equal((await rec([source(13*3600,100,'withdraw')],dep)).matched,0,'Deposit and withdrawal never cross');
 assert.equal((await rec([source(13*3600,101)],dep)).matched,0);
 assert.equal((await rec([source(13*3600,100,'deposit',{date:'2026-12-19'})],dep)).matched,0);
 assert.equal((await rec([source(13*3600,100,'deposit',{company:'AT4',subco:'AT4'})],dep)).matched,0);
 assert.equal((await rec([source(13*3600,100,'deposit',{bank:'KBANK'})],dep)).matched,0,'Company account must resolve within the matching bank');
 assert.equal(F.resolveAmbAccounts([source(13*3600),source(13*3600,100,'deposit',{account:'9999990003'})],dep)[0].account,'SCB','Two company SCB accounts cannot be guessed');
 assert.equal(F.resolveAmbAccounts([source(13*3600,100,'deposit',{company:'AT4',subco:'AT4'})],dep)[0].account,'SCB');
 assert.equal(F.resolveAmbAccounts([source(13*3600,100,'deposit',{isPmChannel:true})],dep)[0].account,'SCB');
 const physical=(r,i)=>({...r,source_file_id:'synthetic-bo',rowNo:i+1});
 const tied=await rec([source(13*3600,100,'deposit',{rowNo:1}),source(13*3600,100,'deposit',{rowNo:2})],[physical(dep[0],0),physical(dep[0],1)]);
 assert.equal(tied.matched,0,'Ambiguous repeated SCB amounts remain reviewable');assert.equal(tied.exceptions.length,4);
 const stm=[source(13*3600,100,'deposit',{raw:'รับโอนจาก SCB x1111',rowNo:1}),source(13*3600,100,'deposit',{raw:'รับโอนจาก SCB x2222',rowNo:2})];
 const bs=[{...physical(dep[0],0),custAccount:'xxxxxx2222'},{...physical(dep[0],1),custAccount:'xxxxxx1111'}];
 result=await rec(stm,bs);assert.equal(result.matched,2);assert.equal(new Set(result.matchEvidence.map(p=>p.bo.row)).size,2);assert.deepEqual(Array.from(result.matchEvidence,p=>[p.stm.row,p.bo.row]),[[1,2],[2,1]],'SCB reuses the safe unique batch policy');
 const filename='3NF_STM_SCB_SYNTHETIC_DW_2026-12-18.pdf';assert.equal(R.matchFile(filename).match.account,'');assert.equal(R.matchFile(filename).match.subco,'3NF');assert.equal(R.matchFile(filename).match.bank,'SCB');
 const parsed=await P.parseText(filename,'ธนาคารไทยพาณิชย์\nเลขที่บัญชี 999-999000-2\nชื่อ - สกุล SYNTHETIC\n18/12/26 13:00 X1 ENET 100.00 100.00 รับโอนจาก SCB x1111 SYNTHETIC\n18/12/26 13:01 X2 ENET 25.00 75.00 โอนไป KBANK x2222 SYNTHETIC','2026-12-18');
 assert.equal(parsed.records.length,2);assert.deepEqual(Array.from(parsed.records,r=>[r.bank,r.account,r.direction,r.amount]),[['SCB','9999990002','deposit',100],['SCB','9999990002','withdraw',25]],'Use Debit/Credit amount and X1/X2, never the running balance');
}
console.log('3NF SCB: time columns, amount, source lineage, ambiguity and browser/worker parity passed');
