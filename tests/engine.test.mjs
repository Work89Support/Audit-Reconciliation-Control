/* =============================================================
   Unit tests สำหรับ Engine (parser + reconciliation)
   รันด้วย:  node tests/engine.test.mjs
   ไม่ต้องมี dependency ภายนอก — โหลด engine.js (IIFE) ผ่าน vm
   ============================================================= */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const engineSrc = fs.readFileSync(path.join(__dirname, "..", "engine.js"), "utf8");
const formatsSrc = fs.readFileSync(path.join(__dirname, "..", "formats.js"), "utf8");

/* engine.js เป็น IIFE: `const Engine = (() => {...})()`
   ประเมินในกล่อง sandbox แล้วดึงตัวแปร Engine ออกมา
   (โค้ดใช้ typeof Formats/XlsxReader/XLSX แบบ guard อยู่แล้ว จึงไม่ต้อง stub) */
const sandbox = { performance, console };
vm.createContext(sandbox);
vm.runInContext(formatsSrc + "\n" + engineSrc + "\n;globalThis.__Engine = Engine;", sandbox);
const Engine = sandbox.__Engine;

/* ---------------- mini test harness ---------------- */
let passed = 0,
  failed = 0;
const results = [];
function ok(name, cond, extra) {
  if (cond) {
    passed++;
    results.push("  ✓ " + name);
  } else {
    failed++;
    results.push("  ✗ " + name + (extra ? "  → " + extra : ""));
  }
}
const eq = (name, a, b) => ok(name, a === b, `ได้ ${JSON.stringify(a)} คาดหวัง ${JSON.stringify(b)}`);

/* ---------------- record helper ---------------- */
let _id = 0;
const rec = (o) => ({
  rowNo: ++_id,
  date: "2026-08-01",
  direction: "deposit",
  company: "C",
  bank: "SCB",
  username: "u",
  ref: "r",
  desc: "",
  raw: "raw",
  crossDay: false,
  ...o,
});

const settings = { toleranceDeposit: 120, toleranceWithdraw: 120, minuteTolerance: 60 };
const run = (stm, bo, s = settings, masterAccounts = []) => Engine.reconcile(stm, bo, s, masterAccounts, null);

/* ================= 1) parseCSV ================= */
(function () {
  const a = Engine.parseCSV("a,b\n1,2\n");
  eq("parseCSV: จำนวนแถว", a.length, 2);
  eq("parseCSV: เซลล์", a[1][1], "2");

  const q = Engine.parseCSV('a,"b,c"\n"x""y",z');
  eq("parseCSV: ลูกน้ำในเครื่องหมายคำพูด", q[0][1], "b,c");
  eq('parseCSV: escape ""', q[1][0], 'x"y');

  const bom = Engine.parseCSV("﻿a,b\n1,2");
  eq("parseCSV: ตัด BOM ทิ้ง", bom[0][0], "a");

  const blanks = Engine.parseCSV("a,b\n\n \n1,2\n");
  eq("parseCSV: กรองบรรทัดว่าง", blanks.length, 2);

  const empty = Engine.normalize("MR9 azpay-report-withdraw.csv", [], {}, "2026-08-24");
  ok("normalize: ไฟล์ว่างไม่ทำให้ parser ล้ม", empty && empty.format && empty.format.source === "pm", JSON.stringify(empty));
})();

/* ชื่อไฟล์จากอีเมลอาจเป็นชื่อเก่าค้าง แต่ provider ในแต่ละแถวเป็นหลักฐานจริง */
(function () {
  const rows = [
    ["id", "amount", "provider", "status", "requestTime", "transactionId", "updateTime", "_id"],
    ['="01a0e85e-e5f4-702e-b367-2db6d16ad4a6"', "578", "azpay", "SUCCESSED", "2026-09-28 21:15:28", '="1182399"', "2026-09-28 21:16:45", "6aba7680964006be41fee1ca"],
  ];
  const st = { rules: { filterCarryForward: true, pmSuccessOnly: true } };
  const n = Engine.normalize("UR9_PM_MYPAY_W_2026-09-28.xlsx.csv", rows, st, "2026-09-28");
  eq("PM mislabeled filename: ใช้ provider จากข้อมูลจริง", n.records[0]?.account, "AZPAY");
  eq("PM mislabeled filename: ใช้ยอด AZPAY ถอน", n.records[0]?.amount, 578);
  eq("PM mislabeled filename: ใช้ updateTime", n.records[0]?.sec, 21 * 3600 + 16 * 60 + 45);
})();

/* ================= 2) normalize ================= */
(function () {
  const rows = [
    ["วันที่", "เวลา", "ฝาก", "ถอน", "เลขที่บัญชี"],
    ["2026-08-01", "01:00:00", "100", "", "SCB-1"],
    ["2026-08-01", "02:00:00", "", "50", "SCB-1"],
    ["2026-07-31", "03:00:00", "70", "", "SCB-1"], // คนละวัน → ต้องถูกกรอง
  ];
  const st = { rules: { filterCarryForward: true, pmSuccessOnly: true } };
  const n = Engine.normalize("scb_stm.csv", rows, st, "2026-08-01");
  eq("normalize: จำนวนรายการที่ใช้ได้", n.records.length, 2);
  eq("normalize: ยอดฝาก", n.records[0].amount, 100);
  eq("normalize: ทิศทางฝาก", n.records[0].direction, "deposit");
  eq("normalize: ทิศทางถอน", n.records[1].direction, "withdraw");
  eq("normalize: บัญชี", n.records[0].account, "SCB-1");
  ok("normalize: กรองรายการคนละวันออก", n.dropped["วันที่ไม่ตรงกับวันที่ตรวจ"] === 1, JSON.stringify(n.dropped));

  const signed = Engine.normalize("tmn_statement.csv", [
    ["วันที่", "เวลา", "ฝาก", "ถอน", "เลขที่บัญชี", "รายละเอียด"],
    ["2026-08-01", "04:00:00", "", "-900", "TMN-1", "ถอนเงินลูกค้า"],
    ["2026-08-01", "04:01:00", "", "-10", "TMN-1", "fee_p2p_receive"],
  ], st, "2026-08-01");
  eq("normalize: STM withdrawal signed amount becomes positive", signed.records[0]?.amount, 900);
  eq("normalize: STM withdrawal direction remains withdraw", signed.records[0]?.direction, "withdraw");
  eq("normalize: fee_p2p_receive is excluded", signed.records.length, 1);
  eq("normalize: fee filter reason is auditable", signed.dropped["กรองค่าธรรมเนียมรับ P2P ซึ่งไม่ใช่รายการลูกค้า"], 1);
})();

/* ================= 3) reconcile: exact match ================= */
await (async function () {
  const r = await run([rec({ account: "SCB-1", amount: 100, sec: 3600 })], [rec({ account: "SCB-1", amount: 100, sec: 3630 })]);
  eq("exact: matched", r.matched, 1);
  eq("exact: ไม่มี exception", r.exceptions.length, 0);
  eq("exact: matchRate", Math.round(r.matchRate), 100);
  eq("exact: ส่ง key ของ BO ที่จับสำเร็จให้ Worker", r.matchedBoKeys.length, 1);
})();

await (async function () {
  const r = await run(
    [rec({ account: "TMN-1", amount: -1020, sec: 3600, direction: "withdraw", company: "UFABET7M" })],
    [rec({ account: "TMN-1", amount: 1020, sec: 3630, direction: "withdraw", company: "UFABET7M" })],
  );
  eq("signed withdrawal: STM -1,020 จับกับ BO 1,020", r.matched, 1);
  eq("signed withdrawal: ไม่สร้างยอดต่างเท็จ", r.exceptions.length, 0);
  eq("signed withdrawal: หลักฐานเก็บยอดเป็นค่าบวก", r.matchEvidence[0]?.stmAmount, 1020);
})();

await (async function () {
  const common = { date: "2026-09-20", company: "UFABET7M", subco: "UFABET7M", amount: 7000 };
  const stm = [
    rec({ ...common, account: "1953583301", sec: 17 * 3600 + 50 * 60, direction: "deposit", raw: "รับโอนเงิน 7,000 Rungfa Saeta" }),
    rec({ ...common, account: "0812792075", sec: 17 * 3600 + 50 * 60 + 23, direction: "withdraw", raw: "เงินออก -7,000 promptpay_bay_fundout", internalTransferHint: true }),
  ];
  const bo = [
    rec({ ...common, account: "1953583301", sec: 17 * 3600 + 50 * 60, direction: "withdraw", raw: "โยกเงินเข้า | รับยอด TMN รุ่งฟ้า 7000" }),
    rec({ ...common, account: "0812792075", sec: 17 * 3600 + 50 * 60, direction: "deposit", raw: "โยกเงินออก | โยกเข้า KB กิตติ 7000" }),
  ];
  const r = await run(stm, bo, { ...settings, internalTransferTolerance: 300 });
  eq("7M internal transfer: ปิดคู่ KB +7,000 / TMN -7,000 ครบสองฝั่ง", r.matched, 2);
  eq("7M internal transfer: ไม่สร้าง Exception ซ้ำ", r.exceptions.length, 0);
  eq("7M internal transfer: นับหลักฐาน internal transfer", r.internalTransferMatched, 2);
  ok("7M internal transfer: เก็บวิธีจับคู่ใน Audit Log",
    r.matchEvidence.every((e) => e.method === "seven-m-internal-transfer-reciprocal" && e.internalTransferMatched));
})();

await (async function () {
  const common = { date: "2026-09-20", company: "UFABET7M", subco: "UFABET7M", amount: 7000, account: "1953583301", sec: 17 * 3600 + 50 * 60 };
  const r = await run(
    [rec({ ...common, direction: "deposit", raw: "รับโอน 7,000" })],
    [rec({ ...common, direction: "withdraw", raw: "โยกเงินเข้า 7,000" })],
  );
  eq("7M internal transfer safety: ไม่ปิดจากยอดเดียวเมื่อไม่มีขา statement ตอบกลับ", r.matched, 0);
})();

/* รายการก่อน/หลังเที่ยงคืนต้องเทียบ timestamp จริง ไม่ใช่ลบเฉพาะวินาทีในวัน */
await (async function () {
  const r = await run(
    [rec({ account: "MID-1", amount: 200, date: "2026-08-30", sec: 60, direction: "deposit" })],
    [rec({ account: "MID-1", amount: 200, date: "2026-08-29", sec: 86340, direction: "deposit", crossDay: true })],
  );
  eq("midnight exact: 23:59 กับ 00:01 ต่าง 120 วินาที = matched", r.matched, 1);
  eq("midnight exact: ไม่สร้าง cross_day ซ้ำ", r.exceptions.length, 0);
  eq("midnight exact: ระบุจำนวนคู่ข้ามวัน", r.crossDayMatched, 1);
  eq("midnight evidence: preserve BO date", r.matchEvidence[0].bo.date, "2026-08-29");
  eq("midnight evidence: preserve STM date", r.matchEvidence[0].stm.date, "2026-08-30");
  eq("midnight evidence: unknown file ID is not invented", r.matchEvidence[0].stm.fileId, null);
})();

await (async function () {
  const s = rec({ account: "MID-SAFE", amount: 100, date: "2026-09-02", sec: 60 });
  const b = rec({ account: "MID-SAFE", amount: 100, date: "2026-09-01", sec: 86340 });
  eq("cross-day: ambiguous BO is not auto-matched", (await run([s], [b, {...b, sec: 86350}])).matched, 0);
  eq("cross-day: ambiguous STM is not auto-matched", (await run([s, {...s, sec: 50}], [b])).matched, 0);
  eq("cross-day: unknown time is not auto-matched", (await run([{...s, noTime: true}], [b])).matched, 0);
  eq("cross-day: different company is not auto-matched", (await run([{...s, company: "OTHER"}], [b])).matched, 0);
  eq("cross-day: different direction is not auto-matched", (await run([{...s, direction: "withdraw"}], [b])).matched, 0);
  eq("cross-day: originals preserved", b.date, "2026-09-01");
})();

/* ===== 18) รายงาน PM เป็น statement ฝั่ง STM และใช้ provider เป็น match key ===== */
(function () {
  const rows = [
    ["id", "amount", "provider", "status", "requestTime"],
    ["DEP-1", "100", "Autopeer", "Success", "2026-08-01 10:00:00"],
  ];
  const n = Engine.normalize("AT4 Autopeer ฝาก.xlsx", rows, { rules: { filterCarryForward: true, pmSuccessOnly: true } }, "2026-08-01");
  eq("PM: เป็นฝั่ง STM", n.format.source, "stm");
  eq("PM: account เป็น provider มาตรฐาน", n.records[0]?.account, "AUTOPEER");
})();

/* PM provider เป็น match key ไม่ใช่เลขบัญชีบริษัท จึงไม่ควรถูก master list
   ตีความเป็น wrong_account หลังจับคู่สำเร็จ */
