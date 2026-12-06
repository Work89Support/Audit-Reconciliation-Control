// Patch only the reviewed transaction-id envelope handling. Preserve private
// production modules, wrappers, graph, credentials, triggers and settings.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
export function patchMonopayCode(code){
 if(!code.includes('const Formats ='))return code;
 if(code.includes('const mr9MonopayWithdrawal ='))return code;
 const before='      const celoxTransactionId = provider === "CELOX"';
 const after='      const mr9MonopayWithdrawal = provider === "MONOPAY" && dir === "withdraw"\n'
  +'        && normalizeCompany((meta && meta.subco) || company) === "MR9";\n'
  +'      const celoxTransactionId = mr9MonopayWithdrawal\n'
  +'        ? String(transactionId).trim().replace(/^="([\\s\\S]*)"$/, "$1")\n'
  +'        : provider === "CELOX"';
 assert.equal(code.split(before).length-1,1,'Transaction-id anchor changed');
 code=code.replace(before,after);
 // Older production wrappers already specialize CELOX in a different branch.
 // Keep that branch intact and canonicalize only the new MR9 withdrawal ref.
 const legacyRef='? transactionId : provider === "CELOX" && dir === "withdraw" ? celoxTransactionId : transactionRef;';
 if(code.includes(legacyRef)){
  assert.equal(code.split(legacyRef).length-1,1,'Legacy reference anchor changed');
  code=code.replace(legacyRef,'? (mr9MonopayWithdrawal ? celoxTransactionId : transactionId) : provider === "CELOX" && dir === "withdraw" ? celoxTransactionId : transactionRef;');
 }
 const required='        const missing = required.filter(name => !String(valExact(f, r, name)).trim());';
 assert.equal(code.split(required).length-1,1,'Required-fields anchor changed');
 return code.replace(required,required+'\n        if (mr9MonopayWithdrawal && !String(celoxTransactionId).trim() && !missing.includes("transactionId")) missing.push("transactionId");');
}
export function patchMonopayWorkflow(workflow){
 const result=structuredClone(workflow);let count=0;
 for(const node of result.nodes||[]){const code=node.parameters?.jsCode;if(typeof code!=='string'||!code.includes('const celoxTransactionId ='))continue;node.parameters.jsCode=patchMonopayCode(code);count++;}
 assert.equal(count,2,'Expected normalizer and reconciliation nodes');return result;
}
export function patchMonopayWorkflowText(text){
 const source=JSON.parse(text),patched=patchMonopayWorkflow(source);
 source.nodes.forEach((n,i)=>{if(n.parameters?.jsCode!==patched.nodes[i].parameters?.jsCode)text=text.split(JSON.stringify(n.parameters.jsCode)).join(JSON.stringify(patched.nodes[i].parameters.jsCode));});return text;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 for(const path of process.argv.slice(2)){const before=fs.readFileSync(path,'utf8');fs.writeFileSync(path,patchMonopayWorkflowText(before));}
}
