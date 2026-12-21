import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {withoutMc8Catpay} from '../scripts/patch-mc8-catpay.mjs';
import {patchMr9CatpayCode,patchMr9CatpayWorkflow,withoutMr9Catpay} from '../scripts/patch-mr9-catpay.mjs';
const paths=['n8n/audit-headless-worker.json','n8n/audit-round-worker.json','n8n/audit-account-recheck.json',...process.argv.slice(2)];
const copies=[{name:'browser',code:null}];
for(const path of paths){const w=JSON.parse(fs.readFileSync(path));assert.deepEqual(patchMr9CatpayWorkflow(w),w,'Installed patch is idempotent');
 for(const node of w.nodes.filter(n=>['แปลงรายการเป็นมาตรฐาน','กระทบยอดและสร้าง Exception'].includes(n.name)))copies.push({name:path+':'+node.name,code:node.parameters.jsCode});
}
const date='2026-12-20',headers=['id','amount','provider','status','customerId','realAmount','paymentTime','transactionId','transferredAmount','updateTime','requestTime','_id','fee'];
const input={id:'SYNTHETIC-ORDER',amount:999,provider:'catpay',status:'SUCCESSED',customerId:'SYNTHETIC-USER',realAmount:100,paymentTime:date+' 12:01:59',transactionId:'="00001234"',transferredAmount:200,updateTime:date+' 12:01:59',requestTime:date+' 12:00:00',_id:'abcdefabcdefabcdefabcdef',fee:99};
const settings={toleranceDeposit:90,toleranceWithdraw:180,exactUniqueTolerance:600,providerNearTimeTolerance:600,rules:{crossDay:true,pmSuccessOnly:true,filterCarryForward:true}};
for(const {name,code} of copies){const mod=n=>{if(!code)return fs.readFileSync(n.toLowerCase()+'.js','utf8');const a=code.indexOf('const '+n+' ='),b=code.indexOf('\n})();',a);assert(a>=0&&b>a);return code.slice(a,b+7);};
 const ctx=vm.createContext({console,performance});vm.runInContext(['Registry','Formats','Engine'].map(mod).join('\n')+'\nglobalThis.api={Registry,Formats,Engine};',ctx);
 const {Registry,Formats,Engine}=ctx.api;
 const parse=(direction='D',patch={},company='MR9')=>Formats.parse(`${company}_PM_CATPAY_${direction}_${date}.csv`,[headers,headers.map(h=>({...input,...patch})[h]??'')],date);
 const reconcile=(s,b)=>Engine.reconcile(s,b,settings,[],null);
 for(const direction of ['D','W']){
  const r=parse(direction).records[0],withdraw=direction==='W',limit=withdraw?180:90;
  const bo=patch=>({rowNo:1,source:'bo',formatCode:'bo_transaction_export',company:'MR9',date,sec:r.sec+1,direction:r.direction,amount:r.amount,account:'CATPAY',channel:'CATPAY',isPmChannel:true,memberCode:'SYNTHETIC-USER',ref:'00001234',raw:'SYNTHETIC BO',...patch});
  assert.equal(Registry.matchFile(`MR9_PM_CATPAY_${direction}_${date}.csv`).match?.subco,'MR9');
  assert.equal(r.amount,withdraw?200:100);assert.equal(r.amountColumn,withdraw?'transferredAmount':'realAmount');assert.equal(r.timeColumn,withdraw?'updateTime':'paymentTime');
  if(withdraw){assert.equal(r.transactionId,'00001234');assert(r.raw.includes('="00001234"'));}else assert.equal(r.memberCode,'SYNTHETIC-USER');
  for(const delta of [0,1,2,limit]){const result=await reconcile([r],[bo({sec:r.sec+delta})]);assert.equal(result.matched,1,name+': inclusive '+delta);assert.equal(result.matchEvidence[0].catpayTimeToleranceSec,limit);}
  for(const delta of [limit+1,600]){const result=await reconcile([r],[bo({sec:r.sec+delta})]);assert.equal(result.matched,0,'Fallback cannot widen the configured window');assert(result.exceptions.every(e=>e.customerDetails.matchingCheck.code==='time_window_exceeded'));}
  for(const status of ['success','SUCCESS','PARTIAL','SUCCESS-PARTIAL','pending','create_failed','',null])assert.equal(parse(direction,{status}).records.length,0);
  for(const status of ['SUCCESSED','successed',' successed '])assert.equal(parse(direction,{status}).records.length,1);
  const mandatory=withdraw?['transactionId','transferredAmount','updateTime']:['customerId','realAmount','paymentTime'];
  for(const field of mandatory)assert.throws(()=>parse(direction,{[field]:''}),/CATPAY/,'Do not substitute other columns');
  for(const patch of [{company:'3XB'},{company:'MC8'},{amount:r.amount+1},{account:'AUTOPEER',channel:'AUTOPEER'},{direction:withdraw?'deposit':'withdraw'},withdraw?{ref:'1234'}:{memberCode:'OTHER'}])assert.equal((await reconcile([r],[bo(patch)])).matched,0,'Identity, company, direction and amount stay mandatory');
  const ambiguous=await reconcile([r],[bo(),bo({rowNo:2})]);assert.equal(ambiguous.matched,0);assert(ambiguous.exceptions.every(e=>e.customerDetails.matchingCheck.code==='ambiguous'));
  const duplicate=[r,{...r,rowNo:2}];assert.equal((await reconcile(duplicate,[bo()])).matched,0,'Duplicate physical PM rows sharing _id remain ambiguous');
  const sameCompany=parse(direction,{},'3XB').records[0];assert.equal((await reconcile([sameCompany],[bo({company:'3XB'})])).matched,1,'Existing 3XB policy is unchanged');
  for(const co of ['AT4','SK8','MC8','UFABET7M'])assert.throws(()=>parse(direction,{},co),co==='MC8'?/เริ่มใช้งาน/:/รองรับเฉพาะ/);
 }
 assert.throws(()=>Formats.parse(`MR9_PM_JINLIPAY_W_${date}.csv`,[headers,headers.map(h=>({...input,provider:'jinlipay'})[h]??'')],date),/รองรับเฉพาะ/,'MR9 does not inherit JINLIPAY');
}
for(const path of process.argv.slice(2)){const after=JSON.parse(fs.readFileSync(path)),before=patchMr9CatpayWorkflow(after);assert.deepEqual(before,after);const prior=structuredClone(after);for(const n of prior.nodes)if(n.parameters?.jsCode)n.parameters.jsCode=withoutMc8Catpay(n.parameters.jsCode);const stripped=structuredClone(prior);for(const n of stripped.nodes)if(['แปลงรายการเป็นมาตรฐาน','กระทบยอดและสร้าง Exception'].includes(n.name))n.parameters.jsCode=withoutMr9Catpay(n.parameters.jsCode);assert.deepEqual(patchMr9CatpayWorkflow(stripped),prior);}
const sheets=(await import('../mc8-live-sheets.js')).default;
const closed={id:'SYNTHETIC-CLOSED',company:'MR9',account:'CATPAY',direction:'ถอน',status:'closed',resolution_note:'APPROVED HISTORY',ex_type:'missing_stm',system_amount:200};
const saved=JSON.stringify(closed);assert(sheets.catpayCaseExplanation({...closed,status:'open'}).includes('transferredAmount'));assert.equal(JSON.stringify(closed),saved);
assert.throws(()=>patchMr9CatpayCode('unknown runtime'),/anchors/);
console.log('PASS MR9 CATPAY: browser and auto/manual parser copies, SUCCESSED-only, exact fields, 90/180s boundaries, reference wrappers, no cross-company pairing, physical duplicates/ambiguity, unchanged 3XB and idempotent scoped patch.');
