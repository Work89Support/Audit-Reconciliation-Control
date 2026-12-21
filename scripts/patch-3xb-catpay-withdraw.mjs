// Narrow parser-only patch. Private workflow exports must stay outside Git.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {patchMc8CatpayCode,withoutMc8Catpay} from './patch-mc8-catpay.mjs';
import {withoutMr9Catpay,patchMr9CatpayCode} from './patch-mr9-catpay.mjs';
export const catpayWithdrawPolicy = `      const catpayWithdrawal = subco === "3XB" && provider === "CATPAY" && dir === "withdraw";
      if (catpayWithdrawal && status !== "successed") {
        return drop("รายการไม่สำเร็จ (PM: " + (status || "-") + ") — CATPAY ถอนรับเฉพาะ successed"), null;
      }
`;
export function patchCatpayWithdrawCode(code) {
 if(code.includes('mc8_catpay_v1'))return patchMc8CatpayCode(patchCatpayWithdrawCode(withoutMc8Catpay(code)));
  if(code.includes('// mr9_catpay_v1:'))return patchMr9CatpayCode(patchCatpayWithdrawCode(withoutMr9Catpay(code)));
  if (code.includes('const catpayWithdrawal =')) {
    assert.ok(code.includes(catpayWithdrawPolicy), 'CATPAY withdrawal policy drifted');
    assert.ok(code.includes('(jinlipayWithdrawal || catpayWithdrawal) ? "transferredAmount"'));
    assert.ok(code.includes('celoxWithdrawal || jinlipayWithdrawal || catpayWithdrawal) && (!validPaid'));
    return code;
  }
  const replace = (a,b) => {
    assert.equal(code.split(a).length-1,1,'CATPAY withdrawal anchor drifted: '+a);
    code=code.replace(a,b);
  };
  replace('      const partial = ["partial", "success-partial"].includes(status);',catpayWithdrawPolicy+'      const partial = ["partial", "success-partial"].includes(status);');
  replace('const strictAmountColumn = dir === "deposit" ? "realAmount" : jinlipayWithdrawal ? "transferredAmount" : "amount";', 'const strictAmountColumn = dir === "deposit" ? "realAmount" : (jinlipayWithdrawal || catpayWithdrawal) ? "transferredAmount" : "amount";');
  replace('(celoxWithdrawal || jinlipayWithdrawal) && (!validPaid','(celoxWithdrawal || jinlipayWithdrawal || catpayWithdrawal) && (!validPaid');
  replace('|| celoxWithdrawal || jinlipayWithdrawal ? "transferredAmount" : "amount";','|| celoxWithdrawal || jinlipayWithdrawal || catpayWithdrawal ? "transferredAmount" : "amount";');
  return code;
}
export function patchCatpayWithdrawWorkflow(workflow) {
  const out=structuredClone(workflow);let count=0;
  for(const node of out.nodes) {
    const code=node.parameters?.jsCode;
    if(typeof code!=='string'||!code.includes('const threeXbStrictProvider ='))continue;
    node.parameters.jsCode=patchCatpayWithdrawCode(code);count++;
  }
  assert.equal(count,2,'Expected exactly normalizer and reconciliation parser copies');
  return out;
}
if(process.argv[1]===fileURLToPath(import.meta.url))for(const path of process.argv.slice(2)) {
  let text=fs.readFileSync(path,'utf8');
  if(path.endsWith('formats.js'))text=patchCatpayWithdrawCode(text);
  else {
    const before=JSON.parse(text),after=patchCatpayWithdrawWorkflow(before);
    for(let i=0;i<before.nodes.length;i++)if(before.nodes[i].parameters?.jsCode!==after.nodes[i].parameters?.jsCode){
      const a=JSON.stringify(before.nodes[i].parameters.jsCode),b=JSON.stringify(after.nodes[i].parameters.jsCode);
      assert.equal(text.split(a).length-1,1,'Repeated encoded module');text=text.replace(a,b);
    }
  }
  fs.writeFileSync(path,text);
}
