# R01 continuation evidence — 2026-11-17

## Scope and branch

The R01 source and implementation work from PR #74 is already merged at `1b42d45e36c5c2b641c5d4eb1e7720a0185c6a10` (head `6c015951bf3d9ea9124d88deb1a616df6c56a2c7`). This continuation records local validation and gate limitations; it is not a new R01 approval. The active branch for this continuation is `arena/eff218f9-intelligent-data-capture-platf`; earlier PR #76 CI observations below are historical evidence from a different branch, not current-branch checks.

## Validation evidence

- `npm run verify` passed in the local workspace: typecheck, lint, PRD/API/packaging/legal/backup checks, and Jest (141 suites passed, 5 skipped; 1,106 tests passed, 42 skipped). It does not prove Docker privilege boundaries, live vendor behavior, production execution, or native device/release acceptance.
- `npm run test:unit -- --runInBand` passed (136 suites, 969 tests passed; 5 suites and 42 tests skipped).
- `npm run test:production-readiness` passed its four fail-closed behavior tests. `npm run test:extraction-benchmark` passed two utility tests; no representative extraction corpus was evaluated.
- `npm run review:r01` passed register consistency: 55 unique findings (0 CRITICAL, 35 HIGH, 18 MEDIUM, 2 LOW), all routed, and 42 checklist rows. `git diff --check` passed. These do not establish independent approval or prove each finding's current validity.
- Packaging configuration validation passed for Windows, macOS, and Linux targets.
- The Playwright accessibility test is included in CI's E2E command. The PR #75 E2E job passed; local rerun remained unavailable because this workspace has no Playwright Chromium binary.
- `npm audit --omit=dev --audit-level=high` returned 0 production dependency vulnerabilities; full `npm ci` reported 32 audit findings (30 moderate, 1 high, 1 critical), including development/tooling dependencies.
- **Current-branch rerun (2026-11-17):** after a clean dependency install (`npm ci --ignore-scripts --no-audit --no-fund`), `npm test -- --runInBand` passed 141 suites / 1,106 tests; 5 suites / 42 tests were skipped. Jest emitted existing React `act(...)` and JSDOM navigation console warnings in the desktop suite, plus ts-jest isolatedModules deprecation and Node SQLite experimental warnings. The run does not cover Docker isolation, PostgreSQL runtime in this environment, live vendors, production data, or independent acceptance. Focused connector/worker recovery tests also passed (17 tests); crash/recovery suite rerun passed (3 tests).

## Corrected high-issue register entries

`UNRESOLVED_ISSUES.md` metadata now identifies the active branch and audit date. Four entries are marked DONE with scope limits: MH-01 (multi-platform package targets are statically configured), MH-25 (`/api/v1/metrics` implemented and tested), MH-28 (SQLite/document backup tooling exists; no production drill is claimed), and MH-34 (axe-core WCAG smoke test is wired into E2E; not comprehensive acceptance). `npm run production:readiness` remains blocked by 31 other deployment HIGH items and the R01 P12 condition.

## Gates and external dependencies remain open

- **P6 partial:** fenced database claims, DB-clock heartbeats and stable idempotency keys reduce duplicate effects. Generic remote exactly-once behavior still depends on provider contracts and cross-system semantics.
- **P8 partial:** separate connector UID/GID and Compose filesystem boundaries are implemented. Docker is not installed locally, but the PR #76 CI Compose smoke passed on the same source tree (job `155364542200`), verifying allowed CSV output and denial of `/data` access. Egress remains available and the smoke does not prove a full sandbox.
- **P12 false:** the R01 finding register still contains 35 HIGH items and no authorized written/date exceptions. The independent architect must assess findings and any permitted exceptions.
- **G1/G8 unsigned:** the independent architect and appropriate independent test/release authority must review the final evidence and record decisions. This agent cannot provide those attestations.
- PR #75's CI had a formatting failure and an Android emulator launch-stage failure. The formatting problem was reproduced locally in `UNRESOLVED_ISSUES.md` and `current-ci-evidence.md`, fixed with Prettier, and both local `npm run format:check` and PR #76's remote Verify job pass. On PR #76 head `9d3a033`, all CI jobs passed except Android: APK compilation passed, but emulator boot failed. The next retry at `5b27566` still failed in emulator boot despite aligning the API/image settings, so that mismatch alone was not the root cause. Its diagnostic step then hung on unbounded `adb` calls. Those calls are now time-limited; another CI rerun must complete boot and app launch before merging. Logs/artifacts remain unavailable. See `current-ci-evidence.md`.
- Historical PR #74 CI also had an Android check failure; see `current-ci-evidence.md`.
