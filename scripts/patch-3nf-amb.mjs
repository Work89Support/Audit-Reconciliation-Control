// Install AMB modules in existing workers without replacing their graph/settings.
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {syncProviderRuntime} from './sync-provider-runtime.mjs';
export function patchAmbWorkflow(workflow) {
  const next=syncProviderRuntime(structuredClone(workflow));
  const targets=new Set(['แปลงรายการเป็นมาตรฐาน','กระทบยอดและสร้าง Exception']);
  for(let i=0;i<next.nodes.length;i++)if(!targets.has(next.nodes[i].name)){
    next.nodes[i]=structuredClone(workflow.nodes[i]);
    const node=next.nodes[i];
    if(node.name==='ตรวจรายการ PDF ก่อน OCR' && typeof node.parameters?.jsCode==='string')
      node.parameters.jsCode=node.parameters.jsCode.replaceAll('(3XBET|3XB|3X|AT4|','(3NF|3XBET|3XB|3X|AT4|');
  }
  const calculate=next.nodes.find(n=>n.name==='กระทบยอดและสร้าง Exception');
  if(!calculate)throw Error('Missing calculation node');
  let code=calculate.parameters.jsCode;
  const gate="const ambMissingBo=Formats.ambMissingBoDirections(files,job);\nif(ambMissingBo.length)return [{json:{job,result:null,exceptions:[],files:parseResults,quality_errors:[{parse_error:'3NF ต้องมี BO แยกฝาก-ถอนครบตามขอบเขต: ขาด '+ambMissingBo.join(', ')}]},pairedItem:{item:0}}];\n";
  if(!code.includes('const ambMissingBo=')){
    if(!code.includes('const stm=[],bo=[];'))throw Error('AMB BO coverage anchor changed');
    code=code.replace('const stm=[],bo=[];',gate+'const stm=[],bo=[];');
  }
  const anchor='// เมลอาจแนบไฟล์ STM/PM ชุดเดิมซ้ำต่างเวลา';
  const marker='const resolvedAmbBo=Formats.resolveAmbAccounts(stm,bo);';
  if(!code.includes(marker)){
    if(!code.includes(anchor))throw Error('AMB account resolution anchor changed');
    code=code.replace(anchor,marker+'\nbo.length=0;bo.push(...resolvedAmbBo);\n'+anchor);
  }
  code=code.replace("const systemOf=c=>['3XB'", "const systemOf=c=>c==='3NF'?'AMB':['3XB'");
  calculate.parameters.jsCode=code;
  return next;
}
if(process.argv[1]===fileURLToPath(import.meta.url))for(const file of process.argv.slice(2)){
  const text=fs.readFileSync(file,'utf8'),before=JSON.parse(text);
  fs.writeFileSync(file,JSON.stringify(patchAmbWorkflow(before),null,text.includes('\n  ')?2:0)+'\n');
}
