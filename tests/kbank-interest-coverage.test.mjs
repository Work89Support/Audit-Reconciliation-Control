import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {patchKbankInterestCoverage} from '../scripts/patch-kbank-interest-coverage.mjs';
import {kbankPdfCoverageGuard} from '../scripts/kbank-pdf-coverage.mjs';

const files=['n8n/audit-headless-worker.json','n8n/audit-round-worker.json','n8n/audit-account-recheck.json'];
for(const path of [process.env.KBANK_LIVE_AUTO,process.env.KBANK_LIVE_MANUAL])if(path)files.push(path);
const parsers=[fs.readFileSync('pdf-stm.js','utf8')];
for(const file of files){
  const wf=JSON.parse(fs.readFileSync(file,'utf8')),before=JSON.stringify(wf);
  const patched=patchKbankInterestCoverage(wf);
  assert.equal(JSON.stringify(wf),before,'patch does not mutate source export');
  assert.deepEqual(patchKbankInterestCoverage(patched),patched,'patch is idempotent');
  assert.deepEqual(patched.connections,wf.connections);
  assert.deepEqual(patched.settings,wf.settings);
  for(const n of patched.nodes){
    const old=wf.nodes.find(x=>x.id===n.id);
    if(!['ตรวจรายการ PDF ก่อน OCR','แปลงรายการเป็นมาตรฐาน'].includes(n.name))assert.deepEqual(n,old,'unrelated node remains intact');
    else{
      assert.deepEqual({...n,parameters:{...n.parameters,jsCode:''}},{...old,parameters:{...old.parameters,jsCode:''}});
      assert(n.parameters.jsCode.includes(n.name.includes('ก่อน')?'native_source_file_id:meta.file.id':'// KBANK native/OCR coverage v1:'));
      parsers.push(n.parameters.jsCode);
    }
  }
}
const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
for(const code of parsers){
  const a=code.indexOf('const PdfStm ='),b=code.indexOf('\n})();',a);
  const context=vm.createContext({console});vm.runInContext(code.slice(a,b+7)+'\nglobalThis.P=PdfStm',context);
  const p=context.P;
  const heading='ธนาคารกสิกรไทย\nเลขที่บัญชีเงินฝาก 999-1-23456-7\n';
  const row='18-12-26 23:59 โอนเข้า/หักบัญชีอัตโนมัติ1,004.25 รหัสอ้างอิง PCB00000รับดอกเบี้ยเงินฝาก 4.25';
  const result=await p.parseText('3NF_STM_KB_SYNTHETIC_DW.pdf',heading+row,'2026-12-18');
  assert.equal(result.quality.complete,true);assert.equal(result.records.length,1);
  assert.equal(result.records[0].amount,4.25);assert.equal(result.records[0].balance,1004.25);
  assert.equal(result.records[0].direction,'deposit','channel containing debit text must not reverse interest');
  const ordinary=await p.parseText('UFABET7M_STM_KB_SYNTHETIC_DW.pdf',heading+'18-12-26 21:00 K PLUS1,000.00 โอนไป X0000 TESTโอนเงิน 100.00\n'+row,'2026-12-18');
  assert.equal(ordinary.quality.complete,true);assert.equal(ordinary.records.length,2);assert.equal(ordinary.records[0].direction,'withdraw');
  for(const malformed of [row.replace(' 4.25',''),row+' 7.00',row.replace(' 23:59','')]){
    const bad=await p.parseText('3NF_STM_KB_SYNTHETIC_DW.pdf',heading+malformed,'2026-12-18');
    assert.equal(bad.quality.complete,false,'missing/ambiguous cells remain gated');
  }
}
const check=new AsyncFunction('norm','probe','id','bank','initial',`let parseError=initial,ext='pdf',usedManualTmnReview=false,file={id};norm.header={bank};const $=()=>({item:{json:probe}});${kbankPdfCoverageGuard}return parseError;`);
const probe={native_source_file_id:'same-file',native_quality:{parsedRows:99,unreadRows:[{}]}};
assert.match(await check({quality:{parsedRows:3}},probe,'same-file','KBANK',null),/3 จากอย่างน้อย 100/);
assert.equal(await check({quality:{parsedRows:100}},probe,'same-file','KBANK',null),null);
assert.match(await check({quality:{parsedRows:100}},probe,'different-file','KBANK',null),/ไม่ตรงกับไฟล์นี้/);
assert.equal(await check({quality:{parsedRows:3}},probe,'same-file','SCB',null),null,'other bank guard unchanged');
assert.equal(await check({quality:{parsedRows:3}},probe,'same-file','KBANK','existing error'),'existing error');
console.log('PASS KBANK interest: native amount/balance/direction, incomplete rows, all worker parsers, OCR coverage and file identity.');
