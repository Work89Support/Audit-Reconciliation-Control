import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {patchMc8CatpayCode,patchMc8CatpayWorkflow,withoutMc8Catpay} from '../scripts/patch-mc8-catpay.mjs';
const names=['แปลงรายการเป็นมาตรฐาน','กระทบยอดและสร้าง Exception'];
const paths=['n8n/audit-headless-worker.json','n8n/audit-round-worker.json','n8n/audit-account-recheck.json',...process.argv.slice(2)];
const copies=[{name:'browser',code:null}];
for(const path of paths){const w=JSON.parse(fs.readFileSync(path));assert.deepEqual(patchMc8CatpayWorkflow(w),w,'Idempotent installed patch');
 for(const node of w.nodes.filter(n=>names.includes(n.name)))copies.push({name:path+':'+node.name,code:node.parameters.jsCode});
 const old=structuredClone(w);for(const n of old.nodes)if(names.includes(n.name))n.parameters.jsCode=withoutMc8Catpay(n.parameters.jsCode).replaceAll('1.9.121-mc8-catpay','1.9.120-mr9-catpay');
 const next=patchMc8CatpayWorkflow(old);assert.deepEqual(next,w);assert.deepEqual(next.connections,old.connections);assert.deepEqual(next.settings,old.settings);
 for(let i=0;i<w.nodes.length;i++){const a=structuredClone(old.nodes[i]),b=structuredClone(next.nodes[i]);if(names.includes(a.name)){delete a.parameters.jsCode;delete b.parameters.jsCode;}assert.deepEqual(a,b,'Keep IDs, credentials, configuration and all other nodes unchanged');}
}
const date='2026-12-21',headers=['id','amount','provider','status','customerId','realAmount','paymentTime','transactionId','transferredAmount','updateTime','requestTime','_id'];
const base={id:'SYNTHETIC-ORDER',amount:999,provider:'catpay',status:'SUCCESSED',customerId:'SYNTHETIC-USER',realAmount:100,paymentTime:date+' 12:01:59',transactionId:'="00001234"',transferredAmount:200,updateTime:date+' 12:01:59',requestTime:date+' 12:00:00',_id:'abcdefabcdefabcdefabcdef'};
const settings={toleranceDeposit:90,toleranceWithdraw:180,exactUniqueTolerance:600,providerNearTimeTolerance:600,rules:{crossDay:true,pmSuccessOnly:true,filterCarryForward:true}};
for(const {name,code} of copies){
 const mod=n=>{if(!code)return fs.readFileSync(n.toLowerCase()+'.js','utf8');const a=code.indexOf('const '+n+' ='),b=code.indexOf('\n})();',a);assert(a>=0&&b>a);return code.slice(a,b+7);};
 const ctx=vm.createContext({console,performance});vm.runInContext(['Registry','Formats','Engine'].map(mod).join('\n')+'\nglobalThis.api={Registry,Formats,Engine};',ctx);
 const {Registry,Formats,Engine}=ctx.api;
 const parse=(dir='D',patch={},company='MC8',day=date)=>Formats.parse(`${company}_PM_CATPAY_${dir}_${day}.csv`,[headers,headers.map(h=>({...base,...patch})[h]??'')],day);
 const reconcile=(s,b)=>Engine.reconcile(s,b,settings,[],null);
 for(const dir of ['D','W']){
  const r=parse(dir).records[0],withdraw=dir==='W',limit=withdraw?180:90;
  const bo=patch=>({rowNo:1,source:'bo',formatCode:'bo_transaction_export',company:'MC8',date,sec:r.sec+1,direction:r.direction,amount:r.amount,account:'CATPAY',channel:'CATPAY',isPmChannel:true,memberCode:'SYNTHETIC-USER',ref:'00001234',raw:'SYNTHETIC BO',...patch});
  for(const ext of ['csv','xlsx'])assert.equal(Registry.matchFile(`MC8_PM_CATPAY_${dir}_${date}.${ext}`).match?.subco,'MC8');
  assert.equal(r.amount,withdraw?200:100);assert.equal(r.amountColumn,withdraw?'transferredAmount':'realAmount');assert.equal(r.timeColumn,withdraw?'updateTime':'paymentTime');
  if(withdraw)assert.equal(r.transactionId,'00001234');else assert.equal(r.memberCode,'SYNTHETIC-USER');
  for(const delta of [0,1,2,limit]){const out=await reconcile([r],[bo({sec:r.sec+delta})]);assert.equal(out.matched,1,name+' inclusive '+delta);assert.equal(out.matchEvidence[0].catpayTimeToleranceSec,limit);}
  for(const delta of [limit+1,600]){const out=await reconcile([r],[bo({sec:r.sec+delta})]);assert.equal(out.matched,0,'No fallback widens time');assert(out.exceptions.every(e=>e.customerDetails.matchingCheck.code==='time_window_exceeded'));}
  for(const status of ['SUCCESS','PARTIAL','SUCCESS-PARTIAL','pending','',null])assert.equal(parse(dir,{status}).records.length,0);
  for(const status of ['SUCCESSED','successed',' successed '])assert.equal(parse(dir,{status}).records.length,1);
  for(const field of withdraw?['transactionId','transferredAmount','updateTime']:['customerId','realAmount','paymentTime'])assert.throws(()=>parse(dir,{[field]:''}),/CATPAY/);
  for(const patch of [{company:'3XB'},{company:'MR9'},{amount:r.amount+1},{account:'AUTOPEER',channel:'AUTOPEER'},{direction:withdraw?'deposit':'withdraw'},{date:'2026-12-22'},withdraw?{ref:'1234'}:{memberCode:'OTHER'}])assert.equal((await reconcile([r],[bo(patch)])).matched,0,'Company/date/identity/amount/direction stay mandatory');
  const ambiguous=await reconcile([r],[bo(),bo({rowNo:2})]);assert.equal(ambiguous.matched,0);assert(ambiguous.exceptions.every(e=>e.customerDetails.matchingCheck.code==='ambiguous'));
  assert.equal((await reconcile([r,{...r,rowNo:2}],[bo()])).matched,0,'Never suppress duplicate physical CATPAY rows by provider _id');
  assert.throws(()=>parse(dir,{},'MC8','2026-12-20'),/เริ่มใช้งาน/,'Prior business day remains disabled');
  assert.equal((await reconcile([{...r,date:'2026-12-20'}],[bo({date:'2026-12-20'})])).matched,0,'Engine also refuses historical normalized rows');
  const future=parse(dir,{paymentTime:'2026-12-22 12:01:59',updateTime:'2026-12-22 12:01:59'},'MC8','2026-12-22').records[0];assert.equal((await reconcile([future],[bo({date:'2026-12-22'})])).matched,1);
  for(const company of ['3XB','MR9']){const existing=parse(dir,{},company).records[0];assert.equal((await reconcile([existing],[bo({company})])).matched,1,'Existing CATPAY companies keep their policy');}
 }
 assert.throws(()=>Formats.parse(`MC8_PM_JINLIPAY_W_${date}.csv`,[headers,headers.map(h=>({...base,provider:'jinlipay'})[h]??'')],date),/รองรับเฉพาะ/);
}
const live=(await import('../mc8-live-sheets.js')).default;
const closed={id:'SYNTHETIC-CLOSED',company:'MC8',business_date:date,account:'CATPAY',direction:'ถอน',status:'closed',resolution_note:'PRESERVE ORIGINAL',ex_type:'missing_stm',system_amount:200};const before=JSON.stringify(closed);
assert(live.catpayCaseExplanation({...closed,status:'open'}).includes('transferredAmount'));assert.equal(live.catpayCaseExplanation({...closed,business_date:'2026-12-20',status:'open'}),'','Do not relabel the current business day cases');assert.equal(JSON.stringify(closed),before);
assert.throws(()=>patchMc8CatpayCode('unknown runtime'),/anchors/);
console.log('PASS MC8 CATPAY: next-business-date gate, exact deposit/withdraw fields, SUCCESSED-only, 90/180s bounds, ambiguity/source duplicates, other-company isolation, closed-state preservation and exact auto/manual runtime copies');
