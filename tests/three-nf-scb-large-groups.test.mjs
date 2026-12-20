import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {performance} from 'node:perf_hooks';

const paths=['n8n/audit-headless-worker.json','n8n/audit-round-worker.json','n8n/audit-account-recheck.json',process.env.AMB_LIVE_AUTO,process.env.AMB_LIVE_MANUAL].filter(Boolean);
const copies=[null,...paths.flatMap(p=>JSON.parse(fs.readFileSync(p)).nodes.filter(n=>['แปลงรายการเป็นมาตรฐาน','กระทบยอดและสร้าง Exception'].includes(n.name)).map(n=>n.parameters.jsCode))];
const module=(code,name)=>{const src=code||fs.readFileSync(name.toLowerCase()+'.js','utf8'),a=src.indexOf('const '+name+' ='),b=src.indexOf('\n})();',a);assert(a>=0&&b>a);return src.slice(a,b+7);};
const record=(source,rowNo,sec,extra={})=>({company:'3NF',subco:'3NF',account:'9999990002',bank:'SCB',date:'2026-12-19',direction:'deposit',amount:100,sec,source,source_file_id:'synthetic-'+source,rowNo,...extra});
const stm=(n,t,extra)=>record('stm',n,t,extra),bo=(n,t,extra)=>record('bo',n,t,extra);
const pairs=r=>Array.from(r.matchEvidence,m=>[m.stm.row,m.bo.row]).sort((a,b)=>a[0]-b[0]);
const checkCodes=r=>Array.from(r.exceptions,e=>e.customerDetails.matchingCheck.code);

