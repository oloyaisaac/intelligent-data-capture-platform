# R01: coverage of the brief's §4 scope

§4 is the brief's "exact files and components to examine": 17 required reads and 8 violation scans. This
file is the audit of whether that scope was actually covered, run against the merged tip rather than
recalled. It exists because a review that claims scope coverage without checking is making an assertion,
and one claim in this table was **wrong in my earlier work until this check**.

Method: each required file was counted by citation across the evidence directory (`grep -l`), then the
files with thin citation counts were read again and cross-checked against the specific claim they support.
Absolute citation counts are a weak proxy — a file can be cited 15 times for one paragraph — so the
column that matters is the verdict, not the count.

## §4.1 — 17 required reads

| #   | File                                  | Cited in | Verdict                                                                                          |
| --- | ------------------------------------- | -------- | ------------------------------------------------------------------------------------------------ |
| 1   | `ARCHITECTURE.md`                     | 14       | Verified claim-by-claim (`architecture-doc-verification.md`); two stale statements routed to R20 |
| 2   | `DECISIONS.md`                        | 6        | All 34 decisions assessed (`adr-register.md`); T-08 citation check empty both ways               |
| 3   | `backend/src/index.ts`                | 15       | Bootstrap order, shutdown sequence (ARC-021, ARC-058)                                            |
| 4   | `backend/src/config.ts`               | 17       | Full environment contract; 50 keys, `ENVIRONMENT.md` omits 12                                    |
| 5   | `backend/src/services/container.ts`   | 19       | Composition root analysis (P5) including the 10 offline CLIs                                     |
| 6   | `backend/src/http/app.ts`             | 12       | Framework assembly, error handler, log redaction (`finding-validation.md`)                       |
| 7   | `backend/src/db/database.ts`          | 5        | The `Database` port; `driver` exposure (ARC-AC-21, 25 branches)                                  |
| 8   | `backend/src/db/index.ts`             | 15       | Driver selection and migration application (ARC-043)                                             |
| 9   | `backend/src/repositories/types.ts`   | 2        | Row types; read for the data-layer contract. Thin coverage, no finding depended on it            |
| 10  | `backend/src/realtime/hub.ts`         | 7        | Realtime port; optional `subscribe` → 501 (ARC-052, DEC-006)                                     |
| 11  | `backend/src/storage/index.ts`        | 15       | Storage port; filesystem-only (DEC-010), inventory bypass (ARC-AC-23)                            |
| 12  | `backend/src/ai/providers/types.ts`   | 2        | Provider port; read for ARC-015/ARC-049. Thin coverage                                           |
| 13  | `packages/connectors/src/contract.ts` | 5        | Connector port; in-process execution (ARC-014)                                                   |
| 14  | `packages/shared/src/index.ts`        | 15       | Public surface; release coupling (§8 Q6)                                                         |
| 15  | `packages/shared/package.json`        | 6        | `main`/`types` at source → build-time coupling                                                   |
| 16  | `tsconfig.base.json`                  | 8        | Path mapping; undeclared-but-resolvable aliases (ARC-047)                                        |
| 17  | root `package.json`                   | 6        | Workspace graph and script surface; also ARC-062–066                                             |

All 17 read. Two (#9, #12) had thin citation counts; both are now re-read with the reasoning on record in
`thin-read-closure.md`, and neither supports a finding that would change. Zero new findings — but the
re-read produced one thing worth keeping: an observation routed to R03 about JSON columns trusted on read.

## §4.2 — 8 violation scans, re-run at the merged tip

| #   | Scope                                                                      | Result                                                                                                                                                                                        |
| --- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `http/routes/*.ts` — SQL, business rules, direct `db` access               | **Clean.** No `db.`, no SQL, no `repositories.` outside service calls. The single `DELETE` hit is the confirmation string in `privacy-routes.ts:31`                                           |
| 2   | `services/*.ts` — raw SQL, `process.env`                                   | **Clean** for both (`final-sweep-1cf29cf.txt` and `layer-integrity-9ec567c.txt`: 0 outside `db/`/`repositories/`, 0 outside `config.ts`)                                                      |
| 3   | `repositories/*.ts` — business rules, HTTP concerns, role checks           | **Clean.** No `FastifyRequest`, `reply.`, or `roleAtLeast`. `marketplace-repo.ts` `permissions` hits are a column name, not an authorisation decision                                         |
| 4   | `packages/shared/src/**` — imports from `apps/*`                           | **Clean**, 0                                                                                                                                                                                  |
| 5   | `packages/connectors/src/**` — imports from `apps/*`                       | **Clean**, 0                                                                                                                                                                                  |
| 6   | `apps/desktop/src/**` — backend imports, Node built-ins in the renderer    | **Clean.** One `node:path` import, in `src/main/app-protocol.ts` — Electron's main process, which is correct. The renderer (`src/main.tsx` → `App.tsx`, `components/`, `pages/`) imports none |
| 7   | `apps/mobile/src/**` — imports from desktop/backend                        | **Clean**, 0                                                                                                                                                                                  |
| 8   | Every `apps/*` and `packages/*` manifest — directions, cycles, duplication | **Clean and acyclic:** backend → {connectors, shared}; desktop → shared; mobile → shared; connectors → shared; **shared → none**. No app→app edge at any level                                |

Note on scan 6: my first pass ran a `rg` that errored on the `tsx` file type and returned nothing, which
would have looked like a clean result produced by a broken command. Re-run with `-g '*.tsx'` it found the
one legitimate `node:path` import. A scanner that fails silently and a scanner that finds nothing are
indistinguishable in the output, which is why the result here is stated with the file and the directory it
is in, not just "0 hits".

## Does this change any conclusion?

No. Every scan was already reported clean in `layer-policy-review.md` and `ports-and-seams-completion.md`,
and re-running them confirms the same result at the merged tip. The value is that the residual gaps are now
named: two required reads have thin evidence support, and the only untested part of scan 6 is whether a
future refactor moves that `node:path` import from `main/` into renderer code — which no scan can prevent,
only a lint rule can.

## What is still not covered by anyone

§4.3 puts feature correctness, schema portability, API contract completeness and terminology accuracy out
of R01's scope, and those remain with R02, R03, R04 and R20. Passing this audit does not pass those
reviews. It says only that R01 read what its own brief told it to read.
