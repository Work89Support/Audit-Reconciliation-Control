# 3XB CATPAY withdrawals

For `3xbet_catpay(catpay)(P2P)` withdrawals, accept only `SUCCESSED` (case-insensitive, trimmed). Match `transactionId` to BO รหัส, `updateTime` to BO เวลา and `transferredAmount` to BO จำนวน. Do not use requested `amount` or subtract `fee`. Reject missing/invalid paid amount, nonpositive or fractional-cent amounts and invalid mandatory reference/time. Other statuses are excluded explicitly.

Keep the existing three-field, company/account/direction and one-to-one ambiguity guards. When both sources include seconds require the same second; when one supplies only minutes require the same minute. Do not round a neighbouring minute to force a match. Preserve every physical source occurrence and raw evidence. Deposits retain customerId/realAmount/paymentTime and successed-only; JINLIPAY withdrawals still accept SUCCESSED and PARTIAL.

Use `scripts/patch-3xb-catpay-withdraw.mjs` against current private automatic/manual workflow exports. It modifies exactly two embedded parser copies, preserves graph/settings/credentials/finish paths and rejects drift. Test exported candidates with `CATPAY_WITHDRAW_WORKFLOW=private.json node tests/three-xb-catpay-withdraw.test.mjs`. Publishing a reader does not rerun a company, promote a result or change/close an existing case. Keep real example rows and private exports outside the public repository.
