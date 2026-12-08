// Narrow patch for existing private exports; no runtime wrappers or graph edits.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
export function patchJinlipayCode(code) {
 if (code.includes('const threeXbStrictProvider =') && !code.includes('const threeXbJinlipayWithdrawal =')) {
  const anchor='      const celoxTransactionId = mr9MonopayWithdrawal';
  assert.equal(code.split(anchor).length-1,1,'JINLIPAY wrapped-reference anchor changed');
  code=code.replace(anchor,'      const threeXbJinlipayWithdrawal = provider === "JINLIPAY" && dir === "withdraw"\n'
   +'        && normalizeCompany((meta && meta.subco) || company) === "3XB";\n'
   +'      const celoxTransactionId = mr9MonopayWithdrawal || threeXbJinlipayWithdrawal');
 }
 const legacyRef='? (mr9MonopayWithdrawal ? celoxTransactionId : transactionId)';
 if (code.includes(legacyRef)) code=code.replace(legacyRef,'? (mr9MonopayWithdrawal || threeXbJinlipayWithdrawal ? celoxTransactionId : transactionId)');
 if (code.includes('const jinlipayWithdrawal =')) return code;
 if (!code.includes('const threeXbStrictProvider =')) return code;
 const replace=(a,b)=>{assert.equal(code.split(a).length-1,1,'JINLIPAY anchor changed: '+a);code=code.replace(a,b);};
 replace('      const celoxWithdrawal = subco === "3XB" && provider === "CELOX" && dir === "withdraw";',
  '      const celoxWithdrawal = subco === "3XB" && provider === "CELOX" && dir === "withdraw";\n'
  +'      const jinlipayWithdrawal = subco === "3XB" && provider === "JINLIPAY" && dir === "withdraw";');
 replace('&& !celoxWithdrawal)) {','&& !celoxWithdrawal && !jinlipayWithdrawal)) {');
 replace('const required = dir === "deposit" ? ["customerId", "realAmount", "paymentTime"] : ["amount", "transactionId", "updateTime"];',
  'const strictAmountColumn = dir === "deposit" ? "realAmount" : jinlipayWithdrawal ? "transferredAmount" : "amount";\n'
  +'        const required = dir === "deposit" ? ["customerId", strictAmountColumn, "paymentTime"] : [strictAmountColumn, "transactionId", "updateTime"];');
 replace('const value = num(valExact(f, r, dir === "deposit" ? "realAmount" : "amount"));','const value = num(valExact(f, r, strictAmountColumn));');
 replace('if (celoxWithdrawal && (!validPaid || !String(valExact(f, r, "transferredAmount")).trim())) {',
  'if ((celoxWithdrawal || jinlipayWithdrawal) && (!validPaid || !String(valExact(f, r, "transferredAmount")).trim())) {');
 replace('throw new Error(`CELOX ถอน แถว ${i + 1}: transferredAmount ต้องเป็นยอดจ่ายจริงที่ถูกต้อง ห้ามใช้ amount แทน`);',
  'throw new Error(`${provider} ถอน แถว ${i + 1}: transferredAmount ต้องเป็นยอดจ่ายจริงที่ถูกต้อง ห้ามใช้ amount แทน`);');
 replace('|| celoxWithdrawal ? "transferredAmount" : "amount";','|| celoxWithdrawal || jinlipayWithdrawal ? "transferredAmount" : "amount";');
 return code;
}
export function patchJinlipayWorkflow(w) {
 const out=structuredClone(w);let count=0;
 for(const n of out.nodes){const code=n.parameters?.jsCode;if(typeof code!=='string'||!code.includes('const threeXbStrictProvider ='))continue;
  n.parameters.jsCode=patchJinlipayCode(code);count++;}
 assert.equal(count,2,'Only normalizer and reconciliation modules should change');return out;
}
if(process.argv[1]===fileURLToPath(import.meta.url))for(const p of process.argv.slice(2)){
 let text=fs.readFileSync(p,'utf8');if(p.endsWith('formats.js'))text=patchJinlipayCode(text);
 else {const w=JSON.parse(text),out=patchJinlipayWorkflow(w);for(let i=0;i<w.nodes.length;i++)if(w.nodes[i].parameters?.jsCode!==out.nodes[i].parameters?.jsCode)text=text.split(JSON.stringify(w.nodes[i].parameters.jsCode)).join(JSON.stringify(out.nodes[i].parameters.jsCode));}
 fs.writeFileSync(p,text);
}
