# MR9 MONOPAY withdrawal text codes

The withdrawal CSV can encode `transactionId` as an Excel text envelope such as `="0007654321"`. The strict MONOPAY matcher correctly refused that literal value when BO contained `0007654321`, but the reader had only unwrapped CELOX codes.

For MR9 MONOPAY withdrawals, unwrap only the exact `="..."` text envelope for both canonical reference fields. Retain leading zeros and original CSV cells in raw evidence. Empty wrapped codes fail the required-field check; formula expressions are never evaluated or loosely stripped. Deposit matching and every other provider/company retain their prior policy. Withdrawal amount, bank minute, transaction identity and reciprocal uniqueness remain mandatory.

The scoped deployment helper patches only the two embedded Formats snippets per production worker, including the older private CELOX branch, preserving every workflow connection, credential reference, parameter wrapper, setting and trigger. The browser reader and three checked-in worker definitions include the same behavior. Actual exported production worker modules are tested privately with synthetic transactions; no real transaction fixtures or production exports are added to the repository.

Validation covers wrapped/plain codes, leading zeros, raw evidence, empty codes, unsafe formulas, wrong amounts/minutes/identities, unchanged deposits, ambiguity, a BO-only residual retained for review, idempotent patching, preservation of non-code workflow fields, and executable normalizer/matcher tests for the browser, automatic and scoped manual paths. Live reconciliation uses the existing reviewed-result safeguards and retains original cases and evidence.
