# P6 — claim fencing (what was implemented, and what it does not cover)

P6 asks for "no duplicate work". The previous state was: age-only recovery had been removed because age
cannot prove an owner is dead, but **nothing replaced it**, so a stranded claim could only be recovered by
an operator using a repository that explicitly documented itself as "not a claim lease or a safety proof".
Two workers could also both believe they owned a job.

## What is implemented

Migration `018_job_claim_fence` adds three columns to `jobs`:

| Column         | Purpose                                        |
| -------------- | ---------------------------------------------- |
| `claim_owner`  | which process holds the claim (`worker-<pid>`) |
| `claim_fence`  | a token minted per claim; the claim's identity |
| `heartbeat_at` | last liveness signal from the owner            |

The contract is that **every mutation presents the fence**:

- `markSucceeded`, `markFailed`, `heartbeat` require `claim_fence = ?`
- `lockRunning` / `lockRunningRetention` require it before any destructive work
- `finishProcessing` / `failProcessing` require a live claim with that fence and attempt
- recovery (`requeueWithAudit`) **refuses** a row whose `heartbeat_at` is newer than a staleness window
  (default 120 s), and clears the fence when it does requeue

So there are two distinct protections, and they close different holes:

1. **No theft from a live worker.** Recovery cannot take a job whose owner is still heartbeating. Before
   this, the only guard was the operator's assertion that all writers were offline.
2. **No write from a superseded claim.** Once recovery clears the fence, a slow worker that wakes up
   cannot publish its result even if its attempt number matches.

## Evidence, including a negative test

`apps/backend/test/worker-claim-fence.test.ts` covers four cases: recovery-superseded completion, refusal
to recover a live heartbeat, a forged token at the same attempt number, and a superseded document publish.

The negative test matters more than the positive ones. Removing `AND claim_fence = ?` from
`markSucceeded` makes **`rejects a write from a different claim at the same attempt number` fail** and
leaves the other three passing. That is the honest measure of which protection is load-bearing:

- The attempt number alone already rejects the **recovery** path, because recovery resets the row to
  `queued`. That test therefore passes with or without the fence, and the test file says so rather than
  implying more than it proves.
- The fence is the only thing that rejects **two claims on the same attempt**. Without it, whichever
  process wrote last would win.

Full suite after the change: **1085 passed, 42 skipped, 0 failed.**

## What this does **not** do — P6 stays unmet as a gate

Stated plainly, because this is where an over-claim would be easy:

- **External effects are still at-least-once.** The fence guards database writes. An OCR call already sent
  to a cloud provider, or a file already written to storage, is not rolled back if the claim is recovered.
  `worker-recovery.test.ts` asserts `ocr.calls === 2` for that scenario, deliberately.
- **No distributed clock discipline.** `heartbeat_at` is written by the worker and compared to
  `Date.now()` on the recovering host. Two hosts with skewed clocks can disagree about staleness. A shared
  database clock (`current_timestamp`) would be the next step.
- **Heartbeat frequency is per-claim, not periodic.** It is refreshed around the provider call, not on a
  timer, so a job type added later that blocks elsewhere will look stale while alive. This is a design
  constraint, not a bug, but it is a footgun.
- **SQLite remains single-writer.** The fence is exercised on SQLite; the PostgreSQL concurrency tests run
  in CI but the same-attempt race is only proven there by the transaction tests, not by a two-process test.

Therefore P6 is recorded as **partial, improved** — not satisfied. R02/R07 still own the external-effect
half (idempotency keys for OCR calls, storage generation numbers), and that is where an exactly-once claim
could actually be earned.
