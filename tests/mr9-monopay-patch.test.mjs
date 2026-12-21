import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import {patchMonopayCode,patchMonopayWorkflow} from '../scripts/patch-mr9-monopay-quoted-id.mjs';
import {withoutMr9Catpay} from '../scripts/patch-mr9-catpay.mjs';
// Build the historical MONOPAY patch fixture before later provider envelope rules.
const current=withoutMr9Catpay(fs.readFileSync(new URL('../formats.js',import.meta.url),'utf8'))
 .replace('      const threeXbCatpayWithdrawal = provider === "CATPAY" && dir === "withdraw"\n        && normalizeCompany((meta && meta.subco) || company) === "3XB";\n','')
 .replace(' || threeXbCatpayWithdrawal','')
 .replace('      const threeXbJinlipayWithdrawal = provider === "JINLIPAY" && dir === "withdraw"\n        && normalizeCompany((meta && meta.subco) || company) === "3XB";\n','')
 .replace('const celoxTransactionId = mr9MonopayWithdrawal || threeXbJinlipayWithdrawal','const celoxTransactionId = mr9MonopayWithdrawal');
const extra='        if (mr9MonopayWithdrawal && !String(celoxTransactionId).trim() && !missing.includes("transactionId")) missing.push("transactionId");\n';
const modern='      const mr9MonopayWithdrawal = provider === "MONOPAY" && dir === "withdraw"\n        && normalizeCompany((meta && meta.subco) || company) === "MR9";\n      const celoxTransactionId = mr9MonopayWithdrawal\n        ? String(transactionId).trim().replace(/^="([\\s\\S]*)"$/, "$1")\n        : provider === "CELOX"';
const old=current.replace(modern,'      const celoxTransactionId = provider === "CELOX"').replace(extra,'');
assert.notEqual(old,current);assert.equal(patchMonopayCode(old),current);
const legacyRef='? transactionId : provider === "CELOX" && dir === "withdraw" ? celoxTransactionId : transactionRef;';
const legacy=old.replace('? celoxTransactionId : transactionRef;',legacyRef);
assert.ok(patchMonopayCode(legacy).includes('? (mr9MonopayWithdrawal ? celoxTransactionId : transactionId) : provider === "CELOX"'));
assert.throws(()=>patchMonopayCode(old.replace('const missing = required.filter','const changed = required.filter')),/anchor changed/);
const original={settings:{executionTimeout:1500},connections:{A:{main:[[{node:'B'}]]}},nodes:[{name:'A',credentials:{private:'synthetic-id'},parameters:{jsCode:old}},{name:'B',parameters:{jsCode:old}},{name:'unrelated',parameters:{jsCode:'return []'}}]};
const changed=patchMonopayWorkflow(original),stripped=w=>({...w,nodes:w.nodes.map(n=>({...n,parameters:{...n.parameters,jsCode:n.name==='unrelated'?n.parameters.jsCode:'MODULE'}}))});
assert.deepEqual(stripped(changed),stripped(original));assert.deepEqual(patchMonopayWorkflow(changed),changed);assert.equal(original.nodes[0].parameters.jsCode,old);
for(const path of ['audit-headless-worker','audit-round-worker','audit-account-recheck']){
 const file=new URL('../n8n/'+path+'.json',import.meta.url);
 const result=spawnSync(process.execPath,[new URL('./mr9-monopay.test.mjs',import.meta.url).pathname],{env:{...process.env,MONOPAY_TEST_WORKFLOW:file.pathname},encoding:'utf8'});
 assert.equal(result.status,0,path+': '+result.stdout+result.stderr);
}
console.log('PASS quoted MONOPAY worker patch: exact changes, legacy wrapper, graph/settings/credential preservation, idempotency and three executable workflow paths.');