await (async function () {
  const pm = rec({ account: "AUTOPEER", amount: 500, sec: 3600 });
  pm.isPmChannel = true;
  pm.channel = "AUTOPEER";
  const bo = rec({ account: "AUTOPEER", amount: 500, sec: 3605 });
  bo.isPmChannel = true;
  bo.channel = "AUTOPEER";
  const r = await run([pm], [bo], settings, [{ id: "0123456789", bank: "SCB" }]);
  eq("PM provider: จับคู่สำเร็จ", r.matched, 1);
  eq("PM provider: ไม่สร้าง wrong_account เท็จ", r.exceptions.filter((x) => x.type === "wrong_account").length, 0);
})();

(function () {
  const rows = [
    ["วันเวลา", "รหัสสมาชิก", "เลขบัญชีสมาชิก", "ชื่อธนาคารสมาชิก", "OrderId", "จำนวนเงินฝาก", "ค่าธรรมเนียม", "รับสุทธิ", "สถานะ"],
    ["2026-08-24 17:35:46", "AFF26263", "0112601873", "scb", "260824173545-69151724-CP", "100", "2.6", "97.4", "Success"],
  ];
  const n = Engine.normalize("AT4 CPXM-599 ฝาก.xlsx", rows, { rules: { filterCarryForward: true, pmSuccessOnly: true } }, "2026-08-24");
  eq("PM CPXM: อ่านหัววันเวลาได้", n.records.length, 1);
  eq("PM CPXM: ยอดฝาก", n.records[0]?.amount, 100);
  eq("PM CPXM: เป็นฝั่ง STM", n.format.source, "stm");
})();

(function () {
  const rows = [
    ["รหัส", "เวลา", "ประเภท", "ประเภทดำเนินการ", "ยูสเซอร์", "ธนาคาร", "จำนวน", "จำนวนที่ได้รับ", "ค่าธรรรมเนียม", "เวลาทำรายการ", "หมายเหตุ", "ผู้ดำเนินการ"],
    ["2692707", "2026-08-24 00:05", "ฝาก", "ฝากมือ", "3win42543", "KBANK 1998545397 (ทินกร โฉมสะอาด)(P2P)", "49.00", "49.00", "0", "2026-08-24 00:08", "เติมล่วงหน้า", "PLOY X5"],
  ];
  const n = Engine.normalize("MC.xlsx", rows, { rules: { filterCarryForward: true, pmSuccessOnly: true } }, "2026-08-24");
  eq("BO แบบย่อ: ตรวจเป็น BO", n.format.source, "bo");
  eq("BO แบบย่อ: อ่านรายการ", n.records.length, 1);
  eq("BO แบบย่อ: อ่านยอด", n.records[0]?.amount, 49);
})();

/* เครือ 123 STM ธนาคารปกติต้องเทียบกับวันที่ธนาคารในรายงาน BO */
(function () {
  const headers = ["วันที่ทำรายการ", "วันที่ธนาคาร", "จำนวนเงินฝากจริง", "จำนวนเงินถอนจริง", "ชื่อธนาคาร", "สมาชิก", "บัญชีลูกค้า", "เกิดโดย"];
  const row = ["2026-09-28 18:00:00", "2026-09-28 18:36:00", "95", "", "KTB 2090879114", "user-a", "1234567890 | CUSTOMER", "auto"];
  const st = { rules: { filterCarryForward: true, pmSuccessOnly: true } };
  const at4 = Engine.normalize("AT4_BO_2026-09-28.xlsx", [headers, row], st, "2026-09-28").records[0];
  eq("123 normal bank: ใช้เวลาธนาคารเป็นแกน", at4?.sec, 18 * 3600 + 36 * 60);
  eq("123 normal bank: เก็บชื่อช่องเวลาที่ใช้", at4?.matchTimeColumn, "วันที่ธนาคาร");
  const xb = Engine.normalize("3XB_BO_2026-09-28.xlsx", [headers, row], st, "2026-09-28").records[0];
  eq("XB normal bank: ยังคงใช้เวลารายการ BO", xb?.sec, 18 * 3600);
  const bbl = Engine.normalize("AT4_BO_2026-09-28.xlsx", [headers, [...row.slice(0, 4), "BBL 6517248040", ...row.slice(5)]], st, "2026-09-28").records[0];
  eq("123 BBL no-time: ไม่บังคับเวลาธนาคาร", bbl?.sec, 18 * 3600);
  const missingBankTime = Engine.normalize("FR8_BO_2026-09-28.xlsx", [headers, [[row[0], "", ...row.slice(2)]].flat()], st, "2026-09-28");
  eq("123 timed bank: ไม่ fallback ไปเวลาสร้างเมื่อวันที่ธนาคารว่าง", missingBankTime.records.length, 0);
  eq("123 timed bank: เก็บเหตุพักตรวจเมื่อวันที่ธนาคารว่าง", missingBankTime.dropped["ระบบ 123 ธนาคารมีเวลาแต่ไม่มีวันที่ธนาคาร"], 1);
})();

/* COREPAY ฝากเฉพาะ FR8/AT4/SK8 ต้องใช้วันที่ธนาคาร และห้ามย้อนใช้วันที่ทำรายการ */
(function () {
  const headers = ["วันที่ทำรายการ", "วันที่ธนาคาร", "จำนวนเงินฝากจริง", "จำนวนเงินถอนจริง", "ชื่อธนาคาร", "สมาชิก", "บัญชีลูกค้า", "เกิดโดย"];
  const deposit = ["2026-09-28 18:00:00", "2026-09-28 18:36:00", "100", "", "COREPAY", "user-a", "1234567890 | CUSTOMER", "auto"];
  const settings = { rules: { filterCarryForward: true, pmSuccessOnly: true } };
  for (const company of ["FR8", "AT4", "SK8"]) {
    const parsed = Engine.normalize(`${company}_BO_2026-09-28.xlsx`, [headers, deposit], settings, "2026-09-28");
    eq(`${company} COREPAY deposit: ใช้วันที่ธนาคาร`, parsed.records[0]?.sec, 18 * 3600 + 36 * 60);
    eq(`${company} COREPAY deposit: ระบุคอลัมน์วันที่ธนาคาร`, parsed.records[0]?.matchTimeColumn, "วันที่ธนาคาร");
    const missing = Engine.normalize(`${company}_BO_2026-09-28.xlsx`, [headers, [deposit[0], "", ...deposit.slice(2)]], settings, "2026-09-28");
    eq(`${company} COREPAY deposit: ไม่ fallback เมื่อวันที่ธนาคารว่าง`, missing.records.length, 0);
    eq(`${company} COREPAY deposit: เก็บเหตุพักตรวจ`, missing.dropped["COREPAY ฝากไม่มีวันที่ธนาคาร"], 1);
  }
  const xb = Engine.normalize("3XB_BO_2026-09-28.xlsx", [headers, deposit], settings, "2026-09-28");
  eq("3XB COREPAY deposit: คงวันที่ทำรายการ", xb.records[0]?.sec, 18 * 3600);
  const withdrawal = [deposit[0], deposit[1], "", "100", ...deposit.slice(4)];
  const fr8Withdrawal = Engine.normalize("FR8_BO_2026-09-28.xlsx", [headers, withdrawal], settings, "2026-09-28");
  eq("FR8 COREPAY withdrawal: คงพฤติกรรมเดิมไม่อยู่ในขอบเขตแก้ฝาก", fr8Withdrawal.records[0]?.sec, 18 * 3600 + 36 * 60);
})();

/* LOCALPAY ฝากต้องเทียบ PM paymentTime กับ BO เวลาทำรายการ ไม่ใช่เวลาสร้าง BO */
await (async function () {
  const boRows = [
    ["รหัส", "เวลา", "ประเภท", "ประเภทดำเนินการ", "ยูสเซอร์", "ธนาคาร", "จำนวน", "จำนวนที่ได้รับ", "ค่าธรรรมเนียม", "เวลาทำรายการ", "หมายเหตุ", "ผู้ดำเนินการ"],
    ["10492981", "2026-09-15 00:52", "ฝาก", "ฝาก", "3fx140844", "พร้อมเพย์-lcp(localpay)(QR)", "100", "100", "1.5", "2026-09-15 12:59", "", "น้องแอล x1"],
  ];
  const pmRows = [
    ["id", "amount", "provider", "status", "requestTime", "fee", "reference", "merchantRef", "customerId", "_id", "gatewayId", "site", "paymentMethods", "gateway.name", "gateway.id", "systemRef", "systemOrderNo", "realAmount", "payee", "paymentTime"],
    ["80db86c9-282f-4dbd-9325-362bd7cb128d", 100, "localpay", "successed", "2026-09-15 00:53", 2, "80db86c9-282f-4dbd-9325-362bd7cb128d", "LCP6aa83479c1c374d060c464013X", "3fx140844", "6aa83479c1c374d060c464013", "localpay", "3xbet", "SENDED", "localpay", "localpay", "80db86c9-282f-4dbd-9325-362bd7cb128d", "80db86c9-282f-4dbd-9325-362bd7cb128d", 100, "วรรณา บาตรโพธิ์", "2026-09-15 12:58:33"],
  ];
  const bo = Engine.normalize("3XB_BO_2026-09-15.xlsx", boRows, { rules: { filterCarryForward: true, pmSuccessOnly: true } }, "2026-09-15");
  const pm = Engine.normalize("3XB_PM_LOCALPAY_D_2026-09-15.xlsx", pmRows, { rules: { filterCarryForward: true, pmSuccessOnly: true } }, "2026-09-15");
  const r = await Engine.reconcile(pm.records, bo.records, settings, []);
  eq("LOCALPAY transaction time: จับคู่ได้", r.matched, 1);
  eq("LOCALPAY transaction time: ไม่เปิดเคส", r.exceptions.length, 0);
})();

/* ================= 4) reconcile: time variance auto-pass ================= */
await (async function () {
  const r = await run([rec({ account: "SCB-1", amount: 100, sec: 3600, company: "MC8" })], [rec({ account: "SCB-1", amount: 100, sec: 3800, company: "MC8" })]);
  eq("time variance: matched=1", r.matched, 1);
  eq("time variance: ไม่เปิดเคส Audit", r.exceptions.length, 0);
  eq("time variance: เก็บวิธีจับคู่ในหลักฐาน", r.matchEvidence[0]?.method, "account-amount-direction-time-under-60m");
})();

/* คู่ยอดตรงที่ไม่กำกวม: ผ่อนเวลาได้โดยไม่เดาคู่จากยอดซ้ำ */
await (async function () {
  const extended = { ...settings, exactUniqueTolerance: 600 };
  const unique = await run(
    [rec({ account: "EXT-1", amount: 500, sec: 3600 })],
    [rec({ account: "EXT-1", amount: 500, sec: 4096 })],
    extended,
  );
  eq("extended exact: ห่าง 496 วินาทีแต่มีคู่เดียว = matched", unique.matched, 1);
  eq("extended exact: ไม่สร้าง time_diff", unique.exceptions.length, 0);

  const ambiguous = await run(
    [rec({ account: "EXT-2", amount: 100, sec: 3600, company: "MC8" }), rec({ account: "EXT-2", amount: 100, sec: 3650, company: "MC8" })],
    [rec({ account: "EXT-2", amount: 100, sec: 3900, company: "MC8" })],
    extended,
  );
  eq("extended exact: ยอดซ้ำรับผ่านตามคู่เวลาที่ใกล้สุด", ambiguous.matched, 1);
  eq("extended exact: ไม่ส่ง time_diff ให้ Audit", ambiguous.exceptions.filter((row) => row.type === "time_diff").length, 0);
})();

/* ================= 5) reconcile: amount_diff ================= */
await (async function () {
  const r = await run([rec({ account: "SCB-2", amount: 100, sec: 3600 })], [rec({ account: "SCB-2", amount: 105, sec: 3610 })]);
  eq("amount_diff: ชนิด", r.exceptions[0]?.type, "amount_diff");
  eq("amount_diff: ส่วนต่างยอด", r.exceptions[0]?.amountDiff, 5);
})();

/* คู่ยอดซ้ำที่ identity pass กันไว้ ต้องถูกลองจับใหม่ด้วย reciprocal nearest
   ก่อนแตกเป็น missing_bo + missing_stm โดยยังห้ามเดาคู่เมื่อเวลาเสมอกันหรือข้อมูลลูกค้าขัดกัน */
