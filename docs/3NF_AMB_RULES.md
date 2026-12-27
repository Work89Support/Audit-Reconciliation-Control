# 3NF / AMB

Approved rules, 18 December 2026. These apply only to 3NF; existing company
policies, stored runs, accepted results, closed cases and permissions are retained.

| Source | Direction | Identity | Amount | Statement time | BO time |
| --- | --- | --- | --- | --- | --- |
| KBANK | Deposit | Company and unique company bank account | Bank amount / BO Amount | Effective date/time | Slip Date |
| KBANK | Withdrawal | Company and unique company bank account | Bank amount / BO Amount | Effective date/time | Date |
| SCB | Deposit | Company and unique company bank account | ลูกหนี้/เจ้าหนี้ / BO Amount | Statement date/time | Slip Date |
| SCB | Withdrawal | Company and unique company bank account | ลูกหนี้/เจ้าหนี้ / BO Amount | Statement date/time | Date |
| AUTOPEER | Deposit | Username / BO Username | Amount / BO Amount | Updated Date | Date |
| AUTOPEER | Withdrawal | Username / BO Username | Base Amount / BO Amount | Updated Date | Date |
| THPAY / ASKMEPAY | Deposit | payer_username / BO Username | amount / BO Amount | update_date | Date |
| THPAY / ASKMEPAY | Withdrawal | orderId / BO THPAY Order ID | amount / BO Amount | update_date | Date |

- PM accepts only SUCCESS. PARTIAL, SUCCESSED, PENDING, CANCEL and TIMEOUT do
  not enter reconciliation. Unsupported providers/directions fail closed.
- AUTOPEER deposit/withdrawal and THPAY/ASKMEPAY deposit use a three-hour
  (10,800-second inclusive) window, approved 18 December 2026. Username and
  exact amount remain mandatory. Select reciprocal unique nearest candidates;
  equal-distance ties stay under review. Company, provider, direction and
  business-date boundaries remain unchanged.
- KBANK and SCB deposits and withdrawals use an inclusive three-hour (10,800-second) window, approved 19 December 2026. Company, bank, company account, direction, date and exact amount must still agree; ambiguous or unproven batches stay for review. Other companies retain their configured windows.
- Unmatched 3NF SCB BO rows at 23:00:00–23:59:59 are waiting cross-day cases, with the existing yellow review state and cross-day preparation actions. Deposits use Slip Date and withdrawals use Date. This classification does not match, approve or close a case; rows that already match remain matched. PM providers and other banks keep their existing policies.
  Bank candidates are evaluated as connected batches before reserving rows.
  In multi-candidate batches, explicit statement account tails are compared with
  the last four positions of BO account masks (at least three visible digits).
  Conflicting edges are removed. Only a unique maximum-cardinality,
  minimum-time-cost assignment is accepted. Equal optimal assignments remain
  under review; source row identities must be distinct. Batches above 12 rows
  per side remain under review. PM keeps its reciprocal-nearest policy.
  Other companies retain their own rules. Generic rescue cannot widen the
  three-hour PM window. Historical results and closed cases are not rerun.
- SCB uses its printed date/time and X1 (deposit) / X2 (withdrawal); XB adjustments remain excluded. The account number comes from the statement, never a different company or customer account. SCB support is installed only after the current all-company round finishes; deployment does not rerun or promote prior results.
- Convert timestamps carrying an explicit zone to Bangkok once. Bank wall-clock
  timestamps remain unchanged. Retain original cells in evidence.
- Restore one lost leading zero on nine-digit numeric phone member IDs only.
- BO is split into D and W files. Full runs require both files, including an
  explicitly empty export where no transactions occurred. A scoped manual run
  requires the file for its direction.
- `( 1 ) KPLUS_ADB` is the KBANK withdrawal label in the supplied example.
  Resolve a bank label only when the same company's STM identifies one account.
  Never borrow an account from another company with a similar holder name.
