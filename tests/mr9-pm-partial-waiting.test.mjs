import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import sheets from '../mc8-live-sheets.js';
const copies=[{name:'browser',code:fs.readFileSync('formats.js','utf8')+'\n'+fs.readFileSync('engine.js','utf8')}];
for(const path of ['n8n/audit-headless-worker.json','n8n/audit-account-recheck.json']){
 const workflow=JSON.parse(fs.readFileSync(path));
 const node=workflow.nodes.find(n=>n.name==='กระทบยอดและสร้าง Exception');
 const code=node.parameters.jsCode;
 const module=name=>{const a=code.indexOf('const '+name+' ='),b=code.indexOf('\n})();',a);assert(a>=0&&b>a);return code.slice(a,b+7);};
 copies.push({name:path,code:module('Formats')+'\n'+module('Engine')});
 assert(code.includes('waiting_bo:result.waitingBo||[]'),'Saved results retain waiting source rows');
}
for(const {name,code} of copies){
 const ctx=vm.createContext({console,performance,setTimeout});vm.runInContext(code+'\nthis.engine=Engine;',ctx);
 const base={company:'MR9',subco:'MR9',date:'2026-12-21',sec:43200,direction:'deposit',amount:100,account:'CATPAY',channel:'CATPAY',isPmChannel:true,memberCode:'SYNTHETIC',rowNo:1,source_file_id:'synthetic-pm',raw:'synthetic evidence'};
 const bank={...base,account:'5034674009',channel:'SCB',bank:'SCB',isPmChannel:false,amount:37,rowNo:2,source_file_id:'synthetic-bo'};
 const result=await ctx.engine.reconcile([base],[{...base,source_file_id:'synthetic-bo',sec:43201},bank],{toleranceDeposit:90,toleranceWithdraw:180},[],null);
 assert.equal(result.matched,1,name);assert.equal(result.exceptions.length,0,name);assert.equal(result.noStmCount,1);assert.equal(result.waitingBo.length,1);
 const waiting=result.waitingBo[0];assert.equal(waiting.status,'waiting_source');assert.equal(waiting.riskAmount,0);assert.equal(waiting.systemAmount,37);assert.equal(waiting.boSource.fileId,'synthetic-bo');assert.equal(waiting.boSource.row,2);
 const rows=sheets.rowsOf({run:{summary:{waiting_bo:result.waitingBo}},cases:[]},'MR9');assert.equal(rows.length,1);assert.equal(rows[0].boAmount,37);assert.equal(rows[0].pmAmount,null);
}
console.log('PASS MR9 browser/auto/manual: received PM matches; missing SCB remains visible waiting with exact source row, no actual case or fabricated loss');
