import fs from 'node:fs';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {syncPdfParsers} from './sync-worker-pdf-parsers.mjs';
import {kbankPdfCoverageGuard} from './kbank-pdf-coverage.mjs';
const root=new URL('../',import.meta.url);
export function patchKbankInterestCoverage(workflow){
  const parser=fs.readFileSync(new URL('pdf-stm.js',root),'utf8');
  const next=syncPdfParsers(workflow,parser);
  const probe=next.nodes.find(n=>n.name==='ตรวจรายการ PDF ก่อน OCR');
  const normalizer=next.nodes.find(n=>n.name==='แปลงรายการเป็นมาตรฐาน');
  assert(probe&&normalizer,'PDF probe/normalizer are required');
  const identity='native_source_file_id:meta.file.id,';
  if(!probe.parameters.jsCode.includes(identity)){
    const anchor='return [{json:{text,pdf_readable:readable,native_quality:diagnostics,';
    assert.equal(probe.parameters.jsCode.split(anchor).length,2,'Native probe anchor drifted');
    probe.parameters.jsCode=probe.parameters.jsCode.replace(anchor,anchor+identity);
  }
  if(!normalizer.parameters.jsCode.includes('// KBANK native/OCR coverage v1:')){
    const anchor="// TMN statements arrive as Word files";
    assert.equal(normalizer.parameters.jsCode.split(anchor).length,2,'PDF quality anchor drifted');
    normalizer.parameters.jsCode=normalizer.parameters.jsCode.replace(anchor,kbankPdfCoverageGuard+'\n'+anchor);
  }else{
    const start=normalizer.parameters.jsCode.indexOf('// KBANK native/OCR coverage v1:');
    const end=normalizer.parameters.jsCode.indexOf('// TMN statements arrive as Word files',start);
    assert(end>start,'Installed coverage guard boundary drifted');
    const existing=normalizer.parameters.jsCode.slice(start,end).trim();
    const known=kbankPdfCoverageGuard.trim();
    assert(existing===known||existing.replace("&&!usedManualTmnReview",'')===known,'Installed coverage guard drifted');
    normalizer.parameters.jsCode=normalizer.parameters.jsCode.slice(0,start)+known+'\n\n'+normalizer.parameters.jsCode.slice(end);
  }
  return next;
}
if(process.argv[1]===fileURLToPath(import.meta.url))for(const path of process.argv.slice(2)){
  const before=JSON.parse(fs.readFileSync(path,'utf8'));
  fs.writeFileSync(path,JSON.stringify(patchKbankInterestCoverage(before),null,2)+'\n');
}