await (async function () {
  const s1 = rec({ account: "RESCUE-1", amount: 100, sec: 3600, company: "MC8", custAccountLast4: "3723" });
  const s2 = rec({ account: "RESCUE-1", amount: 100, sec: 7200, company: "MC8", custAccountLast4: "3723" });
  const b1 = rec({ account: "RESCUE-1", amount: 100, sec: 3610, company: "MC8", custAccount: "0012343723" });
  const b2 = rec({ account: "RESCUE-1", amount: 100, sec: 7210, company: "MC8", custAccount: "0012343723" });
  const rescued = await run([s1, s2], [b1, b2]);
  eq("rescue: reciprocal nearest จับคู่ซ้ำได้ครบ", rescued.matched, 2);
  eq("rescue: ไม่เหลือ missing สองฝั่ง", rescued.exceptions.filter((e) => ["missing_bo", "missing_stm"].includes(e.type)).length, 0);
  eq("rescue: เก็บวิธีจับคู่ในหลักฐาน", rescued.matchEvidence.filter((e) => e.method === "reciprocal-nearest-rescue").length, 2);

  const farButUnique = await run(
    [rec({ account: "RESCUE-FAR", amount: 900, sec: 2 * 3600, company: "3XB" })],
    [rec({ account: "RESCUE-FAR", amount: 900, sec: 14 * 3600, company: "3XB" })],
  );
  eq("rescue: คู่ชัดเจนปิดได้แม้ห่างเกิน 10 นาที", farButUnique.matched, 1);
  eq("rescue: คู่ชัดเจนไกลไม่เปิด missing", farButUnique.exceptions.filter((e) => ["missing_bo", "missing_stm", "time_diff"].includes(e.type)).length, 0);

  const tied = await run(
    [rec({ account: "RESCUE-TIE", amount: 100, sec: 3600, company: "MC8", custAccountLast4: "1111" })],
    [
      rec({ account: "RESCUE-TIE", amount: 100, sec: 3590, company: "MC8", custAccount: "0000001111" }),
      rec({ account: "RESCUE-TIE", amount: 100, sec: 3610, company: "MC8", custAccount: "0000001111" }),
    ],
  );
  eq("rescue: เวลาห่างเท่ากันไม่เดาคู่", tied.matched, 0);

  const conflict = await run(
    [rec({ account: "RESCUE-CONFLICT", amount: 100, sec: 3600, company: "MC8", custAccountLast4: "1111", custBank: "SCB" })],
    [rec({ account: "RESCUE-CONFLICT", amount: 100, sec: 3610, company: "MC8", custAccount: "0000002222", custBank: "KBANK" })],
  );
  eq("rescue: ข้อมูลลูกค้าขัดกันยังคงไม่จับ", conflict.matched, 0);
})();

/* FR8 statement ธนาคารปกติอาจให้เพียงเลขท้ายบัญชีผู้โอน ขณะที่ BO เก็บบัญชี
   สมาชิกอีกเลข ต้องกู้คู่จากชื่อ+ยอด+เวลาแบบ reciprocal nearest และไม่ให้
   STM ที่เกินจริงหนึ่งแถวทำให้คู่อื่นทั้งกลุ่มหลุด */
await (async function () {
  const common = { account: "4311918665", amount: 50, company: "FR8", subco: "FR8", direction: "deposit", date: "2026-09-28" };
  const stm = [
    rec({ ...common, sec: 37 * 60, custAccountLast4: "7912", custBank: "KBANK", custName: "น.ส. รัตติกาล พึ่งแก้ว" }),
    rec({ ...common, sec: 59 * 60, custAccountLast4: "7912", custBank: "KBANK", custName: "นางสาว รัตติกาล พึ่งแก้ว" }),
    rec({ ...common, sec: 2 * 3600, custAccountLast4: "9999", custBank: "SCB", custName: "คนละคน" }),
  ];
  const bo = [
    rec({ ...common, sec: 38 * 60 + 21, custAccount: "0563827912", custBank: "GSB", custName: "รัตติกาล พึ่งแก้ว", via: "เติมมือ" }),
    rec({ ...common, sec: 61 * 60 + 57, custAccount: "0563827912", custBank: "GSB", custName: "รัตติกาล พึ่งแก้ว", via: "เติมมือ" }),
  ];
  const r = await run(stm, bo, { ...settings, exactUniqueTolerance: 600 });
  eq("FR8 bank-name rescue: จับคู่ที่ชื่อ/ยอด/เวลาตรงได้แม้บัญชีขัดกัน", r.matched, 2);
  eq("FR8 bank-name rescue: เหลือ STM เกินจริงเพียงหนึ่งเคส", r.exceptions.filter((e) => e.type === "missing_bo").length, 1);
  eq("FR8 bank-name rescue: ไม่เหลือ BO เกินเทียม", r.exceptions.filter((e) => e.type === "missing_stm").length, 0);
  eq("FR8 bank-name rescue: เก็บวิธีจับคู่ในหลักฐาน", r.matchEvidence.filter((e) => e.method === "fr8-bank-name-amount-reciprocal-near-time").length, 2);

  const unsafe = await run(
    [rec({ ...common, sec: 3600, custName: "สมชาย ใจดี", custAccountLast4: "1111" })],
    [rec({ ...common, sec: 3650, custName: "สมหญิง ใจดี", custAccount: "0000002222" })],
    { ...settings, exactUniqueTolerance: 600 },
  );
  eq("FR8 bank-name rescue: ชื่อไม่ตรงยังคงเป็นเคส", unsafe.matched, 0);
})();

/* Statement ที่ระบบรับเข้าและผูกบริษัทจากไฟล์แล้วเป็นแหล่งข้อมูลที่เชื่อถือได้
   ไม่ควรถูกเปิด wrong_account เพียงเพราะทะเบียนเดิมยังไม่มีเลขบัญชี */
await (async function () {
  const stm = rec({ account: "5034674009", amount: 500, sec: 3600, source_file: "MR9_STM_SCB.pdf", company: "MR9" });
  const bo = rec({ account: "5034674009", amount: 500, sec: 3605, company: "MR9" });
  const r = await run([stm], [bo], settings, [{ id: "1998218930", bank: "KBANK", company: "MR9" }]);
  eq("statement source: จับคู่สำเร็จ", r.matched, 1);
  eq("statement source: ไม่สร้าง wrong_account เท็จ", r.exceptions.filter((x) => x.type === "wrong_account").length, 0);
})();

/* ================= 6) reconcile: missing_bo ================= */
await (async function () {
  const r = await run([rec({ account: "SCB-3", amount: 50, sec: 100 })], []);
  eq("missing_bo: ชนิด", r.exceptions[0]?.type, "missing_bo");
})();

/* ================= 7) reconcile: missing_stm ================= */
await (async function () {
  const stm = [rec({ account: "SCB-4", amount: 100, sec: 1000 })];
  const bo = [rec({ account: "SCB-4", amount: 100, sec: 1000 }), rec({ account: "SCB-4", amount: 200, sec: 2000 })];
  const r = await run(stm, bo);
  eq("missing_stm: matched", r.matched, 1);
  const types = r.exceptions.map((e) => e.type);
  ok("missing_stm: มี exception missing_stm", types.includes("missing_stm"), JSON.stringify(types));
  eq("missing_stm: ไม่กล่าวหาว่าเติมมือซ้ำเมื่อยังไม่มีหลักฐาน", r.exceptions.find((e) => e.type === "missing_stm").cause,
    "ยังไม่พบรายการ STM/PM คู่กัน ต้องตรวจความครบของไฟล์และหลักฐานก่อนระบุสาเหตุ");
})();

/* ================= 8) SLA aging: asOf จริง vs fallback ================= */
await (async function () {
  const base = { account: "SCB-9", amount: 50, sec: 3600, date: "2026-08-01" }; // 01:00 น.
  const rFallback = await run([rec(base)], []);
  eq("aging: fallback (ปลายวัน) = 24 ชม.", rFallback.exceptions[0].ageHours, 24);

  const asOf = Date.parse("2026-08-01T05:00:00"); // 4 ชม.หลังรายการ
  const rReal = await run([rec(base)], [], { ...settings, asOf });
  eq("aging: asOf จริง = 4 ชม.", rReal.exceptions[0].ageHours, 4);
})();

/* ===== 9) ทิศทางต้องตรงกัน: ฝาก ไม่จับคู่กับ ถอน (แม้บัญชี+ยอด+เวลาตรง) ===== */
await (async function () {
  const r = await run(
    [rec({ account: "DIR-1", amount: 500, sec: 3600, direction: "deposit" })],
    [rec({ account: "DIR-1", amount: 500, sec: 3610, direction: "withdraw" })],
  );
  ok("direction: ฝากไม่จับคู่กับถอน (matched=0)", r.matched === 0, `matched=${r.matched}`);
  const types = r.exceptions.map((e) => e.type);
  ok("direction: ขึ้นเป็น exception ทั้งสองฝั่ง", types.includes("missing_bo") && types.includes("missing_stm"), JSON.stringify(types));
})();

/* ===== 10) ทิศทาง: ถอนจับคู่ถอนได้ปกติ (คุมว่าไม่ได้บล็อกการแม็ปที่ถูกต้อง) ===== */
await (async function () {
  const r = await run(
    [rec({ account: "DIR-2", amount: 300, sec: 3600, direction: "withdraw" })],
    [rec({ account: "DIR-2", amount: 300, sec: 3630, direction: "withdraw" })],
    { toleranceDeposit: 120, toleranceWithdraw: 120, minuteTolerance: 60 },
  );
  ok("direction: ถอนจับคู่ถอนได้ปกติ (matched=1)", r.matched === 1, `matched=${r.matched}`);
})();

/* ===== 11) greedy: รายการที่เวลาใกล้กว่าต้องไม่ถูกแย่ง BO โดยรายการที่อยู่ไกลกว่า ===== */
await (async function () {
  const r = await run(
    [
      rec({ account: "GR-1", amount: 500, sec: 3400, direction: "deposit" }), // ไกล (นอกเกณฑ์ 120)
      rec({ account: "GR-1", amount: 500, sec: 3650, direction: "deposit" }), // ใกล้ (ในเกณฑ์)
    ],
    [rec({ account: "GR-1", amount: 500, sec: 3600, direction: "deposit" })],
    { toleranceDeposit: 120, toleranceWithdraw: 120, minuteTolerance: 60 },
  );
  ok("greedy: รายการที่ใกล้กว่ายังแม็ปได้ (matched=1)", r.matched === 1, `matched=${r.matched}`);
})();

/* ===== 12) duplicate: ยอดเท่ากันแต่คนละเวลา = missing_stm ไม่ใช่ duplicate ===== */
await (async function () {
  const r = await run(
    [rec({ account: "DUP-1", amount: 500, sec: 32400, direction: "deposit" })],
    [
      rec({ account: "DUP-1", amount: 500, sec: 32400, direction: "deposit" }), // แม็ป
      rec({ account: "DUP-1", amount: 500, sec: 54000, direction: "deposit" }), // คนละเวลา = คนละรายการ
    ],
  );
  const types = r.exceptions.map((e) => e.type);
  ok("duplicate: ยอดเท่ากันคนละเวลา = missing_stm", types.includes("missing_stm") && !types.includes("duplicate"), JSON.stringify(types));
})();

/* ===== 13) duplicate จริง: ยอดเท่ากัน เวลาใกล้กัน ยังถูกจับเป็น duplicate ===== */
await (async function () {
  const r = await run(
    [rec({ account: "DUP-2", amount: 100, sec: 1000, direction: "deposit" })],
    [
      rec({ account: "DUP-2", amount: 100, sec: 1000, direction: "deposit" }), // แม็ป
      rec({ account: "DUP-2", amount: 100, sec: 1030, direction: "deposit" }), // ซ้ำจริง (ใกล้กัน)
    ],
  );
  const types = r.exceptions.map((e) => e.type);
  ok("duplicate จริง: ยังจับเป็น duplicate (matched=1)", r.matched === 1 && types.includes("duplicate"), `matched=${r.matched} ${JSON.stringify(types)}`);
})();

/* ===== 14) company: exception ใช้บริษัทย่อย (subco) ไม่ใช่รหัสธนาคาร ===== */
await (async function () {
  const r = await run(
    [rec({ account: "MC8-BAY", amount: 144, sec: 3600, direction: "withdraw", company: "BAY", subco: "MC8" })],
    [],
  );
  ok("company: exception.company = subco (MC8) ไม่ใช่ BAY", r.exceptions[0] && r.exceptions[0].company === "MC8", JSON.stringify(r.exceptions[0] && r.exceptions[0].company));
})();

/* ===== 15) noTime (BBL ไม่มีเวลา): ผ่อนกรอบเวลาเป็นทั้งวัน ===== */
await (async function () {
  const r = await run(
    [rec({ account: "BBL-1", amount: 100, sec: 0, noTime: true })],
    [rec({ account: "BBL-1", amount: 100, sec: 50000 })],
  );
  eq("noTime: จับคู่ได้แม้เวลาต่างกันมาก (matched=1)", r.matched, 1);
  eq("noTime: ไม่มี exception", r.exceptions.length, 0);
})();

/* ===== 16) ควบคุม: ไม่มี noTime + เวลาต่างมาก ต้องเป็น time_diff ===== */
await (async function () {
  const r = await run(
    [rec({ account: "BBL-2", amount: 100, sec: 0 })],
    [rec({ account: "BBL-2", amount: 100, sec: 50000 })],
  );
  // dt ~14 ชม. เกิน 1 ชม. -> ไม่ใช่ time_diff แต่เป็น missing_bo ; ประเด็นคือถ้าไม่มี noTime จะไม่แมตช์
  eq("noTime control: ไม่มี noTime + เวลาห่างมาก -> ไม่แมตช์ (matched=0)", r.matched, 0);
  eq("noTime control: STM ค้างเป็น missing_bo", r.exceptions[0]?.type, "missing_bo");
})();

