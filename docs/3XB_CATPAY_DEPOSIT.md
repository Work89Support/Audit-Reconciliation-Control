# 3XB CATPAY deposits

Applies to 3xbet_catpay(catpay)(P2P) deposits only.

- Provider status: successed only (case-insensitive, surrounding whitespace trimmed).
- customerId matches BO ยูสเซอร์.
- realAmount matches BO จำนวน.
- paymentTime matches BO เวลา using printed precision: exact seconds when both sources supply seconds; same minute when BO supplies minutes.
- Require all three fields. Do not fall back to requested amount, request/expiry time, reference or another user field.
- Keep repeated physical source rows distinct; ambiguous candidate pairs remain for review.
- Other providers and CATPAY withdrawals keep their existing rules.

The shared parser is embedded in both automatic and manual workers. Use scripts/patch-3xb-catpay-deposit.mjs for a narrow update of an existing reviewed workflow; it preserves all non-code settings and is idempotent. It changes only the normalizer and reconciliation modules.

Validation uses synthetic status, field-selection, identity, amount, time, scope and worker-parity tests. Updating this reader does not rerun or rewrite historical reconciliation results, sources or closed cases.
