import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
import {catpayDepositPolicy,patchCatpayDepositCode,patchCatpayDepositWorkflow} from '../scripts/patch-3xb-catpay-deposit.mjs';
import {withoutMr9Catpay} from '../scripts/patch-mr9-catpay.mjs';
const workflow=process.env.CATPAY_TEST_WORKFLOW&&JSON.parse(fs.readFileSync(process.env.CATPAY_TEST_WORKFLOW));
const code=workflow?.nodes.find(n=>n.name==='แปลงรายการเป็นมาตรฐาน').parameters.jsCode;
function moduleCode(name){if(!code)return fs.readFileSync(name.toLowerCase()+'.js','utf8');const start=code.indexOf('const '+name+' ='),end=code.indexOf('\n})();',start);assert(start>=0&&end>start);return code.slice(start,end+7);}
const ctx=vm.createContext({console,performance});vm.runInContext(['Registry','Formats','Engine'].map(moduleCode).join('\n')+'\nglobalThis.api={Formats,Engine}',ctx);
const {Formats,Engine}=ctx.api,date='2026-12-08';
const headers=['id','provider','status','customerId','realAmount','paymentTime','amount','requestTime','expiredTime','transactionId','updateTime','transferredAmount','ยูสเซอร์'];
const base={id:'SYNTHETIC',provider:'catpay',status:'successed',customerId:'SYNTHETIC-U',realAmount:100,paymentTime:date+' 19:37:45',amount:999,requestTime:date+' 19:36:01',expiredTime:date+' 20:06:14',transactionId:'SYNTHETIC-REF',updateTime:date+' 19:38:00',transferredAmount:100,'ยูสเซอร์':'WRONG-FALLBACK'};
const parse=(patch={},dir='D')=>Formats.parse(`3XB_PM_CATPAY_${dir}_${date}.xlsx`,[headers,headers.map(h=>({...base,...patch})[h]??'')],date);
for(const status of ['successed','SUCCESSED',' successed '])assert.equal(parse({status}).records.length,1,status);
for(const status of ['success','completed','สำเร็จ','partial','success-partial','pending','fail','cancel','',null]){
 const r=parse({status});assert.equal(r.records.length,0,String(status));assert.ok(Object.keys(r.dropped).every(k=>k.startsWith('รายการไม่สำเร็จ (PM:')),'worker may accept explicit non-success evidence without admitting transactions');
}
const dep=parse().records[0];assert.equal(dep.memberCode,'SYNTHETIC-U');assert.equal(dep.amount,100);assert.equal(dep.amountColumn,'realAmount');assert.equal(dep.timeColumn,'paymentTime');assert.equal(dep.sec,19*3600+37*60+45);
const settings={toleranceDeposit:90,toleranceWithdraw:180,exactUniqueTolerance:600,providerNearTimeTolerance:600,rules:{crossDay:true,pmSuccessOnly:true,filterCarryForward:true}};
const bo={rowNo:1,source:'bo',formatCode:'bo_transaction_export',company:'3XB',date,sec:19*3600+37*60,minutePrecision:true,direction:'deposit',amount:100,account:'CATPAY',channel:'CATPAY',isPmChannel:true,memberCode:'SYNTHETIC-U',ref:'SYNTHETIC-BO',raw:'SYNTHETIC BO'};
assert.equal((await Engine.reconcile([dep],[bo],settings,[],null)).matched,1);
for(const patch of [{memberCode:'OTHER'},{amount:999},{sec:19*3600+40*60},{account:'JINLIPAY',channel:'JINLIPAY'}])assert.equal((await Engine.reconcile([dep],[{...bo,...patch}],settings,[],null)).matched,0);
assert.equal(parse({status:'success'},'W').records.length,0,'CATPAY withdrawals now also require successed');
assert.equal(parse({provider:'jinlipay',status:'success'}).records.length,1,'JINLIPAY deposit policy unchanged');
for(const field of ['customerId','realAmount','paymentTime'])assert.throws(()=>parse({[field]:''}),/CATPAY/,'never substitute fallback columns');
const canonical=fs.readFileSync('formats.js','utf8');assert.equal(patchCatpayDepositCode(canonical),canonical,'idempotent patch');
if(workflow){const next=patchCatpayDepositWorkflow(workflow);assert.deepEqual(next,workflow,'published reader already contains exact shared policy');}
for(const path of ['n8n/audit-headless-worker.json','n8n/audit-round-worker.json','n8n/audit-account-recheck.json']){
 const w=JSON.parse(fs.readFileSync(path));const modules=w.nodes.filter(n=>n.parameters?.jsCode?.includes('const threeXbStrictProvider ='));
 assert.equal(modules.length,2);assert.ok(modules.every(n=>withoutMr9Catpay(n.parameters.jsCode).includes(catpayDepositPolicy)),path+' must embed the exact shared policy');
 assert.deepEqual(patchCatpayDepositWorkflow(w),w,path+' patch must be idempotent and preserve orchestration');
}
console.log('PASS 3XB CATPAY deposits: customerId/realAmount/paymentTime, successed-only, explicit non-success handling, exact matching and unchanged other providers/withdrawals.');