/* ===== 17) noTime หลายรายการยอดเท่ากัน จับคู่ 1:1 ครบ ===== */
await (async function () {
  const r = await run(
    [rec({ account: "BBL-3", amount: 50, sec: 0, noTime: true }), rec({ account: "BBL-3", amount: 50, sec: 0, noTime: true })],
    [rec({ account: "BBL-3", amount: 50, sec: 10 }), rec({ account: "BBL-3", amount: 50, sec: 70000 })],
  );
  eq("noTime 1:1: matched = 2", r.matched, 2);
  eq("noTime 1:1: ไม่มี exception", r.exceptions.length, 0);
})();

await (async () => {
  const s = rec({account:'AUTOPEER',custAccount:'0012345678',amount:123,sec:7200});
  const b = rec({account:'AUTOPEER',custAccount:'0012345678',amount:123,sec:3600});
  let r = await run([s],[b]);
  eq('customer: exactly 60 minutes matches',r.customerIdentityMatched,1);
  eq('customer: only one consumed pair',r.matched,1);
  eq('customer: evidence method',r.matchEvidence[0].method,'customer-account-amount-same-day-60m');
  r=await run([s],[{...b,sec:3599}]);
  eq('customer: 60 minutes plus 1 second rejected',r.matched,0);
  r=await run([s],[{...b,sec:7200,custAccount:'9912345678'}]);
  eq('customer: same tail but different full account rejected',r.matched,0);
  r=await run([s],[b,{...b,rowNo:999,sec:3700}]);
  eq('customer: ambiguous BO not greedily matched',r.matched,0);
  r=await run([s,{...s,rowNo:998,sec:7100}],[b]);
  eq('customer: ambiguous STM not reused',r.matched,0);
  for (const patch of [{date:'2026-08-02'},{company:'OTHER'},{direction:'withdraw'},{custAccount:'5678'},{noTime:true},{amount:124}]) {
    r=await run([s],[{...b,...patch}]);
    eq('customer: disallow '+JSON.stringify(patch),r.customerIdentityMatched,0);
  }
})();

await (async () => {
  const s=rec({company:'MR9',subco:'MR9',account:'AUTOPEER',bank:'PM',channel:'AUTOPEER',direction:'withdraw',date:'2026-10-26',sec:5*3600+36*60+15,amount:50,adjacentDayCandidateOnly:true});
  const b=rec({company:'MR9',subco:'MR9',account:'AUTOPEER',bank:'PM',channel:'AUTOPEER',direction:'withdraw',date:'2026-10-25',sec:23*3600+10*60,amount:50,lateNight:true});
  let r=await run([s],[b]);
  eq('all-account next-day: PM D+1 closes exact unique late BO',r.matched,1);
  eq('all-account next-day: method is auditable',r.matchEvidence[0]?.method,'all-account-next-day-unique-amount');
  eq('all-account next-day: counted as cross-day',r.crossDayMatched,1);

  r=await run([{...s,rowNo:8801},{...s,rowNo:8802,sec:8*3600}],[b]);
  eq('all-account next-day: repeated candidate remains open',r.matched,0);
  eq('all-account next-day: ambiguous late BO remains cross-day case',r.exceptions.filter(e=>e.type==='cross_day').length,1);

  r=await run([{...s,rowNo:8803}],[{...b,rowNo:8804,sec:22*3600+59*60}]);
  eq('all-account next-day: BO before 23:00 is not eligible',r.matched,0);
})();

await (async () => {
  const s=rec({account:'AUTOPEER',custAccount:'0012345678',amount:123,sec:7200,timeColumn:'paymentTime',amountColumn:'realAmount'});
  const b=rec({account:'AUTOPEER',custAccount:'0012345678',amount:123,sec:7200,via:'เติมมือ',performedBy:'Meta X8',note:'รอเอกสาร'});
  const r=await run([s],[b]);
  const review=r.exceptions.find(e=>e.type==='manual_review');
  eq('manual: matched amount retained',r.matched,1);
  eq('manual: documentary review stays open',review?.status,'open');
  eq('manual: no assumed financial loss',review?.riskAmount,0);
  eq('manual: operator N preserved',review?.customerDetails.bo.performedBy,'Meta X8');
  eq('matched: BO operator retained',r.matchEvidence[0].customer.bo.performedBy,'Meta X8');
  eq('manual: note O preserved',review?.customerDetails.bo.note,'รอเอกสาร');
  eq('pair evidence: retain leading zeros',r.matchEvidence[0].customer.bo.account,'0012345678');
  eq('pair evidence: manual is not approved',r.matchEvidence[0].manualReview,true);
  eq('pair evidence: actual BO amount',r.matchEvidence[0].boAmount,123);
  eq('pair evidence: actual STM amount',r.matchEvidence[0].stmAmount,123);
  eq('pair evidence: PM time source retained',r.matchEvidence[0].stm.timeColumn,'paymentTime');
  eq('pair evidence: PM amount source retained',r.matchEvidence[0].stm.amountColumn,'realAmount');
  eq('pair evidence: missing name stays empty',r.matchEvidence[0].customer.stm.name,'');
})();

await (async () => {
  const base={company:'AT4',subco:'AT4',account:'6517248040',bank:'BBL',channel:'BBL',direction:'deposit',date:'2026-09-28',noTime:true};
  let r=await run(
    [rec({...base,amount:110,sec:0})],
    [rec({...base,amount:110,sec:65000,noTime:false,via:'เติมมือ',memberCode:'user-a'})],
  );
  eq('123 approved manual bank: matched pair has no manual review',r.exceptions.filter(e=>e.type==='manual_review').length,0);
  eq('123 approved manual bank: evidence records automatic close',r.matchEvidence[0]?.sys123ManualAutoClosed,true);

  r=await run(
    [rec({...base,amount:110,sec:0,rowNo:6101}),rec({...base,amount:110,sec:0,rowNo:6102})],
    [rec({...base,amount:110,sec:64000,noTime:false,via:'เติมมือ',memberCode:'user-a',rowNo:6201}),rec({...base,amount:110,sec:65000,noTime:false,via:'เติมมือ',memberCode:'user-b',rowNo:6202})],
  );
  eq('123 BBL no-time manual bank: duplicate exact amounts auto-close 1:1',r.exceptions.filter(e=>e.type==='manual_review').length,0);
  eq('123 BBL no-time manual bank: duplicate evidence records automatic close',r.matchEvidence.filter(e=>e.sys123ManualAutoClosed).length,2);
  eq('123 BBL no-time manual bank: no artificial time difference in evidence',r.matchEvidence.every(e=>e.timeDifferenceSeconds===null),true);

  r=await run(
    [
      rec({...base,amount:110,sec:0,rowNo:6211}),
      rec({...base,amount:40,sec:0,rowNo:6212}),
      rec({...base,amount:10,sec:0,rowNo:6213}),
      rec({...base,amount:10,sec:0,rowNo:6214}),
    ],
    [
      rec({...base,amount:110,sec:63000,noTime:false,via:'เติมมือ',memberCode:'user-a',rowNo:6221}),
      rec({...base,amount:40,sec:64000,noTime:false,via:'เติมมือ',memberCode:'user-b',rowNo:6222}),
      rec({...base,amount:10,sec:65000,noTime:false,via:'เติมมือ',memberCode:'user-c',rowNo:6223}),
      rec({...base,amount:10,sec:66000,noTime:false,via:'เติมมือ',memberCode:'user-d',rowNo:6224}),
    ],
  );
  eq('123 BBL no-time manual bank: all exact amount pairs close including duplicates',r.matchEvidence.filter(e=>e.sys123ManualAutoClosed).length,4);
  eq('123 BBL no-time manual bank: duplicate amount rows do not remain review',r.exceptions.filter(e=>e.type==='manual_review').length,0);

  r=await run(
    [rec({...base,amount:70,sec:0,rowNo:6231}),rec({...base,amount:50,sec:0,rowNo:6232})],
    [
      rec({...base,amount:70,sec:64000,noTime:false,via:'เติมมือ',memberCode:'user-a',rowNo:6241}),
      rec({...base,amount:50,sec:65000,noTime:false,via:'เติมมือ',memberCode:'user-a',rowNo:6242}),
    ],
  );
  eq('123 BBL no-time manual bank: repeated user does not block amount-only close',r.exceptions.filter(e=>e.type==='manual_review').length,0);

  r=await run(
    [rec({...base,amount:80,sec:0,rowNo:6251}),rec({...base,amount:80,sec:0,rowNo:6252})],
    [rec({...base,amount:80,sec:65000,noTime:false,via:'เติมมือ',memberCode:'user-a',rowNo:6261})],
  );
  eq('123 BBL unequal occurrences: no arbitrary manual-bank pair closes',r.matchEvidence.filter(e=>e.sys123ManualAutoClosed).length,0);
  eq('123 BBL unequal occurrences: both statement rows stay visible',r.exceptions.filter(e=>e.type==='missing_bo').length,2);
  eq('123 BBL unequal occurrences: BO remains reviewable too',r.exceptions.filter(e=>e.type==='missing_stm').length,1);

  const other={...base,account:'9999999999'};
  r=await run([rec({...other,amount:50,sec:0})],[rec({...other,amount:50,sec:100,noTime:false,via:'เติมมือ',memberCode:'user-c'})]);
  eq('123 BBL no-time manual bank: account outside old allowlist also closes by exact amount',r.exceptions.filter(e=>e.type==='manual_review').length,0);

  const gsb={...base,account:'8888888888',bank:'GSB',channel:'GSB'};
  r=await run([rec({...gsb,amount:60,sec:0})],[rec({...gsb,amount:60,sec:200,noTime:false,via:'เติมมือ',memberCode:'user-d'})]);
  eq('123 GSB no-time manual bank: exact amount closes without time evidence',r.exceptions.filter(e=>e.type==='manual_review').length,0);

  const scb={...base,account:'7777777777',bank:'SCB',channel:'SCB'};
  r=await run([rec({...scb,amount:70,sec:0})],[rec({...scb,amount:70,sec:300,noTime:false,via:'เติมมือ',memberCode:'user-e'})]);
  eq('123 other no-time manual bank: unsupported bank remains review',r.exceptions.filter(e=>e.type==='manual_review').length,1);
})();

await (async () => {
  const base={company:'FR8',subco:'FR8',account:'4311918665',bank:'SCB',channel:'MANUAL',direction:'deposit',date:'2026-09-30',noTime:false};
  const stm=rec({...base,amount:1000,sec:1*3600+28*60,custAccountLast4:'9749',custName:'นาย ประวร วิริชัยชนะ'});
  const bo=rec({...base,amount:1000,sec:1*3600+28*60+15,via:'เติมมือ',matchTimeColumn:'วันที่ธนาคาร',custAccount:'020117889749',custName:'ประวร วิริชัยชนะ'});
  let r=await run([stm],[bo],{...settings,exactUniqueTolerance:600});
  eq('123 timed manual bank: matched bank time is not a review case',r.exceptions.filter(e=>e.type==='manual_review').length,0);
  eq('123 timed manual bank: auto-close evidence recorded',r.matchEvidence[0]?.sys123ManualBankTimeMatched,true);
  eq('123 timed manual bank: last four recorded',r.matchEvidence[0]?.sys123CustomerLast4Matched,true);
  eq('123 timed manual bank: customer name recorded',r.matchEvidence[0]?.sys123CustomerNameMatched,true);
  eq('123 timed manual bank: auditable method',r.matchEvidence[0]?.method,'sys123-manual-bank-time-amount');

  r=await run([stm],[{...bo,custName:'คนละ ชื่อ'}],{...settings,exactUniqueTolerance:600});
  eq('123 timed manual bank: exact last four wins over a name spelling mismatch',r.matched,1);
  eq('123 timed manual bank: mismatched name remains visible as evidence',r.matchEvidence[0]?.sys123CustomerNameMatched,false);
  eq('123 timed manual bank: last-four match still auto-closes manual row',r.matchEvidence[0]?.sys123ManualBankTimeMatched,true);

  r=await run([stm],[{...bo,custAccount:'020117882352',custName:'คนละ ชื่อ'}],{...settings,exactUniqueTolerance:600});
  eq('123 timed manual bank: conflicting last four still blocks auto-match',r.matched,0);

  const stm2=rec({...stm,rowNo:7102,sec:1*3600+29*60,custAccountLast4:'2352',custName:'นาย วรุฒ พรหมมา'});
  const bo2=rec({...bo,rowNo:7202,sec:1*3600+29*60+10,custAccount:'02832492352',custName:'วรุฒ พรหมมา'});
  r=await run([stm,stm2],[bo2,bo],{...settings,exactUniqueTolerance:600});
  eq('123 timed manual bank: duplicate amounts separated by last four and name',r.matched,2);
  eq('123 timed manual bank: both identity-assisted manual rows close',r.matchEvidence.filter(e=>e.sys123ManualBankTimeMatched).length,2);

  const repeatedStm=[
    rec({...base,rowNo:7301,amount:50,sec:23*3600+50*60,custAccountLast4:'',custName:''}),
    rec({...base,rowNo:7302,amount:50,sec:23*3600+54*60,custAccountLast4:'',custName:''}),
  ];
  const repeatedBo=[
    rec({...base,rowNo:7401,amount:50,sec:23*3600+50*60+5,via:'เติมมือ',matchTimeColumn:'วันที่ธนาคาร',custAccount:'',custName:''}),
    rec({...base,rowNo:7402,amount:50,sec:23*3600+54*60+5,via:'เติมมือ',matchTimeColumn:'วันที่ธนาคาร',custAccount:'',custName:''}),
  ];
  r=await run(repeatedStm,repeatedBo,{...settings,exactUniqueTolerance:600});
  eq('123 timed manual bank: repeated amount closes by reciprocal unique nearest time',r.exceptions.filter(e=>e.type==='manual_review').length,0);
  eq('123 timed manual bank: repeated amount records both auto-closed pairs',r.matchEvidence.filter(e=>e.sys123ManualBankTimeMatched).length,2);

  const tiedBo=[
    {...repeatedBo[0],rowNo:7501,sec:23*3600+52*60},
    {...repeatedBo[1],rowNo:7502,sec:23*3600+52*60},
  ];
  r=await run(repeatedStm,tiedBo,{...settings,exactUniqueTolerance:600});
  eq('123 timed manual bank: equal-distance duplicate remains review',r.exceptions.filter(e=>e.type==='manual_review').length,2);
})();

