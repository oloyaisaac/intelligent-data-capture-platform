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

The original P6 implementation run had **1085 passed, 42 skipped, 0 failed**. After the additional retry-key, database-clock and periodic-heartbeat tests in this follow-up, the current full suite has **1096 passed, 42 skipped, 0 failed**.

## What this does **not** do — P6 stays unmet as a gate

Stated plainly, because this is where an over-claim would be easy:

- **External effects are not generally exactly-once.** The worker now passes a stable key derived from
  the durable job ID to remote OCR, and the OpenAI-compatible cloud adapter sends it as `Idempotency-Key`.
  This can collapse retries only when the configured provider actually honors that header and retains
  keys for the retry window. Other providers may ignore it; no local fence can undo a request already
  accepted remotely. Storage deletion is idempotent. Uploads now derive the document/object ID from the
  organisation-scoped client idempotency key and accept a pre-existing object only after its content hash
  matches. A test simulates a process failure immediately after the object write and verifies the retry
  creates one object and one document. Clients must reuse the same upload key. Exactly-once remote OCR
  still depends on provider support; arbitrary cloud providers may ignore `Idempotency-Key`.
- **Recovery and heartbeat now use the database clock.** Staleness checks use DB-specific UTC timestamp
  expressions in SQLite and PostgreSQL, and heartbeat writes use the same clock. A separate app host's
  clock skew therefore cannot make a fresh heartbeat stale (covered by a test that moves `Date.now()` a
  full day forward). Database-server clock correctness remains an operational dependency.
- **Heartbeat is periodic during OCR.** The worker records a heartbeat every 30 seconds while the
  extraction pipeline is running, in addition to the initial heartbeat. A failed heartbeat is logged;
  later DB mutations remain fenced. Other future long-running job phases must use the same wrapper.
- **SQLite remains single-writer.** The fence is exercised on SQLite; the PostgreSQL concurrency tests run
  in CI but the same-attempt race is only proven there by the transaction tests, not by a two-process test.

Therefore P6 is recorded as **partial, improved** — not satisfied. Remote exactly-once still needs a
provider-specific contract for idempotency retention and error replay, and storage-backed effects need
generation/version semantics before they can be fenced across systems.

## Unresolved: one CI run failed at `Tests` and was not reproducible

On run `47864670322` the `Verify` job failed at the `Tests` step while every other step passed (audit,
typecheck, lint, formatting, contracts, legal, backup). A rerun of the same job **passed**, and the log
artifacts could not be retrieved from this environment (the logs API returned `EOF` repeatedly), so the
failing assertion is unknown.

What I can state from trying to reproduce rather than assuming:

- The full suite passed **3 consecutive times** locally, 1085 passed / 42 skipped each time.
- The new fencing suites passed **5 consecutive times** in isolation.
- The subprocess-based worker suites (`worker-stale-process`, `workers-process`,
  `worker-shutdown-process`) passed **6 consecutive times**.

So this is recorded as an **unresolved flake in CI**, not as a passing gate. It is plausibly the
process/timing style of the existing subprocess tests — they spawn Node children and wait on IPC with
timeouts — and there are known flakes in that family noted elsewhere in this project. I have not proven
that, and the record should not imply I have. Anyone re-running this should capture the `Tests` step log
first, because without it the failure is unattributable.

## Current-worktree revalidation overlay

The latest complete local run after the claim-fence and related worktree changes passed **141 suites / 1,106 tests, with 5 suites / 42 tests skipped** (`working-tree-jest.log`). `worker-claim-fence.test.ts` includes the same-attempt foreign-token rejection and fenced document publication scenarios described above. This improves local regression evidence but does not prove exactly-once remote OCR, external storage/database atomicity, production PostgreSQL race semantics, or operator recovery in a deployed topology. P6 therefore remains **partial, not passed**.
