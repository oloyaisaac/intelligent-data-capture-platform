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

## PR #76 validation rerun

The formatting correction was pushed in PR #76 at head `7b9372f20f639d9d1e7ccca810aaed801f2358e3`. CI run [`50361527000`](https://github.com/oloyaisaac/intelligent-data-capture-platform/actions/runs/50361527000) subsequently passed Verify, browser E2E, PostgreSQL and MySQL integration, Compose smoke, Linux and Windows desktop packages, and no-secrets scanning. At the latest status check, Android, iOS simulator and macOS package jobs were still pending; do not report the whole run as complete. Compose job `155364542200` passed, providing current-source privilege-boundary evidence within the smoke's narrow scope.

The merge of PR #75 does not clear R01 gates. P6/P8 remain partial, P12 remains false, and independent G1/G8 decisions remain outstanding. The remote Verify pass confirms the formatting fix; Android runtime validation and remaining pending jobs still need their own outcomes.