await (async () => {
  const s=rec({company:'AT4',subco:'AT4',account:'2090879114',bank:'KTB',channel:'KTB',direction:'deposit',date:'2026-09-29',sec:1*3600+42*60,amount:100,ktbNextDayCandidateOnly:true});
  const b=rec({company:'AT4',subco:'AT4',account:'2090879114',bank:'KTB',channel:'KTB',direction:'deposit',date:'2026-09-28',sec:23*3600+31*60,amount:100,boDate:'2026-09-28',bankDate:'2026-09-28',matchTimeColumn:'วันที่ธนาคาร',lateNight:true});
  let r=await run([s],[b]);
  eq('123 KTB next-day: BO 23xx closes against STM D+1 at any time',r.matched,1);
  eq('123 KTB next-day: method is auditable',r.matchEvidence[0]?.method,'sys123-ktb-next-day-unique-amount');
  r=await run([{...s,rowNo:6301},{...s,rowNo:6302,sec:3*3600}],[b]);
  eq('123 KTB next-day: ambiguous STM candidates stay open',r.matched,0);
  eq('123 KTB next-day: ambiguous late BO is a cross-day case, not waiting STM',r.exceptions.filter(e=>e.type==='cross_day').length,1);
  r=await run([{...s,rowNo:6303}],[{...b,rowNo:6304,sec:22*3600+59*60}]);
  eq('123 KTB next-day: BO before 23:00 is not eligible',r.matched,0);
  r=await run([{...s,rowNo:6305,direction:'withdraw'}],[b]);
  eq('123 KTB next-day: direction mismatch stays open',r.matched,0);

  const noTimeStm=rec({company:'AT4',subco:'AT4',account:'2090879114',bank:'KTB',channel:'KTB',direction:'deposit',date:'2026-09-28',sec:0,noTime:true,amount:75,rowNo:6306});
  const noTimeBo=rec({company:'AT4',subco:'AT4',account:'2090879114',bank:'KTB',channel:'KTB',direction:'deposit',date:'2026-09-28',sec:0,noTime:true,amount:75,rowNo:6307,via:'เติมมือ',matchTimeColumn:'วันที่ธนาคาร'});
  r=await run([noTimeStm],[noTimeBo]);
  eq('123 KTB no-time: amount-only pair cannot auto-close',r.matchEvidence.some(e=>e.sys123ManualBankTimeMatched||e.sys123ManualAutoClosed),false);
  eq('123 KTB no-time: matched row remains manual review',r.exceptions.filter(e=>e.type==='manual_review').length,1);
})();

await (async () => {
  const base={company:'FR8',subco:'FR8',account:'3473031801',bank:'KTB',channel:'KTB',direction:'withdraw',date:'2026-10-25',noTime:false};
  const stm=rec({...base,amount:70,sec:1*3600+4*60,custAccountLast4:'1111',custName:'ชื่อใน statement'});
  const bo=rec({...base,amount:70,sec:1*3600+4*60+8,matchTimeColumn:'วันที่ธนาคาร',custAccount:'99999992222',custName:'บัญชีลงทะเบียนคนละชื่อ'});
  let r=await run([stm],[bo],{...settings,exactUniqueTolerance:600});
  eq('123 KTB same-day: bank time and amount match despite customer identity mismatch',r.matched,1);
  eq('123 KTB same-day: no false wrong-account case from counterparty text',r.exceptions.length,0);
  eq('123 KTB same-day: auditable reciprocal method',r.matchEvidence[0]?.method,'sys123-ktb-bank-time-amount-reciprocal');

  const repeatedStm=[
    {...stm,rowNo:7601,amount:50,sec:2*3600},
    {...stm,rowNo:7602,amount:50,sec:2*3600+4*60},
  ];
  const repeatedBo=[
    {...bo,rowNo:7701,amount:50,sec:2*3600+5},
    {...bo,rowNo:7702,amount:50,sec:2*3600+4*60+5},
  ];
  r=await run(repeatedStm,repeatedBo,{...settings,exactUniqueTolerance:600});
  eq('123 KTB same-day: repeated amounts pair by reciprocal nearest bank time',r.matched,2);
  eq('123 KTB same-day: both repeated rows retain bank-time evidence',r.matchEvidence.filter(e=>e.ktbBankTimeMatched).length,2);

  const tiedBo=[
    {...repeatedBo[0],rowNo:7801,sec:2*3600+2*60},
    {...repeatedBo[1],rowNo:7802,sec:2*3600+2*60},
  ];
  r=await run(repeatedStm,tiedBo,{...settings,exactUniqueTolerance:600});
  eq('123 KTB same-day: equal-distance duplicates close when the complete amount multiset balances',r.matched,2);
  eq('123 KTB same-day: duplicate source rows are retained',r.matchEvidence.filter(e=>e.method==='sys123-ktb-account-day-amount-multiset').length,2);

  const incompleteBo=[tiedBo[0]];
  r=await run(repeatedStm,incompleteBo,{...settings,exactUniqueTolerance:600});
  eq('123 KTB BO-first: one BO row closes against the available STM amount',r.matched,1);
  eq('123 KTB BO-first: surplus duplicate STM does not become a false case',r.exceptions.length,0);
  eq('123 KTB BO-first: surplus duplicate source row is counted',r.sys123KtbBoFirstSuppressed,1);

  const manualBo={...bo,rowNo:7901,direction:'deposit',amount:100,sec:3*3600+5,via:'เติมมือ'};
  const manualStm={...stm,rowNo:7902,direction:'deposit',amount:100,sec:3*3600};
  r=await run([manualStm],[manualBo],{...settings,exactUniqueTolerance:600});
  eq('123 KTB manual deposit: valid bank-time pair does not create manual review',r.exceptions.filter(e=>e.type==='manual_review').length,0);
  eq('123 KTB manual deposit: automatic close evidence retained',r.matchEvidence[0]?.sys123ManualBankTimeMatched,true);

  const shiftedManualStm=[
    {...manualStm,rowNo:7911,amount:200,sec:44*60},
    {...manualStm,rowNo:7912,amount:50,sec:1*3600+28*60},
  ];
  const shiftedManualBo=[
    {...manualBo,rowNo:7921,amount:50,sec:1*3600+22*60},
    {...manualBo,rowNo:7922,amount:200,sec:29*60},
  ];
  r=await run(shiftedManualStm,shiftedManualBo,{...settings,exactUniqueTolerance:60});
  eq('123 KTB manual deposit: reordered bank times close when the full amount multiset balances',r.matched,2);
  eq('123 KTB manual deposit: reordered rows do not create manual review',r.exceptions.filter(e=>e.type==='manual_review').length,0);
  eq('123 KTB manual deposit: multiset method is auditable',r.matchEvidence.filter(e=>e.ktbAmountSetMatched).length,2);

  const partlyNearStm=[
    {...manualStm,rowNo:7931,amount:100,sec:1*3600},
    {...manualStm,rowNo:7932,amount:200,sec:2*3600},
    {...manualStm,rowNo:7933,amount:300,sec:3*3600},
  ];
  const reorderedBo=[
    {...manualBo,rowNo:7941,amount:100,sec:1*3600+5},
    {...manualBo,rowNo:7942,amount:300,sec:2*3600+5},
    {...manualBo,rowNo:7943,amount:200,sec:3*3600+5},
  ];
  r=await run(partlyNearStm,reorderedBo,{...settings,exactUniqueTolerance:60});
  eq('123 KTB full multiset: reserve balanced group before one near pair consumes it',r.matched,3);
  eq('123 KTB full multiset: every reordered row records the multiset method',r.matchEvidence.filter(e=>e.ktbAmountSetMatched).length,3);
  eq('123 KTB full multiset: complete manual group creates no false cases',r.exceptions.length,0);

  const boFirstStm=[
    {...manualStm,rowNo:7951,amount:100,sec:1*3600},
    {...manualStm,rowNo:7952,amount:200,sec:2*3600},
    {...manualStm,rowNo:7953,amount:999,sec:2*3600+30},
  ];
  const boFirstBo=[
    {...manualBo,rowNo:7961,amount:100,sec:1*3600+10},
    {...manualBo,rowNo:7962,amount:200,sec:3*3600},
  ];
  r=await run(boFirstStm,boFirstBo,{...settings,exactUniqueTolerance:60});
  eq('123 KTB BO-first: BO amount multiset subset closes completely',r.matched,2);
  eq('123 KTB BO-first: surplus STM does not create a false case',r.exceptions.length,0);
  eq('123 KTB BO-first: surplus source row is counted for Audit',r.sys123KtbBoFirstSuppressed,1);
  eq('123 KTB BO-first: source count follows the BO-filtered statement scope',r.stmCount,2);

  const smsLabelBo=boFirstBo.map((row) => ({
    ...row,
    bank:'SMS',
    channel:'3473031801 : sms',
  }));
  r=await run(boFirstStm,smsLabelBo,{...settings,exactUniqueTolerance:60});
  eq('123 KTB BO-first: BO sms account label links through KTB STM account',r.matched,2);
  eq('123 KTB BO-first: BO sms label keeps surplus STM out of exceptions',r.exceptions.length,0);
  eq('123 KTB BO-first: BO sms label records suppressed source evidence',r.sys123KtbBoFirstSuppressed,1);
  eq('123 KTB BO-first: suppressed evidence retains exact source row',r.sys123KtbBoFirstSuppressedRows[0].row,boFirstStm[2].rowNo);
  eq('123 KTB BO-first: suppressed evidence retains account',r.sys123KtbBoFirstSuppressedRows[0].account,'3473031801');
  eq('123 KTB BO-first: BO sms label keeps multiset audit method',r.matchEvidence.filter(e=>e.ktbAmountSetMatched).length,2);
})();

await (async () => {
  const s=rec({account:'4311918665',amount:3,sec:27000,direction:'withdraw',desc:'โอนไป KBNK x6460 น.ส. กนิชา วงศ์วานิช'});
  const b=rec({account:'4311918665',amount:3,sec:27005,direction:'withdraw',custAccount:'1251516460',custBank:'KBANK'});
  let r=await run([s],[b]);
  eq('STM description: matches customer tail',r.customerIdentityMatched,1);
  eq('STM description: tail evidence',r.matchEvidence[0].customer.stm.last4,'6460');
  eq('STM description: never invent full account',r.matchEvidence[0].customer.stm.account,'');
  eq('STM description: bank alias',r.matchEvidence[0].customer.stm.bank,'KBANK');
  eq('STM description: direction retained',r.matchEvidence[0].direction,'withdraw');
  eq('STM description: source retained',r.matchEvidence[0].customer.stm.description,s.desc);
  eq('STM description: input not mutated',s.custAccountLast4,undefined);
  for (const patch of [{custAccount:'1251519999'},{direction:'deposit'},{account:'different'},{custBank:'SCB'},{sec:30601}]) {
    r=await run([s],[{...b,...patch}]);
    eq('STM tail: reject '+JSON.stringify(patch),r.matched,0);
  }
  r=await run([s],[b,{...b,custAccount:'9999916460'}]);
  eq('STM tail: ambiguity stays unmatched',r.matched,0);
  eq('STM header: not customer identity',Engine.statementCustomer({desc:'Account No. 4311918665',account:'4311918665'}).custAccountLast4,undefined);
})();

