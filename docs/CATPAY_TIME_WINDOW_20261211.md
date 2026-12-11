# CATPAY 3XB: configured time window

CATPAY deposits require customerId/User + realAmount/BO amount + paymentTime/BO time. Withdrawals require transactionId/BO code + transferredAmount/BO amount + updateTime/BO time. Only successed transactions are eligible. All identities, amounts, directions, companies and dates remain mandatory.

Compare the absolute timestamp difference against settings.toleranceDeposit or settings.toleranceWithdraw, inclusive. The normal production settings are 90 seconds for deposits and 180 seconds for withdrawals. Do not require the same minute, discard seconds, widen to the generic 600-second rescue window, or bypass reciprocal one-to-one uniqueness. A missing or invalid configured tolerance falls closed to exact time. JINLIPAY and other providers retain their existing rules.

Unmatched CATPAY rows record the specific failed condition in customerDetails.matchingCheck and the cause/detail fields: missing counterpart/identity/time, different identity/date/amount, time outside the actual configured limit, ambiguous candidates, or further review required. Only an actual measured difference greater than the configured limit may be described as exceeding time tolerance. Historical one-sided exceptions are not reclassified or recalculated for display.

Deploy the browser Engine and the guarded patch to the two existing Engine copies in approved automatic/manual worker paths. The patcher preserves workflow IDs, graphs, triggers, credentials and unrelated code, and rejects an unknown baseline. Do not activate archived worker copies or execute a worker as an installation check.

Deployment has no data migration or reconciliation trigger. Existing runs, amounts, closed cases, approvals and evidence remain untouched. The existing unresolved CATPAY withdrawal of 900 remains for review. Test with synthetic transactions only; do not regenerate historical case sets.

Validation: tests/three-xb-catpay-time-window.test.mjs covers browser and embedded worker copies, minute boundaries, deposit 90/91 and withdrawal 180/181 boundaries, custom/zero tolerances, identities/amount/date/scope checks, duplicate candidates, unchanged JINLIPAY, history-preserving UI/Excel projections and an unmatched synthetic 900. Run npm test and npm run test:paused-result before release.
