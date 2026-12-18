# Current CI evidence for R01 follow-up

**Reviewed PR head:** `6c015951bf3d9ea9124d88deb1a616df6c56a2c7` (PR #74); merged commit `1b42d45e36c5c2b641c5d4eb1e7720a0185c6a10`. Workflow run [`50295291182`](https://github.com/oloyaisaac/intelligent-data-capture-platform/actions/runs/50295291182) completed. The Android failed-job URL is https://github.com/oloyaisaac/intelligent-data-capture-platform/actions/runs/50295291182/job/155135378371. `gh run view ... --log-failed` returned an EOF while retrieving logs in this session, so the failure cause is not asserted here.

| Check | Result | R01 relevance / limitation |
|---|---|---|
| Verify (Node 22.x) | Passed | CI typecheck, lint, formatting, contracts and complete Jest suite passed for this commit. |
| Backend container build and Compose smoke test | Passed | Stronger than local source-only review: the packaged stack and CSV connector smoke ran. Smoke verifies connector cannot write under API-owned `/data`; it does not test signal attempts, egress policy, resource exhaustion, or arbitrary third-party connectors. |
| PostgreSQL integration (Node 22) | Passed | The backend suite and migrations ran against CI PostgreSQL, not production. |
| MySQL connector integration (Node 22) | Passed | Connector integration only; not a full application DB backend. |
| Browser end-to-end journeys | Passed | Browser workflow only; not native Android/iOS acceptance. |
| iOS simulator build | Passed | Simulator build/install/launch evidence for this CI revision; no physical-device release/signing. |
| Desktop packages (Linux, Windows, macOS) | Passed | Unsigned package artifacts; not code-signed production releases. |
| No committed secrets | Passed | Repository scanning only. |
| Android debug build | **Failed** | Concrete current release blocker. See the workflow job logs/artifact; do not claim Android build/install verification. |

This run proves the listed CI jobs on the specified commit only. It does not make R01 complete, clear P12, or replace owner/independent review. The failed Android job remains a platform issue for its specialist owners; R01 records its architectural/release consequence rather than claiming a device release.
