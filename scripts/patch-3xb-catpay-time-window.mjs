// Patch only CATPAY matching and diagnostic code inside existing workers.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {patchMc8CatpayCode,withoutMc8Catpay} from './patch-mc8-catpay.mjs';
import {withoutMr9Catpay,patchMr9CatpayCode} from './patch-mr9-catpay.mjs';
const patches = [
  [
    "    // 3XB CATPAY/JINLIPAY ต้องตรงครบสามช่อง ไม่ใช้ Sapan หรือยอดอย่างเดียวข้ามกฎ\n    const threeXbNewProviders = new Set([\"CATPAY\", \"JINLIPAY\"]);\n    const newProviderOf = r => String(r.account || r.channel || \"\").toUpperCase();\n    const threeXbNewProviderFieldsMatch = (s, b) => {\n      const provider = newProviderOf(s);\n      if (!threeXbNewProviders.has(provider) || provider !== newProviderOf(b)\n        || auditCompanyOf(s) !== \"3XB\" || auditCompanyOf(b) !== \"3XB\"\n        || s.direction !== b.direction || !s.date || s.date !== b.date\n        || !Number.isFinite(s.sec) || !Number.isFinite(b.sec)\n        || (s.minutePrecision === false && b.minutePrecision === false\n          ? s.sec !== b.sec : Math.floor(s.sec / 60) !== Math.floor(b.sec / 60))\n        || !Number.isFinite(s.amount) || s.amount <= 0 || s.amount !== b.amount) return false;\n      if (s.direction === \"deposit\") {\n        const user = memberIdentityText(s.memberCode);\n        return !!user && user === memberIdentityText(b.memberCode);\n      }\n      if (s.direction === \"withdraw\") {\n        const transaction = identityText(s.transactionId);\n        return !!transaction && transaction === identityText(b.ref);\n      }\n      return false;\n    };\n    const threeXbNewByStatement = new Map(), threeXbNewByBo = new Map();\n    for (const s of stmRecords.filter(r => threeXbNewProviders.has(newProviderOf(r)))) {\n      const candidates = boRecords.filter(b => threeXbNewProviderFieldsMatch(s, b));\n      threeXbNewByStatement.set(s, candidates);\n      for (const b of candidates) threeXbNewByBo.set(b, (threeXbNewByBo.get(b) || 0) + 1);\n    }\n    const threeXbNewProviderIdentityMatches = (s, b) => {\n      if (![s, b].some(r => threeXbNewProviders.has(newProviderOf(r)))) return true;\n      const candidates = threeXbNewByStatement.get(s) || [];\n      return candidates.length === 1 && candidates[0] === b && threeXbNewByBo.get(b) === 1;\n    };\n",
    "    // 3XB CATPAY/JINLIPAY ต้องตรงครบสามช่อง ไม่ใช้ Sapan หรือยอดอย่างเดียวข้ามกฎ\n    const threeXbNewProviders = new Set([\"CATPAY\", \"JINLIPAY\"]);\n    const newProviderOf = r => String(r.account || r.channel || \"\").toUpperCase();\n    // CATPAY uses the configured deposit/withdrawal window, including minute\n    // boundaries. Missing/invalid configuration fails closed at zero seconds.\n    const catpayTimeTolerance = direction => {\n      const value = direction === \"withdraw\" ? settings.toleranceWithdraw : settings.toleranceDeposit;\n      return value !== null && value !== \"\" && Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : 0;\n    };\n    const threeXbNewProviderFieldsMatch = (s, b) => {\n      const provider = newProviderOf(s);\n      if (!threeXbNewProviders.has(provider) || provider !== newProviderOf(b)\n        || auditCompanyOf(s) !== \"3XB\" || auditCompanyOf(b) !== \"3XB\"\n        || s.direction !== b.direction || !s.date || s.date !== b.date\n        || !Number.isFinite(s.sec) || !Number.isFinite(b.sec)\n        || (provider === \"CATPAY\"\n          ? s.noTime || b.noTime || timeDistance(s, b) > catpayTimeTolerance(s.direction)\n          : s.minutePrecision === false && b.minutePrecision === false\n            ? s.sec !== b.sec : Math.floor(s.sec / 60) !== Math.floor(b.sec / 60))\n        || !Number.isFinite(s.amount) || s.amount <= 0 || s.amount !== b.amount) return false;\n      if (s.direction === \"deposit\") {\n        const user = memberIdentityText(s.memberCode);\n        return !!user && user === memberIdentityText(b.memberCode);\n      }\n      if (s.direction === \"withdraw\") {\n        const transaction = identityText(s.transactionId);\n        return !!transaction && transaction === identityText(b.ref);\n      }\n      return false;\n    };\n    const threeXbNewByStatement = new Map(), threeXbNewByBo = new Map();\n    for (const s of stmRecords.filter(r => threeXbNewProviders.has(newProviderOf(r)))) {\n      const candidates = boRecords.filter(b => threeXbNewProviderFieldsMatch(s, b));\n      threeXbNewByStatement.set(s, candidates);\n      for (const b of candidates) threeXbNewByBo.set(b, (threeXbNewByBo.get(b) || 0) + 1);\n    }\n    const threeXbNewProviderIdentityMatches = (s, b) => {\n      if (![s, b].some(r => threeXbNewProviders.has(newProviderOf(r)))) return true;\n      const candidates = threeXbNewByStatement.get(s) || [];\n      return candidates.length === 1 && candidates[0] === b && threeXbNewByBo.get(b) === 1;\n    };\n    const catpayReviewCheck = (s, b) => {\n      const src = s || b;\n      if (newProviderOf(src) !== \"CATPAY\" || auditCompanyOf(src) !== \"3XB\") return null;\n      const deposit = src.direction === \"deposit\", side = s ? \"BO\" : \"PM\";\n      const identityField = deposit ? \"customerId / User\" : \"transactionId / รหัส\";\n      const amountField = deposit ? \"realAmount\" : \"transferredAmount\";\n      const timeField = deposit ? \"paymentTime\" : \"updateTime\";\n      const toleranceSec = catpayTimeTolerance(src.direction);\n      const result = (code, reason, differenceSec = null) => ({\n        policy: \"catpay-time-window-v1\", code, toleranceSec, differenceSec,\n        identityField, amountField, timeField,\n        message: `CATPAY ${deposit ? \"ฝาก\" : \"ถอน\"}: ${reason}`,\n      });\n      const peers = (s ? boRecords : stmRecords).filter(other => newProviderOf(other) === \"CATPAY\"\n        && auditCompanyOf(other) === \"3XB\" && other.direction === src.direction);\n      const sourceIdentity = deposit ? memberIdentityText(src.memberCode) : identityText(s ? src.transactionId : src.ref);\n      if (!sourceIdentity) return result(\"identity_missing\", `ไม่มี ${identityField} สำหรับตรวจคู่`);\n      if (!peers.length) return result(\"counterpart_missing\", `ไม่พบรายการฝั่ง ${side} ของบัญชีและประเภทนี้ — ยังเปรียบเทียบเวลาไม่ได้`);\n      const identified = peers.filter(other => (deposit ? memberIdentityText(other.memberCode)\n        : identityText(s ? other.ref : other.transactionId)) === sourceIdentity);\n      if (!identified.length) return result(\"identity_not_found\", `ไม่พบ ${identityField} ตรงกันในฝั่ง ${side}`);\n      const dated = identified.filter(other => src.date && other.date === src.date);\n      if (!dated.length) return result(\"date_mismatch\", `พบ ${identityField} ตรงกัน แต่วันที่ไม่ตรง`);\n      const amounts = dated.filter(other => Number.isFinite(other.amount) && other.amount === src.amount);\n      if (!amounts.length) return result(\"amount_mismatch\", `พบ ${identityField} ตรงกัน แต่ยอด ${amountField} ไม่ตรงกับจำนวน BO`);\n      const timed = amounts.filter(other => !src.noTime && !other.noTime && Number.isFinite(src.sec) && Number.isFinite(other.sec));\n      if (!timed.length) return result(\"time_missing\", `ไม่มีเวลา ${timeField} หรือเวลา BO ครบสองฝั่ง — ยังสรุปว่าเกินกรอบเวลาไม่ได้`);\n      const nearest = timed.reduce((best, other) => Math.min(best, timeDistance(src, other)), Infinity);\n      const within = timed.filter(other => timeDistance(src, other) <= toleranceSec);\n      if (!within.length) return result(\"time_window_exceeded\", `${identityField} และยอดตรง แต่เวลา ${timeField} กับ BO ต่าง ${nearest} วินาที เกินกรอบ ${toleranceSec} วินาที`, nearest);\n      const ambiguous = within.length !== 1 || (s\n        ? threeXbNewByBo.get(within[0]) !== 1\n        : (threeXbNewByStatement.get(within[0]) || []).length !== 1);\n      if (ambiguous) return result(\"ambiguous\", `พบหลายคู่ในกรอบ ${toleranceSec} วินาที — ต้องตรวจคู่ซ้ำ/กำกวม ไม่เลือกจากยอดหรือเวลาอย่างเดียว`, nearest);\n      return result(\"review_required\", `พบคู่ในกรอบ ${toleranceSec} วินาที แต่ยังไม่ผ่านการตรวจครบทุกข้อ — คงไว้ตรวจ`, nearest);\n    };\n"
  ],
  [
    "      matchEvidence: matched.map((m) => ({\n",
    "      matchEvidence: matched.map((m) => ({\n        ...(newProviderOf(m.s) === \"CATPAY\" && auditCompanyOf(m.s) === \"3XB\"\n          ? { catpayTimeToleranceSec: catpayTimeTolerance(m.s.direction) } : {}),\n"
  ],
  [
    "    function mkException(type, s, b, dt) {\n      const src = s || b;\n",
    "    function mkException(type, s, b, dt) {\n      const src = s || b;\n      const matchingCheck = [\"missing_bo\", \"missing_stm\", \"duplicate\", \"cross_day\", \"time_diff\"].includes(type)\n        ? catpayReviewCheck(s, b) : null;\n"
  ],
  [
    "        customerDetails: {\n",
    "        customerDetails: {\n          ...(matchingCheck ? { matchingCheck } : {}),\n"
  ],
  [
    "        cause: causeOf(type),\n",
    "        cause: matchingCheck ? matchingCheck.message : causeOf(type),\n        ...(matchingCheck ? { detail: matchingCheck.message } : {}),\n"
  ]
];
export function patchCatpayTimeWindowCode(code) {
  if(code.includes('mc8_catpay_v1'))return patchMc8CatpayCode(patchCatpayTimeWindowCode(withoutMc8Catpay(code)));
  if(code.includes('// mr9_catpay_v1:'))return patchMr9CatpayCode(patchCatpayTimeWindowCode(withoutMr9Catpay(code)));
  for (const [before, after] of patches) {
    // New AMB diagnostics share the existing exception field; retain both
    // policies when checking an already-patched worker for idempotence.
    const ambAware=after.replace('? catpayReviewCheck(s, b) : null;', '? ambPmReviewCheck(s,b) || catpayReviewCheck(s, b) : null;');
    if (code.includes(after) || code.includes(ambAware)) continue;
    assert.equal(code.split(before).length - 1, 1, 'CATPAY time-window anchor drifted');
    code = code.replace(before, after);
  }
  return code;
}
export function patchCatpayTimeWindowWorkflow(workflow) {
  const next = structuredClone(workflow);
  let count = 0;
  for (const node of next.nodes || []) {
    if (!['แปลงรายการเป็นมาตรฐาน','กระทบยอดและสร้าง Exception'].includes(node.name)) continue;
    assert.equal(typeof node.parameters?.jsCode, 'string');
    node.parameters.jsCode = patchCatpayTimeWindowCode(node.parameters.jsCode);
    count++;
  }
  assert.equal(count, 2, 'Expected exactly two existing Engine copies');
  return next;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) for (const path of process.argv.slice(2)) {
  let text = fs.readFileSync(path, 'utf8');
  const before = JSON.parse(text), after = patchCatpayTimeWindowWorkflow(before);
  for (let i=0;i<before.nodes.length;i++) if (before.nodes[i].parameters?.jsCode !== after.nodes[i].parameters?.jsCode) {
    const oldCode=JSON.stringify(before.nodes[i].parameters.jsCode);
    assert.equal(text.split(oldCode).length-1,1,'Repeated encoded module');
    text=text.replace(oldCode,JSON.stringify(after.nodes[i].parameters.jsCode));
  }
  fs.writeFileSync(path,text);
}
