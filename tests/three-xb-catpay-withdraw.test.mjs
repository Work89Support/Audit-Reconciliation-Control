import assert from 'node:assert/strict';
import {withoutMr9Catpay} from '../scripts/patch-mr9-catpay.mjs';
import fs from 'node:fs';
import vm from 'node:vm';
import {patchCatpayWithdrawCode,patchCatpayWithdrawWorkflow,catpayWithdrawPolicy} from '../scripts/patch-3xb-catpay-withdraw.mjs';
import {patchCatpayWithdrawalRef,patchCatpayWithdrawalRefWorkflow} from '../scripts/patch-3xb-catpay-withdraw-ref.mjs';
const date='2026-12-09';
const headers=['id','provider','status','transactionId','updateTime','transferredAmount','amount','fee','requestTime','customerId','realAmount','paymentTime'];
const input={id:'SYNTHETIC-ORDER',provider:'catpay',status:'SUCCESSED',transactionId:'00012345',updateTime:date+' 12:03:52',transferredAmount:888,amount:900,fee:12,requestTime:date+' 12:00:00',customerId:'SYNTHETIC-USER',realAmount:321,paymentTime:date+' 12:01:22'};
const settings={toleranceDeposit:90,toleranceWithdraw:180,exactUniqueTolerance:600,rules:{crossDay:true,pmSuccessOnly:true,filterCarryForward:true}};
const exported=process.env.CATPAY_WITHDRAW_WORKFLOW&&JSON.parse(fs.readFileSync(process.env.CATPAY_WITHDRAW_WORKFLOW));
const copies=exported?exported.nodes.filter(n=>['แปลงรายการเป็นมาตรฐาน','กระทบยอดและสร้าง Exception'].includes(n.name)).map(n=>n.parameters.jsCode):[null];
for(const code of copies){
  function module(name){if(!code)return fs.readFileSync(name.toLowerCase()+'.js','utf8');const start=code.indexOf('const '+name+' ='),end=code.indexOf('\n})();',start);assert(start>=0&&end>start);return code.slice(start,end+7);}
  const ctx=vm.createContext({console,performance});vm.runInContext(['Registry','Formats','Engine'].map(module).join('\n')+'\nglobalThis.api={Formats,Engine};',ctx);
  const {Formats,Engine}=ctx.api;
  const parse=(patch={},dir='W',provider='CATPAY',co='3XB')=>Formats.parse(`${co}_PM_${provider}_${dir}_${date}.csv`,[headers,headers.map(h=>({...input,...patch})[h]??'')],date);
  for(const status of ['SUCCESSED','successed',' successed '])assert.equal(parse({status}).records.length,1);
  for(const status of ['success','สำเร็จ','PARTIAL','SUCCESS-PARTIAL','PENDING','FAILED','CANCELLED','',null]){
    const out=parse({status});assert.equal(out.records.length,0,String(status));assert.ok(Object.keys(out.dropped).every(k=>k.startsWith('รายการไม่สำเร็จ (PM:')));
  }
  const row=parse().records[0];assert.equal(row.amount,888);assert.equal(row.amountColumn,'transferredAmount');assert.equal(row.timeColumn,'updateTime');assert.equal(row.sec,43432);assert.equal(row.ref,'00012345');
  assert.equal(parse({amount:'',fee:999}).records[0].amount,888,'Requested amount and fee never substitute or reduce paid amount');
  for(const patch of [{transferredAmount:''},{transferredAmount:'bad'},{transferredAmount:0},{transferredAmount:-1},{transferredAmount:'1.001'},{transferredAmount:'1e3'},{transactionId:''},{updateTime:''},{updateTime:'bad'}])assert.throws(()=>parse(patch),/CATPAY/);
  const bo=(patch={})=>({rowNo:1,source:'bo',formatCode:'bo_transaction_export',company:'3XB',date,sec:43380,minutePrecision:true,direction:'withdraw',amount:888,account:'CATPAY',channel:'CATPAY',isPmChannel:true,ref:'00012345',raw:'SYNTHETIC BO',...patch});
  const rec=(pm,rows)=>Engine.reconcile(pm,rows,settings,[],null);
  assert.equal((await rec([row],[bo()])).matched,1);
  const wrapped=parse({transactionId:'="00012345"'}).records[0];
  assert.equal(wrapped.transactionId,'00012345');
  assert.equal(wrapped.ref,'00012345');
  assert.ok(wrapped.raw.includes('="00012345"'),'Raw evidence retains the original envelope');
  assert.equal((await rec([wrapped],[bo()])).matched,1,'Exact Excel text envelope is equivalent to the plain BO ID');
  assert.equal((await rec([wrapped],[bo({ref:'12345'})])).matched,0,'Leading zeros remain significant');
  for(const ref of ['=00012345','="00012345','00012345"','="00012345"&"x"']) {
    assert.equal((await rec(parse({transactionId:ref}).records,[bo()])).matched,0,'Malformed or expression-like IDs cannot become valid BO IDs');
  }
  assert.equal(parse({transactionId:'="00012345"'},'D').records[0].transactionId,'="00012345"','Deposit reference policy is unchanged');
  for(const patch of [{ref:'12345'},{ref:'OTHER'},{amount:900},{sec:row.sec+181},{account:'JINLIPAY',channel:'JINLIPAY'},{company:'MR9'}])assert.equal((await rec([row],[bo(patch)])).matched,0,'All three matching fields and scope are mandatory');
  assert.equal((await rec([row],[bo({sec:row.sec,minutePrecision:false})])).matched,1);
  assert.equal((await rec([row],[bo({sec:row.sec+1,minutePrecision:false})])).matched,1,'CATPAY uses configured withdrawal seconds');
  assert.equal((await rec([row],[bo(),bo({rowNo:2})])).matched,0,'Ambiguous BO is not forced');
  const twice=parse();twice.records.push({...twice.records[0],rowNo:3});assert.equal((await rec(twice.records,[bo()])).matched,0,'Physical repeats never consume the same BO twice');
  const dep=parse({},'D').records[0];assert.equal(dep.amount,321);assert.equal(dep.memberCode,'SYNTHETIC-USER');assert.equal(dep.timeColumn,'paymentTime');
  assert.equal(parse({provider:'jinlipay',status:'PARTIAL'},'W','JINLIPAY').records[0].amount,888,'JINLIPAY still accepts PARTIAL');
  for(const co of ['AT4','SK8','UFABET7M'])assert.throws(()=>parse({},'W','CATPAY',co),/เฉพาะ 3XB/);
}
assert.equal(patchCatpayWithdrawCode(fs.readFileSync('formats.js','utf8')),fs.readFileSync('formats.js','utf8'));
assert.equal(patchCatpayWithdrawalRef(fs.readFileSync('formats.js','utf8')),fs.readFileSync('formats.js','utf8'));
assert.throws(()=>patchCatpayWithdrawalRef('unknown parser'),/anchor drifted/);
const legacyRef=fs.readFileSync('formats.js','utf8')
 .replace('["CELOX", "MONOPAY", "CATPAY", "JINLIPAY"].includes(provider)', '["MONOPAY", "CATPAY", "JINLIPAY"].includes(provider)')
 .replace('? celoxTransactionId : transactionRef;', '? (mr9MonopayWithdrawal || threeXbJinlipayWithdrawal ? celoxTransactionId : transactionId) : provider === "CELOX" && dir === "withdraw" ? celoxTransactionId : transactionRef;');
