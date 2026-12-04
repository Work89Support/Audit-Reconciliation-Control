# Supplementary late BBL evidence in Audit sheets

The workbook previously read only the accepted run manifest, saved match evidence, and case bank fields. Late BBL rows and the immutable closure ledger are stored separately, so a closed case could still show an empty statement side and an outdated waiting-file banner.

A scoped, authenticated read-only RPC now returns successfully parsed late BBL rows plus closure links belonging to the selected current automatic/manual primary. Held source revisions, replacement sources, incomplete parsing, changed row evidence, foreign companies, stale runs, and foreign manual case sets cannot become display pairs. The existing company-access and Audit-role guards are retained.

The browser adds statement fields only to a closed case with its exact persisted closure link. Unlinked statement occurrences remain separate review rows; equal amounts, descriptions or missing times never infer a pair. Totals use physical source rows. BO rows without a confirmed link remain unresolved even when the statement file has arrived.

Web and Excel share the same row projection and include supplementary evidence separately from the original primary totals. The stale waiting-file banner is removed only for an account/direction with validated received evidence. Excel also includes an evidence ledger. A failed supplementary read stays visibly incomplete and blocks export until reloaded. Original files can be opened from the source-file list.

No reconciliation, parser, schedule, case state, stored amount, match count or accepted-primary row is changed by these reads or exports.

Validation: synthetic AT4/SK8 browser flows and actual XLSX downloads, repeated source values, exact stored links, zero guessed pairs, automatic/manual primary scope, malformed/stale evidence, unrelated waiting accounts, export failure state, and real ephemeral PostgreSQL authorization/read-only tests. Production source/closure counts and existing primary/closed-case fingerprints are checked separately; no real transaction fixtures are included in this repository.