// Independent exhaustive oracle: intersection of ALL maximum-cardinality,
// minimum-distance assignments. Small random groups exercise unequal sizes,
// unmatched vertices, alternate cycles and partially forced assignments.
function oracle(ss,bs){
 let best=-1,cost=Infinity,intersection=null;
 const walk=(i,used,chosen,total)=>{
  if(i===ss.length){const count=chosen.length;if(count>best||count===best&&total<cost){best=count;cost=total;intersection=new Set(chosen);}
   else if(count===best&&total===cost)intersection=new Set([...intersection].filter(k=>chosen.includes(k)));return;}
  walk(i+1,used,chosen,total);
  bs.forEach((b,j)=>{const dt=Math.abs(ss[i]-b);if(used.has(j)||dt>10800)return;used.add(j);walk(i+1,used,[...chosen,(i+1)+':'+(j+1)],total+dt);used.delete(j);});
 };walk(0,new Set(),[],0);return [...intersection].sort();
}
for(const [copyIndex,code] of copies.entries()){
 const ctx=vm.createContext({console,performance});vm.runInContext(['Registry','Formats','Engine'].map(n=>module(code,n)).join('\n')+'\nglobalThis.api=Engine',ctx);
 const rec=(ss,bs)=>ctx.api.reconcile(ss,bs,{toleranceDeposit:90,toleranceWithdraw:180,exactUniqueTolerance:86400,rules:{crossDay:true}},[],null);
 const ss=Array.from({length:25},(_,i)=>stm(i+1,5520+i*1285)),bs=Array.from({length:25},(_,i)=>bo(i+1,5520+i*1285));
 let result=await rec(ss,bs);
 assert.equal(result.matched,25,'Connected groups beyond 12 use their proven optimum');
 assert.equal(result.exceptions.length,0);assert.deepEqual(pairs(result),ss.map((_,i)=>[i+1,i+1]));
 assert(result.matchEvidence.every(m=>m.ambTimeToleranceSec===10800&&m.ambBankGroup.forced&&m.ambBankGroup.stm===25));
 assert.deepEqual(pairs(await rec([...ss].reverse(),[...bs].reverse())),pairs(result),'Input order cannot choose a pair');
 const tiedStm=Array.from({length:13},(_,i)=>stm(i+1,36000)),tiedBo=Array.from({length:13},(_,i)=>bo(i+1,36000));
 result=await rec(tiedStm,tiedBo);assert.equal(result.matched,0);assert.equal(result.exceptions.length,26);
 assert(checkCodes(result).every(c=>c==='ambiguous_assignment'),'Actual alternate optima have an accurate reason');
 result=await rec([stm(1,35000),stm(2,36000),stm(3,36000)],[bo(1,35000),bo(2,36000),bo(3,36000)]);
 assert.deepEqual(pairs(result),[[1,1]],'A forced pair can proceed while true ambiguity stays reviewable');
 assert(checkCodes(result).every(c=>c==='ambiguous_assignment'));
 result=await rec([stm(1,36000),stm(2,36000)],[bo(1,36000)]);assert.equal(result.matched,0,'Alternate unmatched vertices count as ambiguity');
 result=await rec([stm(1,35000),stm(2,36000)],[bo(1,35000)]);assert.deepEqual(pairs(result),[[1,1]]);
 assert.deepEqual(checkCodes(result),['candidate_reserved'],'A reserved candidate is not called ambiguous');
 for(const change of [{source_file_id:''},{rowNo:0}]){
  result=await rec([stm(1,35000,change),stm(2,36000)],[bo(1,35000),bo(2,36000)]);assert.equal(result.matched,0);
  assert(checkCodes(result).every(c=>c==='source_proof_missing'));
 }
 result=await rec([stm(1,35000),stm(1,36000)],[bo(1,35000),bo(2,36000)]);assert.equal(result.matched,0);
 assert(checkCodes(result).every(c=>c==='source_identity_duplicate'));
 result=await rec([stm(1,35000,{raw:'รับโอนจาก SCB x1111'}),stm(2,36000,{raw:'รับโอนจาก SCB x1111'})],[bo(1,35000,{custAccount:'xxxx2222'}),bo(2,36000,{custAccount:'xxxx2222'})]);
 assert.equal(result.matched,0);assert(checkCodes(result).every(c=>c==='customer_account_conflict'));
 assert.equal((await rec([stm(1,35000)],[bo(1,45800)])).matched,1);
 result=await rec([stm(1,35000)],[bo(1,45801)]);assert.equal(result.matched,0);assert(checkCodes(result).every(c=>c==='time_window_exceeded'));
 for(const change of [{date:'2026-12-20'},{company:'AT4',subco:'AT4'},{bank:'KBANK'},{account:'9999990003'},{direction:'withdraw'},{amount:101},{noTime:true}])assert.equal((await rec([stm(1,35000)],[bo(1,35000,change)])).matched,0);
 for(const change of [{bank:'KBANK'},{direction:'withdraw'}])assert.equal((await rec(ss.map(r=>({...r,...change})),bs.map(r=>({...r,...change})))).matched,0,'Other policies retain their existing group guard');
 if(copyIndex===0){
  let seed=81491;const rand=n=>{seed=(seed*1664525+1013904223)>>>0;return seed%n;};
  for(let trial=0;trial<180;trial++){
   const st=Array.from({length:1+rand(5)},()=>rand(7)*3600),bt=Array.from({length:1+rand(5)},()=>rand(7)*3600);
   const actual=await rec(st.map((t,i)=>stm(i+1,t)),bt.map((t,i)=>bo(i+1,t)));
   assert.deepEqual(pairs(actual).map(p=>p.join(':')).sort(),oracle(st,bt),'Exhaustive optimum proof trial '+trial);
  }
  const start=performance.now();result=await rec(Array.from({length:100},(_,i)=>stm(i+1,10000+i*60)),Array.from({length:100},(_,i)=>bo(i+1,10000+i*60)));
  assert.equal(result.matched,100);assert(performance.now()-start<10000,'Dense 100-row groups finish within the worker budget');
 }
}
console.log('3NF SCB large groups: forced pairs, true ambiguity, source guards, 3-hour boundary and worker parity passed');
