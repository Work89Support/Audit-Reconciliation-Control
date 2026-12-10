// Normalize only the exact Excel text envelope in 3XB CATPAY withdrawal IDs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const before = `      const celoxTransactionId = mr9MonopayWithdrawal || threeXbJinlipayWithdrawal`;
const after = `      const threeXbCatpayWithdrawal = provider === "CATPAY" && dir === "withdraw"
        && normalizeCompany((meta && meta.subco) || company) === "3XB";
      const celoxTransactionId = mr9MonopayWithdrawal || threeXbJinlipayWithdrawal || threeXbCatpayWithdrawal`;
export function patchCatpayWithdrawalRef(code) {
  if (code.includes('const threeXbCatpayWithdrawal =')) {
    assert.ok(code.includes(after), 'CATPAY reference policy drifted');
    return code;
  }
  assert.equal(code.split(before).length - 1, 1, 'CATPAY reference anchor drifted');
  return code.replace(before, after);
}
export function patchCatpayWithdrawalRefWorkflow(workflow) {
  const out = structuredClone(workflow);
  let count = 0;
  for (const node of out.nodes) {
    if (typeof node.parameters?.jsCode !== 'string' || !node.parameters.jsCode.includes('const threeXbStrictProvider =')) continue;
    node.parameters.jsCode = patchCatpayWithdrawalRef(node.parameters.jsCode);
    count++;
  }
  assert.equal(count, 2, 'Expected exactly two parser copies');
  return out;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) for (const path of process.argv.slice(2)) {
  let text = fs.readFileSync(path, 'utf8');
  if (path.endsWith('formats.js')) text = patchCatpayWithdrawalRef(text);
  else {
    const before = JSON.parse(text), after = patchCatpayWithdrawalRefWorkflow(before);
    for (let i = 0; i < before.nodes.length; i++) if (before.nodes[i].parameters?.jsCode !== after.nodes[i].parameters?.jsCode) {
      const old = JSON.stringify(before.nodes[i].parameters.jsCode);
      assert.equal(text.split(old).length - 1, 1);
      text = text.replace(old, JSON.stringify(after.nodes[i].parameters.jsCode));
    }
  }
  fs.writeFileSync(path, text);
}