await (async () => {
  // ObjectId prefix changes over time; exact labelled 24-hex identity is stable.
  const providerRef='6ac93b149050d0a69e0de0e9';
  const stm=rec({company:'AUTOPEER',subco:'MC8',account:'AUTOPEER',isPmChannel:true,direction:'withdraw',amount:2200,sec:100,ref:'P2C-20260916-233303-UIHHCL',transactionRef:'P2C-20260916-233303-UIHHCL',sourceId:'P2C-20260916-233303-UIHHCL',providerRef});
  const bo=rec({company:'MC8',account:'AUTOPEER',isPmChannel:true,direction:'withdraw',amount:2200,sec:80000,ref:'2718608',note:`ตรวจแล้ว Sapan: ${providerRef} | โอนจริง 2500 สำเร็จ 2200 คืน 300`});
  let r=await run([stm],[bo]);
  eq('XB provider: _id inside longer Sapan note closes despite time difference',r.matched,1);
  eq('XB provider: evidence records _id/Sapan method',r.matchEvidence[0]?.method,'xb-provider-_id-note-amount');
  eq('XB provider: evidence preserves P2C transaction id',r.matchEvidence[0]?.customer?.stm?.transactionReference,'P2C-20260916-233303-UIHHCL');
  eq('XB provider: evidence preserves 6aa provider _id',r.matchEvidence[0]?.customer?.stm?.providerReference,providerRef);
  r=await run([stm],[{...bo,note:`sapan ${providerRef} | โอนจริง 1300 สำเร็จ 1265.99 คืน 34.01`}]);
  eq('XB provider: legacy Sapan note without colon keeps only exact provider id',r.matched,1);
  eq('XB provider: legacy note evidence excludes payout suffix',r.matchEvidence[0]?.customer?.bo?.note,providerRef);
  r=await run([stm],[{...bo,note:`Spean: ${providerRef} | โอนจริง 1300 สำเร็จ 1265.99 คืน 34.01`}]);
  eq('XB provider: Spean spelling variant closes by exact provider id',r.matched,1);
  r=await run([stm],[{...bo,note:'Sapan: 6aaac4bfed5cd6e1fd9d67ff | ข้อความอื่น'}]);
  eq('XB provider: different Sapan _id stays open',r.matched,0);
  r=await run([stm],[{...bo,amount:2201}]);
  eq('XB provider: same _id but different amount stays open',r.matched,0);
  r=await run([stm],[{...bo,amount:-2200,direction:'deposit'}]);
  eq('XB provider: exact _id closes signed BO amount despite wrong direction metadata',r.matched,1);
  eq('XB provider: ignored direction metadata is auditable',r.matchEvidence[0]?.providerDirectionMetadataIgnored,true);

  const rawOnly={...stm,providerRef:'',raw:`${stm.ref} | 2200 | autopeer | SENDED | ${providerRef} | P2P`};
  r=await run([rawOnly],[bo]);
  eq('XB provider: recover one raw 6aa id at matcher boundary',r.matched,1);
  eq('XB provider: raw 6aa recovery still records Sapan method',r.matchEvidence[0]?.method,'xb-provider-_id-note-amount');
  r=await run([rawOnly],[{...bo,account:'LEGACY-RULE',channel:'',isPmChannel:false}]);
  eq('XB provider: exact Sapan id closes even when BO provider label is legacy',r.matched,1);
  eq('XB provider: legacy BO still records Sapan method',r.matchEvidence[0]?.method,'xb-provider-_id-note-amount');
  const rawBo={...bo,account:'LEGACY-RULE',channel:'',isPmChannel:false,note:'',raw:`ช่องอื่น | Sapan: ${providerRef} | โอนจริง 1300 สำเร็จ 1265.99 คืน 34.01`};
  r=await run([rawOnly],[rawBo]);
  eq('XB provider: Sapan id recovered from raw BO row closes',r.matched,1);
  eq('XB provider: displayed BO note keeps only provider id after colon',r.matchEvidence[0]?.customer?.bo?.note,providerRef);
  eq('XB provider: BO evidence exposes normalized provider reference',r.matchEvidence[0]?.customer?.bo?.providerReference,providerRef);
  r=await run([rawOnly],[{...rawBo,company:'3XBET'}]);
  eq('XB provider: exact unique Sapan id overrides inconsistent BO company metadata',r.matched,1);
  r=await run([{...rawOnly,subco:'3XBET'}],[{...rawBo,company:'3XBET'}]);
  eq('XB provider: exact unique Sapan id overrides inconsistent STM and BO company metadata',r.matched,1);
  r=await run([{...rawOnly,subco:'3XBET',isPmChannel:false}],[{...rawBo,company:'3XBET'}]);
  eq('XB provider: exact Sapan id survives a lost PM-channel classification',r.matched,1);
  const mismatchedLegacyBo={...rawBo,company:'3XBET',note:'',raw:'ช่องอื่น | Sapan: 6aaac4bfed5cd6e1fd9d67ff | โอนจริง 2200'};
  r=await run([{...rawOnly,subco:'3XBET',isPmChannel:false}],[mismatchedLegacyBo]);
  eq('XB provider: different Sapan ids never fall through to legacy amount/time matching',r.matched,0);
  const missingIdCompetitor={...rawOnly,providerRef:'',raw:'P2C-WITHOUT-PROVIDER-ID | 2200 | autopeer',sec:bo.sec};
  r=await run([missingIdCompetitor,rawOnly],[bo]);
  eq('XB provider: PM row without _id cannot consume a Sapan-reserved BO row',r.matched,1);
  eq('XB provider: Sapan-reserved BO row remains for exact _id',r.matchEvidence[0]?.customer?.bo?.providerReference,providerRef);
  const ambiguousRaw={...rawOnly,raw:`${rawOnly.raw} | 6aaac4bfed5cd6e1fd9d67ff`};
  r=await run([ambiguousRaw],[bo]);
  eq('XB provider: ambiguous raw 6aa ids do not use Sapan rule',r.matchEvidence.filter(e=>e.method==='xb-provider-_id-note-amount').length,0);

  const firstRef='6aa95a5bed5cd6e1fd9d25ce',secondRef='6aa95f3e6f7ddd65ebf18744';
  const duplicateAmountStm=[
    rec({company:'AUTOPEER',subco:'3XB',account:'AUTOPEER',isPmChannel:true,direction:'withdraw',amount:500,sec:8*3600,ref:'P2C-FIRST',providerRef:firstRef}),
    rec({company:'AUTOPEER',subco:'3XB',account:'AUTOPEER',isPmChannel:true,direction:'withdraw',amount:500,sec:21*3600,ref:'P2C-SECOND',providerRef:secondRef}),
  ];
  const duplicateAmountBo=[
    rec({company:'3XB',account:'AUTOPEER',isPmChannel:true,direction:'withdraw',amount:500,sec:8*3600+10,note:`Sapan: ${secondRef}`}),
    rec({company:'3XB',account:'AUTOPEER',isPmChannel:true,direction:'withdraw',amount:500,sec:21*3600+10,note:`Sapan: ${firstRef}`}),
  ];
  r=await run(duplicateAmountStm,duplicateAmountBo);
  eq('XB provider: duplicate amounts close both rows by _id before time matching',r.matched,2);
  eq('XB provider: duplicate amount rows both use provider id rule',r.matchEvidence.filter(e=>e.method==='xb-provider-_id-note-amount').length,2);
  eq('XB provider: duplicate amount rows leave no false exception',r.exceptions.length,0);

  const duplicatedProviderRow={...duplicateAmountStm[1],raw:`P2C-SECOND | 500 | ${secondRef}`};
  r=await run([duplicateAmountStm[1],duplicatedProviderRow],[duplicateAmountBo[0]]);
  eq('XB provider: duplicate attachment row with same _id is counted once',r.stmCount,1);
  eq('XB provider: duplicate attachment row does not block exact Sapan match',r.matched,1);
  eq('XB provider: duplicate attachment row creates no false time_diff',r.exceptions.length,0);
  eq('XB provider: duplicate attachment suppression is auditable',r.xbProviderDuplicateRowsSuppressed,1);

  const missingIdStm=rec({company:'AUTOPEER',subco:'3XB',account:'AUTOPEER',isPmChannel:true,direction:'withdraw',amount:100,sec:21*3600+35*60,ref:'P2C-20260915-213500-TEST03',transactionRef:'P2C-20260915-213500-TEST03',transactionId:'10495821',providerRef:''});
  const recoveredIdBo=rec({company:'3XB',account:'AUTOPEER',isPmChannel:true,direction:'withdraw',amount:-100,sec:8*3600+49*60,ref:'10495821',note:`Sapan: ${secondRef} | โอนจริง 100 สำเร็จ 100 คืน 0`});
  r=await run([missingIdStm],[recoveredIdBo]);
  eq('XB provider: missing _id recovers through exact transactionId + amount + Sapan',r.matched,1);
  eq('XB provider: recovered row uses provider id rule',r.matchEvidence[0]?.method,'xb-provider-_id-note-amount');
  eq('XB provider: recovered 6aa is written to PM evidence',r.matchEvidence[0]?.customer?.stm?.providerReference,secondRef);
  eq('XB provider: transactionId recovery is auditable',r.matchEvidence[0]?.providerRefRecoveredFromTransactionId,true);
  r=await run([{...missingIdStm,transactionId:'10495822'}],[recoveredIdBo]);
  eq('XB provider: different transactionId does not recover _id',r.matched,0);
  r=await run([missingIdStm],[{...recoveredIdBo,note:'โอนจริง 100 สำเร็จ 100'}]);
  eq('XB provider: transactionId without Sapan evidence never uses id recovery',r.matchEvidence.filter(e=>e.providerRefRecoveredFromTransactionId).length,0);
  r=await run([missingIdStm],[recoveredIdBo,{...recoveredIdBo,note:`Sapan: 6aa8a28b6f7ddd65ebf16ce8`}]);
  eq('XB provider: ambiguous BO transactionId remains open',r.matched,0);

  const sameAmountStm = [
    rec({company:'AZPAY',subco:'3XB',account:'AZPAY',isPmChannel:true,direction:'deposit',amount:100,sec:21*3600+21*60,memberCode:'3fx49390'}),
    rec({company:'AZPAY',subco:'3XB',account:'AZPAY',isPmChannel:true,direction:'deposit',amount:100,sec:21*3600+22*60,memberCode:'3fx415744'}),
  ];
  const reversedUsersBo = [
    rec({company:'3XB',account:'AZPAY',isPmChannel:true,direction:'deposit',amount:100,sec:21*3600+21*60,memberCode:'3fx415744'}),
    rec({company:'3XB',account:'AZPAY',isPmChannel:true,direction:'deposit',amount:100,sec:21*3600+22*60,memberCode:'3fx49390'}),
  ];
  r=await run(sameAmountStm,reversedUsersBo);
  eq('XB PM: repeated amount rows still close both transactions',r.matched,2);
  ok('XB PM: repeated amount rows never cross different users',r.matchEvidence.every(e=>e.customer.stm.user===e.customer.bo.user));
  r=await run([sameAmountStm[0]],[reversedUsersBo[0]]);
  eq('XB PM: same amount and time but different user stays open',r.matched,0);
  r=await run(
    [rec({company:'COREPAY',subco:'MR9',account:'COREPAY',isPmChannel:true,direction:'deposit',amount:100000,sec:17*3600+4*60+57,memberCode:'="ma85027"'})],
    [rec({company:'MR9',account:'COREPAY',isPmChannel:true,direction:'deposit',amount:100000,sec:17*3600+4*60,memberCode:'ma85027'})],
  );
  eq('XB PM: Excel formula wrapper does not create a false member conflict',r.matched,1);
  eq('XB PM: wrapped member retains the original audit evidence',r.matchEvidence[0]?.customer?.stm?.user,'="ma85027"');
})();

await (async () => {
  const reference='P2C-20260920-120000-ABC123';
  const stm=rec({company:'7M',account:'AUTOPEER',isPmChannel:true,direction:'withdraw',amount:900,sec:60,memberCode:'seven-user',ref:reference});
  const bo=rec({company:'7M',account:'AUTOPEER',isPmChannel:true,direction:'withdraw',amount:900,sec:80000,memberCode:'seven-user',ref:'',note:`P2P สำเร็จจากรายการ ${reference}`});
  let r=await run([stm],[bo]);
  eq('7M provider: Ref + User + Amount closes even when time is far apart',r.matched,1);
  eq('7M provider: evidence records three-point rule',r.matchEvidence[0]?.method,'provider-ref-user-amount');
  r=await run([stm],[{...bo,memberCode:'different-user'}]);
  eq('7M provider: different user is not auto-matched',r.matched,0);
  r=await run([stm],[{...bo,amount:901}]);
  eq('7M provider: different amount is not auto-matched',r.matched,0);
  r=await run(
    [{...stm,company:'AUTOPEER',subco:'UFABET7M'}],
    [{...bo,company:'UFABET7M',subco:undefined}],
  );
  eq('7M provider: parsed provider company uses subco scope',r.matched,1);
})();

