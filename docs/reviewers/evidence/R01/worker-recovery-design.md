# R01 worker recovery — open design work

This is an engineering proposal, not an approved design, complete implementation, or G1 sign-off.
See ARC-013 and ARC-021 in `findings.md`. P6 remains unmet.

## Observed failure boundary

`claimNext` atomically claims a queued job and increments its attempt. Previously startup requeued
claims based only on age, unable to tell a live worker from a dead one. Startup no longer does so:
crashed claims remain running until individually reviewed and requeued with all workers stopped
(`docs/worker-recovery.md`). This operational mitigation sacrifices automatic availability and
cannot prevent an incorrect operator decision or repeated external effects. The extraction start validates the
attempt under a job lock; the publication transaction guards job success and commits page text,
extraction, field and final document status together. Guarded final failure and document status also
commit together. Reprocess requests now lock the document, reject active extraction jobs, and
reserve the document, enqueue the job and audit atomically. A synthetic recovery regression that previously produced two
extractions now commits one, but still performs two OCR calls. OCR, billing, notifications and
retention purge are outside this publication transaction. The current claim code also serializes
new claims for distinct extraction jobs on the same existing document: it locks the candidate job
then the document and rechecks for a running extraction. SQLite uses its immediate write transaction;
PostgreSQL uses row locks and skips locked candidates. A blocked duplicate remains queued without
consuming an attempt, and unrelated runnable jobs can proceed. This assumes all workers use the
new protocol, the document exists, and the database is using its normal read-committed isolation;
it cannot repair already overlapping running jobs, stop an old worker, or enforce behavior of
out-of-band writers. Contending candidates may cause a poll to return no work until the next poll.
Concurrent review/reprocess interactions, ambiguous commit acknowledgement, process crashes and
overlapping deployments require further analysis and testing. The supported
single-worker topology reduces overlap but does not prove idempotence. A jobless document stranded
in `queued` or `processing` can now be explicitly reprocessed: the document lock serializes
concurrent requests, and the active-job check prevents re-enqueueing if work already exists. This
is not automatic crash recovery: jobs still marked `running` are considered active even if their
worker died, and old-binary or out-of-band writers that ignore the lock are not covered.

`worker-crash-process.test.ts` kills a real worker subprocess with SIGKILL after it enters the
SQLite publication transaction, then checks that page text, extraction and final status rolled
back. Startup leaves the interrupted claim running even after its timestamp is artificially aged;
the test explicitly requeues the attempt after the killed process exits. This covers one controlled
crash point and a synthetic OCR provider, not production operator controls, PostgreSQL process
crashes, external OCR cost, event persistence or all possible crash boundaries. On the current
worktree, `worker-stale-process.test.ts`, `worker-crash-process.test.ts`, and
`export-crash-process.test.ts` pass together (3 suites, 3 tests). The first checks a narrow two-process
stale-claim case; this result does not establish general exactly-once execution or provider-side
idempotency.

## Necessary design decisions before claiming P6

1. Define a durable claim identity, owner and monotonic fencing token; specify renewal, expiry,
   clock/DB-time assumptions, deployment overlap, startup and recurring recovery. A timeout or
   heartbeat alone cannot stop an old worker resuming after expiry.
2. Specify a transactional completion boundary. A conditional job-row check must be tied to the
   same database transaction as page, extraction, field, document and final-job state changes;
   row locking/order and stale-claim behavior need explicit SQLite and PostgreSQL designs. Respect
   review/approval and erasure races. Define which data is authoritative after partial failure.
3. OCR calls and other external effects cannot be rolled back with SQL. Define provider-supported
   idempotency keys or an explicit at-least-once/billing model; use an outbox or equivalent for
   durable notifications and connector effects. A fence checked only before an HTTP request does
   not prevent a paused process from sending after losing ownership. Purge/file deletion must have
   independently justified idempotence and protect retained/reused keys.
4. Plan schema migration, rolling upgrade behavior with old binaries, operational detection and
   cleanup of abandoned claims, per-attempt cost accounting, and a documented unsupported or
   fail-closed path when a required guarantee cannot be met.
5. Exercise both database drivers with deliberate barriers at claim, lease renewal, recovery,
   commit, review and side effects. Include separate processes, long live work, lost database
   connection, hard kill at each boundary, restart before and after grace, stale resume after
   reclaim, concurrent review, retry and duplicate external delivery. Assert actual durable effects,
   not just job status; run on real PostgreSQL CI and inspect limitations of any fake provider.

