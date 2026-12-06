import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
import {patchBblWorkflow} from '../scripts/patch-bbl-clockless-multiplicity.mjs';
const workflows=process.env.BBL_TEST_WORKFLOW?[process.env.BBL_TEST_WORKFLOW]:['n8n/audit-headless-worker.json','n8n/audit-round-worker.json','n8n/audit-account-recheck.json'];
const sources=[['browser',fs.readFileSync(new URL('../engine.js',import.meta.url),'utf8')]];
for(const path of workflows){const w=JSON.parse(fs.readFileSync(path,'utf8'));const patched=patchBblWorkflow(w);assert.deepEqual(patched,w,'reviewed worker patch is idempotent');for(const node of w.nodes.filter(n=>['แปลงรายการเป็นมาตรฐาน','กระทบยอดและสร้าง Exception'].includes(n.name)&&n.parameters?.jsCode?.includes('const Engine ='))){const code=node.parameters.jsCode,start=code.indexOf('const Engine ='),end=code.indexOf('\n})();',start);assert.ok(start>=0&&end>start);sources.push([path+':'+node.name,code.slice(start,end+7)]);}}
for(const [name,source] of sources){
 const c=vm.createContext({console,performance,setTimeout});vm.runInContext(source+';globalThis.E=Engine;',c);
 for(const company of ['AT4','SK8'])for(const direction of ['deposit','withdraw']){
  const make=(amount,i,side)=>({source:side,formatCode:side==='stm'?'stm_pdf':'bo_transaction_export',company,bank:'BBL',account:'1110000001',date:'2026-12-05',direction,amount,noTime:side==='stm',sec:side==='stm'?0:120+i*100,rowNo:i+20,source_file_id:'synthetic-'+side,balance:10000,raw:'SYNTHETIC '+side+i});
  const run=async(sa,ba)=>{let balance=10000;const stm=sa.map((a,i)=>({...make(a,i,'stm'),balance:balance+=direction==='deposit'?a:-a})),bo=ba.map((a,i)=>make(a,i,'bo'));return c.E.reconcile(stm,bo,{toleranceDeposit:120,toleranceWithdraw:120},[],null);};
  let r=await run([50,1500,100],[50,1500,100,100]);assert.equal(r.matched,2,name+' must retain one-to-two ambiguity');assert.equal(r.exceptions.filter(e=>e.type==='missing_bo'&&e.bankAmount===100).length,1);
  r=await run([0.01,0.01,0.01],[0.01]);assert.equal(r.matched,0);assert.equal(r.exceptions.filter(e=>e.type==='missing_bo').length,3,'preserve every small statement occurrence');
  r=await run([50,100,100],[50,100,100]);assert.equal(r.matched,3,'equal multiplicity stays supported');
  r=await run([50,1500,100],[50,1500,100]);assert.equal(r.matched,3,'exact unique pairs unchanged');
 }
}
console.log('PASS BBL clockless multiplicity: browser and both Engine nodes in automatic/manual workers, deposits/withdrawals, unequal and equal repeats, distinct small occurrences and unique amounts');
