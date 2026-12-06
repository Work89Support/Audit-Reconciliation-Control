# BBL source order and unpaired statement review

Clockless AT4/SK8 BBL rows now use physical source-file/row order in the web and Excel account sheets. BO-only rows remain separate and chronological after the statement. Presentation never implies a pair.

The shared late-BBL resolver registers an open `missing_bo` review for an unpaired stored statement occurrence. Registration is append-only, requires a completed isolated base run and exact parsed stored evidence, and uses a unique file/row plus company/date/checksum/row ledger. Repeated processing, duplicate content and later closed reviews never create or reopen a case. Existing exact source cases are reused only after scope/amount/raw-row checks. Accepted runs, source rows, prior case state and resolution links are not rewritten. Managed/manual-primary scopes defer to the existing full manual review and acceptance path.

The existing authenticated read RPC returns persisted review cases in the same scope. UI hydration validates source identity and amount before exposing the existing case action; reads do not create cases. Both automatic and explicit retry processing use the shared database registration hook. An unprocessed registration remains eligible for the existing late-source queue.

A protected or closed BO candidate remains part of ambiguity checks. A single statement 100 with two BO 100 candidates is not forced onto the remaining open candidate when the other has been closed. Existing closed cases are not altered.

Validation: full `npm test`; source-order/render/export regression for both automatic and manual-primary views; ephemeral PostgreSQL tests of automatic/idempotent retry parity, distinct 0.01 occurrences, ambiguous 100 with a pre-closed candidate, exact old-case/run preservation, permissions, source revisions, running scopes, duplicate content and repeated migration installation. Synthetic data only in tests.

Deployment: install `supabase/20261206_late_bbl_review_cases.sql` and publish the shared web assets. The automatic and manual parser/matching modules remain unchanged; this fixes persisted presentation and post-read review registration. Existing dated files are registered explicitly through the guarded helper, not by rerunning a company or changing accepted matching results.

Follow-up validation: historical imports without a binary checksum retain that original null metadata. Review registration uses an explicitly labeled fingerprint of the complete stored parse, extracted text and file shape; altered evidence fails closed. Both financial Engine nodes now reject unequal same-day BBL amount multiplicities for AT4/SK8, including the full automatic/manual paths. Equal multiplicities and exact unique pairs remain supported. The older test that selected an arbitrary pair from unequal occurrences was replaced by assertions retaining both statement rows and the BO candidate. Production worker patches change only this guard, preserving private modules and orchestration.
