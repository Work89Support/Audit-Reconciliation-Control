import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {performance} from 'node:perf_hooks';
import {patchJinlipayWorkflow} from '../scripts/patch-3xb-jinlipay-withdraw.mjs';
const exported=process.env.JINLIPAY_WORKFLOW&&JSON.parse(fs.readFileSync(process.env.JINLIPAY_WORKFLOW));
const date='2026-12-07',header=['id','amount','provider','status','requestTime','fee','transactionId','transferredAmount','updateTime','customerId','realAmount','paymentTime','_id'];
const input={id:'SYNTHETIC-JLP',amount:600,provider:'jinlipay',status:'PARTIAL',requestTime:date+' 19:33:13',fee:6,transactionId:'00012345',transferredAmount:566,updateTime:date+' 19:35:27',customerId:'SYNTHETIC-USER',realAmount:321,paymentTime:date+' 19:32:42',_id:'abcdefabcdefabcdefabcdef'};
const sources=exported?exported.nodes.filter(n=>['แปลงรายการเป็นมาตรฐาน','กระทบยอดและสร้าง Exception'].includes(n.name)).map(n=>n.parameters.jsCode):[null];
for(const source of sources){
 const module=name=>{if(!source)return fs.readFileSync(name.toLowerCase()+'.js','utf8');const start=source.indexOf('const '+name+' ='),end=source.indexOf('\n})();',start);assert(start>=0&&end>start);return source.slice(start,end+7);};
 const ctx=vm.createContext({console,performance});vm.runInContext(['Registry','Formats','Engine'].map(module).join('\n')+'\nglobalThis.api={Formats,Engine};',ctx);const {Formats,Engine}=ctx.api;
 const parse=(patch={},direction='W',provider='JINLIPAY',co='3XB')=>Formats.parse(`${co}_PM_${provider}_${direction}_${date}.csv`,[header,header.map(h=>({...input,...patch})[h]??'')],date);
 const partial=parse().records[0];assert.equal(partial.amount,566);assert.equal(partial.requested,600);assert.equal(partial.unpaidAmount,34);assert.equal(partial.amountColumn,'transferredAmount');assert.equal(partial.ref,'00012345');assert.equal(partial.timeColumn,'updateTime');assert.equal(partial.sec,70527);assert.equal(partial.status,'partial');
 const success=parse({status:'SUCCESSED',amount:999}).records[0];assert.equal(success.amount,566,'success also uses paid amount');
 assert.equal(parse({status:'PARTIAL',amount:''}).records[0].amount,566,'requested amount is optional, never a fallback');
 for(const status of ['PENDING','FAILED','CANCELLED'])assert.equal(parse({status}).records.length,0);
 for(const patch of [{transferredAmount:''},{transferredAmount:'bad'},{transferredAmount:0},{transferredAmount:-1},{transferredAmount:'1.001'},{transactionId:''},{updateTime:'bad'}])assert.throws(()=>parse(patch),/JINLIPAY/);
 assert.equal(parse({status:'PARTIAL'},'D').records.length,0,'deposit partial policy unchanged');
 const dep=parse({status:'SUCCESSED'},'D').records[0];assert.equal(dep.amount,321);assert.equal(dep.amountColumn,'realAmount');
 const cat=parse({provider:'catpay',status:'SUCCESSED'},'W','CATPAY').records[0];assert.equal(cat.amount,566);assert.equal(cat.amountColumn,'transferredAmount');assert.equal(parse({provider:'catpay'},'W','CATPAY').records.length,0);
 for(const co of ['MR9','UR9','AT4','UFABET7M'])assert.throws(()=>parse({},'W','JINLIPAY',co),/เฉพาะ 3XB/);
 const bo=(extra={})=>({rowNo:1,source:'bo',formatCode:'bo_transaction_export',company:'3XB',account:'JINLIPAY',channel:'JINLIPAY',isPmChannel:true,date,sec:70500,minutePrecision:true,direction:'withdraw',amount:566,ref:'00012345',note:'Sapan: '+partial.providerRef,...extra});
 const rec=(stm,rows)=>Engine.reconcile(stm,rows,{toleranceDeposit:90,toleranceWithdraw:180,exactUniqueTolerance:600,rules:{crossDay:true,pmSuccessOnly:true,filterCarryForward:true}},[],null);
 assert.equal((await rec([partial],[bo()])).matched,1);
 for(const status of ['PARTIAL','SUCCESSED']) {
  const wrapped=parse({status,transactionId:'="00012345"'}).records[0];
  assert.equal(wrapped.ref,'00012345');assert.equal(wrapped.transactionId,'00012345');
  assert.equal((await rec([wrapped],[bo()])).matched,1,'Excel text envelope is not part of the transaction code');
  assert.equal((await rec([wrapped],[bo({ref:'12345'})])).matched,0,'leading zeros remain significant');
 }
 assert.equal(parse({transactionId:'=SUM(1,2)'}).records[0].ref,'=SUM(1,2)','only exact text envelope is unwrapped');

 for(const patch of [{amount:600},{ref:'12345'},{ref:'WRONG'},{sec:70560},{company:'MR9'}])assert.equal((await rec([partial],[bo(patch)])).matched,0,'no forced fallback on '+JSON.stringify(patch));
 assert.equal((await rec([partial],[bo(),bo({rowNo:2})])).matched,0,'ambiguous BO stays reviewable');
 const twice=Formats.parse(`3XB_PM_JINLIPAY_W_${date}.csv`,[header,header.map(h=>input[h]??''),header.map(h=>input[h]??'')],date).records;assert.equal(twice.length,2);assert.equal((await rec(twice,[bo()])).matched,0,'physical repeats retained, never consume a BO twice');
}
if(!exported)for(const file of ['n8n/audit-headless-worker.json','n8n/audit-account-recheck.json']){const w=JSON.parse(fs.readFileSync(file));assert.deepEqual(patchJinlipayWorkflow(w),w,'idempotent patch');}
console.log('PASS 3XB JINLIPAY withdrawals: paid amount, SUCCESSED/PARTIAL, exact three fields, leading zeros, rejected invalid evidence, duplicate/ambiguity protection and unaffected deposit/CATPAY/company scopes');
