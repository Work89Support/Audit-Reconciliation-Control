// Normalize only the exact Excel text envelope in 3XB CATPAY withdrawal IDs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {patchMc8CatpayCode,withoutMc8Catpay} from './patch-mc8-catpay.mjs';
import {withoutMr9Catpay,patchMr9CatpayCode} from './patch-mr9-catpay.mjs';
const before = `      const celoxTransactionId = mr9MonopayWithdrawal || threeXbJinlipayWithdrawal`;
const after = `      const threeXbCatpayWithdrawal = provider === "CATPAY" && dir === "withdraw"
        && normalizeCompany((meta && meta.subco) || company) === "3XB";
      const celoxTransactionId = mr9MonopayWithdrawal || threeXbJinlipayWithdrawal || threeXbCatpayWithdrawal`;
export function patchCatpayWithdrawalRef(code) {
 if(code.includes('mc8_catpay_v1'))return patchMc8CatpayCode(patchCatpayWithdrawalRef(withoutMc8Catpay(code)));
  if(code.includes('// mr9_catpay_v1:'))return patchMr9CatpayCode(patchCatpayWithdrawalRef(withoutMr9Catpay(code)));
  if (code.includes('const threeXbCatpayWithdrawal =')) {
    assert.ok(code.includes(after), 'CATPAY reference policy drifted');
  } else {
    assert.equal(code.split(before).length - 1, 1, 'CATPAY reference anchor drifted');
    code = code.replace(before, after);
  }
  // Existing live wrappers specialize CELOX in a separate reference branch.
  const legacy = '? (mr9MonopayWithdrawal || threeXbJinlipayWithdrawal ? celoxTransactionId : transactionId)';
  if (code.includes(legacy)) {
    assert.equal(code.split(legacy).length - 1, 1, 'CATPAY legacy reference anchor drifted');
    code = code.replace(legacy, '? (mr9MonopayWithdrawal || threeXbJinlipayWithdrawal || threeXbCatpayWithdrawal ? celoxTransactionId : transactionId)');
  } else {
    assert.ok(code.includes('? celoxTransactionId : transactionRef;') || code.includes('threeXbCatpayWithdrawal ? celoxTransactionId : transactionId)'), 'Unknown CATPAY reference branch');
  }
  return code;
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
