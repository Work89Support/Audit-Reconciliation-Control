import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const paths=['n8n/audit-headless-worker.json','n8n/audit-round-worker.json','n8n/audit-account-recheck.json',process.env.AMB_LIVE_AUTO,process.env.AMB_LIVE_MANUAL].filter(Boolean);
const copies=[null,...paths.flatMap(p=>JSON.parse(fs.readFileSync(p)).nodes.filter(n=>['แปลงรายการเป็นมาตรฐาน','กระทบยอดและสร้าง Exception'].includes(n.name)).map(n=>n.parameters.jsCode))];
for(const code of copies){
 const module=name=>{const src=code||fs.readFileSync(name.toLowerCase()+'.js','utf8');const a=src.indexOf('const '+name+' ='),b=src.indexOf('\n})();',a);return src.slice(a,b+7);};
 const ctx=vm.createContext({console,performance});vm.runInContext(['Registry','Formats','Engine'].map(module).join('\n')+'\nglobalThis.api={Engine}',ctx);
 const record=(source,rowNo,sec,tail='',extra={})=>({company:'3NF',account:'9999990001',bank:'KBANK',date:'2026-12-17',sec,amount:100,direction:'deposit',source,rowNo,source_file_id:source+'-synthetic',...(source==='stm'?{raw:tail?'รับโอนจาก BBL X'+tail:''}:{custAccount:tail}),...extra});
 const s=(n,t,tail='',extra={})=>record('stm',n,t,tail,extra),b=(n,t,tail='',extra={})=>record('bo',n,t,tail,extra);
 const rec=(stm,bo)=>ctx.api.Engine.reconcile(stm,bo,{toleranceDeposit:90,toleranceWithdraw:180,exactUniqueTolerance:86400,rules:{crossDay:true}},[],null);
 const pairs=r=>Array.from(r.matchEvidence,m=>[m.stm.row,m.bo.row]).sort((a,b)=>a[0]-b[0]);
 let r=await rec([s(1,36000,'6531'),s(2,36000,'1642')],[b(1,36000,'xxxx-xx164-2'),b(2,36000,'9999316531')]);
 assert.equal(r.matched,2);assert.deepEqual(pairs(r),[[1,2],[2,1]],'Account evidence, not row position, disambiguates equal times');
 assert(r.matchEvidence.every(m=>m.ambBankBatch&&m.ambBankTailProof&&m.ambPolicy==='3nf-amb-bank-3h-v1'));
 r=await rec([s(1,36000,'9663'),s(2,36000,'4824')],[b(1,36000,'633-7-xxx663')]);
 assert.deepEqual(pairs(r),[[1,1]],'Three visible suffix digits can identify the valid duplicate');assert.equal(r.exceptions.length,1);
 r=await rec([s(1,36000,'7969'),s(2,36000,'8778')],[b(1,36000),b(2,36000,'5034178778')]);
 assert.deepEqual(pairs(r),[[1,1],[2,2]],'Unique remaining assignment may include an account without customer identity');
 const ws=[s(1,17*3600+26*60,'9470',{direction:'withdraw'}),s(2,17*3600+27*60,'9692',{direction:'withdraw'})];
 const wb=[b(1,17*3600+26*60+46,'2381509470',{direction:'withdraw'}),b(2,17*3600+27*60+48,'0433839692',{direction:'withdraw'})];
 assert.deepEqual(pairs(await rec(ws,wb)),[[1,1],[2,2]],'Batch choice avoids the greedy nearest transaction stealing a later row');
 assert.deepEqual(pairs(await rec([...ws].reverse(),[...wb].reverse())),[[1,1],[2,2]],'Source iteration order cannot change the assignment');
 assert.equal((await rec([s(1,36000),s(2,36060)],[b(1,36046),b(2,36108)])).matched,2,'Unique global optimum can recover both pairs without identity');
 assert.equal((await rec([s(1,36000),s(2,36000)],[b(1,36000),b(2,36000)])).matched,0,'Equal optimal assignments remain reviewable');
 assert.equal((await rec([s(1,36000),s(2,36000)],[b(1,36000)])).matched,0,'Tied partial assignments are never guessed');
 assert.deepEqual(pairs(await rec([s(1,36000),s(2,36050)],[b(1,36001)])),[[1,1]],'An unequal-size batch can have one unique optimum');
 assert.equal((await rec([s(1,36000,'9470'),s(2,36000,'9692')],[b(1,36000,'xxxxxx947x'),b(2,36000,'xxxxxx969x')])).matched,2,'Masked final positions retain their position');
 assert.equal((await rec([s(1,36000,'9470'),s(2,36000,'9692')],[b(1,36000,'xxxxxx94xx'),b(2,36000,'xxxxxx96xx')])).matched,0,'Two visible digits cannot force a pair');
 for(const altered of [{source_file_id:''},{rowNo:0}])assert.deepEqual(pairs(await rec([s(1,36000,'9470',altered),s(2,36000,'9692')],[b(1,36000,'99999470'),b(2,36000,'99999692')])),[[2,2]],'A source without physical identity stays under review while an independent proven pair can proceed');
 assert.equal((await rec([s(1,36000),s(1,36001)],[b(1,36000),b(2,36001)])).matched,0,'Duplicate physical rows cannot enter a batch');
 assert.equal((await rec(Array.from({length:13},(_,i)=>s(i+1,36000+i)),Array.from({length:13},(_,i)=>b(i+1,36000+i)))).matched,0,'Oversized ambiguous batches remain under review');
 for(const [direction,limit] of [['deposit',10800],['withdraw',10800]]){
  assert.equal((await rec([s(1,36000,'',{direction})],[b(1,36000+limit,'',{direction})])).matched,1);
  assert.equal((await rec([s(1,36000,'',{direction})],[b(1,36001+limit,'',{direction})])).matched,0,'The three-hour bank window is inclusive and cannot be widened by rescue');
 }
 for(const change of [{date:'2026-12-18'},{account:'9999990002'},{direction:'withdraw'},{amount:101},{noTime:true},{company:'3XB'}])assert.equal((await rec([s(1,36000)],[b(1,36000,'',change)])).matched,0,'Company/date/account/direction/amount/time boundaries remain mandatory');
}
console.log('3NF KBANK batch: browser and all worker copies passed');
