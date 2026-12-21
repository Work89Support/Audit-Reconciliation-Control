// Enable MC8 CATPAY from the next business date; never rerun existing results.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
export const policyChanges=[
 ['const pmMeta = { dir: fileDir || inferredPmDir, provider: pmProviderOf(fileName), subco: subcoOf(fileName, f.title) };','const pmMeta = { dir: fileDir || inferredPmDir, provider: pmProviderOf(fileName), subco: subcoOf(fileName, f.title), businessDate };'],
 ['// mr9_catpay_v1: MR9 shares the reviewed CATPAY fields and status policy.','// mr9_catpay_v1: MR9 shares the reviewed CATPAY fields and status policy.\n      // mc8_catpay_v1: MC8 starts on business date 2026-12-21; old results stay untouched.'],
 ['&& ["3XB", "MR9"].includes(normalizeCompany((meta && meta.subco) || company));','&& ["3XB", "MR9", "MC8"].includes(normalizeCompany((meta && meta.subco) || company));'],
 ['|| subco === "MR9" && provider === "CATPAY";','|| ["MR9", "MC8"].includes(subco) && provider === "CATPAY";'],
 ['const strictProviderFields = mr9OnlyProvider || threeXbStrictProvider;','const strictProviderFields = mr9OnlyProvider || threeXbStrictProvider;\n      if (subco === "MC8" && provider === "CATPAY") {\n        const day = meta?.businessDate || stamp(valExact(f, r, dir === "deposit" ? "paymentTime" : "updateTime"))?.date;\n        if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(String(day || "")) || day < "2026-12-21") throw new Error("MC8 CATPAY เริ่มใช้งานตั้งแต่วันที่ข้อมูล 2026-12-21 — ไม่ประเมินผลเดิมซ้ำ");\n      }'],
 ['รองรับเฉพาะ 3XB และ CATPAY ของ MR9`);','รองรับเฉพาะ 3XB และ CATPAY ของ MR9/MC8`);'],
 ['const threeXbCatpayDeposit = ["3XB", "MR9"].includes(subco) && provider === "CATPAY" && dir === "deposit";','const threeXbCatpayDeposit = ["3XB", "MR9", "MC8"].includes(subco) && provider === "CATPAY" && dir === "deposit";'],
 ['const catpayWithdrawal = ["3XB", "MR9"].includes(subco) && provider === "CATPAY" && dir === "withdraw";','const catpayWithdrawal = ["3XB", "MR9", "MC8"].includes(subco) && provider === "CATPAY" && dir === "withdraw";'],
 ['|| (auditCompanyOf(row) === "MR9" && String(row.account || row.channel || "").toUpperCase() === "CATPAY")) return true;','|| (["MR9", "MC8"].includes(auditCompanyOf(row)) && String(row.account || row.channel || "").toUpperCase() === "CATPAY")) return true;'],
 ['// mr9_catpay_v1: CATPAY is enabled for 3XB and MR9; JINLIPAY stays 3XB-only.','// mr9_catpay_v1: CATPAY is enabled for 3XB and MR9; JINLIPAY stays 3XB-only.\n    // mc8_catpay_v1: MC8 uses the same strict rule from business date 2026-12-21.'],
 ['const newProviderOf = r => String(r.account || r.channel || "").toUpperCase();','const newProviderOf = r => String(r.account || r.channel || "").toUpperCase();\n    const catpayCompanyEnabled = r => ["3XB", "MR9"].includes(auditCompanyOf(r))\n      || auditCompanyOf(r) === "MC8" && /^\\d{4}-\\d{2}-\\d{2}$/.test(String(r.date || "")) && r.date >= "2026-12-21";'],
 ['|| !(["3XB", "MR9"].includes(auditCompanyOf(s)) && (provider === "CATPAY" || auditCompanyOf(s) === "3XB"))','|| !(catpayCompanyEnabled(s) && (provider === "CATPAY" || auditCompanyOf(s) === "3XB"))'],
 ['if (newProviderOf(src) !== "CATPAY" || !["3XB", "MR9"].includes(auditCompanyOf(src))) return null;','if (newProviderOf(src) !== "CATPAY" || !catpayCompanyEnabled(src)) return null;'],
 ['...(newProviderOf(m.s) === "CATPAY" && ["3XB", "MR9"].includes(auditCompanyOf(m.s))','...(newProviderOf(m.s) === "CATPAY" && catpayCompanyEnabled(m.s)'],
 ['// mr9_catpay_v1: CATPAY also uses the same reviewed rules for MR9.','// mc8_catpay_v1: register both MC8 directions; parser enforces the start date.\n  for (const direction of ["D", "W"]) ACCOUNTS.push({subco:"MC8",provider:"CATPAY",bank:"",account:"",accountRaw:"",name:"",type:"PM",channel:"CATPAY",source:"pm",file:`MC8_PM_CATPAY_${direction}_ว-ด-ป.csv`,note:"CATPAY (P2P) · MC8 · เริ่มวันที่ข้อมูล 2026-12-21"});\n  // mr9_catpay_v1: CATPAY also uses the same reviewed rules for MR9.'],
];
export function withoutMc8Catpay(code){for(const [a,b] of [...policyChanges].reverse())code=code.replaceAll(b,a);return code;}
export function patchMc8CatpayCode(code){
 const relevant=policyChanges.filter(([a,b])=>code.includes(a)||code.includes(b));
 const expected=(code.includes('const Formats =')?8:0)+(code.includes('const Engine =')?6:0)+(code.includes('const Registry =')?1:0);
 assert(expected>0&&relevant.length===expected,'MC8 CATPAY policy anchors missing or drifted');
 for(const [a,b] of relevant){const token=code.includes(b)?b:a;const count=code.split(token).length-1;assert.equal(count,a.startsWith('|| subco')?2:1,'MC8 CATPAY repeated or drifted anchor');if(token===a)code=code.replaceAll(a,b);}
 return code;
}
export function patchMc8CatpayWorkflow(workflow){
 const next=structuredClone(workflow);let count=0;
 for(const node of next.nodes){if(!['แปลงรายการเป็นมาตรฐาน','กระทบยอดและสร้าง Exception'].includes(node.name))continue;
  node.parameters.jsCode=patchMc8CatpayCode(node.parameters.jsCode).replaceAll('1.9.120-mr9-catpay','1.9.121-mc8-catpay');count++;
 }
 assert.equal(count,2,'Expected exactly two existing parser/matcher nodes');return next;
}
if(process.argv[1]===fileURLToPath(import.meta.url))for(const path of process.argv.slice(2)){
 let text=fs.readFileSync(path,'utf8');
 if(path.endsWith('.js'))text=patchMc8CatpayCode(text);else{const before=JSON.parse(text),after=patchMc8CatpayWorkflow(before);for(let i=0;i<before.nodes.length;i++)if(before.nodes[i].parameters?.jsCode!==after.nodes[i].parameters?.jsCode){const old=JSON.stringify(before.nodes[i].parameters.jsCode);assert.equal(text.split(old).length-1,1);text=text.replace(old,JSON.stringify(after.nodes[i].parameters.jsCode));}}
 fs.writeFileSync(path,text);
}