- THPAY and `( 0 ) ASKMEPAY` share ASKMEPAY identity. Preserve original BO labels.
- ASKMEPAY withdrawal was approved 19 December 2026. Its `username` is a
  merchant identity and must never be substituted for the customer or order ID.
  Read the exact `orderId` column (not `order_id` or `transaction_id`), exact
  amount excluding fees, SUCCESS status, and an inclusive three-hour window.
  Require exactly one eligible source row on each side. Duplicate candidates
  remain under review even when one timestamp is nearer. Preserve BO's member
  name/user for display and the order ID separately in match evidence.
- KBANK native PDF interest credits retain their printed amount, balance and
  deposit direction even when the debit-channel text is emitted first.
  Both workers compare OCR row coverage with the same physical native PDF;
  a smaller partial extraction must never be accepted as a complete statement.
- BONUS/CASHBACK/ADDCREDIT/AFF/CANCEL rows remain supporting evidence; they do not
  become cash transactions or cases. Unknown financial BO accounts remain visible
  waiting for their own statements.
- Web and Excel split bank deposit/withdrawal groups and retain every source row.
- The checklist starts with business date 2026-12-17 for 3NF only; earlier
  company history and missing-file checklists stay unchanged.

## Release

1. Run `npm test`, `npm run test:paused-result` and PDF parity checks.
2. Export the verified production auto and manual workers privately. Apply
   `scripts/patch-3nf-amb.mjs` to those exports; compare the graph, credentials and
   settings with the originals. Publish only the tested code changes.
3. Apply `supabase/20261218_3nf_amb_onboarding.sql`. It registers company/file
   metadata and relinks existing 3NF receipts without copying files, rewriting
   historical outcomes, granting user access or touching closed cases.
4. Verify company/rules, original mail/file IDs, parser receipts and run evidence.
   A local matching preview is not a stored production result or primary acceptance.

Customer workbooks, statements, actual transaction data, private workflow exports
and credentials must remain outside the repository.

## BO ถอนรูปแบบยอดขอถอน / ยอดสุทธิ / ยอดคืนเงิน

ไฟล์ BO ถอน W รองรับทั้งหัวคอลัมน์เดิม `Amount` และรูปแบบใหม่
`Requested Amount`, `Net Withdraw Amount`, `Refund Amount` ที่มีครบพร้อม
`Bank`, `Username`, `Date`, `Slip Date`, `Finance Type`.

- รูปแบบใหม่ใช้ `Requested Amount` เป็นยอดเปรียบเทียบ เพื่อคงกฎ
  AUTOPEER `Base Amount` เดิม เก็บยอดสุทธิและยอดคืนเงินแยกในหลักฐาน
  และตรวจว่ายอดขอถอนเท่ากับยอดสุทธิรวมยอดคืนเงินเป็นหน่วยสตางค์
- ใช้ทิศทางถอนจากชื่อไฟล์ W; `Wallet Type = CREDIT` ไม่ใช่ประเภทฝาก
  ใช้ Bank เป็นชื่อบัญชีบริษัท/PM และเก็บ Bank Account เป็นบัญชีลูกค้า
- คงกฎยูส/รหัสอ้างอิง ยอด และเวลา 3 ชั่วโมงเดิมทั้งหมด
- หัวตาราง AMB ที่คอลัมน์ยอดไม่ครบต้องหยุดที่ Quality Gate
  ห้ามใช้ตัวอ่านทั่วไปแทนและห้ามคาดเดาคอลัมน์ยอด
- ทดสอบทั้ง browser modules และ parser/matcher ใน workers ทุกฉบับด้วย
  `tests/three-nf-bo-withdraw-layout.test.mjs`. ข้อมูลทดสอบเป็นข้อมูลสมมติ
  และตัวติดตั้งแก้เฉพาะโหนด parser/matcher โดยคง graph และ settings เดิม

## BO promotion credits

An exact `( 0 ) TAKEPROMOTION` Bank label in a deposit file is supporting
evidence only when Finance Type is `TAKEPROMOTION`, Wallet Type is `CREDIT`,
Amount is positive and Date is valid. Preserve the source row and amount as
`xb_information`; exclude it from cash totals and reconciliation cases.
Missing Slip Date is allowed for this verified credit operation only.
A withdrawal, cash wallet, incomplete operation or similar provider name must
not be silently classified as promotion credit. Normal bank deposits still
require Slip Date.
