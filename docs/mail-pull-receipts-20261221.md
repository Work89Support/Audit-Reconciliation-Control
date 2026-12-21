# Verified mail pull receipts

A successful ingest subworkflow can return no output items. That used to stop the
parent workflow before its receipt summary and finalizer. Counting child output
items also confused message counts with output or attachment counts.

The parent now always continues after ingest, waits for it to finish, and reads
only the bounded candidate Gmail IDs from the existing mail/file registry. A
message is confirmed only when one matching sender batch has all declared files
with unique physical IDs, nonempty storage paths and positive file sizes.

The registry lookup executes once per request, even when the child returns multiple
items, so the same evidence is not repeated once per candidate message.
The receipt records distinct found/verified message IDs, the stored file count,
and verification failures. Missing storage proof or ingest/lookup errors produce
an error receipt. A full twenty-message page remains partial. This verification
step does not invoke intake, download attachments, or write reconciliation data.

Installation uses `patch-mail-pull-receipts.mjs` against a fresh workflow export.
Preserve its schedule, settings, credentials and ingest workflow reference, then
compare the exported draft before publishing. n8n may regenerate editor IDs and
layout while preserving the node parameters and named graph.

For an already-stuck request, finalize only after validating its exact original
request scope, claimed timestamp and stored message/file evidence. Use the
existing worker-authorized finalizer. Do not requeue it or replay intake. A
completed request must be a no-op on a repeated recovery attempt. Keep the private
request manifest outside the repository.

Validation: `node scripts/build-mail-intake-workflows.mjs`,
`node tests/mail-intake-control.test.cjs`, and
`node tests/mail-pull-receipt.test.mjs`. The receipt tests use synthetic records.
