# R01 follow-up — current worktree is a new review target

**State:** in-progress evidence update only. This is not the independent architecture review, a completed checklist, or a G1/G8 decision. The historical R01 baseline remains `9ec567c988888024a32d6e820b0c9f0ec262076b`; the present worktree contains substantial source, test, deployment, CI, mobile-platform, and evidence changes beyond that baseline. The baseline report must not be represented as a review of those changes.

## Snapshot and method

At this snapshot, 58 tracked paths under `apps/` and `packages/` differ from `HEAD`; 40 untracked paths are also under those roots. The latter include platform/project files as well as source additions. The static TypeScript import scan walks tracked and non-ignored untracked files under workspace `src/`, and reports 199 TypeScript/JavaScript source files and 890 literal module specifiers after the metrics repository/service were added. Its transcript is `working-tree-import-scan.txt`. It finds zero resolved cross-app/package-to-app edges, zero Node/Electron imports in desktop pages/components/lib, one unresolved stylesheet import (not a TypeScript module edge), and two non-literal mobile dynamic loads. This remains a bounded static scan: it does not cover native/bundle resolution, tests/config, runtime behavior, or prove security.

R01 boundary spot-checks on current source:

- No `process.env` or `globalThis.process` reads were found under backend `src/` or package `src/`; the broader recursive grep also surfaced the optional MySQL integration test's environment controls, outside runtime source.
- No Fastify/HTTP imports were found under backend services.
- The first full test run exposed a new direct-SQL boundary regression in `http/app.ts` (the `/metrics` handler). Metrics queries were moved to `repositories/metrics-repo.ts`, wrapped by `services/metrics-service.ts`, and composed once in the container; the focused SQL-boundary, metrics and composition tests then passed (3 suites / 22 tests). This is an R01-relevant architecture correction discovered by the full-suite check.
- No SQL literals or direct `.query()` / `.execute()` calls remain in backend services or HTTP route files after that correction.
- The R01 finding-register validator passes internally: 55 unique findings across the concise register table and detailed sections, all 55 reconciled to completion-status severities and specialist handoffs, and 42 checklist rows. The validator was strengthened after the first run exposed that it counted only the 44 detailed section headings and silently omitted the 11 table-only findings. This validates register arithmetic/routing only, not the truth of the evidence or completion of R01.
- After the metrics-boundary correction, the full Jest suite passed: 141 suites passed, 5 skipped; 1,106 tests passed, 42 skipped. The complete runner transcript is `working-tree-jest.log`.
- Typecheck, lint, formatting, and `git diff --check` all passed after the correction and after the R01 evidence/validator updates.

## Architecture-impacting delta requiring review

The changed surface includes organisation MFA policy and auth enforcement; DSAR export and file retrieval; metrics and monitoring; Google Sheets OAuth refresh; document/extraction lifecycle and queue claim fencing/recovery; connector process isolation/runtime configuration; direct OOXML export; deployment/container privilege handling and production-readiness scripts; and Android/iOS native project/build configuration. These areas can affect R01's layer map, composition root, state inventory, process lifecycle, workspace graph, deployment assumptions and finding status. The baseline findings remain historical unless each claim is revalidated against this worktree.

## Follow-up progress and remaining R01 work

A current-worktree overlay now covers P1–P12 in `current-checklist-revalidation.md`; each ARC-AC-01…42 item is separately dispositioned in `current-criterion-revalidation.md`. Supplemental current layer inventory is in `current-layer-map.md` and process-state entries are in `current-state-delta.md`. P6 remains partial, P8 remains partial and its Compose smoke was not runnable locally, and P12 remains false on the still-open register. All 42 checklist criteria now have an individual current-worktree disposition in `current-criterion-revalidation.md`; several remain partial/unmet or depend on bounded evidence. The 55 finding dispositions have not all been independently revalidated against the delta. Specialist-owned implementation and evidence remain with their assigned review areas; accountable owners are still unassigned in the evidence.

Next steps are to:

1. Revalidate each finding marked current-version/resolved against the final changed source and update its disposition only with reproducible evidence.
2. Reconcile the remaining checklist rows and ADR/document claims on the stabilized full diff, keeping R20's API/document ownership boundary intact.
3. Obtain owner decisions/evidence for production/historical-data blockers and preserve P12 as failed until all HIGH findings are closed or have authorized, written, dated exceptions.
4. Request an independent architect to inspect the final reviewed commit and personally decide G1/G8. No author-side artifact can substitute for this sign-off.
