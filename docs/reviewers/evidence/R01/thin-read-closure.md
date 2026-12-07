# Files read for the §4.1 "thin coverage" audit

`scope-coverage.md` recorded two required reads with thin citation support: `repositories/types.ts` and
`ai/providers/types.ts`. Both were re-read at commit `ee6efb8` to close that gap. This is what they carry.
Neither changed an existing conclusion; one interaction is worth routing and is recorded in `findings.md`
as an **observation, not a finding**, with the reasoning stated.

## `repositories/types.ts` — 25 row interfaces, 332 lines

The data-layer contract: 25 `export interface *Row` types, every field exposed as a primitive. Three
structural properties matter to an architecture review:

1. **JSON lives in `TEXT`.** Seven columns carry serialised JSON typed as `string`:
   `OrganisationRow.settings:18`, `ConnectorRow.config:182`, `MappingProfileRow.field_map:197`,
   `MappingProfileRow.duplicate_keys:199`, `JobRow.payload:237`, `AuditLogRow.metadata:257`,
   `TemplateRow.fields:266`, `TemplateVersionRow.fields:279`. The serialisation boundary sits inside the
   repository interface, so the row type cannot express what the column means.
2. **39 `*_at` fields are typed `string`, not `Date`.** Consistent with the `Database` port returning driver
   rows verbatim (`ARC-AC-21`), and deliberate: it keeps the port free of a date parser and survives the
   SQLite/Postgres split. A finding would be noise.
3. **Booleans are `number`.** `learning_opt_in: number` (`:16`, with the REV-002 rule in a comment),
   `enabled`/`matched` compared via `Number(x) === 1` in `workflow-service.ts:630,647`. This is the SQLite
   affinity leaking into the contract — but it is _uniform_, so it does not create the class of bug where
   one driver returns `true` and another `1`.

### How the JSON-in-TEXT boundary is actually handled

15 sites call `JSON.parse` on a row column. I classified each by whether the enclosing scope validates:

| Site                                               | Guard                                                       |
| -------------------------------------------------- | ----------------------------------------------------------- |
| `review-repo.ts:135,136,176`                       | parsed as `unknown`, validated before use                   |
| `connector-config.ts:32` (`decodeConnectorConfig`) | `isRecord` + encryption-marker checks, throws on unreadable |
| `connector-config-migration.ts:28-40`              | via `decodeConnectorConfig`                                 |
| `connector-service.ts:333,582`                     | within `toConnectorDto`, guarded                            |
| `organisation-service.ts:175` (`auditLog`)         | **cast to `Record<string, unknown>`, no validation**        |
| `connector-service.ts:711,713` (`toMappingDto`)    | **cast to `unknown` / `string[]`**                          |
| `workflow-service.ts:628,629` (`toDefinition`)     | **cast to `WorkflowDefinition['conditions'/'actions']`**    |
| `workflow-service.ts:645,646` (`toRun`)            | **cast to `unknown[]` / `string[]`**                        |

**8 of 15 are unguarded casts.** The obvious reading is a defect, and I nearly filed it as one. It is not,
and the reason is the more useful finding:

**All 30 writes into these columns go through `JSON.stringify` in the repositories** — `rg` over
`repositories/*.ts` returns 30 `JSON.stringify` calls and **zero** direct assignments of caller input to a
JSON column. So malformed JSON cannot be introduced through the application, and a `SyntaxError` at parse
time would require out-of-band tampering of a local SQLite/Postgres file. The unguarded casts are a
defensive-coding gap, not a reachable failure.

What _is_ reachable is subtler and is not parse-related: the writes are validated at the API boundary, so
a cast cannot widen at runtime — but a **migration or manual repair** that rewrites `workflow_runs.actions`
would bypass the schema check and then be trusted by `toRun`. That is a future risk held by whoever owns
migrations (R03), not a present defect.

Recorded as an observation so the reasoning is auditable and nobody re-files it as a discovery. Two files,
one conclusion: the boundary is enforced on write, unenforced on read.

## `ai/providers/types.ts` — the AI port, 49 lines

`OcrProvider`/`ExtractionProvider` with `OcrResult { text, words, provider, modelVersion?, latencyMs,
costMicros }`, plus `ProviderUnavailableError`. Two properties that hold:

- **No vendor types leak through the port.** The header comment's rule ("nothing outside this folder may
  import a provider SDK") is structurally true: the interfaces mention only `Buffer`, `Logger`,
  `DocumentType` and primitives. Two implementations — `TesseractProvider`, `CloudVisionProvider`.
- **Provider selection is centralised** in `container.ts:119-126`, not scattered.

### The cost-control claim, checked because "budget" invites it

The names suggest a spending cap. They are not one, and the code says so:

- `AI_MAX_COST_MICROS_PER_DOC` (`config.ts:67`) is a **warning threshold**. `cloud.ts:108` logs
  `warn('estimated cloud AI cost exceeded…')` **after** the request returns; `cloud.ts:19-20` states it is
  "not a spending ceiling: the provider request may already have incurred costs".
- The real limits are _invocation_ caps — `AI_MAX_REMOTE_CALLS_PER_DOC` / `_PER_ORG` — enforced with a
  durable reservation before the provider call (`worker.ts:296-318`, `remoteOcrBudget.reserve`), committed
  in the same transaction as the job lock.

**No defect.** The names mislead a reader who does not read the docstrings, and the docstrings are correct.
Filing this as a finding would have been a false positive of exactly the kind this evidence base keeps
having to correct — a name that sounds like a guarantee, read as one.

## Net effect

Zero new findings from either file. Both are now covered with reasoning on record rather than a citation
count, which is what `scope-coverage.md` promised. The only actionable text is for R03: _the read path
trusts JSON columns that the write path always serialises — so any migration that rewrites them owns that
invariant._