Operator-directed CLI requeues now require asserted operator and incident references and atomically
record a system audit with the guarded update. Failure injection and concurrent recovery tests cover
rollback and one audit for one update; the references are not authenticated identities, and callers
that use the lower-level repository directly or old binaries bypass the CLI. This does not establish
that a process is dead or that external effects will not repeat. The offline inventory is now
keyset-paginated beyond 1,000 running jobs, with read-only SQLite access and a PostgreSQL read-only
transaction for each list invocation. Pagination is not a snapshot across invocations and the
confirmation cannot stop writers. Synthetic tests do not prove production operator controls.

A named technical owner must choose and review the design, and evidence must demonstrate the stated
semantics. None of the above constitutes an owner-approved exception or independent reviewer sign-off.

## Two-process active-claim reproduction

`worker-stale-process.test.ts` uses two actual SQLite worker subprocesses and a paused synthetic OCR
provider. After the test artificially ages the first process's still-running job, the second worker's
startup formerly reclaimed it and performed OCR, causing two OCR calls and attempts. With age-only
recovery removed, the second worker no longer reclaims the claim; after the first resumes, the test
observes one extraction and one attempt. This focused safety regression does not establish safe
manual recovery, multi-worker operation, PostgreSQL behavior, real-provider billing, or general
crash safety. Running an old binary or requeueing a live job manually still bypasses the mitigation.
The same two-process test now also queues a distinct extraction for the document while the first OCR
is paused and confirms the second process leaves it queued with zero attempts. A separate in-process
worker test confirms one synthetic OCR and extraction, eventual duplicate-job completion after the
first publishes, and progress for an unrelated job. A PostgreSQL row-lock/barrier regression is
included for CI; neither test establishes production safety or exactly-once provider calls.

## Review and reprocessing: partial mitigation

The previously reproduced case opened an old review, paused a new OCR call, then rejected the old
review; the rejection changed the document to failed and the resumed job reported success without
publishing its result. The implementation now acquires the document lock for open, patch, approve,
reject and each bulk item. It checks the lifecycle state, active extraction jobs and latest extraction
under that lock; review writes and their audit are transactional. Reprocessing supersedes open
reviews in its transaction, so they stay invalid even if reprocessing fails before publishing a new
result. Review history is retained; `superseded` is a new review status. New reviews require a
completed, reviewable extraction; old review IDs return conflict. See `API.md` for changed behavior.

`review-reprocess-risk.test.ts` checks the original paused synthetic OCR case, queued/stale review
operations, failed reprocess, concurrent decisions and audit/write rollback. `postgres.test.ts`
contains a document-lock wait barrier exercising the stale decision check. These focused tests do not
prove rolling-upgrade safety, all review/erasure races, crash recovery, external sends/exports, or
event delivery. Approved-snapshot lookup now fails closed unless the document is currently approved,
not deleted, has no active extraction job, and the approved review refers to its latest extraction;
this prevents a duplicate preview from simply using an older approval after reprocessing. The check
is a point-in-time read: sends, previews and exports can still race with later reprocessing after that
read, and external effects cannot be rolled back. Those boundaries require separate review. Old
binaries and out-of-band writers do not use this lock protocol. P6 remains open pending design, broader evidence,
owner decisions and independent review.

## Retention scheduling and file failures: partial mitigation

Supported manual and maintenance scheduling now serialize on the organisation row and coalesce
queued or running retention jobs. Claims of distinct existing purge jobs also lock that row and
recheck for a running purge; waiting jobs do not consume attempts. A duplicate job can still run
later, and this does not fence pre-existing overlapping claims, manually recovered live work, older
binaries or external writers. Enqueueing no longer guarantees an additional pass if one is already
running: manual requests receive that job ID. SQLite service tests, a two-process SQLite enqueue
test, and PostgreSQL row-lock barrier regressions cover these narrow scenarios, not production
process crashes or side-effect idempotency. The SQLite process test exercises scheduling, not file
deletion or worker crashes.

The retention worker no longer treats a primary-file deletion failure or a known other-document/page
reference as success. It continues to other candidates, records only completed soft-deletes, and
fails the job for retry without logging the storage error. The remaining flaws are documented in
ARC-024: storage deletion and database writes are separate, sharing checks are not atomic, retries
can exhaust, old soft-deleted documents are excluded, and separate page files and retained database
rows are not purged. A queued/retried job or successful audit is not evidence of full erasure.
