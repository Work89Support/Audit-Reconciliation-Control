# Late BBL queue isolation

When a completed primary receives an additional BBL statement, ingestion must keep that primary and leave the file for the dedicated late-BBL resolver. It must not manufacture a full-company retry. A failed late statement remains reviewable; after a successful retry the read/error counters are refreshed before checking current open cases.

The migration patches five existing functions with explicit anchors and aborts if the expected definitions are absent. Reapplying it is safe. The exact one-to-one matcher, case reservations, source-line evidence, primary-result checks, worker leases, manual scope holds, explicit retries, schedules and permissions remain in force. Date/amount/account validation also uses explicit character classes to avoid the former escaped-regex error. Installation changes function definitions only.

## Validation

A rollback integration probe passed these ten scenarios on 4 December 2026:

- New unparsed BBL: source receipt, refresh, dispatcher and late resolver routing, for AT4 and SK8.
- Unreadable BBL remains reviewable without a full rerun or case closure, for both companies.
- Successful retry refreshes read/error counters without replacing the primary, for both companies.
- A non-BBL receipt retains its existing review/requeue behavior.
- Explicit operator retry remains outside late-BBL isolation.
- An active worker lease is preserved.
- Already handled BBL evidence is idempotent.

All primary-run contents, total case count and evidence-link count were unchanged. The migration was applied twice within the rollback probe. Synthetic sources and every test mutation were rolled back.

`tests/late-bbl-overlay-queue.integration.sql` repeats the behavior tests after installation using existing handled AT4/SK8 BBL fixtures, with a configurable business day. Run only in an owner-controlled SQL session. It ends with `ROLLBACK`; do not change that to `COMMIT`.

The full-reconciliation dispatcher remains `UBddGOySmAWzCgTu` at 08:00/19:00 Bangkok. The late resolver remains `SvpSlxpjClQLXnWx` at 11:00 Bangkok, with its existing manual trigger available for an authorized immediate run. Files arriving after that scheduled check wait for its next execution; this change does not add a new timer. Unreadable or ambiguous evidence remains for Audit.
