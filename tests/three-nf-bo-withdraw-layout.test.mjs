import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {patchAmbWorkflow} from '../scripts/patch-3nf-amb.mjs';
const workflows=['n8n/audit-headless-worker.json','n8n/audit-round-worker.json','n8n/audit-account-recheck.json',process.env.AMB_LIVE_AUTO,process.env.AMB_LIVE_MANUAL].filter(Boolean);
const copies=[['web',null]];
for(const path of workflows){const wf=JSON.parse(fs.readFileSync(path));assert.deepEqual(patchAmbWorkflow(wf),wf,'idempotent patch: '+path);for(const n of wf.nodes.filter(n=>['แปลงรายการเป็นมาตรฐาน','กระทบยอดและสร้าง Exception'].includes(n.name)))copies.push([path+':'+n.name,n.parameters.jsCode]);}
const headers=['Bank','Username','Date','Slip Date','Wallet Type','Credit Before Conversion Rate','Before Cash','Before Credit','Requested Amount','Net Withdraw Amount','Refund Amount','After Cash','After Credit','Bank Account','Channel','Finance Type','Create By','Remark','THPAY Order ID','Full Name'];
const row=(provider='AUTOPEER',user='0123456789',amount=100,refund=30,ref='SYNTHETIC-ORDER')=>['( 0 ) '+provider,user,'2026-12-22T12:00:00+07:00','','CREDIT',amount,0,500,amount,amount-refund,refund,0,400,'1234567890','AUTO',provider,'SYNTHETIC','TEST ONLY',ref,'SYNTHETIC'];
const settings={rules:{filterCarryForward:true},toleranceDeposit:90,toleranceWithdraw:180};
for(const [name,code] of copies){
 const src=mod=>{if(!code)return fs.readFileSync(mod.toLowerCase()+'.js','utf8');const a=code.indexOf('const '+mod+' ='),b=code.indexOf('\n})();',a);assert(a>=0&&b>a);return code.slice(a,b+7);};
 const ctx=vm.createContext({console,performance});vm.runInContext(['Registry','Formats','Engine'].map(src).join('\n')+'\nglobalThis.api={Formats,Engine}',ctx);const{Formats:F,Engine:E}=ctx.api;
 const parse=(rows,file='3NF_BO_W_2026-12-22.xlsx')=>E.normalize(file,rows,settings,'2026-12-22');
 const result=parse([headers,row(),row('ASKMEPAY','0987654321',250,0)]);
 assert.equal(result.format.realCode,'bo_amb',name);assert.equal(result.format.source,'bo');assert.equal(result.records.length,2);
 for(const r of result.records){assert.equal(r.direction,'withdraw');assert.equal(r.amountColumn,'Requested Amount');assert.notEqual(r.account,r.custAccount);assert.equal(r.sec,43200);assert.equal(r.matchTimeColumn,'Date');assert.equal(r.performedBy,'SYNTHETIC');}
 assert.equal(result.records[0].account,'AUTOPEER');assert.equal(result.records[1].account,'ASKMEPAY');assert.equal(result.records[1].providerOrderId,'SYNTHETIC-ORDER');
 assert.equal(result.records[0].amount,100);assert.equal(result.records[0].withdrawalAmounts.netWithdrawAmount,70);assert.equal(result.records[0].withdrawalAmounts.refundAmount,30);
 const pm=F.parse('3NF_PM_AUTOPEER_W_2026-12-22.xlsx',[['Username','Base Amount','Amount','Updated Date','Status'],['0123456789',100,70,'2026-12-22T12:00:00+07:00','SUCCESS']],'2026-12-22');
 assert.equal((await E.reconcile(pm.records,[result.records[0]],settings,[],null)).matched,1,'same requested/base policy after refund');
 assert.equal((await E.reconcile(pm.records,[{...result.records[0],amount:70}],settings,[],null)).matched,0,'net amount cannot replace the requested amount');
 const shuffled=[...headers].reverse(),shuffledRows=[...row()].reverse();assert.equal(parse([shuffled,shuffledRows]).records[0].account,'AUTOPEER','column order independent');
 for(const missing of ['Requested Amount','Net Withdraw Amount','Refund Amount']){const h=headers.filter(x=>x!==missing),r=row().filter((_,i)=>headers[i]!==missing);assert.throws(()=>parse([h,r]),/หัวคอลัมน์ยอดไม่รองรับ/,'never generic-fallback on incomplete AMB layout');}
 const artifact=row();artifact[8]='100.00000000000001';assert.equal(parse([headers,artifact]).records[0].amount,100);
 for(const invalid of ['','abc','-1','100.001']){const r=row();r[8]=invalid;assert.throws(()=>parse([headers,r]),/Requested Amount/);}
 const inconsistent=row();inconsistent[9]=80;assert.throws(()=>parse([headers,inconsistent]),/ยอดขอถอนต้องเท่ากับ/);
 assert.throws(()=>parse([headers,row()],'3NF_BO_D_2026-12-22.xlsx'),/เฉพาะไฟล์ถอน/);
 const oldHeaders=['Bank','Username','Date','Slip Date','Amount','Finance Type','Bank Account'];
 const legacy=F.parse('3NF_BO_W_2026-12-22.xlsx',[oldHeaders,['( 0 ) AUTOPEER','0123456789','2026-12-22T12:00:00+07:00','',100,'AUTO','1234567890']],'2026-12-22');assert.equal(legacy.records[0].amountColumn,'Amount');assert.equal(legacy.records[0].direction,'withdraw');assert(!legacy.records[0].withdrawalAmounts);
 const dep=F.parse('3NF_BO_D_2026-12-22.xlsx',[oldHeaders,['( 1 ) SCB','0123456789','2026-12-22T12:00:00+07:00','2026-12-22T11:00:00+07:00',100,'AUTO','1234567890']],'2026-12-22');assert.equal(dep.records[0].timeColumn,'Slip Date');assert.equal(dep.records[0].sec,39600);
}
console.log('PASS AMB withdrawal layouts: web and every worker copy, declared W direction, provider grouping, requested/base amount with preserved refunds, exact headers, incomplete/malformed fail closed, old withdrawal and deposit policies retained.');
