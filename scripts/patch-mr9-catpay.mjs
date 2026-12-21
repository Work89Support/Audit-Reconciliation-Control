// Enable the reviewed CATPAY policy for MR9 without changing workflow routing.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {withoutMc8Catpay} from './patch-mc8-catpay.mjs';
export const policyChanges=[
 ['const mr9MonopayWithdrawal =', '// mr9_catpay_v1: MR9 shares the reviewed CATPAY fields and status policy.\n      const mr9MonopayWithdrawal ='],
 ['const threeXbCatpayWithdrawal = provider === "CATPAY" && dir === "withdraw"\n        && normalizeCompany((meta && meta.subco) || company) === "3XB";', 'const threeXbCatpayWithdrawal = provider === "CATPAY" && dir === "withdraw"\n        && ["3XB", "MR9"].includes(normalizeCompany((meta && meta.subco) || company));'],
 ['const threeXbOnlyProvider = subco === "3XB" && ["LOCALPAY", "CELOX", "CATPAY", "JINLIPAY"].includes(provider);', 'const threeXbOnlyProvider = subco === "3XB" && ["LOCALPAY", "CELOX", "CATPAY", "JINLIPAY"].includes(provider)\n        || subco === "MR9" && provider === "CATPAY";'],
 ['const threeXbStrictProvider = subco === "3XB" && ["CATPAY", "JINLIPAY"].includes(provider);', 'const threeXbStrictProvider = subco === "3XB" && ["CATPAY", "JINLIPAY"].includes(provider)\n        || subco === "MR9" && provider === "CATPAY";'],
 ['รองรับเฉพาะ 3XB`);', 'รองรับเฉพาะ 3XB และ CATPAY ของ MR9`);'],
 ['const threeXbCatpayDeposit = subco === "3XB" && provider === "CATPAY" && dir === "deposit";', 'const threeXbCatpayDeposit = ["3XB", "MR9"].includes(subco) && provider === "CATPAY" && dir === "deposit";'],
 ['const catpayWithdrawal = subco === "3XB" && provider === "CATPAY" && dir === "withdraw";', 'const catpayWithdrawal = ["3XB", "MR9"].includes(subco) && provider === "CATPAY" && dir === "withdraw";'],
 ['if (auditCompanyOf(row) === "3XB" && ["CATPAY", "JINLIPAY"].includes(String(row.account || row.channel || "").toUpperCase())) return true;', 'if ((auditCompanyOf(row) === "3XB" && ["CATPAY", "JINLIPAY"].includes(String(row.account || row.channel || "").toUpperCase()))\n        || (auditCompanyOf(row) === "MR9" && String(row.account || row.channel || "").toUpperCase() === "CATPAY")) return true;'],
 ['// 3XB CATPAY/JINLIPAY ต้องตรงครบสามช่อง ไม่ใช้ Sapan หรือยอดอย่างเดียวข้ามกฎ', '// mr9_catpay_v1: CATPAY is enabled for 3XB and MR9; JINLIPAY stays 3XB-only.\n    // CATPAY/JINLIPAY ต้องตรงครบสามช่อง ไม่ใช้ Sapan หรือยอดอย่างเดียวข้ามกฎ'],
 ['|| auditCompanyOf(s) !== "3XB" || auditCompanyOf(b) !== "3XB"', '|| !(["3XB", "MR9"].includes(auditCompanyOf(s)) && (provider === "CATPAY" || auditCompanyOf(s) === "3XB"))\n        || auditCompanyOf(s) !== auditCompanyOf(b)'],
 ['if (newProviderOf(src) !== "CATPAY" || auditCompanyOf(src) !== "3XB") return null;', 'if (newProviderOf(src) !== "CATPAY" || !["3XB", "MR9"].includes(auditCompanyOf(src))) return null;'],
 ['&& auditCompanyOf(other) === "3XB" && other.direction === src.direction);', '&& auditCompanyOf(other) === auditCompanyOf(src) && other.direction === src.direction);'],
 ['...(newProviderOf(m.s) === "CATPAY" && auditCompanyOf(m.s) === "3XB"', '...(newProviderOf(m.s) === "CATPAY" && ["3XB", "MR9"].includes(auditCompanyOf(m.s))'],
 ['// สองบัญชีใหม่นี้เปิดเฉพาะ 3XB ตามกฎฝาก/ถอนที่ผู้ใช้ยืนยัน', '// mr9_catpay_v1: CATPAY also uses the same reviewed rules for MR9.\n  for (const direction of ["D", "W"]) ACCOUNTS.push({subco:"MR9",provider:"CATPAY",bank:"",account:"",accountRaw:"",name:"",type:"PM",channel:"CATPAY",source:"pm",file:`MR9_PM_CATPAY_${direction}_ว-ด-ป.csv`,note:"CATPAY (P2P) · MR9"});\n  // สองบัญชีใหม่นี้เปิดเฉพาะ 3XB ตามกฎฝาก/ถอนที่ผู้ใช้ยืนยัน'],
];
export function withoutMr9Catpay(code){code=withoutMc8Catpay(code);const alias=code.includes('const localPayEnabled =');if(alias)code=code.replaceAll('localPayEnabled','threeXbOnlyProvider');for(const [a,b] of [...policyChanges].reverse())code=code.replace(b,a);return alias?code.replaceAll('threeXbOnlyProvider','localPayEnabled'):code;}
export function patchMr9CatpayCode(code){
 if(code.includes('mc8_catpay_v1')){const prior=withoutMc8Catpay(code);assert.equal(patchMr9CatpayCode(prior),prior,'Preserve the MR9 rule beneath the MC8 extension');return code;}
 const alias=code.includes('const localPayEnabled =');if(alias){assert.equal(code.split('localPayEnabled').length-1,3,'Provider alias drifted');code=code.replaceAll('localPayEnabled','threeXbOnlyProvider');}
 const relevant=policyChanges.filter(([a,b])=>code.includes(a)||code.includes(b));
 const expected=(code.includes('const Formats =')?7:0)+(code.includes('const Engine =')?6:0)+(code.includes('const Registry =')?1:0);
 assert(expected>0&&relevant.length===expected,'MR9 CATPAY policy anchors missing or drifted');
 for(const [a,b] of relevant){if(code.includes(b)){assert.equal(code.split(b).length-1,1,'Repeated MR9 policy');continue;}assert.equal(code.split(a).length-1,1,'MR9 CATPAY anchor drifted');code=code.replace(a,b);}
 return alias?code.replaceAll('threeXbOnlyProvider','localPayEnabled'):code;
}
export function patchMr9CatpayWorkflow(workflow){
 const next=structuredClone(workflow);let count=0;
 for(const node of next.nodes){if(!['แปลงรายการเป็นมาตรฐาน','กระทบยอดและสร้าง Exception'].includes(node.name))continue;
  node.parameters.jsCode=patchMr9CatpayCode(node.parameters.jsCode).replaceAll('1.9.119-3nf-askmepay-missing-user','1.9.120-mr9-catpay');count++;
 }
 assert.equal(count,2,'Expected exactly two existing parser/matcher nodes');return next;
}
if(process.argv[1]===fileURLToPath(import.meta.url))for(const path of process.argv.slice(2)){
 let text=fs.readFileSync(path,'utf8');
 if(path.endsWith('.js'))text=patchMr9CatpayCode(text);else{const before=JSON.parse(text),after=patchMr9CatpayWorkflow(before);for(let i=0;i<before.nodes.length;i++)if(before.nodes[i].parameters?.jsCode!==after.nodes[i].parameters?.jsCode){const old=JSON.stringify(before.nodes[i].parameters.jsCode);assert.equal(text.split(old).length-1,1);text=text.replace(old,JSON.stringify(after.nodes[i].parameters.jsCode));}}
 fs.writeFileSync(path,text);
}