await (async () => {
  const headers=['Ref Id','รหัสสมาชิก','จำนวนเงิน','สถานะ','วันที่ทำรายการ','วันเวลาอัพเดต','ชื่อธนาคารสมาชิก','เลขบัญชีสมาชิก'];
  const rows=[headers,
    ['261001231533-65169785-CP','ufpyo7mm149084',3000,'success','2026-10-01 23:15:33','2026-10-02 00:17:56','KBANK','0181346108'],
    ['261001235239-00526270-CP','ufpyo7mm136871',2050,'success','2026-10-01 23:52:39','2026-10-02 00:14:09','KBANK','0343496079']];
  const parsed=Engine.normalize('UFABET7M_PM_COREPAY_W_2026-10-01.xlsx',rows,settings,'2026-10-01');
  eq('7M CP: request-day rows survive next-day success filter',parsed.records.length,2);
  eq('7M CP: preserve success date separately',parsed.records[0]?.settlementDate,'2026-10-02');
  const bo=rows.slice(1).map(x=>rec({company:'UFABET7M',account:'COREPAY',isPmChannel:true,direction:'withdraw',date:'2026-10-01',sec:23*3600,amount:x[2],memberCode:x[1],ref:x[0]}));
  let r=await run(parsed.records,bo);
  eq('7M CP: both next-day settlements close by identity',r.matched,2);
  eq('7M CP: no false cross-day exception',r.exceptions.length,0);
  ok('7M CP: settlement crossing remains evidence',r.matchEvidence.every(e=>e.settlementCrossDay&&e.method==='provider-ref-user-amount'));
  r=await run(parsed.records,bo.map(b=>({...b,memberCode:'wrong-user'})));
  eq('7M CP: conflicting identity remains unmatched',r.matched,0);
  r=await run(parsed.records,[...bo,bo[0]]);
  eq('7M CP: duplicate BO does not auto-close disputed pair',r.matchEvidence.filter(e=>e.amount===3000).length,0);
  eq('7M CP: no duplicate inclusion in settlement-day run',Engine.normalize('UFABET7M_PM_COREPAY_W_2026-10-01.xlsx',rows,settings,'2026-10-02').records.length,0);
})();

await (async () => {
  const base={company:'UFABET7M',account:'COREPAY',isPmChannel:true,direction:'deposit',amount:700,date:'2026-09-20'};
  const s1=rec({...base,sec:3600,memberCode:'',ref:''});
  const s2=rec({...base,sec:4200,memberCode:'',ref:''});
  const b1=rec({...base,sec:3630,memberCode:'',ref:'',note:''});
  const b2=rec({...base,sec:4230,memberCode:'',ref:'',note:''});
  let r=await run([s1,s2],[b1,b2],{...settings,providerNearTimeTolerance:600});
  eq('7M PM near-time: reciprocal nearest pairs close safely',r.matched,2);
  eq('7M PM near-time: evidence records fallback method',r.matchEvidence.filter(e=>e.method==='provider-amount-reciprocal-near-time').length,2);

  const tied=await run(
    [rec({...base,sec:3600,memberCode:'',ref:''})],
    [rec({...base,sec:3570,memberCode:'',ref:''}),rec({...base,sec:3630,memberCode:'',ref:''})],
    {...settings,providerNearTimeTolerance:600},
  );
  eq('7M PM near-time: tied candidates remain open',tied.matched,0);

  const conflict=await run(
    [rec({...base,sec:3600,memberCode:'user-a',ref:'REF-123456'})],
    [rec({...base,sec:3630,memberCode:'user-b',ref:'REF-999999',note:''})],
    {...settings,providerNearTimeTolerance:600},
  );
  eq('7M PM near-time: conflicting User/Ref never auto-closes',conflict.matched,0);

  const far=await run(
    [rec({...base,sec:3600,memberCode:'',ref:''})],
    [rec({...base,sec:4300,memberCode:'',ref:'',note:''})],
    {...settings,providerNearTimeTolerance:600},
  );
  eq('7M PM near-time: more than 10 minutes remains open',far.matched,0);
})();

await (async () => {
  const base={company:'AT4',subco:'AT4',isPmChannel:true,date:'2026-09-20'};
  const stm=rec({...base,account:'AUTOPEER',direction:'deposit',amount:900,sec:60,memberCode:'member-123',custAccount:'001-234-5678'});
  const bo=rec({...base,account:'AUTOPEER',direction:'deposit',amount:900,sec:80000,memberCode:'member-123',custAccount:'0012345678'});
  let r=await run([stm],[bo]);
  eq('123 AUTOPEER: member + account + deposit amount closes despite time difference',r.matched,1);
  eq('123 AUTOPEER: evidence records three-point method',r.matchEvidence[0]?.method,'sys123-member-account-amount');
  eq('123 AUTOPEER: dedicated match counter',r.sys123ProviderMatched,1);

  const cpStm=rec({...base,account:'COREPAY',direction:'deposit',amount:333,sec:21*3600+42*60,memberCode:'igoal24233',custAccount:'2812481790'});
  const cpBo=rec({...base,account:'COREPAY',isPmChannel:false,direction:'deposit',amount:333,sec:21*3600+43*60,memberCode:'igoal24233',custAccount:'2812481790'});
  r=await run([cpStm],[cpBo]);
  eq('123 COREPAY: normalized BO without PM flag still closes on member + account + amount',r.matched,1);
  eq('123 COREPAY: normalized BO uses strict three-point method instead of time fallback',r.matchEvidence[0]?.method,'sys123-member-account-amount');

  const mypayStm=rec({...base,company:'FR8',subco:'FR8',account:'MYPAY',direction:'deposit',amount:1250,sec:90,memberCode:'fr8-new-user',custAccount:'987-654-3210'});
  const mypayBo=rec({...base,company:'FR8',subco:'FR8',account:'MYPAY',isPmChannel:false,direction:'deposit',amount:1250,sec:79000,memberCode:'fr8-new-user',custAccount:'9876543210'});
  r=await run([mypayStm],[mypayBo]);
  eq('FR8 MYPAY new account: member + customer account + amount closes despite time difference',r.matched,1);
  eq('FR8 MYPAY new account: evidence records strict three-point method',r.matchEvidence[0]?.method,'sys123-member-account-amount');
  r=await run([mypayStm],[{...mypayBo,custAccount:'1111111111'}]);
  eq('FR8 MYPAY new account: conflicting customer account stays open',r.matched,0);

  r=await run([stm],[{...bo,custAccount:'9999999999'}]);
  eq('123 AUTOPEER: conflicting customer account stays open',r.matched,0);
  r=await run([stm],[{...bo,memberCode:'different-member'}]);
  eq('123 AUTOPEER: conflicting member stays open',r.matched,0);

  const cyberStm=rec({...base,account:'CYBERPLUS',direction:'withdraw',amount:750,sec:60,memberCode:'cy-user',custAccount:''});
  const cyberBo=rec({...base,account:'CYBERPLUS',direction:'withdraw',amount:750,sec:70000,memberCode:'cy-user',custAccount:'9999999999'});
  r=await run([cyberStm],[cyberBo]);
  eq('123 CYBERPLUS withdrawal: member + amount closes without account',r.matched,1);
  eq('123 CYBERPLUS withdrawal: evidence records two-point method',r.matchEvidence[0]?.method,'sys123-member-amount');
  r=await run([cyberStm],[{...cyberBo,memberCode:'other-user'}]);
  eq('123 CYBERPLUS withdrawal: member mismatch stays open',r.matched,0);

  const azWithdraw=rec({...base,account:'AZPAY',direction:'withdraw',amount:500,sec:100,memberCode:'az-user',custAccount:'1234567890'});
  r=await run([azWithdraw],[{...azWithdraw,sec:101}]);
  eq('123 AZPAY withdrawal: unsupported direction is not generic auto-closed',r.matched,0);

  r=await run([stm],[bo,{...bo,rowNo:bo.rowNo+100,sec:79000}]);
  eq('123 PM: duplicate candidates outside safe time window remain open',r.matched,0);

  const repeatedStm=[
    rec({...stm,sec:3600,rowNo:1001}),
    rec({...stm,sec:4200,rowNo:1002}),
  ];
  const repeatedBo=[
    rec({...bo,sec:3660,rowNo:2001}),
    rec({...bo,sec:4260,rowNo:2002}),
  ];
  r=await run(repeatedStm,repeatedBo);
  eq('123 PM: repeated identity closes by unique group minimum cost',r.matched,2);
  eq('123 PM: repeated identity leaves no false missing cases',r.exceptions.length,0);
  ok('123 PM: repeated identity records auditable method',r.matchEvidence.every(e=>e.method==='sys123-member-account-amount-group-min-cost'));

  const sk8CyberStm=[
    rec({...base,company:'SK8',subco:'SK8',account:'CYBERPLUS',direction:'deposit',amount:333,sec:12*3600+45*60+58,memberCode:'igoal26363',custAccount:'9192409504',rowNo:2601}),
    rec({...base,company:'SK8',subco:'SK8',account:'CYBERPLUS',direction:'deposit',amount:333,sec:12*3600+48*60+49,memberCode:'igoal26363',custAccount:'9192409504',rowNo:2602}),
  ];
  const sk8CyberBo=[
    rec({...base,company:'SK8',subco:'SK8',account:'CYBERPLUS',direction:'deposit',amount:333,sec:12*3600+47*60+53,memberCode:'igoal26363',custAccount:'9192409504',rowNo:2701}),
    rec({...base,company:'SK8',subco:'SK8',account:'CYBERPLUS',direction:'deposit',amount:333,sec:12*3600+49*60+45,memberCode:'igoal26363',custAccount:'9192409504',rowNo:2702}),
  ];
  r=await run(sk8CyberStm,sk8CyberBo);
  eq('123 SK8 CYBERPLUS: repeated equal amount closes by unique group minimum cost',r.matched,2);
  eq('123 SK8 CYBERPLUS: group matching leaves no false missing cases',r.exceptions.length,0);
  ok('123 SK8 CYBERPLUS: group match remains auditable',r.matchEvidence.every(e=>e.method==='sys123-member-account-amount-group-min-cost'));
  ok('123 SK8 CYBERPLUS: evidence marks group matcher',r.matchEvidence.every(e=>e.sys123ProviderGroupMatched===true));

  const sk8CorepayStm=sk8CyberStm.map((row,index)=>rec({...row,account:'COREPAY',rowNo:3601+index}));
  const sk8CorepayBo=sk8CyberBo.map((row,index)=>rec({...row,account:'COREPAY',isPmChannel:false,rowNo:3701+index}));
  r=await run(sk8CorepayStm,sk8CorepayBo);
  eq('123 SK8 COREPAY deposit: repeated amount uses member + account before time',r.matched,2);
  eq('123 SK8 COREPAY deposit: repeated real rows do not create duplicate cases',r.exceptions.length,0);
  ok('123 SK8 COREPAY deposit: matching remains auditable',r.matchEvidence.every(e=>e.method==='sys123-member-account-amount-group-min-cost'));

  const globallyTiedStm=[
    rec({...stm,sec:100,rowNo:2801}),
    rec({...stm,sec:200,rowNo:2802}),
  ];
  const globallyTiedBo=[
    rec({...bo,sec:300,rowNo:2901}),
    rec({...bo,sec:400,rowNo:2902}),
  ];
  r=await run(globallyTiedStm,globallyTiedBo);
  eq('123 PM: globally tied group assignment remains open',r.matched,0);

  const tiedStm=rec({...stm,sec:3600,rowNo:3001});
  r=await run([tiedStm],[
    rec({...bo,sec:3540,rowNo:3002}),
    rec({...bo,sec:3660,rowNo:3003}),
  ]);
  eq('123 PM: equal-distance tie remains open',r.matched,0);

  r=await run([rec({...stm,sec:3600,rowNo:4001})],[
    rec({...bo,sec:3660,rowNo:4002}),
    rec({...bo,sec:8000,rowNo:4003}),
  ]);
  eq('123 PM: unique near row closes while distant duplicate remains open',r.matched,1);
  eq('123 PM: unmatched duplicate remains visible for Audit',r.exceptions.filter(e=>e.type==='missing_stm').length,1);

  const tailStm=rec({...stm,rowNo:5001,custAccount:'5678',sec:5000});
  const fullBo=rec({...bo,rowNo:5002,custAccount:'0012345678',sec:70000});
  r=await run([tailStm],[fullBo]);
  eq('123 PM: full customer account matches statement last four with member + amount',r.matched,1);
  eq('123 PM: account-tail match keeps the strict three-point method',r.matchEvidence[0]?.method,'sys123-member-account-amount');

  const missingAccountStm=rec({...stm,rowNo:5101,custAccount:'',sec:7200});
  const nearBo=rec({...bo,rowNo:5102,custAccount:'0012345678',sec:7350});
  r=await run([missingAccountStm],[nearBo],{...settings,sys123FallbackTimeTolerance:600});
  eq('123 PM: one missing identity field closes by reciprocal near time',r.matched,1);
  eq('123 PM: partial identity fallback is auditable',r.matchEvidence[0]?.method,'sys123-partial-identity-reciprocal-near-time');

  for (const company of ['AT4','FR8','SK8']) {
    const companyStm=rec({...missingAccountStm,rowNo:5110+_id,company,subco:company,sec:3600});
    const companyBo=rec({...nearBo,rowNo:5120+_id,company,subco:company,sec:3600+45*60});
    r=await run([companyStm],[companyBo]);
    eq(`123 ${company}: one matching identity closes within 60 minutes`,r.matched,1);
    eq(`123 ${company}: 60-minute fallback remains auditable`,r.matchEvidence[0]?.method,'sys123-partial-identity-reciprocal-near-time');
  }

  r=await run(
    [rec({...missingAccountStm,rowNo:5140,company:'FR8',subco:'FR8',sec:3600})],
    [rec({...nearBo,rowNo:5141,company:'FR8',subco:'FR8',sec:3600+61*60})],
  );
  eq('123 PM: partial identity beyond 60 minutes stays open',r.matched,0);

  const genericProviderStm=rec({...stm,rowNo:5151,account:'PM',sec:7200});
  r=await run([genericProviderStm],[nearBo],{...settings,sys123FallbackTimeTolerance:600});
  eq('123 PM: generic provider is recovered from a unique strict BO identity',r.matched,1);
  eq('123 PM: inferred provider is recorded in evidence',r.matchEvidence[0]?.method,'sys123-provider-inferred-member-account-amount');

  const genericPendingMissingAccount=rec({...missingAccountStm,rowNo:5152,account:'PM',status:'pending',sec:7200});
  r=await run([genericPendingMissingAccount],[nearBo],{...settings,sys123FallbackTimeTolerance:600});
  eq('123 PM: pending generic provider with one matching identity closes only by reciprocal near time',r.matched,1);
  eq('123 PM: pending inferred fallback remains auditable',r.matchEvidence[0]?.method,'sys123-provider-inferred-partial-identity-reciprocal-near-time');

  r=await run(
    [genericProviderStm],
    [nearBo,rec({...nearBo,rowNo:5153,account:'LOCALPAY',sec:7350})],
    {...settings,sys123FallbackTimeTolerance:600},
  );
  eq('123 PM: generic provider stays open when two providers are equally valid',r.matched,0);

  r=await run(
    [rec({...missingAccountStm,rowNo:5201,memberCode:'member-a'})],
    [rec({...nearBo,rowNo:5202,memberCode:'member-b'})],
    {...settings,sys123FallbackTimeTolerance:600},
  );
  eq('123 PM: conflicting populated member never closes through fallback',r.matched,0);

  const crossStm=[
    rec({...stm,rowNo:5301,date:'2026-09-21',sec:60}),
    rec({...stm,rowNo:5302,date:'2026-09-21',sec:180}),
  ];
  const crossBo=[
    rec({...bo,rowNo:5303,date:'2026-09-20',sec:86340}),
    rec({...bo,rowNo:5304,date:'2026-09-21',sec:240}),
  ];
  r=await run(crossStm,crossBo,{...settings,sys123DuplicateTimeTolerance:3600});
  eq('123 PM: repeated identities around midnight close by reciprocal nearest',r.matched,2);
  eq('123 PM: cross-day reciprocal evidence is retained',r.matchEvidence.filter(e=>e.crossDay).length,1);

  r=await run(
    [rec({company:'FR8',subco:'FR8',account:'4311918665',direction:'deposit',amount:100,date:'2026-09-20',sec:3600})],
    [rec({company:'FR8',subco:'FR8',account:'4311918665',direction:'deposit',amount:100,date:'2026-09-20',sec:5400})],
  );
  eq('123 bank statement: unique same-account amount within one hour closes without Audit time case',r.matched,1);
  eq('123 bank statement: time variance is evidence only',r.exceptions.length,0);
})();

