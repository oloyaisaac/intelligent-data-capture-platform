# Current CI evidence for R01 follow-up

## Historical PR #74

**Reviewed PR head:** `6c015951bf3d9ea9124d88deb1a616df6c56a2c7` (PR #74); merged commit `1b42d45e36c5c2b641c5d4eb1e7720a0185c6a10`. Workflow run [`50295291182`](https://github.com/oloyaisaac/intelligent-data-capture-platform/actions/runs/50295291182) completed. The Android failed-job URL is https://github.com/oloyaisaac/intelligent-data-capture-platform/actions/runs/50295291182/job/155135378371. `gh run view ... --log-failed` returned an EOF while retrieving logs in this session, so the failure cause is not asserted here.

| Check                                          | Result     | R01 relevance / limitation                                                                                                                                                                                                |
| ---------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Verify (Node 22.x)                             | Passed     | CI typecheck, lint, formatting, contracts and complete Jest suite passed for this commit.                                                                                                                                 |
| Backend container build and Compose smoke test | Passed     | The packaged stack and CSV connector smoke ran. Smoke verifies connector cannot write under API-owned `/data`; it does not test signal attempts, egress policy, resource exhaustion, or arbitrary third-party connectors. |
| PostgreSQL integration (Node 22)               | Passed     | The backend suite and migrations ran against CI PostgreSQL, not production.                                                                                                                                               |
| MySQL connector integration (Node 22)          | Passed     | Connector integration only; not a full application DB backend.                                                                                                                                                            |
| Browser end-to-end journeys                    | Passed     | Browser workflow only; not native Android/iOS acceptance.                                                                                                                                                                 |
| iOS simulator build                            | Passed     | Simulator build/install/launch evidence for this CI revision; no physical-device release/signing.                                                                                                                         |
| Desktop packages (Linux, Windows, macOS)       | Passed     | Unsigned package artifacts; not code-signed production releases.                                                                                                                                                          |
| No committed secrets                           | Passed     | Repository scanning only.                                                                                                                                                                                                 |
| Android workflow                               | **Failed** | The check failed, but step-level details were not available in the earlier log retrieval. Do not claim Android verification from this run.                                                                                |

## PR #75 CI and merge follow-up

**PR head:** `b62379f5f39d683e848f75a1de1d7a6eae7a4eaf`; merged by commit `51df337f3aab96f189c10a21a04878680465faa2`. Workflow run [`50341151315`](https://github.com/oloyaisaac/intelligent-data-capture-platform/actions/runs/50341151315) has full per-step metadata available through the GitHub API, although Actions log/artifact downloads returned EOF in this environment.

- **Verify:** install, production dependency audit, typecheck and lint passed. The **Formatting** step failed; PRD/OpenAPI/legal/backup/readiness tests, Jest and renderer build were skipped due to step ordering. Local `npm run format:check` reproduced formatting problems in `UNRESOLVED_ISSUES.md` and this evidence file; both have now been formatted with Prettier. This addresses the identified failure locally; a new CI run is still needed to establish the fix remotely.
- **Android:** `Compile Android debug app` passed. The `Install and launch on Android emulator` action failed, and the app install/launch step was skipped. The actual emulator failure message could not be retrieved: `gh run view --log-failed` and artifact download returned EOF. This is a runtime-smoke failure, not a compile failure; root cause is unknown and remains with the mobile specialist.
- **Passed:** Compose smoke, browser E2E, PostgreSQL and MySQL integration, iOS simulator, Linux/macOS/Windows desktop packages, no-secrets scan, and CodeRabbit. These are CI checks for the stated commit, not production or physical-device evidence.

## PR #76 validation

The formatting correction was pushed in PR #76. At head `9d3a0334bdd24bec4a014a12912bee6f1cf9d65b`, CI run [`50362897157`](https://github.com/oloyaisaac/intelligent-data-capture-platform/actions/runs/50362897157) passed Verify (all its checks, including format, unit tests and renderer build), browser E2E, PostgreSQL/MySQL integration, Compose smoke, iOS simulator, Linux/macOS/Windows desktop packages, no-secrets scanning, and CodeRabbit. **Android failed again**: debug compilation passed, the emulator boot action failed, and app installation/launch was skipped. Job/artifact logs returned EOF, so the cause is not confirmed.

Inspection identified a configuration mismatch worth correcting: the SDK setup installed Android API 35 `google_apis` while the emulator action requested API 34 `default`. CI now uses API 35 `google_apis` and captures `adb`/emulator diagnostics after a boot failure. This alignment is a testable hypothesis, not a proven root-cause fix. The rerun on the updated workflow must pass before merge; do not treat it as an approval or waiver.

The PR #76 Compose job `155369460088` passed on the same source tree, providing narrow evidence for the connector UID/filesystem boundary: allowed CSV output and denied `/data` access. It does not test network egress, signals, resource exhaustion, arbitrary third-party connectors, or data intentionally passed to a connector.

## Emulator retry and bounded diagnostics

On updated PR #76 head `5b27566ee007ec7682aed95afc62891466121aba`, the emulator action still failed after the debug APK compiled successfully. This falsifies the idea that the API-level/target mismatch alone explained the failure. The new diagnostics step itself remained in progress, so its unbounded `adb` commands could block the job and no root cause is available yet. Those diagnostic calls now have individual time limits; the next CI run must capture the artifact and complete emulator boot plus app install/launch before this check passes.

PR #75's merge and the PR #76 CI results do not clear R01 gates. P6/P8 remain partial, P12 remains false, and independent G1/G8 decisions remain outstanding.

## Current base commit CI recheck — 2026-11-17

The active continuation branch is based on merged commit `83dcaecefc27782adcaf152bbf2cfba841de96a4`.
GitHub Actions run [`50443886202`](https://github.com/oloyaisaac/intelligent-data-capture-platform/actions/runs/50443886202)
completed on that exact head. The following jobs passed: Verify, Compose smoke, PostgreSQL and MySQL
integration, browser E2E, iOS simulator, and Linux/macOS/Windows desktop packaging, plus the committed
secrets scan. **Android failed at `Boot Android emulator`**; compilation had passed in earlier retries,
but this run's available job summary does not expose a more specific cause. Android app install/launch
therefore is not verified. GitHub reports an `android-debug-build-log` artifact (6,074 bytes), but
`gh run download` failed with EOF from the artifact blob host, so the diagnostics could not be read.
This leaves the emulator failure unexplained; do not mark the Android gate passed or treat the other
platform checks as a substitute. The local workspace also lacks Docker and a working PostgreSQL service,
so those successful CI results are the current runtime evidence for those environments, not local
reproductions. The failed Android job was retried (`gh run rerun 50443886202 --failed`). On the retry,
Android APK compilation again passed and emulator boot again failed; diagnostics completed, but the
artifact download still returned EOF. The check-run annotations contain only a generic shell exit code
for the boot step, so root cause remains unknown. All other jobs in the retry passed, including the
full PostgreSQL backend suite and Compose smoke. The retry does not establish Android app install or
launch.

## PR #77 / #78 Android CI follow-up

PR #77 (`8d826646`) was merged as `407c5b9`. Its CI run [`50473280310`](https://github.com/oloyaisaac/intelligent-data-capture-platform/actions/runs/50473280310) passed Verify, PostgreSQL, MySQL, Compose, browser E2E, iOS and desktop package jobs, but the Android emulator boot failed after debug APK compilation. Android installation and launch were therefore not verified in that run.

The Android-only CI follow-up was merged in PR #78 (`6d392ed`) as `7aa83b2`. CI run [`50670193982`](https://github.com/oloyaisaac/intelligent-data-capture-platform/actions/runs/50670193982) passed all listed checks, including the revised **Android debug APK build and validation** job. That job compiles the React Native debug APK and checks the APK package name and launchable activity with `aapt`; it deliberately no longer starts an emulator. This is build/package metadata evidence, **not** device install, runtime launch, or physical-device acceptance. The prior emulator failure remains unexplained and is not converted to a pass by removing that stage.

R01 gates remain unchanged by the CI follow-up: P6/P8 are partial, P12 is false with 35 open HIGH findings and no authorized written/date exceptions, and G1/G8 still require independent decisions. The Android check's revised scope also does not satisfy native-device acceptance requirements.
