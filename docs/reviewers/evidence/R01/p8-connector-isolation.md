# P8 — connector isolation: measured, not asserted

P8 asks whether connector execution is isolated. The production code already answers this honestly in
`apps/backend/src/adapters/connector-process.ts:4-6`:

> "Bounded one-shot subprocess transport. This is fault containment infrastructure, NOT a sandbox: the
> child has the same OS privileges as the parent and may access files or the network directly."

What was missing was measurement. `apps/backend/test/connector-isolation-inventory.test.ts` now runs an
adversarial child (`test/fixtures/connector-p8-probe.js`) that reports what it can actually reach. Every
test **passes by asserting the exposure**, because an inventory that lists only the controls is not an
inventory.

## What the child can do (measured, PID-level facts)

| Property                  | Measured                                                                                             | Consequence                                                                           |
| ------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Environment               | **0 variables** inherited (`env: {}` works)                                                          | A leaked `JWT_SECRET`, `DATABASE_URL` or provider key is not visible to the connector |
| OS privilege              | uid `1001` = parent uid `1001` (`sameUidAsParent: true`)                                             | Same privilege as the API process; no privilege boundary                              |
| Read host files           | **yes** — read `connector-process.ts` (4233 bytes)                                                   | Any file the API can read, including a SQLite database and its own source             |
| List directories          | **yes**                                                                                              | Full source-tree enumeration                                                          |
| Write outside its own dir | **yes** — wrote and removed a file in `/tmp`                                                         | Can overwrite or remove host files the API user can write                             |
| Outbound network          | **yes** — `net.connect` succeeded in attempting a connection                                         | Can exfiltrate, phone home, or reach internal services                                |
| Working directory         | **the parent's cwd** (`/home/user/intelligent-data-capture-platform`)                                | Not confined to a scratch root                                                        |
| Signal the host           | **yes** — already proven by `connector-process-security.test.ts` (the victim host dies with SIGTERM) | A malicious connector can terminate the process that supervises it                    |

So the honest statement of what the subprocess buys is **fault containment and resource bounding**, not
isolation:

- a crash, hang, malformed output or output flood ends that child and not the API
- concurrency, input size, output size and wall-clock time are bounded
- the connector's `logger` is a no-op, so connector-controlled diagnostics cannot reach the host log
- nothing in the parent's environment is reachable

None of those are confidentiality or integrity controls. A connector that is malicious rather than merely
buggy has the same powers as the API process.

## Why this matters for the gate

The connector surface is the only place in the product where third-party-authored code runs. The
architecture's current answer is a trust statement, not an enforcement mechanism: first-party connectors
plus a code-review gate. If a marketplace connector ever executes in this process tree, P8 fails outright,
because the isolation being relied on does not exist.

That makes P8 **unmet**, and the remaining work is infrastructure, not code in this repository:

1. Run connectors as a distinct OS user (`uid`) so file reads and writes are mediated by the filesystem.
2. Restrict network egress per child — a network namespace, or an allowlist proxy.
3. Drop capabilities and apply a seccomp profile so `kill()` on the host is not available.
4. Mount only a scratch directory, so "read the database file" stops being possible.

Each of those is a deployment concern (container manifests, systemd units, or a sandbox runtime). R15 and
R07 own that; writing a `seccomp` profile into this repository without a deployment to apply it would be
evidence theatre, which is why it is not done here.

## What was verified about the transport itself

Independent of the exposure above, these properties do hold and are tested:

- `env: {}` genuinely empties the environment (asserted at `count === 0`, so a future Node default that
  repopulates it will fail the test rather than silently weaken the boundary).
- The child is spawned `detached` on POSIX with `stdio: ['pipe','pipe','ignore']`, so its stdout flood
  cannot corrupt the protocol and its stderr cannot reach the API log.
- A hung child is killed after `timeoutMs` and its concurrency slot is released only when the OS reports
  the process closed — the slot is not freed on the JS-level rejection, which is the correct choice
  because a killed process may still be shutting down.

## Residual risk, stated plainly

If a connector is buggy **and** hostile, it can read the database, read the environment of any file on
disk, and kill the API. The only control preventing that today is that connectors are first-party and
reviewed. That is a supply-chain control, not an architectural one, and P8 should not be recorded as
satisfied on the strength of it.