const patchedLegacy=patchCatpayWithdrawalRef(legacyRef);
assert.ok(patchedLegacy.includes('threeXbCatpayWithdrawal ? celoxTransactionId : transactionId)'));
assert.equal(patchCatpayWithdrawalRef(patchedLegacy),patchedLegacy);
assert.throws(()=>patchCatpayWithdrawCode('unrecognized parser'),/anchor drifted/);
for(const path of ['n8n/audit-headless-worker.json','n8n/audit-round-worker.json','n8n/audit-account-recheck.json']){
  const w=JSON.parse(fs.readFileSync(path));assert.deepEqual(patchCatpayWithdrawWorkflow(w),w);
  assert.equal(w.nodes.filter(n=>n.parameters?.jsCode&&withoutMr9Catpay(n.parameters.jsCode).includes(catpayWithdrawPolicy)).length,2);
  assert.deepEqual(patchCatpayWithdrawalRefWorkflow(w),w);
}
if(exported)assert.deepEqual(patchCatpayWithdrawWorkflow(exported),exported);
if(exported)assert.deepEqual(patchCatpayWithdrawalRefWorkflow(exported),exported);
console.log('PASS CATPAY withdrawals: successed only, transactionId/updateTime/transferredAmount, no amount/fee fallback, strict evidence, exact matching, ambiguity/repeat protection and auto/manual parity');
