# R01: adversarial validation of the register

A review that never re-checks its own findings is a list of assertions. One finding in this register was
already wrong once — ARC-060 was drafted HIGH and re-scored LOW after checking the service layer. That
prompted this pass: take the findings that assert a **current-state** defect, verify each against the
code or its own regression suite, and record what survives.

Baseline `9ec567c`. Result: **every current-state finding I re-tested survived**, one documentation defect
is now stated precisely, and one plausible finding was **refuted before anyone filed it**.

## Re-verified against source

| Finding | Claim                                                 | Verification                                                                                                                                                                                                                                                                                                                              | Verdict   |
| ------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| ARC-049 | Cloud OCR ignores the organisation's provider setting | `ai_provider` is read in `auth-repo.ts:23`, exposed and patched in `organisation-service.ts:65,86`, shown in desktop settings — and **never** consulted when constructing or selecting the OCR provider. `rg 'ai_provider' apps/backend/src` returns only storage/CRUD sites; no read in `ai/pipeline.ts`, `worker.ts` or `container.ts`. | **Holds** |
| ARC-051 | Upload rate limit is applied to pairing               | `pairingLimiter` is built from `RATE_LIMIT_UPLOAD_PER_MIN` (`container.ts:449`) and used at `pairing-routes.ts:14` keyed `pairing:${userId}`. The upload path (`document-routes.ts`, `document-service.ts`) references no limiter at all.                                                                                                 | **Holds** |
| ARC-055 | Update check reports success without checking         | `electron-main.ts:221-224` returns a constant `{ status: 'up_to_date' }` with no network call, manifest comparison or signature check.                                                                                                                                                                                                    | **Holds** |
| ARC-058 | One open SSE stream blocks shutdown                   | `realtime-routes.ts:76-82` registers `request.raw.on('close')` but never `reply.raw`/socket close, and `app.ts`/`index.ts` set no `forceCloseConnections`.                                                                                                                                                                                | **Holds** |

## Re-verified by running the findings' own regression suites

The connector, workflow and export findings (ARC-024 to ARC-039) each claim a specific defect _was_
reproduced by a named test. Those tests are the evidence, so I ran them rather than re-reading prose.

| Suites                                                                                                                                              | Tests | Result   |
| --------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | -------- |
| `connector-boundary`, `connector-config-risk`, `connector-throw`, `connector-success-boundary`, `connector-registry-error`                          | 9     | **pass** |
| `connector-mapping-collision`, `connector-required-mapping`, `connector-duplicate-safety`, `document-workflow-role-safety`, `export-cleanup-safety` | 17    | **pass** |
| `connector`, `connector-process`, `connector-legacy-errors`                                                                                         | 22    | **pass** |

13 suites / 48 tests green. These are _characterisation_ tests: several of them deliberately assert the
defect is still present (ARC-023's `connector-config-risk.test.ts` proves a synthetic token is stored and
returned in plaintext). A green suite therefore means "the registered behaviour is accurately described",
**not** "the defect is fixed". That distinction is the whole point of the register's "partially
remediated" status, and it is easy to misread.

## Refuted before filing: the SSE query-string token does not leak

`realtime-routes.ts:8-19` accepts an access token as a query parameter, because `EventSource` cannot send
headers. Query-string credentials normally leak through three channels — access logs, error logs, and
audit trails — so this looked like a probable finding.

It is not one, and the reason is deliberate design:

- **Access log** (`app.ts:94-102`) records `method`, `request.routeOptions.url` — the _route pattern_
  `/api/v1/events`, not the request URL — `status`, `durationMs`, `requestId`. The query string is never
  logged.
- **Error log** (`app.ts:139-149`) records `requestId`, `code`, `status`, `route`. Same pattern value.
- **Audit** — the route writes no audit row, and `actorFromQueryToken` audits nothing.
- The logger's `REDACTED_KEYS` (`logger.ts:18-19`) would redact a `token` key anyway as a second layer.

Measured, not assumed: an invalid-token request returns `401 UNAUTHENTICATED` with no token echo
(`two-replica-9ec567c.txt`, case 2). Recorded here so nobody re-opens it as a finding — and so the
_reason_ the mitigation works is on record, because "we use route patterns" is a property a future refactor
can silently lose.

## ARC-040 stated precisely: the example contradicts its own caution

The finding said documented workflow field paths do not match the evaluation context. That is correct but
vague. The specific defect is sharper:

| Location         | Content                                                                                                                                         | Reality                                                                                                                                                                                            |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `API.md:387`     | Example condition `"field": "total.amount"`                                                                                                     | `flattenFields` (`workflow-service.ts:604-621`) prefix-flattens the UDM, so a UDM `fields.total.amount.value` becomes the literal key `fields.total.amount.value`. `total.amount` matches nothing. |
| `API.md:396-398` | Caution: "The example's `total.amount` path does not currently resolve … evaluation flattens … under paths such as `fields.total.amount.value`" | Accurate — and it **contradicts the example nine lines above it**.                                                                                                                                 |

So the documentation knows the example is wrong and explains it rather than fixing it. A reader who
copies the obvious example gets a workflow that silently never fires — and the `always_ask` approval
policy in the same example means it may look like it is waiting rather than failing.

**Corrected text for `API.md:387`** (supplied here; R20 owns the edit):

```json
"conditions": [{ "field": "fields.total.amount.value", "operator": "greater_than", "value": 100 }],
```

with `API.md:396-398` reduced to a note that condition paths are the flattened UDM keys, since the
example would then be correct. Not applied by R01: `API.md` is a product document, R20 owns it, and the
review's job is to supply the corrected text — which the brief's `doc-drift.md` format explicitly asks
for.

## What this pass does not claim

It does not re-verify findings that depend on production data or history (existing connector secrets,
old soft-deletes, historical error text) — those cannot be validated from a clean checkout by anyone.
It does not check the two client-side findings with the same rigour; R09/R11 own that surface. And a
surviving finding is not an accepted one: no owner has reviewed any of this.
