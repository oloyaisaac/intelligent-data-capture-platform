## Worktree follow-up overlay (not a re-baseline of the inventory above)

The inventory above is the historical source baseline, not a complete map of the current worktree. The
current delta adds these production modules and dependency edges:

- `apps/backend/src/http/metrics.ts` — HTTP exposition/rendering only; no database access.
- `apps/backend/src/repositories/metrics-repo.ts` — persisted job/extraction aggregate SQL behind the database port.
- `apps/backend/src/services/metrics-service.ts` — application boundary from the route to the metrics repository.
- `apps/backend/src/services/xlsx-writer.ts` — export serialization implementation.
- `apps/backend/src/services/container.ts` — composes one `MetricsService` with one `MetricsRepository`.
- `/metrics` in `http/app.ts` now authenticates/authorizes and delegates through `services.metrics`; a full-suite boundary regression caught direct SQL in the route, which was moved to the repository before the latest full Jest pass.

This overlay does not enumerate every modified existing module by semantic layer. The complete current path inventory is `current-source-module-inventory.md` (199 workspace source modules), and `current-layer-map.md` groups all 199 current modules by workspace and source directory; MFA policy, DSAR data coverage, worker claim fencing, OAuth refresh, document lifecycle, deployment and native platform build changes also modify existing paths. Current static import evidence is `working-tree-import-scan.txt` (199 source modules, 890 literal specifiers at its latest run). `current-criterion-revalidation.md` and `current-checklist-revalidation.md` assess the boundaries and residuals. No reviewer signature or gate outcome is implied.