await (async () => {
  const tmn = (amount, sec, extra = {}) => rec({
    company: 'UFABET7M', account: 'TMN-RUNGFA', bank: 'TMN', channel: 'TMN',
    direction: 'deposit', date: '2026-09-29', amount, sec,
    ocrWalletScreenshot: true, ...extra,
  });
  const bo = (amount, sec, extra = {}) => rec({
    company: 'UFABET7M', account: 'TMN-RUNGFA', bank: 'TMN', channel: 'TMN',
    direction: 'deposit', date: '2026-09-29', amount, sec, ...extra,
  });
  for (const [ocrAmount, actualAmount] of [[1000, 10], [953, 53], [4000, 40]]) {
    const r = await run([tmn(ocrAmount, 7 * 3600 + 53 * 60)], [bo(actualAmount, 7 * 3600 + 53 * 60)]);
    eq(`7M TMN OCR amount: ${ocrAmount} แก้กลับเป็น ${actualAmount} เมื่อ BO ยืนยันคู่เดียว`, r.matched, 1);
    eq(`7M TMN OCR amount: ${ocrAmount} เก็บวิธีแก้ที่สอบทานได้`, r.matchEvidence[0]?.method, 'seven-m-tmn-ocr-amount-reciprocal');
  }
  for (const [large, small, largeSec, smallSec] of [
    [1000, 100, 23 * 3600 + 51 * 60, 23 * 3600 + 52 * 60],
    [500, 50, 14 * 3600 + 37 * 60, 14 * 3600 + 38 * 60],
  ]) {
    const exactRows = await run(
      [tmn(large, largeSec), tmn(small, smallSec)],
      [bo(large, largeSec), bo(small, smallSec)],
    );
    eq(`7M TMN exact-first: ${large}/${small} ไม่ถูกซ่อม OCR ไขว้กัน`, exactRows.matched, 2);
    ok(`7M TMN exact-first: ${large}/${small} จับยอดเดียวกันทั้งสองคู่`,
      exactRows.matchEvidence.every((e) => e.stmAmount === e.boAmount), JSON.stringify(exactRows.matchEvidence));
    eq(`7M TMN exact-first: ${large}/${small} ไม่มี OCR amount correction`,
      exactRows.matchEvidence.filter((e) => e.tmnOcrAmountCorrected).length, 0);
  }

  const duplicateSource = await run(
    [
      tmn(10, 3 * 3600 + 58 * 60, { account: 'TMN-SORAWISA', source_file_id: 'same-docx', rowNo: 77, raw: '03:58 deposit 10.00 same customer' }),
      tmn(10, 3 * 3600 + 58 * 60, { account: 'TMN-SORAWISA', source_file_id: 'same-docx', rowNo: 77, raw: '03:58 deposit 10.00 same customer' }),
    ],
    [bo(10, 3 * 3600 + 58 * 60, { account: 'TMN-SORAWISA' })],
  );
  eq('7M TMN duplicate OCR: แถวเดียวกันจาก DOCX เดียวถูกนับครั้งเดียว', duplicateSource.stmCount, 1);
  eq('7M TMN duplicate OCR: รายงานจำนวนแถวที่ตัดอย่างตรวจสอบได้', duplicateSource.tmnOcrDuplicateRowsSuppressed, 1);
  eq('7M TMN duplicate OCR: คู่จริงยังปิดได้', duplicateSource.matched, 1);

  const sameVisibleValues = await run(
    [
      tmn(25, 4 * 3600 + 12 * 60 + 34, { account: 'TMN-SORAWISA', source_file_id: 'same-docx', rowNo: 81, raw: '04:12:34 deposit 25.00 same customer' }),
      tmn(25, 4 * 3600 + 12 * 60 + 34, { account: 'TMN-SORAWISA', source_file_id: 'same-docx', rowNo: 82, raw: '04:12:34 deposit 25.00 same customer' }),
    ],
    [
      bo(25, 4 * 3600 + 12 * 60 + 34, { account: 'TMN-SORAWISA', rowNo: 91 }),
      bo(25, 4 * 3600 + 12 * 60 + 34, { account: 'TMN-SORAWISA', rowNo: 92 }),
    ],
  );
  eq('7M TMN ยอดและเวลาซ้ำ: คนละแถวต้องเก็บครบ', sameVisibleValues.stmCount, 2);
  eq('7M TMN ยอดและเวลาซ้ำ: จับคู่ได้ครบทั้งสองรายการ', sameVisibleValues.matched, 2);
  eq('7M TMN ยอดและเวลาซ้ำ: ไม่ถูกนับเป็น OCR ซ้ำ', sameVisibleValues.tmnOcrDuplicateRowsSuppressed, 0);

  const missingUnreadable = await run(
    [tmn(50, 8 * 3600, { account: 'TMN-SORAWISA' })],
    [
      bo(50, 8 * 3600, { account: 'TMN-SORAWISA' }),
      bo(1000, 7 * 3600 + 7 * 60, { account: 'TMN-SORAWISA' }),
    ],
  );
  eq('7M TMN unreadable STM: BO 1,000 เวลา 07:07 ไม่หายจากผลเทียบ',
    missingUnreadable.exceptions.filter((e) => e.type === 'missing_stm' && e.systemAmount === 1000).length, 1);
  const decimal = await run([tmn(280.41, 2 * 3600 + 3 * 60)], [bo(280, 2 * 3600 + 3 * 60)]);
  eq('7M TMN OCR amount: 280.41 กับ 280 ไม่ถูกแก้เดา', decimal.matched, 0);
  ok('7M TMN OCR amount: ส่วนต่างทศนิยมยังเป็นเคสให้ตรวจ', decimal.exceptions.length > 0);

  const shifted = await run(
    [tmn(68, 20 * 3600 + 53 * 60, { account: 'TMN-SORAWISA' })],
    [bo(68, 21 * 3600 + 15 * 60, { account: 'TMN-SORAWISA' })],
  );
  eq('7M TMN OCR time: คู่เดียวกันที่ OCR เวลาคลาด 22 นาทีปิดได้', shifted.matched, 1);
  eq('7M TMN OCR time: เก็บวิธีแก้เวลาแบบ reciprocal', shifted.matchEvidence[0]?.method, 'seven-m-tmn-ocr-time-reciprocal');

  const offDate = await run(
    [tmn(68, 21 * 3600 + 15 * 60, { account: 'TMN-SORAWISA', sourceDate: '2026-09-28', ocrDateCandidateOnly: true })],
    [bo(68, 21 * 3600 + 15 * 60, { account: 'TMN-SORAWISA' })],
  );
  eq('7M TMN OCR date: candidate ที่ BO ยืนยันคู่เดียวปิดได้', offDate.matched, 1);
  eq('7M TMN OCR date: นับ STM เฉพาะ candidate ที่ยืนยันแล้ว', offDate.stmCount, 1);
  eq('7M TMN OCR date: เก็บวิธีกู้วันที่ไว้สอบทาน', offDate.matchEvidence[0]?.method, 'seven-m-tmn-ocr-offdate-reciprocal');
  eq('7M TMN OCR date: เก็บวันที่ OCR ต้นฉบับ', offDate.matchEvidence[0]?.ocrSourceDate, '2026-09-28');

  const offDateAmount = await run(
    [tmn(4000, 21 * 3600 + 2 * 60, { sourceDate: '2026-09-28', ocrDateCandidateOnly: true })],
    [bo(40, 21 * 3600 + 2 * 60)],
  );
  eq('7M TMN OCR date+amount: กู้ได้เมื่อ BO ยืนยันคู่เดียว', offDateAmount.matched, 1);
  eq('7M TMN OCR date+amount: เก็บวิธีแก้สองชั้น', offDateAmount.matchEvidence[0]?.method, 'seven-m-tmn-ocr-offdate-amount-reciprocal');

  const unconfirmedOffDate = await run(
    [tmn(77, 10 * 3600, { sourceDate: '2026-09-28', ocrDateCandidateOnly: true })],
    [],
  );
  eq('7M TMN OCR date: candidate ที่ BO ไม่ยืนยันไม่สร้างเคส', unconfirmedOffDate.exceptions.length, 0);
  eq('7M TMN OCR date: candidate ที่ BO ไม่ยืนยันไม่นับ STM', unconfirmedOffDate.stmCount, 0);

  const ambiguousOffDate = await run(
    [tmn(50, 10 * 3600, { sourceDate: '2026-09-28', ocrDateCandidateOnly: true })],
    [bo(50, 10 * 3600), bo(50, 10 * 3600 + 30)],
  );
  eq('7M TMN OCR date: candidate กำกวมไม่ปิด BO เอง', ambiguousOffDate.matched, 0);
  eq('7M TMN OCR date: candidate กำกวมไม่นับ STM', ambiguousOffDate.stmCount, 0);
})();

/* ---------------- report ---------------- */
console.log("\nEngine unit tests");
console.log(results.join("\n"));
console.log(`\n${passed} ผ่าน, ${failed} ล้มเหลว\n`);
process.exit(failed ? 1 : 0);
