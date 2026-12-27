/* =============================================================
   Formats - ตัวอ่านรูปแบบไฟล์จริงของแผนกออดิท (19-07-69 เป็นต้นแบบ)
   ครอบคลุมรายงาน 6 ชนิดที่ออกจากระบบหลังบ้าน (ใช้ร่วมกันได้ทุกบริษัท)
     1. รายงานบัญชีฝาก / รายงานบัญชีถอน      -> bo_main
     2. ขอถอนค่าคอมมิชชั่น (สำเร็จ/ยกเลิก)   -> comm_req
     3. รายงานถอนเครดิต                      -> credit_out
     4. รายงานฝากมือ_รายการเครดิต            -> manual_credit
     5. รายงานฝากมือ_รายการ Payment          -> manual_payment
     6. รายงานฝากมือ_รายการโบนัส             -> manual_bonus
   ============================================================= */

const Formats = (() => {
  const norm = (s) =>
    String(s ?? "")
      .replace(/​/g, "")
      .replace(/[\s_./\\:()\[\]-]+/g, "")
      .trim()
      .toLowerCase();
  // Keep a second, exact header key because `norm()` intentionally removes
  // underscores. Provider exports commonly contain both `id` and `_id`; if we
  // index only by `norm()` those two columns collapse and `_id` incorrectly
  // resolves to column A.
  const exactHeader = (s) => String(s ?? "").replace(/​/g, "").trim().toLowerCase();
  const sapanProviderId = (value) => {
    const hit = String(value ?? "").match(/\b(?:sapan|spean)\s*[:：]?\s*([a-f0-9]{24})\b/i);
    return hit ? hit[1].toLowerCase() : "";
  };

  const HEADER_ALIASES = {
    "รหัส": ["รหัส", "transactionid", "id"],
    "เวลา": ["เวลา"],
    "ประเภท": ["ประเภท"],
    "ยูสเซอร์": ["ยูสเซอร์", "username", "user"],
    "บัญชีลูกค้าแบบย่อ": ["บัญชี"],
    "บัญชีบริษัทแบบย่อ": ["บัญชีบริษัท"],
    "ยอดเงินแบบย่อ": ["ยอดเงิน"],
    "โน้ต": ["โน้ต", "note", "หมายเหตุ"],
    "ผู้ดำเนินการ": ["ผู้ดำเนินการ", "operator"],
    "วันที่ทำรายการ": ["วันที่ทำรายการ", "วันเวลาทำรายการ", "เวลาทำรายการ", "createdat", "createtime", "requesttime"],
    "วันที่ธนาคาร": ["วันที่ธนาคาร", "วันเวลาธนาคาร", "เวลาธนาคาร", "paymenttime", "banktime", "transfertime"],
    "จำนวนเงินฝากจริง": ["จำนวนเงินฝากจริง", "ยอดฝากจริง", "ยอดฝาก", "depositamount", "realamount", "โอนจริง"],
    "จำนวนเงินถอนจริง": ["จำนวนเงินถอนจริง", "ยอดถอนจริง", "ยอดถอน", "withdrawamount", "payoutamount", "p2pจ่าย", "รวมหักเงิน"],
    "ชื่อธนาคาร": ["ชื่อธนาคาร", "ธนาคาร", "ช่องทาง", "provider", "paymentchannel"],
    "เวลาทำรายการ": ["เวลาทำรายการ", "วันที่ทำรายการ", "วันเวลาทำรายการ", "createdat", "requesttime"],
    "เวลาธนาคาร": ["เวลาธนาคาร", "วันที่ธนาคาร", "วันเวลาธนาคาร", "paymenttime", "banktime"],
    "จำนวน": ["จำนวน", "จำนวนเงิน", "amount", "ยอดเงิน"],
    "สถานะ": ["สถานะ", "status"],
  };
  const aliasesOf = (name) => (HEADER_ALIASES[name] || [name]).map(norm);
  const hasHeader = (cells, name) => aliasesOf(name).some((want) => cells.some((cell) => cell === want || cell.startsWith(want)));

  /* ---------------- นิยามรูปแบบ ---------------- */
  const SPECS = [
    {
      code: "bo_amb",
      label: "BO เครือ AMB แยกฝาก-ถอน",
      side: "bo",
      exact: true,
      need: ["Bank", "Username", "Date", "Amount", "Finance Type", "Slip Date"],
    },
    {
      code: "bo_amb",
      label: "BO เครือ AMB ถอน — ยอดขอถอน/สุทธิ/คืนเงิน",
      side: "bo",
      exact: true,
      layout: "withdraw_requested",
      need: ["Bank", "Username", "Date", "Slip Date", "Requested Amount", "Net Withdraw Amount", "Refund Amount", "Finance Type"],
    },
    {
      code: "bo_transaction_export",
      label: "รายงานธุรกรรม BO",
      side: "bo",
      need: ["รหัส", "เวลา", "ประเภท", "ยูสเซอร์", "ชื่อธนาคาร", "จำนวน", "ผู้ดำเนินการ"],
    },
    {
      code: "bo_compact",
      label: "รายงานบัญชีฝาก-ถอน (BO แบบย่อ)",
      side: "bo",
      need: ["เวลา", "ประเภท", "ยูสเซอร์", "บัญชีบริษัทแบบย่อ", "ยอดเงินแบบย่อ"],
    },
    {
      code: "bo_main",
      label: "รายงานบัญชีฝาก-ถอน (BO)",
      side: "bo",
      need: ["วันที่ทำรายการ", "วันที่ธนาคาร", "จำนวนเงินฝากจริง", "จำนวนเงินถอนจริง", "ชื่อธนาคาร"],
    },
    {
      code: "manual_credit",
      label: "ฝากมือ - รายการเครดิต",
      side: "bo",
      need: ["เวลาทำรายการ", "เวลาธนาคาร", "เลขบัญชีธนาคารสมาชิก", "เลขบัญชีธนาคารบริษัท", "จำนวน"],
    },
    {
      code: "manual_payment",
      label: "ฝากมือ - รายการ Payment",
      side: "bo",
      need: ["เวลาทำรายการ", "เลขคำสั่งชำระ", "ช่องทาง", "บัญชีบริษัท", "จำนวน"],
    },
    {
      code: "manual_bonus",
      label: "ฝากมือ - รายการโบนัส",
      side: "aux",
      need: ["เวลาทำรายการ", "โปรโมชั่น", "ยอดก่อนเติม", "โบนัส"],
    },
    {
      code: "comm_req",
      label: "ขอถอนค่าคอมมิชชั่น",
      side: "aux",
      need: ["วัน/เวลา", "รหัสสมาชิก", "จำนวนเงิน", "สถานะ", "ดำเนินการโดย"],
    },
    {
      code: "credit_out",
      label: "รายงานถอนเครดิต",
      side: "aux",
      need: ["เวลาทำรายการ", "รหัสสมาชิก", "เครดิตก่อน", "จำนวน", "เครดิตหลัง"],
    },
  ];

  /* ---------------- PM gateway (ยืดหยุ่น: แต่ละเจ้าคอลัมน์ต่างกัน) ----------------
     เช่น MYPAY(id,amount,provider,status,requestTime) · ATP(วันที่,Ref,Username,ธนาคาร,สร้างฝาก,โอนจริง,Status)
          CBY(วันที่ทำรายการ,Ref Id,จำนวนเงิน,สถานะ) · CBY ถอน(...,จำนวนเงิน,ค่าธรรมเนียม,รวมหักเงิน,สถานะ)
     ตรวจจับจาก: มีคอลัมน์วันที่ + สถานะ + ยอด (และไม่เข้า SPEC อื่น) */
  const PM_DATE = ["paymenttime", "expiredtime", "updatetime", "updateddate", "updatedate", "วันเวลาอัพเดต", "วันเวลา", "วันที่ทำรายการ", "วันที่", "requesttime"];
  const PM_STATUS = ["status", "สถานะ"];
  // Some provider withdrawal exports omit every time column while a payout is
  // still Pending. They remain valid control files: the pending rows must be
  // excluded, but the file itself must not fail the quality gate. Require a
  // provider-specific identity column before accepting this no-date layout so
  // an unrelated status/amount table cannot be misclassified as PM.
  const PM_IDENTITY = ["paymentid", "ref1", "ref2", "refid", "orderid", "transactionid"];
  const PM_AMT_DEP = ["โอนจริง", "จำนวนที่ได้รับ", "จำนวนเงิน", "amount", "สร้างฝาก", "realamount"];
  const PM_AMT_WIT = ["transferredamount", "p2pจ่าย", "p2p จ่าย", "โอนจริง", "รวมหักเงิน", "จำนวนเงิน", "amount"];
  const anyCol = (cells, names) => names.some((n) => cells.some((c) => c === norm(n) || c.startsWith(norm(n))));
  function detectPM(rows) {
    for (let i = 0; i < Math.min(rows.length, 30); i++) {
      const cells = (rows[i] || []).map(norm).filter(Boolean);
      if (cells.length < 3) continue;
      const hasDate = anyCol(cells, PM_DATE);
      const hasPendingLayoutIdentity = anyCol(cells, PM_IDENTITY);
      if ((hasDate || hasPendingLayoutIdentity) && anyCol(cells, PM_STATUS) && anyCol(cells, [...PM_AMT_DEP, ...PM_AMT_WIT])) {
        const idx = {};
        const exactIdx = {};
        (rows[i] || []).forEach((raw, j) => {
          const k = norm(raw);
          if (k && idx[k] === undefined) idx[k] = j;
          const exact = exactHeader(raw);
          if (exact && exactIdx[exact] === undefined) exactIdx[exact] = j;
        });
        // ชื่อบริษัทย่อยจากแถวหัวเรื่องด้านบน (เช่น UFABET7M)
        let title = "";
        for (let k = 0; k < i; k++) {
          const first = String((rows[k] || [])[0] || "").trim();
          if (first) { title = first; break; }
        }
        // รายงานจาก Provider คือ statement ฝั่ง PM ที่ต้องนำไปชนกับ BO
        // ไม่ใช่ BO เอง มิฉะนั้นระบบจะเอารายงานทั้งสองฝั่งไปรวมกันและแจ้ง missing ผิดจำนวนมาก
        return { spec: { code: "pm_provider", label: "รายการ PM (payment gateway)", side: "stm" }, headerIdx: i, idx, exactIdx, title };
      }
    }
    return null;
  }

  /* หา header row ภายใน 30 บรรทัดแรก รองรับหัวเรื่อง/แถวว่าง/merged cells ด้านบน */
  function detect(rows) {
    for (let i = 0; i < Math.min(rows.length, 30); i++) {
      const cells = (rows[i] || []).map(norm);
      if (!cells.length) continue;
      for (const spec of SPECS) {
        if (spec.need.every((w) => spec.exact ? cells.includes(norm(w)) : hasHeader(cells, w))) {
          const idx = {};
          const exactIdx = {};
          (rows[i] || []).forEach((raw, j) => {
            const k = norm(raw);
            if (k && idx[k] === undefined) idx[k] = j;
            const exact = exactHeader(raw);
            if (exact && exactIdx[exact] === undefined) exactIdx[exact] = j;
          });
          return { spec, headerIdx: i, idx, exactIdx };
        }
      }
    }
    return null;
  }

  const col = (f, name) => {
    for (const k of aliasesOf(name)) {
      if (f.idx[k] !== undefined) return f.idx[k];
      for (const key of Object.keys(f.idx)) if (key.startsWith(k)) return f.idx[key];
    }
    return undefined;
  };
  const val = (f, r, name) => {
    const c = col(f, name);
    return c === undefined ? "" : String(r[c] ?? "").trim();
  };
  const valExact = (f, r, name) => {
    const c = f.exactIdx && f.exactIdx[exactHeader(name)];
    return c === undefined ? "" : String(r[c] ?? "").trim();
  };
  // อ่านค่าจากคอลัมน์แรกที่เจอในรายชื่อ (สำหรับไฟล์ PM ที่แต่ละเจ้าตั้งชื่อคอลัมน์ต่างกัน)
  const valAny = (f, r, names) => {
    for (const n of names) {
      const v = val(f, r, n);
      if (v !== "") return v;
    }
    return "";
  };
  const firstValue = (f, r, names) => {
    for (const name of names) {
      const value = val(f, r, name);
      if (value !== "") return { value, column: name };
    }
    return { value: "", column: names[0] || "" };
  };
  const num = (v) => {
    const n = parseFloat(String(v ?? "").replace(/[,\s฿]/g, ""));
    return Number.isFinite(n) ? n : 0;
  };

  /* '2026-07-19 23:52:23' -> { date, sec } ; รองรับ 19/07/2026 และ 19-07-69 ด้วย */
  function stamp(v) {
    const s = String(v || "").trim();
    if (!s) return null;
    // n8n's Excel extractor serializes date cells as UTC instants.  The source
    // reports, however, contain Bangkok wall-clock values.  Convert only values
    // that carry an explicit zone (Z or +/-HH:mm); leave ordinary Excel/CSV text
    // untouched so 00:37 never becomes 17:37 on the previous day.
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
      const instant = Date.parse(s);
      if (Number.isFinite(instant)) {
        const bangkok = new Date(instant + 7 * 3600000);
        return {
          date: bangkok.toISOString().slice(0, 10),
          sec: bangkok.getUTCHours() * 3600 + bangkok.getUTCMinutes() * 60 + bangkok.getUTCSeconds(),
          hasTime: true,
          secPrecision: true,
        };
      }
    }
    // Read Excel's underlying serial, not its locale-dependent m/d/yy display.
    // Round once to seconds to avoid floating point noise around midnight.
    if (/^\d{5}(?:\.\d+)?$/.test(s) && +s >= 20000 && +s < 80000) {
      const seconds = Math.round(+s * 86400);
      const instant = new Date(Date.UTC(1899, 11, 30) + seconds * 1000);
      return { date: instant.toISOString().slice(0, 10), sec: seconds % 86400,
        hasTime: +s % 1 !== 0, secPrecision: +s % 1 !== 0 };
    }
    let date = null;
    let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) {
      let y = +m[1];
      if (y > 2400) y -= 543; // พ.ศ. -> ค.ศ. (กรณี BO ส่งปี พ.ศ. มาในรูปแบบ ISO)
      date = `${y}-${String(m[2]).padStart(2, "0")}-${String(m[3]).padStart(2, "0")}`;
    }
    if (!date) {
      m = s.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
      if (m) {
        let y = +m[3];
        if (y < 100) y += 2500; // 69 -> 2569 (พ.ศ.)
        if (y > 2400) y -= 543; // พ.ศ. -> ค.ศ.
        date = `${y}-${String(m[2]).padStart(2, "0")}-${String(m[1]).padStart(2, "0")}`;
      }
    }
    const t = s.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
    const sec = t ? +t[1] * 3600 + +t[2] * 60 + (+t[3] || 0) : null;
    if (!date && sec === null) return null;
    return { date, sec: sec === null ? 0 : sec, hasTime: !!t, secPrecision: t && t[3] !== undefined };
  }

  /* 'ม่วย | AFF19007' -> { nick, code } ; '020256062892 | กรณ์วิภา' -> { code:เลขบัญชี, nick:ชื่อ } */
  function pipe(v) {
    const parts = String(v || "")
      .split("|")
      .map((x) => x.trim());
    return { left: parts[0] || "", right: parts[1] || "" };
  }

  /* 'Cyberplus-4 : Cyberplus' -> { terminal:'Cyberplus-4', channel:'CYBERPLUS' }
     '6517248040 : Manual'     -> { terminal:'6517248040', channel:'MANUAL' }        */
  function channelOf(v) {
    const s = String(v || "").trim();
    if (!s) return { terminal: "", channel: "", isBankAccount: false };
    const i = s.lastIndexOf(":");
    const terminal = (i >= 0 ? s.slice(0, i) : s).trim();
    const channel = (i >= 0 ? s.slice(i + 1) : "").trim().toUpperCase();
    return { terminal, channel: canonicalPm(s) || channel || terminal.toUpperCase(), isBankAccount: /^\d{9,15}$/.test(terminal) };
  }

  const PM_CHANNELS = ["CYBERPLUS", "CYNERPLUS", "CYBER", "AUTOPEER", "AZPAY", "ATP", "COREPAY", "CPPAY", "CP2", "CPXM", "12PAY", "123PAY", "MYPAY", "LOCALPAY", "QPAY", "CELOX", "CLX", "MONOPAY", "MNP", "CATPAY", "JINLIPAY", "JLP"];
  const canonicalPm = (ch) => {
    if (/^(?:\(\s*0\s*\)\s*)?(?:THPAY|ASKMEPAY)$/i.test(String(ch || '').trim())) return 'ASKMEPAY';
    if (/(?:^|[^A-Z0-9])(?:ANT|ANYPAY)(?=$|[^A-Z0-9])/i.test(String(ch || ""))) return "ANT";
    const s = String(ch || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    // CATPAY contains ATP: resolve the explicit provider before AUTOPEER.
    if (/CATPAY/.test(s)) return "CATPAY";
    if (/JINLIPAY/.test(s) || /(?:^|[^A-Z0-9])JLP(?=$|[^A-Z0-9])/i.test(String(ch || ""))) return "JINLIPAY";
    if (/MONOPAY/.test(s) || /(?:^|[^A-Z0-9])MNP(?=$|[^A-Z0-9])/i.test(String(ch || ""))) return "MONOPAY";
    if (/CYBER|CYNER|CBY/.test(s)) return "CYBERPLUS";
    if (/AUTOPEER|ATP/.test(s)) return "AUTOPEER";
    if (/AZPAY|^AZ$/.test(s)) return "AZPAY";
    if (/COREPAY|CPPAY|CP2/.test(s)) return "COREPAY";
    if (/CPXM/.test(s)) return "COREPAY";
    if (/MYPAY/.test(s)) return "MYPAY";
    if (/LOCALPAY|LOCELPAY/.test(s)) return "LOCALPAY";
    if (/QPAY/.test(s)) return "QPAY";
    if (/CELOX|^CLX/.test(s)) return "CELOX";
    if (/(?:12|123)PAY/.test(s)) return "12PAY";
    return "";
  };
  const isPm = (ch) => !!canonicalPm(ch);

  /* คอลัมน์ "ธนาคาร" ของ BO จริงเก็บทั้งธนาคาร เลขบัญชี ชื่อบัญชี และช่องทางไว้ในช่องเดียว เช่น
     "KBANK 1968766313 (นราธิป บุญอาจ)(kob-deposit)" หรือ "พร้อมเพย์-CP(corepay)(QR)".
     เลือกเฉพาะเลข 9-15 หลักที่อยู่หลังชื่อธนาคาร เพื่อไม่ให้เลขจากชื่อ/suffix ถูกนำมารวมเป็นเลขบัญชีเท็จ */
  function boAccountOf(value) {
    const raw = String(value || "").trim();
    const pm = canonicalPm(raw);
    if (pm) return { account: pm, channel: pm, bank: "", isPmChannel: true };
    const banks = [
      ["KBANK", /\bKBANK\b|กสิกร/i],
      ["SCB", /\bSCB\b|ไทยพาณิชย์/i],
      ["BBL", /\bBBL\b|กรุงเทพ/i],
      ["KTB", /\bKTB\b|กรุงไทย/i],
      ["BAY", /\bBAY\b|กรุงศรี/i],
      ["TTB", /\bTTB\b|ทหารไทย|ธนชาต/i],
      ["GSB", /\bGSB\b|ออมสิน/i],
      ["BAAC", /\bBAAC\b|ธกส/i],
    ];
    const bank = (banks.find(([, re]) => re.test(raw)) || [""])[0];
    const accountMatch = raw.match(/(?:^|\s)(\d{9,15})(?=\s|\(|$)/);
    const account = accountMatch ? accountMatch[1] : "UNKNOWN";
    return { account, channel: bank, bank, isPmChannel: false };
  }

  /* ชื่อบริษัทจากชื่อไฟล์ เช่น 'AT4 รายงานบัญชีฝาก ...' / 'FR8 ...' */
  const normalizeCompany = (value) => ["3X", "3XBET"].includes(String(value || "").trim().toUpperCase()) ? "3XB" : String(value || "").trim().toUpperCase();
  const XB_COMPANIES = new Set(["3XB", "MC8", "MR9", "PS8", "UR9"]);
  const SYS123_COMPANIES = new Set(["AT4", "FR8", "SK8"]);
  function companyOf(fileName) {
    const known = String(fileName || '').match(/(?:^|[_\s-])(3NF|3XBET|3XB|3X|AT4|FR8|MC8|MR9|PS8|SK8|UFABET7M|UR9)(?=[_\s.-]|$)/i);
    if (known) return normalizeCompany(known[1]);
    const m = String(fileName || "").replace(/_/g, " ").match(/\b([A-Z]{2,4}\d{0,2})\b/);
    return m ? m[1].toUpperCase() : null;
  }

  const OK_STATUS = ["สำเร็จ", "ถอนสำเร็จ", "success", "อนุมัติ"];
  const okStatus = (s) => {
    const v = String(s || "").trim().toLowerCase();
    if (!v) return true;
    return OK_STATUS.some((w) => v.includes(w.toLowerCase()));
  };

  /* ---------------- ตัวแปลงต่อรูปแบบ ---------------- */
  const PM_PROVIDERS = [["catpay", "CATPAY"], ["jinlipay", "JINLIPAY"], ["jlp", "JINLIPAY"], ["monopay", "MONOPAY"], ["mnp", "MONOPAY"], ["celox", "CELOX"], ["localpay", "LOCALPAY"], ["locelpay", "LOCALPAY"], ["qpay", "QPAY"], ["mypay", "MYPAY"], ["autopeer", "AUTOPEER"], ["atp", "AUTOPEER"], ["azpay", "AZPAY"], ["corepay", "COREPAY"], ["cppay", "COREPAY"], ["cp2", "COREPAY"], ["cpxm", "COREPAY"], ["cyberplus", "CYBERPLUS"], ["cyberpay", "CYBERPLUS"], ["cby", "CYBERPLUS"], ["12pay", "12PAY"]];
  function pmProviderOf(fileName) {
    if (/(?:^|[_\s-])3NF(?=[_\s.-]|$)/i.test(String(fileName || '')) && /THPAY|ASKMEPAY/i.test(String(fileName || ''))) return 'ASKMEPAY';
    const s = String(fileName || "").toLowerCase();
    if (canonicalPm(s) === "ANT") return "ANT";
    const hit = PM_PROVIDERS.find(([k]) => s.includes(k));
    if (hit) return hit[1];
    /* ไฟล์เครือ 123 ใช้ชื่อย่อ Provider ในชื่อไฟล์/ชื่อชีตบ่อยมาก เช่น
       `FR8_PM_CP_D...` หรือ `CY ถ` แต่ไม่มีคอลัมน์ provider ภายในไฟล์
       จับเฉพาะ token ที่คั่นชัดเจนเพื่อไม่ให้ AT ในรหัสบริษัท AT4 หรือคำอื่น
       ถูกตีความเป็น AUTOPEER โดยบังเอิญ */
    const tokens = new Set(s.split(/[^a-z0-9]+/).filter(Boolean));
    if (tokens.has("at")) return "AUTOPEER";
    if (tokens.has("az")) return "AZPAY";
    if (tokens.has("cp")) return "COREPAY";
    if (tokens.has("cy")) return "CYBERPLUS";
    if (tokens.has("lo") || tokens.has("lp")) return "LOCALPAY";
    return null;
  }
  function subcoOf(fileName, title) {
    if (/(?:^|[_\s-])3NF(?=[_\s.-]|$)/i.test(String(fileName || ''))) return '3NF';
    const known = String(fileName || '').match(/(?:^|[_\s-])(3XBET|3XB|3X|AT4|FR8|MC8|MR9|PS8|SK8|UFABET7M|UR9)(?=[_\s.-]|$)/i);
    if (known) return normalizeCompany(known[1]);
    /* ไฟล์ Audit รวมของ 7M ใช้ชื่ออย่าง "20-09-26 7MPM.xlsx" ซึ่งไม่มี
       delimiter หลัง 7M ตามรูปแบบชื่อไฟล์ปกติ จึงต้องยืนยันเครือจาก token นี้
       ก่อน fallback ทั่วไป มิฉะนั้นกฎ Ref/User/Amount ของ 7M จะไม่ทำงาน */
    if (/(?:^|[^A-Z0-9])(?:UFA(?:BET)?)?7M(?:PM)?(?:[^A-Z0-9]|$)/i.test(String(fileName || ''))) return "UFABET7M";
    // จากหัวเรื่องในไฟล์ก่อน (เช่น UFABET7M -> 7M) แล้วค่อยจากชื่อไฟล์
    const t = String(title || "").replace(/^ufabet/i, "").trim().toUpperCase();
    if (t) return normalizeCompany(t);
    const m = String(fileName || "").match(/\b([0-9]?[A-Z]{1,3}[0-9]?)\b/);
    return m ? m[1].toUpperCase() : "";
  }

  function parse(fileName, rows, businessDate) {
    const f = detect(rows) || detectPM(rows);
    const company = companyOf(fileName);
    // AMB BO has a declared direction. An unsupported layout must never fall
    // through to the generic reader, where CREDIT means deposit and Bank
    // Account is a customer account rather than the company/provider identity.
    const ambBoHeader = company === '3NF' && /(?:^|[_\s-])BO(?:[_\s.-]|$)/i.test(fileName)
      && rows.slice(0,30).some(row => ['bank','username','date','financetype'].every(key => (row||[]).map(norm).includes(key)));
    if (ambBoHeader && f?.spec.code !== 'bo_amb') throw new Error('3NF BO: หัวคอลัมน์ยอดไม่รองรับ ต้องมี Amount หรือ Requested Amount, Net Withdraw Amount และ Refund Amount ครบ — ไม่ใช้ตัวอ่านทั่วไป');
    if (!f) return null;
    const out = {
      fileName,
      company,
      code: f.spec.code,
      headerIdx: f.headerIdx,
      label: f.spec.label,
      side: f.spec.side,
      records: [],
      aux: [],
      dropped: {},
      warnings: [],
      channels: {},
    };
    const drop = (why) => (out.dropped[why] = (out.dropped[why] || 0) + 1);
    // Provider exports also use compact D/W tokens, for example
    // UFABET7M_PM_AUTOPEER_W_2026-08-27.xlsx. Treat those tokens as the
    // direction before falling back to the long Thai/English words.
    const fileDir = /(?:^|[_\-\s])W(?:[_\-\s.]|$)|ถอน|withdraw|payout/i.test(fileName)
      ? "withdraw"
      : /(?:^|[_\-\s])D(?:[_\-\s.]|$)|ฝาก|deposit|payin/i.test(fileName)
        ? "deposit"
        : null;
    const pmHeaderKeys = new Set(Object.keys(f.idx || {}));
    const hasPmHeader = (...names) => names.some((name) => pmHeaderKeys.has(norm(name)));
    const inferredPmDir = hasPmHeader("P2P จ่าย", "แจ้งถอน")
      || (hasPmHeader("วันเวลาอัพเดต") && hasPmHeader("ค่าธรรมเนียม"))
      ? "withdraw"
      : hasPmHeader("โอนจริง", "จำนวนที่ได้รับ", "สร้างฝาก", "user ที่ฝาก") ? "deposit" : null;
    const pmMeta = { dir: fileDir || inferredPmDir, provider: pmProviderOf(fileName), subco: subcoOf(fileName, f.title), businessDate };
    if (f.spec.code === "pm_provider" && pmMeta.subco) out.company = pmMeta.subco;

    for (let i = f.headerIdx + 1; i < rows.length; i++) {
      const r = rows[i] || [];
      if (!r.some((c) => String(c).trim() !== "")) continue;
      const rec = ROW[f.spec.code](f, r, i, company, drop, fileDir, pmMeta);
      if (!rec) continue;
      if (businessDate && rec.date && rec.date !== businessDate && !rec.crossDay) {
        drop("วันที่ไม่ตรงกับวันที่ตรวจ");
        continue;
      }
      if (f.spec.side === "aux" || rec.kind === "bookkeeping" || rec.kind === "activity_credit" || rec.kind === "xb_information") out.aux.push(rec);
      else {
        out.records.push(rec);
        const key = rec.channel || "ไม่ระบุ";
        const c = out.channels[key] || (out.channels[key] = { count: 0, amount: 0, isPm: isPm(key), hasStmSide: !isPm(key) });
        c.count++;
        c.amount += rec.amount;
      }
    }

    // The note alone must not hide a financial row. Require a unique real BO
    // deposit with a member, same account/date/time/amount before separating it.
    out.aux = out.aux.filter((rec) => {
      if (rec.kind !== "bookkeeping") return true;
      const candidates = out.records.filter((r) => r.originalType === "ฝาก"
        && r.memberCode && r.account === rec.account && r.date === rec.date
        && r.sec === rec.sec && r.amount === rec.amount);
      if (candidates.length === 1) {
        rec.relatedTransactionRef = candidates[0].ref;
        return true;
      }
      delete rec.kind;
      delete rec.exclusionReason;
      out.records.push(rec);
      const key = rec.channel || "ไม่ระบุ";
      const channel = out.channels[key] || (out.channels[key] = {count:0,amount:0,isPm:isPm(key),hasStmSide:!isPm(key)});
      channel.count++;
      channel.amount += rec.amount;
      out.warnings.push(`แถวเก็บ ${rec.ref}: ไม่พบรายการฝากจริงที่สัมพันธ์กันแบบคู่เดียว ต้องตรวจเพิ่ม`);
      return false;
    });
    if (!out.records.length && !out.aux.length) out.warnings.push("อ่านหัวคอลัมน์ได้แต่ไม่มีบรรทัดข้อมูลที่ใช้ได้");
    return out;
  }

  // AMB exports phone-based member IDs as both numbers and text. Preserve the
  // raw cell, and restore exactly one lost leading zero only for nine digits.
  const ambUser = value => {
    const text = String(value ?? '').trim();
    return /^\d{9}$/.test(text) ? '0' + text : text;
  };
  function resolveAmbAccounts(stm, bo) {
    return bo.map(row => {
      if ((row.subco || row.company) !== '3NF' || row.isPmChannel || !['KBANK','SCB'].includes(row.account)) return row;
      const accounts = [...new Set(stm.filter(s => (s.subco || s.company) === '3NF'
        && !s.isPmChannel && (s.bank || s.channel) === row.account
        && /^\d{6,20}$/.test(String(s.account || ''))).map(s => s.account))];
      // A bank label cannot select between two company accounts.
      return accounts.length === 1 ? {...row, account: accounts[0], accountResolution: 'unique-company-bank-statement'} : row;
    });
  }
  function ambMissingBoDirections(files, job) {
    if(job?.company!=='3NF')return [];
    const required=['deposit','withdraw'].includes(job.direction)?[job.direction]:['deposit','withdraw'];
    const names=files.filter(f=>f.format?.source==='bo').map(f=>String(f.file?.file_name||f.fileName||''));
    return required.filter(direction=>!names.some(name=>(direction==='withdraw'
      ? /(?:^|[_\-\s])W(?:[_\-\s.]|$)|ถอน|withdraw/i
      : /(?:^|[_\-\s])D(?:[_\-\s.]|$)|ฝาก|deposit/i).test(name)));
  }
  function ambPmRow(f, r, i, drop, fileDir, meta) {
    const status = valExact(f, r, 'Status').trim().toUpperCase();
    if (status !== 'SUCCESS') return drop('รายการไม่สำเร็จ (PM: ' + (status || '-') + ') — 3NF รับเฉพาะ SUCCESS'), null;
    const provider = meta?.provider;
    if (!['AUTOPEER', 'ASKMEPAY'].includes(provider) || !['deposit','withdraw'].includes(fileDir)) throw new Error('3NF: Provider/ทิศทางยังไม่เปิดใช้');
    const orderWithdraw = provider === 'ASKMEPAY' && fileDir === 'withdraw';
    const amountColumn = provider === 'AUTOPEER' && fileDir === 'withdraw' ? 'Base Amount' : 'Amount';
    const timeColumn = provider === 'AUTOPEER' ? 'Updated Date' : 'update_date';
    const userColumn = orderWithdraw ? 'orderId' : provider === 'AUTOPEER' ? 'Username' : 'payer_username';
    const t = stamp(valExact(f, r, timeColumn)), amount = num(valExact(f, r, amountColumn));
    const identity = orderWithdraw ? valExact(f, r, userColumn) : ambUser(valExact(f, r, userColumn));
    // A SUCCESS deposit without a customer user remains a financial row for
    // review. Keep its amount/time/source row; never borrow the merchant user
    // or order ID. Other missing fields and missing headers still fail closed.
    const missingDepositUser = provider === 'ASKMEPAY' && fileDir === 'deposit'
      && !identity && Object.prototype.hasOwnProperty.call(f.idx, norm(userColumn));
    if (!t?.hasTime || !(amount > 0) || (!identity && !missingDepositUser)) throw new Error(`3NF PM แถว ${i+1}: ต้องมี ${userColumn}, ${amountColumn}, ${timeColumn} ที่ถูกต้อง`);
    return {rowNo:i+1,source:'stm',formatCode:'pm_provider',company:'3NF',subco:'3NF',
      account:provider,channel:provider,isPmChannel:true,bank:'',direction:fileDir,
      date:t.date,sec:t.sec,amount:Math.round(amount*100)/100,memberCode:orderWithdraw?'':identity,
      ...(orderWithdraw?{providerOrderId:identity}:{}),
      ...(missingDepositUser?{sourceReview:{code:'identity_missing',field:'payer_username',message:'ไม่มี payer_username ของลูกค้า — เก็บรายการไว้ตรวจ ไม่เดายูส'}}:{}),
      status:'success',timeColumn,amountColumn,memberColumn:userColumn,minutePrecision:!t.secPrecision,
      ref:orderWithdraw?identity:valExact(f,r,provider==='AUTOPEER'?'Ref':'order_id'),raw:r.join(' | ')};
  }
  const ROW = {
    bo_amb(f, r, i, company, drop, fileDir) {
      if (company !== '3NF') throw new Error('BO AMB เปิดใช้เฉพาะ 3NF');
      if (!fileDir) throw new Error('3NF BO ต้องระบุไฟล์ฝาก D หรือถอน W');
      const label = valExact(f,r,'Bank').trim(), finance = valExact(f,r,'Finance Type').trim().toUpperCase();
      const promotionCredit = /^\(\s*0\s*\)\s*TAKEPROMOTION\s*$/i.test(label);
      const info = /^\(\s*0\s*\)\s*(BONUS|CASHBACK|ADDCREDIT|AFF|CANCEL)/i.test(label) || promotionCredit;
      const channel = /KPLUS_ADB/i.test(label) ? 'KBANK' : /AUTOPEER/i.test(label) ? 'AUTOPEER' : /ASKMEPAY|THPAY/i.test(label) ? 'ASKMEPAY'
        : label.replace(/^\(\s*\d+\s*\)\s*/, '').trim().toUpperCase();
      const isPmChannel = ['AUTOPEER','ASKMEPAY'].includes(channel);
      const timeColumn = !isPmChannel && fileDir === 'deposit' ? 'Slip Date' : 'Date';
      const boT=stamp(valExact(f,r,'Date')),t=stamp(valExact(f,r,timeColumn));
      const requestedLayout = f.spec.layout === 'withdraw_requested';
      if (requestedLayout && fileDir !== 'withdraw') throw new Error('3NF BO: รูปแบบ Requested Amount ใช้เฉพาะไฟล์ถอน W');
      const amountColumn = requestedLayout ? 'Requested Amount' : 'Amount';
      const amount=num(valExact(f,r,amountColumn));
      // TAKEPROMOTION is an internal promotion-credit operation. Require the
      // explicit Bank + Finance Type + CREDIT wallet and the declared D file;
      // a note or a similar provider name alone must never hide a cash row.
      if (promotionCredit && (fileDir !== 'deposit' || finance !== 'TAKEPROMOTION'
        || valExact(f,r,'Wallet Type').trim().toUpperCase() !== 'CREDIT'
        || !(amount>0) || !boT?.hasTime)) throw new Error(`3NF BO แถว ${i+1}: TAKEPROMOTION ยังยืนยันว่าเป็นเครดิตโปรโมชั่นไม่ได้ — คงไว้ตรวจ`);
      let withdrawalAmounts;
      if (requestedLayout) {
        const readMoney = name => {
          const text=valExact(f,r,name).replace(/[,\s฿]/g,'');
          const value=Number(text), cents=Math.round(value*100);
          // XLSX can serialize a two-decimal cell as 133.80000000000001.
          // Accept only the tiny binary artifact; genuine sub-cent values fail.
          if (!/^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(text) || !Number.isSafeInteger(cents) || Math.abs(value*100-cents)>0.000001) throw new Error(`3NF BO แถว ${i+1}: ${name} ไม่ถูกต้อง — คงไว้ตรวจ`);
          return cents;
        };
        const requested=readMoney('Requested Amount'), net=readMoney('Net Withdraw Amount'), refund=readMoney('Refund Amount');
        if (requested !== net+refund) throw new Error(`3NF BO แถว ${i+1}: ยอดขอถอนต้องเท่ากับยอดสุทธิรวมยอดคืนเงิน — คงไว้ตรวจ`);
        withdrawalAmounts={requestedAmount:requested/100,netWithdrawAmount:net/100,refundAmount:refund/100,amountBasis:'requested'};
      }
      if (info) return {rowNo:i+1,company,subco:company,kind:'xb_information',source:'bo',formatCode:'bo_amb',
        infoCategory:channel,exclusionReason:'เครดิตประกอบ ไม่ใช่รายการฝากถอนเงินจริง',amount,raw:r.join(' | ')};
      if (!label || !(amount>0) || !boT?.hasTime || !t?.hasTime) throw new Error(`3NF BO แถว ${i+1}: Bank, ${amountColumn} หรือ ${timeColumn} ไม่ครบ`);
      return {rowNo:i+1,source:'bo',formatCode:'bo_amb',company,subco:company,
        account:channel,channel,bank:isPmChannel?'':channel,isPmChannel,direction:fileDir,
        ...(channel==='ASKMEPAY'&&fileDir==='withdraw'?{providerOrderId:valExact(f,r,'THPAY Order ID'),ref:valExact(f,r,'THPAY Order ID')}:{}),
        date:t.date,sec:t.sec,boDate:boT.date,boSec:boT.sec,bankDate:t.date,bankSec:t.sec,
        // Unmatched SCB BO rows in the final hour wait for next-day STM.
        // Deposits use Slip Date; withdrawals use Date. Matched rows stay matched.
        ...(channel==='SCB'&&!isPmChannel&&t.sec>=82800&&t.sec<86400?{lateNight:true}:{}),
        timeColumn,matchTimeColumn:timeColumn,amountColumn,amount:Math.round(amount*100)/100,
        ...(withdrawalAmounts?{withdrawalAmounts}:{}),
        memberCode:ambUser(valExact(f,r,'Username')),custAccount:valExact(f,r,'Bank Account'),
        custName:valExact(f,r,'Full Name'),boIdentityRaw:label,via:finance,
        note:valExact(f,r,'Remark'),performedBy:valExact(f,r,'Create By'),minutePrecision:!t.secPrecision,raw:r.join(' | ')};
    },
    bo_transaction_export(f, r, i, company, drop) {
      const boT = stamp(val(f, r, "เวลา"));
      const bankT = stamp(val(f, r, "เวลาทำรายการ")) || boT;
      if (!boT) return drop("ไม่มีเวลาที่อ่านได้"), null;
      const amount = num(val(f, r, "จำนวน"));
      const type = val(f, r, "ประเภท");
      const boIdentityRaw = val(f, r, "ชื่อธนาคาร");
      const identity = boAccountOf(boIdentityRaw);
      const note = val(f, r, "หมายเหตุ");
      // XB bonus/activity rows are internal credits, not cash deposits. An
      // unknown account alone is never sufficient to exclude a real deposit.
      const operation = val(f, r, "ประเภทดำเนินการ").trim();
      const operationCategory = xbInformationCategory(operation);
      const infoCategory = XB_COMPANIES.has(normalizeCompany(company))
        ? xbInformationCategory(type) || (operationCategory==='ยกเลิก' || !/^(?:ถอน|withdraw|payout)$/i.test(type.trim()) ? operationCategory : '') : '';
      if (!amount && !infoCategory) return drop("ยอดเงินเป็นศูนย์"), null;
      // XB's "เก็บ" row tracks a completed manual credit; it is not another
      // customer deposit. Keep the original evidence outside transaction totals.
      // A real deposit with the same note (or a row with a member) stays intact.
      const bookkeeping = !infoCategory && XB_COMPANIES.has(normalizeCompany(company))
        && type.trim() === "เก็บ"
        && !val(f, r, "ยูสเซอร์").trim()
        && /เติมมือ\s*แล้ว/.test(note);
      /* LOCALPAY ฝากใน BO มีเวลา 2 ช่อง:
         - `เวลา` คือเวลาที่รายการถูกสร้างใน BO
         - `เวลาทำรายการ` คือเวลาที่ Provider ทำรายการจริง และตรงกับ paymentTime ใน PM
         ใช้เวลาทำรายการเป็นแกนจับคู่เฉพาะ LOCALPAY เมื่ออ่านได้ เพื่อไม่ให้คู่
         User+ยอดเดียวกันถูกเปิดเป็น missing จากเวลาสร้างที่คลาดหลายชั่วโมง */
      const matchT = identity.channel === "LOCALPAY" && bankT ? bankT : boT;
      return {
        rowNo: i + 1,
        source: "bo",
        formatCode: "bo_transaction_export",
        originalType:type.trim(),
        ...(infoCategory ? {kind:"xb_information",infoCategory,operation,exclusionReason:"ข้อมูลประกอบ XB ไม่กระทบยอดและไม่สร้างเคส"} : {}),
        ...(bookkeeping ? {kind:"bookkeeping", originalType:type, exclusionReason:"แถวเก็บติดตามการเติมมือ ไม่ใช่ยอดฝากเพิ่ม"} : {}),
        date: matchT.date,
        sec: matchT.sec,
        boDate: boT.date,
        boSec: boT.sec,
        bankDate: bankT.date,
        bankSec: bankT.sec,
        matchTimeColumn: identity.channel === "LOCALPAY" && bankT ? "เวลาทำรายการ" : "เวลา",
        amount: Math.round(amount * 100) / 100,
        direction: /ถอน|withdraw|payout/i.test(type) ? "withdraw" : "deposit",
        account: identity.account,
        channel: identity.channel,
        isPmChannel: identity.isPmChannel,
        bank: identity.bank,
        boIdentityRaw,
        company,
        memberCode: val(f, r, "ยูสเซอร์"),
        ref: val(f, r, "รหัส"),
        performedBy: val(f, r, "ผู้ดำเนินการ"),
        username: val(f, r, "ผู้ดำเนินการ"),
        note,
        providerRef: sapanProviderId(note),
        crossDay: !!(boT.date && bankT.date && boT.date !== bankT.date),
        lateNight: boT.sec >= 82800,
        minutePrecision: !boT.secPrecision,
        raw: r.join(" | "),
      };
    },
    bo_compact(f, r, i, company, drop) {
      const t = stamp(val(f, r, "เวลา"));
      if (!t) return drop("ไม่มีเวลาที่อ่านได้"), null;
      const amount = num(val(f, r, "ยอดเงินแบบย่อ"));
      if (!amount) return drop("ยอดเงินเป็นศูนย์"), null;
      const type = val(f, r, "ประเภท");
      const companyAccount = val(f, r, "บัญชีบริษัทแบบย่อ");
      const customerAccount = val(f, r, "บัญชีลูกค้าแบบย่อ");
      const note = val(f, r, "โน้ต");
      const pm = canonicalPm(companyAccount);
      const direction = /ถอน|withdraw|payout/i.test(type + " " + companyAccount)
        ? "withdraw"
        : "deposit";
      const ref = (note.match(/\b(?:P2C|DEP|WD|WIT)[-A-Z0-9]+\b/i) || [])[0] || note;
      const keepInformation = normalizeCompany(company) === "UFABET7M" && /^KEEP\s*[-–—]?$/i.test(companyAccount);
      return {
        rowNo: i + 1,
        source: "bo",
        formatCode: "bo_compact",
        date: t.date,
        sec: t.sec,
        boDate: t.date,
        boSec: t.sec,
        amount: Math.round(amount * 100) / 100,
        direction,
        ...(keepInformation ? {
          kind: "xb_information",
          infoCategory: "เก็บ",
          originalType: type.trim(),
          operation: type.trim(),
          exclusionReason: "ข้อมูลประกอบ 7M · ไม่กระทบยอดและไม่สร้างเคส",
        } : {}),
        account: pm || companyAccount || "UNKNOWN",
        boIdentityRaw: companyAccount,
        channel: pm || companyAccount,
        isPmChannel: !!pm,
        bank: "",
        company,
        memberCode: val(f, r, "ยูสเซอร์"),
        custAccount: customerAccount,
        ref,
        performedBy: val(f, r, "ผู้ดำเนินการ"),
        username: val(f, r, "ผู้ดำเนินการ"),
        note,
        providerRef: sapanProviderId(note),
        crossDay: false,
        lateNight: t.sec >= 82800,
        minutePrecision: !t.secPrecision,
        raw: r.join(" | "),
      };
    },

    /* ไฟล์ export จาก payment gateway (MYPAY/12PAY/ATP/AZPAY/CYBERPLUS)
       คอลัมน์: id, amount, provider, status, requestTime, fee, reference, customerId, realAmount, payee, paymentTime ...
       กรองเฉพาะ Success · ทิศทางจากชื่อไฟล์ (ฝาก/ถอน) หรือ prefix ของ id (DEP/WD) */
    pm_provider(f, r, i, company, drop, fileDir, meta) {
      if (normalizeCompany(meta?.subco || company) === '3NF') return ambPmRow(f, r, i, drop, fileDir, meta);
      const status = valAny(f, r, ["status", "สถานะ"]).toLowerCase();
      const submitStatus = valAny(f, r, ["submitStatus", "สถานะส่งจ่าย"]).toLowerCase();
      const id = valAny(f, r, ["id", "OrderId", "Ref Id", "Ref", "reference"]);
      const sourceId = valExact(f, r, "id") || id;
      const transactionRef = valAny(f, r, ["OrderId", "Ref", "Ref Id", "reference", "id"]);
      // AUTOPEER keeps the short BO transaction key (for example 10495821)
      // in a separate column. Preserve it independently from column A `id`
      // and provider `_id` so a missing Excel `_id` can be recovered safely.
      const transactionId = valAny(f, r, ["transactionId", "tranId"]);
      // `_id` is the provider record id (for example 6aa...). It is distinct
      // from column A `id` (for AUTOPEER withdrawals this is P2C...). BO stores
      // the provider id inside a longer note such as `Sapan: 6aa... | ...`.
      const exactProviderRef = valExact(f, r, "_id");
      // n8n's Excel extractor can occasionally return a row without the
      // original `_id` header even though the cell value is still present.
      // Recover only a single unambiguous Mongo-style provider id.  Never use
      // column A `id` (P2C...) as a substitute because that creates false
      // Sapan matches and leaves the real BO row unmatched.
      const rawProviderRefs = [...new Set(r.flatMap((cell) =>
        String(cell ?? "").match(/\b[a-f0-9]{24}\b/gi) || []
      ))];
      const providerRef = exactProviderRef || (rawProviderRefs.length === 1 ? rawProviderRefs[0] : "");
      const dir = (meta && meta.dir) || (/^wd|^wit|^wtd/i.test(id) ? "withdraw" : "deposit");
      const provRaw = valAny(f, r, ["provider"]).toLowerCase();
      // ไฟล์รวมของ 7M บางรอบไม่มีคอลัมน์ provider แต่ Ref Id ของ COREPAY ลงท้าย -CP
      // จึงอนุมานเฉพาะ pattern ที่ระบุผู้ให้บริการได้แน่นอน แทนการปล่อยเป็น PM ทั่วไป
      const providerFromBoAccount = canonicalPm(valAny(f, r, ["บัญชีบริษัท"]));
      const providerFromRef = /^P2C-/i.test(id)
        ? "AUTOPEER"
        : /(?:^|[-_])CP$/i.test(id) ? "COREPAY" : "";
      // The provider stored in each exported row is the authoritative source.
      // Mail attachment names can be copied from an earlier file (for example
      // `UR9_PM_MYPAY_W...` while every row says `provider=azpay`).  Trusting
      // the filename first makes the parser select MYPAY's transferredAmount
      // column and can turn an otherwise valid AZPAY file into zero-amount
      // rows.  Fall back to the filename only when the row has no recognized
      // provider value.
      const provider = canonicalPm(provRaw) || (PM_PROVIDERS.find(([k]) => provRaw.includes(k)) || [])[1]
        || (meta && meta.provider)
        || providerFromBoAccount
        || providerFromRef
        || (provRaw ? provRaw.toUpperCase() : "PM");
      // These withdrawal exports may wrap the BO transaction code as ="...".
      // Unwrap only that exact text envelope; retain raw cells and leading zeros.
      // mr9_catpay_v1: MR9 shares the reviewed CATPAY fields and status policy.
      // mc8_catpay_v1: MC8 starts on business date 2026-12-21; old results stay untouched.
      const mr9MonopayWithdrawal = provider === "MONOPAY" && dir === "withdraw"
        && normalizeCompany((meta && meta.subco) || company) === "MR9";
      const threeXbJinlipayWithdrawal = provider === "JINLIPAY" && dir === "withdraw"
        && normalizeCompany((meta && meta.subco) || company) === "3XB";
      const threeXbCatpayWithdrawal = provider === "CATPAY" && dir === "withdraw"
        && ["3XB", "MR9", "MC8"].includes(normalizeCompany((meta && meta.subco) || company));
      const celoxTransactionId = mr9MonopayWithdrawal || threeXbJinlipayWithdrawal || threeXbCatpayWithdrawal
        ? String(transactionId).trim().replace(/^="([\s\S]*)"$/, "$1")
        : provider === "CELOX"
        ? String(transactionId).trim().replace(/^="([\s\S]*)"$/, "$1") : transactionId;
      const reconcileRef = ["CELOX", "MONOPAY", "CATPAY", "JINLIPAY"].includes(provider) && dir === "withdraw"
        ? celoxTransactionId : transactionRef;
      const subco = normalizeCompany((meta && meta.subco) || company);
      if (XB_COMPANIES.has(subco) && provider === "ANT") {
        return drop("ANT/anypay: รอตรวจไฟล์ตัวอย่างเพื่อยืนยันช่องยอดและเวลา PM (ยังไม่ปิดเคสอัตโนมัติ)"), null;
      }
      const xbProviders = ["AUTOPEER", "AZPAY", "COREPAY", "CYBERPLUS", "12PAY", "MYPAY"];
      const threeXbOnlyProvider = subco === "3XB" && ["LOCALPAY", "CELOX", "CATPAY", "JINLIPAY"].includes(provider)
        || ["MR9", "MC8"].includes(subco) && provider === "CATPAY";
      const mr9OnlyProvider = subco === "MR9" && provider === "MONOPAY";
      const threeXbStrictProvider = subco === "3XB" && ["CATPAY", "JINLIPAY"].includes(provider)
        || ["MR9", "MC8"].includes(subco) && provider === "CATPAY";
      const strictProviderFields = mr9OnlyProvider || threeXbStrictProvider;
      if (subco === "MC8" && provider === "CATPAY") {
        const day = meta?.businessDate || stamp(valExact(f, r, dir === "deposit" ? "paymentTime" : "updateTime"))?.date;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day || "")) || day < "2026-12-21") throw new Error("MC8 CATPAY เริ่มใช้งานตั้งแต่วันที่ข้อมูล 2026-12-21 — ไม่ประเมินผลเดิมซ้ำ");
      }
      if (["CATPAY", "JINLIPAY"].includes(provider) && !threeXbStrictProvider) {
        throw new Error(`${provider}: ยังไม่เปิดใช้สำหรับ ${subco || "บริษัทที่ไม่ระบุ"} — รองรับเฉพาะ 3XB และ CATPAY ของ MR9/MC8`);
      }
      if (XB_COMPANIES.has(subco) && !xbProviders.includes(provider) && !threeXbOnlyProvider && !mr9OnlyProvider) {
        return drop(provider === "QPAY"
          ? "QPAY ยังไม่เปิดใช้โดยแอดมิน จึงไม่นำมากระทบยอด"
          : "Provider นอกขอบเขต Audit เครือ XB (ใช้ AT/AZ/CP/M/CYBER/12PAY และ LOCALPAY/CELOX เฉพาะ 3XB และ MONOPAY เฉพาะ MR9)"), null;
      }
      const xbPolicy = XB_COMPANIES.has(subco) && (xbProviders.includes(provider) || threeXbOnlyProvider || mr9OnlyProvider);
      // CELOX withdrawals use transactionId, transferredAmount and updateTime.
      const celoxWithdrawal = subco === "3XB" && provider === "CELOX" && dir === "withdraw";
      const jinlipayWithdrawal = subco === "3XB" && provider === "JINLIPAY" && dir === "withdraw";
      // 3XB CATPAY deposits settle only with the provider's successed status.
      // Keep other providers and CATPAY withdrawals on their existing policy.
      const threeXbCatpayDeposit = ["3XB", "MR9", "MC8"].includes(subco) && provider === "CATPAY" && dir === "deposit";
      if (threeXbCatpayDeposit && status !== "successed") {
        return drop("รายการไม่สำเร็จ (PM: " + (status || "-") + ") — CATPAY ฝากรับเฉพาะ successed"), null;
      }
      const catpayWithdrawal = ["3XB", "MR9", "MC8"].includes(subco) && provider === "CATPAY" && dir === "withdraw";
      if (catpayWithdrawal && status !== "successed") {
        return drop("รายการไม่สำเร็จ (PM: " + (status || "-") + ") — CATPAY ถอนรับเฉพาะ successed"), null;
      }
      const partial = ["partial", "success-partial"].includes(status);
      // Partial payouts are a provider rule, not a company/date exception.
      // Unsupported partials must not pass the worker's "no successful rows" gate.
      if (partial && (dir !== "withdraw" || !["AUTOPEER", "MYPAY"].includes(provider) && !celoxWithdrawal && !jinlipayWithdrawal)) {
        return drop("PARTIAL ต้องตรวจรูปแบบ Provider/ประเภทก่อน"), null;
      }
      // COREPAY/CP2 deposit exports used by 7M keep newly received rows as
      // `pending` even though those rows are already present in BO and must be
      // reconciled by Ref + user + received amount.  Do not apply this waiver
      // to withdrawals or to any other provider/company.
      const sevenMCorepayPendingDeposit = subco === "UFABET7M"
        && provider === "COREPAY"
        && dir === "deposit"
        && status === "pending";
      // System 123 is completed-only evidence. Pending provider rows are not
      // settled transactions and must not inflate the reconciliation denominator.
      if (!partial && !sevenMCorepayPendingDeposit && !["success", "successed", "สำเร็จ"].includes(status)) {
        return drop("รายการไม่สำเร็จ (PM: " + (status || "-") + (submitStatus ? "/" + submitStatus : "") + ")"), null;
      }
      let timeSource = xbPolicy
        ? firstValue(f, r, dir === "deposit" ? (strictProviderFields ? ["paymentTime"] : ["paymentTime", "expiredTime"]) : ["updateTime"])
        : firstValue(f, r, ["paymentTime", "updateTime", "วันเวลาอัพเดต", "วันเวลา", "วันที่ทำรายการ", "วันที่", "requestTime"]);
      if (strictProviderFields) {
        const strictAmountColumn = dir === "deposit" ? "realAmount" : (jinlipayWithdrawal || catpayWithdrawal) ? "transferredAmount" : "amount";
        const required = dir === "deposit" ? ["customerId", strictAmountColumn, "paymentTime"] : [strictAmountColumn, "transactionId", "updateTime"];
        const missing = required.filter(name => !String(valExact(f, r, name)).trim());
        if (mr9MonopayWithdrawal && !String(celoxTransactionId).trim() && !missing.includes("transactionId")) missing.push("transactionId");
        const value = num(valExact(f, r, strictAmountColumn));
        if (missing.length || !stamp(timeSource.value) || !(value > 0)) {
          throw new Error(`${provider} แถว ${i + 1}: ข้อมูลสำคัญไม่ครบ/ไม่ถูกต้อง (${missing.join(", ") || "ยอดหรือเวลา"}) — ต้องตรวจไฟล์ก่อนกระทบยอด`);
        }
      }
      const settlement = stamp(timeSource.value);
      if (celoxWithdrawal && (!settlement || !String(celoxTransactionId).trim())) {
        throw new Error(`CELOX ถอน แถว ${i + 1}: ต้องมี transactionId และ updateTime ที่ถูกต้อง`);
      }
      const requestSource = firstValue(f, r, ["requestTime", "วันที่ทำรายการ", "วันเวลาทำรายการ", "เวลาทำรายการ", "createdAt", "createTime"]);
      const request = stamp(requestSource.value);
      const sevenMCpWithdraw = ["7M", "UFABET7M"].includes(subco) && provider === "COREPAY" && dir === "withdraw";
      // XB provider rows created late on D can settle shortly after midnight
      // on D+1. The reviewed MC8 files contain this pattern on provider
      // deposits as well as withdrawals. They still belong to the source
      // file/day D and must not disappear at the parser date filter. Keep the
      // provider settlement clock for matching, retain both clocks, and mark
      // the physical row as cross-day evidence.
      const xbNextDaySettlement = !!(xbPolicy && request && settlement
        && (request.sec >= 23 * 3600 || celoxWithdrawal)
        && Date.parse(settlement.date + "T00:00:00Z") - Date.parse(request.date + "T00:00:00Z") === 86400000);
      // Scope this correction to 7M CP withdrawals. Request day owns the
      // transaction; a later success timestamp remains separate evidence.
      if (sevenMCpWithdraw && request) timeSource = requestSource;
      const t = sevenMCpWithdraw && request ? request : settlement;
      if (!t) return drop("ไม่มีเวลาที่อ่านได้"), null;
      // Never use the requested amount or rounded Progress as a partial payout.
      const paidRaw = valAny(f, r, ["transferredAmount", "ยอดโอนจริง", "P2P จ่าย", "p2pจ่าย", "โอนจริง"]);
      const paidText = paidRaw.replace(/[,\s฿]/g, "");
      // Accept binary floating-point noise around exact cents, not genuine
      // fractional cents. Keep paidRaw/raw unchanged as source evidence.
      const paidNumber = Number(paidText);
      const paidCents = paidNumber * 100;
      const centNoise = Math.abs(paidCents - Math.round(paidCents));
      const validPaid = /^\d+(?:\.\d+)?$/.test(paidText)
        && Number.isFinite(paidCents) && paidNumber > 0
        && Number.isSafeInteger(Math.round(paidCents))
        && Math.round(paidCents) > 0
        && centNoise <= Math.min(0.000001, Math.max(1, Math.abs(paidCents)) * Number.EPSILON * 8);
      if ((celoxWithdrawal || jinlipayWithdrawal || catpayWithdrawal) && (!validPaid || !String(valExact(f, r, "transferredAmount")).trim())) {
        throw new Error(`${provider} ถอน แถว ${i + 1}: transferredAmount ต้องเป็นยอดจ่ายจริงที่ถูกต้อง ห้ามใช้ amount แทน`);
      }
      if (partial && !validPaid) {
        return drop("PARTIAL ไม่มียอดจ่ายจริงที่ตรวจสอบได้"), null;
      }
      /* ยอดที่ใช้จับคู่: ถอน = จ่ายจริง (รองรับ SUCCESS-PARTIAL / ยอดซอยย่อย), ฝาก = โอนจริง */
      const sys123Company = ["AT4", "FR8", "SK8"].includes(subco);
      /* เครือ 123 ใช้ยอดฝาก/ถอนตามกฎ BO ไม่ใช้ยอดสุทธิหลังค่าธรรมเนียม */
      const sys123AmountCandidates = dir === "withdraw"
        ? ["จำนวนเงินถอนจริง", "จำนวนเงินถอน", "P2P จ่าย", "p2pจ่าย", "transferredAmount", "ยอดโอนจริง", "โอนจริง", "จำนวนเงิน", "amount", "รวมหักเงิน"]
        : ["จำนวนเงินฝากจริง", "จำนวนเงินฝาก", "จำนวนที่ฝาก", "จำนวนเงิน", "สร้างฝาก", "amount", "โอนจริง", "realAmount", "จำนวนที่ได้รับ"];
      const amountCandidates = sys123Company
        ? sys123AmountCandidates
        : dir === "withdraw"
          ? ["transferredAmount", "ยอดโอนจริง", "จำนวนเงินถอน", "P2P จ่าย", "p2pจ่าย", "โอนจริง", "จำนวนเงิน", "รวมหักเงิน", "amount"]
          : ["โอนจริง", "จำนวนที่ได้รับ", "จำนวนเงินฝาก", "จำนวนเงิน", "amount", "สร้างฝาก", "realAmount"];
      const xbAmountColumn = dir === "deposit" ? "realAmount" : ["AUTOPEER", "MYPAY"].includes(provider) || celoxWithdrawal || jinlipayWithdrawal || catpayWithdrawal ? "transferredAmount" : "amount";
      const amountSource = xbPolicy
        ? firstValue(f, r, [xbAmountColumn])
        : firstValue(f, r, amountCandidates);
      const amountColumn = amountSource.column || (dir === "deposit" ? "realAmount" : "transferredAmount");
      const rawAmount = xbPolicy
        ? num(amountSource.value)
        : partial ? Number(paidText) : num(amountSource.value);
      // COREPAY ฝากของเครือ 123 ใส่เศษค่าธรรมเนียมไว้ในยอด PM แต่ BO
      // เก็บยอดฐานจำนวนเต็ม เช่น 100.45 เทียบกับ BO 100.
      const amount = sys123Company && provider === "COREPAY" && dir === "deposit"
        ? Math.trunc(rawAmount)
        : rawAmount;
      if (!amount) return drop("ยอดเงินเป็นศูนย์"), null;
      const requestedRaw = valAny(f, r, ["แจ้งถอน", "สร้างฝาก", "amount"]);
      const requested = num(requestedRaw) || null;
      if (partial && requested !== null && amount > requested) return drop("PARTIAL ยอดจ่ายจริงมากกว่ายอดคำขอ"), null;
      return {
        rowNo: i + 1,
        source: "bo",
        formatCode: "pm_provider",
        requestDate: request ? request.date : null,
        requestSec: request ? request.sec : null,
        settlementDate: settlement ? settlement.date : null,
        settlementSec: settlement ? settlement.sec : null,
        identityOnly: !!(sevenMCpWithdraw && request && settlement && request.date !== settlement.date),
        date: t.date,
        sec: t.sec,
        amount: Math.round(amount * 100) / 100,
        requested,
        paidAmount: dir === "withdraw" ? Math.round(amount * 100) / 100 : null,
        // An unpaid balance is not evidence that a refund actually occurred.
        unpaidAmount: partial && requested !== null ? Math.round((requested - amount) * 100) / 100 : null,
        fee: num(valAny(f, r, ["ค่าธรรมเนียม", "fee"])),
        direction: dir,
        account: provider,
        channel: provider,
        isPmChannel: true,
        bank: "",
        company: provider,
        subco,
        timeColumn: timeSource.column,
        amountColumn,
        memberCode: strictProviderFields ? valExact(f, r, "customerId") : valAny(f, r, ["รหัสสมาชิก", "Username", "user ที่ฝาก", "ยูสเซอร์", "customerId"]),
        custAccount: valAny(f, r, ["เลขบัญชีสมาชิก", "เลขบัญชีลูกค้า", "bankAccountNo", "เลขบัญชี"]),
        custName: valAny(f, r, ["ชื่อบัญชีสมาชิก", "ชื่อ - นามสกุล ผู้รับ", "payee"]),
        custBank: valAny(f, r, ["ชื่อธนาคารสมาชิก", "ธนาคารลูกค้า", "ธนาคาร", "ธนาคารต้นทาง"]),
        ref: reconcileRef,
        sourceId,
        transactionRef: reconcileRef,
        transactionId: celoxTransactionId,
        providerRef,
        status,
        partial,
        submitStatus,
        crossDay: xbNextDaySettlement,
        lateNight: (xbNextDaySettlement ? request.sec : t.sec) >= 82800,
        minutePrecision: !t.secPrecision,
        raw: r.join(" | "),
      };
    },
    bo_main(f, r, i, company, drop) {
      const boT = stamp(val(f, r, "วันที่ทำรายการ"));
      const recordedBankT = stamp(val(f, r, "วันที่ธนาคาร"));
      const bankT = recordedBankT || boT;
      if (!boT) return drop("ไม่มีเวลาที่อ่านได้"), null;
      const dep = num(val(f, r, "จำนวนเงินฝากจริง"));
      const wit = num(val(f, r, "จำนวนเงินถอนจริง"));
      const amount = dep || wit;
      if (!amount) return drop("ยอดเงินเป็นศูนย์"), null;
      const bankCell = val(f, r, "ชื่อธนาคาร");
      const legacyChannel = channelOf(bankCell);
      const namedBankAccount = boAccountOf(bankCell);
      /* รายงานระบบ 123 บางรุ่นเขียน "KTB 2090879114" แทน
         "2090879114 : KTB". ทำให้ตัวอ่านเดิมมองทั้งช่องเป็นชื่อ channel และ
         ไม่รู้ว่าเป็นบัญชีธนาคาร จึงไม่เลือกวันที่ธนาคาร. รองรับทั้งสองรูปแบบ
         โดยไม่เปลี่ยนการอ่านช่อง PM/Manual แบบเดิม. */
      const ch = namedBankAccount.account !== "UNKNOWN"
        ? { terminal: namedBankAccount.account, channel: namedBankAccount.channel, isBankAccount: true }
        : legacyChannel;
      const mem = pipe(val(f, r, "สมาชิก"));
      const cust = pipe(val(f, r, "บัญชีลูกค้า"));
      const note = val(f, r, "หมายเหตุ");
      /* STM ธนาคารปกติของเครือ 123 ต้องเทียบกับเวลาที่ธนาคารบันทึกใน
         รายงานฝาก/ถอน ไม่ใช่เวลาที่รายการถูกสร้างใน BO. BBL/GSB ไม่มีเวลา
         ที่เชื่อถือได้ใน STM จึงคงวันเวลารายการไว้และให้ noTime ฝั่ง STM
         เป็นตัวผ่อนกรอบเวลา. เก็บทั้งสอง timestamp เพื่อสอบทานย้อนหลัง. */
      const timedSys123Bank = SYS123_COMPANIES.has(normalizeCompany(company))
        && ch.isBankAccount && !["BBL", "GSB"].includes(ch.channel);
      const useBankTime = timedSys123Bank && !!recordedBankT;
      const corepayDeposit = SYS123_COMPANIES.has(normalizeCompany(company))
        && canonicalPm(ch.channel) === "COREPAY" && !!dep;
      if (corepayDeposit && !recordedBankT) return drop("COREPAY ฝากไม่มีวันที่ธนาคาร"), null;
      if (timedSys123Bank && !recordedBankT) return drop("ระบบ 123 ธนาคารมีเวลาแต่ไม่มีวันที่ธนาคาร"), null;
      const matchT = corepayDeposit || useBankTime ? bankT : boT;
      return {
        rowNo: i + 1,
        source: "bo",
        formatCode: "bo_main",
        boIdentityRaw: val(f, r, "ชื่อธนาคาร"),
        date: matchT.date,
        sec: matchT.sec,
        boDate: boT.date,
        boSec: boT.sec,
        bankDate: bankT.date,
        bankSec: bankT.sec,
        matchTimeColumn: corepayDeposit || useBankTime ? "วันที่ธนาคาร" : "วันที่ทำรายการ",
        amount: Math.round(amount * 100) / 100,
        direction: dep ? "deposit" : "withdraw",
        account: canonicalPm(ch.channel) || ch.terminal || "UNKNOWN",
        channel: canonicalPm(ch.channel) || ch.channel,
        isPmChannel: isPm(ch.channel),
        bank: ch.isBankAccount ? "" : ch.channel,
        company,
        memberCode: mem.right || mem.left,
        memberNick: mem.left,
        custAccount: cust.left,
        custName: cust.right,
        custAccountRaw: val(f, r, "บัญชีลูกค้า"),
        // Only complete numeric accounts yield a matching hint. Preserve leading zeros.
        custAccountLast4: /^\d{4,}$/.test(cust.left.replace(/[\s-]/g, "")) ? cust.left.replace(/[\s-]/g, "").slice(-4) : null,
        bonus: num(val(f, r, "โบนัส/โปรโมชั่น")),
        promo: val(f, r, "ชื่อโปรโมชั่น"),
        ref: val(f, r, "รหัสอ้างอิง"),
        via: val(f, r, "เกิดโดย"),
        performedBy: val(f, r, "ทำรายการโดย"),
        username: val(f, r, "ทำรายการโดย") || val(f, r, "สร้างโดย") || "",
        note,
        providerRef: sapanProviderId(note),
        crossDay: !!(boT.date && bankT.date && boT.date !== bankT.date),
        lateNight: matchT.sec >= 82800,
        minutePrecision: !matchT.secPrecision,
        raw: r.join(" | "),
      };
    },

    manual_credit(f, r, i, company, drop) {
      const boT = stamp(val(f, r, "เวลาทำรายการ"));
      const bankT = stamp(val(f, r, "เวลาธนาคาร")) || boT;
      if (!boT) return drop("ไม่มีเวลาที่อ่านได้"), null;
      const amount = num(val(f, r, "จำนวน"));
      if (!amount) return drop("ยอดเงินเป็นศูนย์"), null;
      if (!okStatus(val(f, r, "สถานะ"))) return drop("รายการไม่สำเร็จ"), null;
      const coAcc = val(f, r, "เลขบัญชีธนาคารบริษัท");
      return {
        rowNo: i + 1,
        source: "bo",
        formatCode: "manual_credit",
        date: bankT.date || boT.date,
        sec: bankT.sec,
        boDate: boT.date,
        boSec: boT.sec,
        amount: Math.round(amount * 100) / 100,
        direction: "deposit",
        account: coAcc || "UNKNOWN",
        channel: "MANUAL",
        isPmChannel: false,
        bank: "", // ธนาคารของบัญชีบริษัท ไม่ได้อยู่ในรายงานนี้
        custBank: (val(f, r, "ชื่อธนาคารสมาชิก") || "").toUpperCase(),
        company,
        memberCode: val(f, r, "รหัสสมาชิก"),
        memberNick: val(f, r, "ชื่อเล่นสมาชิก"),
        custAccount: val(f, r, "เลขบัญชีธนาคารสมาชิก"),
        custName: val(f, r, "ชื่อบัญชีธนาคารสมาชิก"),
        ref: val(f, r, "รหัสรายการ"),
        username: val(f, r, "ดำเนินการโดย"),
        note: val(f, r, "หมายเหตุ"),
        creditBefore: num(val(f, r, "เครดิตก่อน")),
        creditAfter: num(val(f, r, "เครดิตหลัง")),
        manual: true,
        crossDay: !!(boT.date && bankT.date && boT.date !== bankT.date),
        lateNight: bankT.sec >= 82800,
        minutePrecision: !bankT.secPrecision,
        raw: r.join(" | "),
      };
    },

    manual_payment(f, r, i, company, drop) {
      const boT = stamp(val(f, r, "เวลาทำรายการ"));
      const bankT = stamp(val(f, r, "เวลาธนาคาร")) || boT;
      if (!boT) return drop("ไม่มีเวลาที่อ่านได้"), null;
      const amount = num(val(f, r, "จำนวน"));
      if (!amount) return drop("ยอดเงินเป็นศูนย์"), null;
      if (!okStatus(val(f, r, "สถานะ"))) return drop("รายการไม่สำเร็จ"), null;
      const ch = channelOf(val(f, r, "ช่องทาง"));
      return {
        rowNo: i + 1,
        source: "bo",
        formatCode: "manual_payment",
        date: bankT.date || boT.date,
        sec: bankT.sec,
        boDate: boT.date,
        boSec: boT.sec,
        amount: Math.round(amount * 100) / 100,
        direction: "deposit",
        account: canonicalPm(ch.channel) || val(f, r, "บัญชีบริษัท") || ch.terminal || "UNKNOWN",
        channel: canonicalPm(ch.channel) || ch.channel || "MANUAL",
        isPmChannel: isPm(ch.channel),
        bank: "",
        company,
        memberCode: val(f, r, "รหัสสมาชิก"),
        memberNick: val(f, r, "ชื่อเล่นสมาชิก"),
        payOrder: val(f, r, "เลขคำสั่งชำระ"),
        ref: val(f, r, "รหัสรายการ"),
        username: val(f, r, "ดำเนินการโดย"),
        note: val(f, r, "หมายเหตุ"),
        manual: true,
        crossDay: !!(boT.date && bankT.date && boT.date !== bankT.date),
        lateNight: bankT.sec >= 82800,
        raw: r.join(" | "),
      };
    },

    manual_bonus(f, r, i, company, drop) {
      const t = stamp(val(f, r, "เวลาทำรายการ"));
      if (!t) return drop("ไม่มีเวลาที่อ่านได้"), null;
      return {
        kind: "bonus",
        rowNo: i + 1,
        date: t.date,
        sec: t.sec,
        company,
        memberCode: val(f, r, "รหัสสมาชิก"),
        memberNick: val(f, r, "ชื่อเล่นสมาชิก"),
        promo: val(f, r, "โปรโมชั่น"),
        status: val(f, r, "สถานะ"),
        before: num(val(f, r, "ยอดก่อนเติม")),
        credit: num(val(f, r, "เครดิต")),
        bonus: num(val(f, r, "โบนัส")),
        after: num(val(f, r, "ยอดหลังเติม")),
        username: val(f, r, "ดำเนินการโดย"),
        note: val(f, r, "หมายเหตุ"),
        raw: r.join(" | "),
      };
    },

    comm_req(f, r, i, company, drop) {
      const t = stamp(val(f, r, "วัน/เวลา"));
      if (!t) return drop("ไม่มีเวลาที่อ่านได้"), null;
      const amount = num(val(f, r, "จำนวนเงิน"));
      const note = val(f, r, "หมายเหตุ");
      // 'ได้รับยอดภายในเดือน 21 บาท' -> ยอดที่มีสิทธิ์รับจริง
      const hints = noteHints(note);
      return {
        kind: "comm",
        rowNo: i + 1,
        date: t.date,
        sec: t.sec,
        company,
        memberCode: val(f, r, "รหัสสมาชิก"),
        memberNick: val(f, r, "ชื่อเล่นสมาชิก"),
        memberName: val(f, r, "ชื่อสมาชิก"),
        amount: Math.round(amount * 100) / 100,
        status: val(f, r, "สถานะ"),
        approved: okStatus(val(f, r, "สถานะ")),
        entitled: hints.entitled,
        excess: hints.excess,
        username: val(f, r, "ดำเนินการโดย"),
        ref: val(f, r, "รหัสรายการ"),
        note,
        raw: r.join(" | "),
      };
    },

    credit_out(f, r, i, company, drop) {
      const t = stamp(val(f, r, "เวลาทำรายการ"));
      if (!t) return drop("ไม่มีเวลาที่อ่านได้"), null;
      return {
        kind: "creditout",
        rowNo: i + 1,
        date: t.date,
        sec: t.sec,
        company,
        memberCode: val(f, r, "รหัสสมาชิก"),
        memberNick: val(f, r, "ชื่อเล่นสมาชิก"),
        memberName: val(f, r, "ชื่อสมาชิก"),
        amount: num(val(f, r, "จำนวน")),
        before: num(val(f, r, "เครดิตก่อน")),
        after: num(val(f, r, "เครดิตหลัง")),
        status: val(f, r, "สถานะ"),
        username: val(f, r, "สร้างโดย") || val(f, r, "ดำเนินการโดย"),
        ref: val(f, r, "รหัสรายการ"),
        note: val(f, r, "หมายเหตุ"),
        ...noteHints(val(f, r, "หมายเหตุ")),
        raw: r.join(" | "),
      };
    },
  };

  /* ดึงตัวเลขจากหมายเหตุที่พนักงานเขียน เช่น
     'ได้รับยอดภายในเดือน 21 บาท สะสมเกิน 79 บาท' / 'สะสมเกินเดือน ได้รับจริง 108 บาท' */
  function noteHints(note) {
    const n = String(note || "");
    const grab = (re) => {
      const m = n.match(re);
      return m ? num(m[1]) : null;
    };
    return {
      entitled: grab(/ได้รับ(?:ยอด)?(?:จริง|ภายในเดือน)\s*([\d,]+(?:\.\d+)?)/),
      excess: grab(/สะสมเกิน(?:เดือน)?\s*([\d,]+(?:\.\d+)?)\s*บาท/),
    };
  }

  /* -------------------------------------------------------------
     รวมรายการข้ามรายงาน
     รายงานฝากมือ_* คือรายละเอียดของแถว "เติมมือ" ในรายงานบัญชีฝาก
     ทั้งสองใช้ UUID เดียวกัน (รหัสอ้างอิง = รหัสรายการ) จึงยุบเป็นรายการเดียว
     โดยยึดแถวจากรายงานบัญชีเป็นหลัก แล้วเติมข้อมูลบัญชีลูกค้า/เครดิตจากฝากมือ
     ------------------------------------------------------------- */
  const RANK = { bo_main: 3, manual_credit: 2, manual_payment: 1 };

  function merge(records) {
    const byRef = new Map();
    const noRef = [];
    records.forEach((r) => {
      // ยุบเฉพาะรายงานคู่ที่ออกแบบมาให้ใช้ UUID เดียวกันเท่านั้น
      // BO transaction export อาจมีหลายยอดแบ่งจ่ายภายใต้ Ref แม่เดียวกันและต้องคงทุกแถวไว้
      if (!Object.prototype.hasOwnProperty.call(RANK, r.formatCode)) return noRef.push(r);
      const ref = String(r.ref || "").trim();
      if (!ref) return noRef.push(r);
      const prev = byRef.get(ref);
      if (!prev) return byRef.set(ref, { ...r, mergedFrom: [r.formatCode] });
      const keepNew = (RANK[r.formatCode] || 0) > (RANK[prev.formatCode] || 0);
      const base = keepNew ? { ...r } : prev;
      const extra = keepNew ? prev : r;
      // เติมช่องที่ฝั่งหลักไม่มี
      ["custAccount", "custName", "bank", "creditBefore", "creditAfter", "memberCode", "memberNick", "note", "payOrder"].forEach((k) => {
        if ((base[k] === undefined || base[k] === "" || base[k] === null) && extra[k] !== undefined && extra[k] !== "") base[k] = extra[k];
      });
      base.mergedFrom = [...new Set([...(prev.mergedFrom || [prev.formatCode]), r.formatCode])];
      base.manual = base.manual || extra.manual || /มือ/.test(String(base.via || "") + String(extra.via || ""));
      byRef.set(ref, base);
    });
    return [...byRef.values(), ...noRef];
  }

  function xbInformationCategory(value) {
    const key=String(value||'').trim().replace(/\s+/g,'').toLowerCase();
    return /^(เก็บ|collect)$/.test(key)?'เก็บ':/^(ฝากaff|aff|affiliate)$/.test(key)?'ฝาก AFF':/^(โบนัส|bonus|กิจกรรม|activity)$/.test(key)?'โบนัส':/^(ยกเลิก|cancel|cancelled|canceled)$/.test(key)?'ยกเลิก':'';
  }
  return { SPECS, detect, parse, stamp, channelOf, companyOf, canonicalPm, isPm, pipe, merge, xbInformationCategory, resolveAmbAccounts, ambMissingBoDirections };
})();

if (typeof window !== "undefined") window.Formats = Formats;
