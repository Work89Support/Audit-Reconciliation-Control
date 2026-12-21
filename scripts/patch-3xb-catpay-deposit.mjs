// Change only the provider parser inside existing automatic/manual workflows.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {patchMc8CatpayCode,withoutMc8Catpay} from './patch-mc8-catpay.mjs';
import {withoutMr9Catpay,patchMr9CatpayCode} from './patch-mr9-catpay.mjs';
export const catpayDepositPolicy = `      // 3XB CATPAY deposits settle only with the provider's successed status.
      // Keep other providers and CATPAY withdrawals on their existing policy.
      const threeXbCatpayDeposit = subco === "3XB" && provider === "CATPAY" && dir === "deposit";
      if (threeXbCatpayDeposit && status !== "successed") {
        return drop("รายการไม่สำเร็จ (PM: " + (status || "-") + ") — CATPAY ฝากรับเฉพาะ successed"), null;
      }
`;
export function patchCatpayDepositCode(code){
 if(code.includes('mc8_catpay_v1'))return patchMc8CatpayCode(patchCatpayDepositCode(withoutMc8Catpay(code)));
 if(code.includes('// mr9_catpay_v1:'))return patchMr9CatpayCode(patchCatpayDepositCode(withoutMr9Catpay(code)));
 if(code.includes('const threeXbCatpayDeposit =')){
  assert.ok(code.includes(catpayDepositPolicy),'Existing CATPAY deposit policy drifted');return code;
 }
 const anchor='      const partial = ["partial", "success-partial"].includes(status);';
 assert.equal(code.split(anchor).length-1,1,'CATPAY status hook drifted');
 assert.ok(code.includes('const threeXbStrictProvider ='),'Strict 3XB provider fields required');
 return code.replace(anchor,catpayDepositPolicy+anchor);
}
export function patchCatpayDepositWorkflow(workflow){
 const out=structuredClone(workflow);let changed=0;
 for(const n of out.nodes){const c=n.parameters?.jsCode;if(typeof c!=='string'||!c.includes('const threeXbStrictProvider ='))continue;
  n.parameters.jsCode=patchCatpayDepositCode(c);changed++;
 }
 assert.equal(changed,2,'Expected only normalizer and reconciliation module');return out;
}
if(process.argv[1]===fileURLToPath(import.meta.url))for(const p of process.argv.slice(2)){
 let text=fs.readFileSync(p,'utf8');const before=JSON.parse(text),after=patchCatpayDepositWorkflow(before);
 // Preserve every field, node identity, connection, schedule and credential.
 for(let i=0;i<before.nodes.length;i++)if(before.nodes[i].parameters?.jsCode!==after.nodes[i].parameters?.jsCode){
  const a=JSON.stringify(before.nodes[i].parameters.jsCode),b=JSON.stringify(after.nodes[i].parameters.jsCode);
  assert.equal(text.split(a).length-1,1,'Repeated encoded module');text=text.replace(a,b);
 }
 fs.writeFileSync(p,text);
}
