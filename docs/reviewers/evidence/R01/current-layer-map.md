# R01 current-worktree layer map supplement

**Snapshot:** HEAD 9ec567c988888024a32d6e820b0c9f0ec262076b plus present non-ignored workspace files. This supplements historical `layer-map.md` and is a path-to-layer inventory, not proof that dependency direction or runtime behavior is correct.

Dependency rule: renderer/mobile call the backend over client APIs; backend HTTP adapters → application services → repositories/ports; concrete database/storage/provider/connector adapters are outer infrastructure; shared contracts depend on no app; connector SDK depends on shared, never backend internals. The original map discusses exceptions and risks.

## apps/backend/src

### `apps/backend/src/adapters/`

- `apps/backend/src/adapters/connector-process.ts`
- `apps/backend/src/adapters/connector-runner.ts`
- `apps/backend/src/adapters/process-connector-registry.ts`
- `apps/backend/src/adapters/smtp-mailer.ts`

### `apps/backend/src/ai/`

- `apps/backend/src/ai/classify.ts`
- `apps/backend/src/ai/corpus-harness.ts`
- `apps/backend/src/ai/extract.ts`
- `apps/backend/src/ai/pipeline.ts`

### `apps/backend/src/ai/providers/`

- `apps/backend/src/ai/providers/cloud.ts`
- `apps/backend/src/ai/providers/tesseract.ts`
- `apps/backend/src/ai/providers/types.ts`

### `apps/backend/src/auth/`

- `apps/backend/src/auth/password.ts`
- `apps/backend/src/auth/tokens.ts`
- `apps/backend/src/auth/totp.ts`

### `apps/backend/src/`

- `apps/backend/src/config.ts`

### `apps/backend/src/db/`

- `apps/backend/src/db/batch-error-remediation-cli.ts`
- `apps/backend/src/db/connector-config-migration-cli.ts`
- `apps/backend/src/db/connector-error-remediation-cli.ts`
- `apps/backend/src/db/database.ts`
- `apps/backend/src/db/encryption-migration-cli.ts`
- `apps/backend/src/db/export-inventory-cli.ts`
- `apps/backend/src/db/health.ts`
- `apps/backend/src/db/index.ts`
- `apps/backend/src/db/migrate-cli.ts`
- `apps/backend/src/db/migrations.ts`
- `apps/backend/src/db/postgres.ts`
- `apps/backend/src/db/read-only-sqlite.ts`
- `apps/backend/src/db/seed-cli.ts`
- `apps/backend/src/db/sqlite.ts`
- `apps/backend/src/db/storage-inventory-cli.ts`
- `apps/backend/src/db/worker-error-remediation-cli.ts`
- `apps/backend/src/db/worker-recovery-cli.ts`

### `apps/backend/src/domain/`

- `apps/backend/src/domain/batch-errors.ts`
- `apps/backend/src/domain/connector-errors.ts`
- `apps/backend/src/domain/worker-errors.ts`

### `apps/backend/src/http/`

- `apps/backend/src/http/api-key-policy.ts`
- `apps/backend/src/http/app.ts`
- `apps/backend/src/http/guards.ts`
- `apps/backend/src/http/metrics.ts`

### `apps/backend/src/http/routes/`

- `apps/backend/src/http/routes/api-key-routes.ts`
- `apps/backend/src/http/routes/auth-routes.ts`
- `apps/backend/src/http/routes/batch-routes.ts`
- `apps/backend/src/http/routes/batch-upload.ts`
- `apps/backend/src/http/routes/connector-routes.ts`
- `apps/backend/src/http/routes/document-routes.ts`
- `apps/backend/src/http/routes/export-routes.ts`
- `apps/backend/src/http/routes/legal-routes.ts`
- `apps/backend/src/http/routes/marketplace-routes.ts`
- `apps/backend/src/http/routes/organisation-routes.ts`
- `apps/backend/src/http/routes/pairing-routes.ts`
- `apps/backend/src/http/routes/privacy-routes.ts`
- `apps/backend/src/http/routes/project-routes.ts`
- `apps/backend/src/http/routes/realtime-routes.ts`
- `apps/backend/src/http/routes/review-routes.ts`
- `apps/backend/src/http/routes/template-routes.ts`
- `apps/backend/src/http/routes/workflow-routes.ts`

### `apps/backend/src/`

- `apps/backend/src/index.ts`
- `apps/backend/src/logger.ts`

### `apps/backend/src/marketplace/`

- `apps/backend/src/marketplace/catalog.ts`
- `apps/backend/src/marketplace/load-catalogue.ts`

### `apps/backend/src/realtime/`

- `apps/backend/src/realtime/hub.ts`

### `apps/backend/src/repositories/`

- `apps/backend/src/repositories/apikey-repo.ts`
- `apps/backend/src/repositories/auth-repo.ts`
- `apps/backend/src/repositories/batch-error-remediation-repo.ts`
- `apps/backend/src/repositories/batch-repo.ts`
- `apps/backend/src/repositories/connector-config-migration-repo.ts`
- `apps/backend/src/repositories/connector-error-remediation-repo.ts`
- `apps/backend/src/repositories/connector-repo.ts`
- `apps/backend/src/repositories/dashboard-repo.ts`
- `apps/backend/src/repositories/device-repo.ts`
- `apps/backend/src/repositories/document-repo.ts`
- `apps/backend/src/repositories/encryption-migration-repo.ts`
- `apps/backend/src/repositories/erasure-files-repo.ts`
- `apps/backend/src/repositories/export-inventory-repo.ts`
- `apps/backend/src/repositories/maintenance-repo.ts`
- `apps/backend/src/repositories/marketplace-repo.ts`
- `apps/backend/src/repositories/metrics-repo.ts`
- `apps/backend/src/repositories/privacy-repo.ts`
- `apps/backend/src/repositories/project-repo.ts`
- `apps/backend/src/repositories/remote-ocr-budget-repo.ts`
- `apps/backend/src/repositories/review-repo.ts`
- `apps/backend/src/repositories/storage-inventory-repo.ts`
- `apps/backend/src/repositories/storage-references.ts`
- `apps/backend/src/repositories/system-repo.ts`
- `apps/backend/src/repositories/template-repo.ts`
- `apps/backend/src/repositories/types.ts`
- `apps/backend/src/repositories/worker-error-remediation-repo.ts`
- `apps/backend/src/repositories/worker-recovery-repo.ts`
- `apps/backend/src/repositories/workflow-repo.ts`

### `apps/backend/src/services/`

- `apps/backend/src/services/api-key-service.ts`
- `apps/backend/src/services/auth-service.ts`
- `apps/backend/src/services/batch-service.ts`
- `apps/backend/src/services/connector-config-migration.ts`
- `apps/backend/src/services/connector-config.ts`
- `apps/backend/src/services/connector-registry.ts`
- `apps/backend/src/services/connector-service.ts`
- `apps/backend/src/services/container.ts`
- `apps/backend/src/services/crypto.ts`
- `apps/backend/src/services/document-service.ts`
- `apps/backend/src/services/encryption-migration.ts`
- `apps/backend/src/services/erasure-files.ts`
- `apps/backend/src/services/export-inventory.ts`
- `apps/backend/src/services/export-service.ts`
- `apps/backend/src/services/mailer.ts`
- `apps/backend/src/services/maintenance-service.ts`
- `apps/backend/src/services/marketplace-service.ts`
- `apps/backend/src/services/metrics-service.ts`
- `apps/backend/src/services/organisation-service.ts`
- `apps/backend/src/services/pairing-service.ts`
- `apps/backend/src/services/privacy-service.ts`
- `apps/backend/src/services/project-service.ts`
- `apps/backend/src/services/review-service.ts`
- `apps/backend/src/services/storage-inventory.ts`
- `apps/backend/src/services/template-service.ts`
- `apps/backend/src/services/worker.ts`
- `apps/backend/src/services/workflow-service.ts`
- `apps/backend/src/services/xlsx-writer.ts`

### `apps/backend/src/storage/`

- `apps/backend/src/storage/index.ts`

### `apps/backend/src/workflows/`

- `apps/backend/src/workflows/engine.ts`

## apps/desktop/src

### `apps/desktop/src/`

- `apps/desktop/src/App.tsx`

### `apps/desktop/src/api/`

- `apps/desktop/src/api/client.ts`

### `apps/desktop/src/components/`

- `apps/desktop/src/components/SendToDestination.tsx`
- `apps/desktop/src/components/ui.tsx`

### `apps/desktop/src/lib/`

- `apps/desktop/src/lib/charts.ts`
- `apps/desktop/src/lib/format.ts`
- `apps/desktop/src/lib/i18n.ts`
- `apps/desktop/src/lib/labels.ts`
- `apps/desktop/src/lib/locale.tsx`
- `apps/desktop/src/lib/realtime.ts`
- `apps/desktop/src/lib/review.ts`

### `apps/desktop/src/`

- `apps/desktop/src/main.tsx`

### `apps/desktop/src/main/`

- `apps/desktop/src/main/app-protocol.ts`
- `apps/desktop/src/main/electron-main.ts`
- `apps/desktop/src/main/preload.ts`

### `apps/desktop/src/marketplace/`

- `apps/desktop/src/marketplace/MarketplacePage.tsx`

### `apps/desktop/src/pages/`

- `apps/desktop/src/pages/AcceptInvitePage.tsx`
- `apps/desktop/src/pages/AccountPage.tsx`
- `apps/desktop/src/pages/BatchesPage.tsx`
- `apps/desktop/src/pages/ConnectorsPage.tsx`
- `apps/desktop/src/pages/DashboardPage.tsx`
- `apps/desktop/src/pages/DevicesPage.tsx`
- `apps/desktop/src/pages/DocumentsPage.tsx`
- `apps/desktop/src/pages/ExportsPage.tsx`
- `apps/desktop/src/pages/LoginPage.tsx`
- `apps/desktop/src/pages/ProjectsPage.tsx`
- `apps/desktop/src/pages/ReviewPage.tsx`
- `apps/desktop/src/pages/SettingsPage.tsx`
- `apps/desktop/src/pages/TemplatesPage.tsx`

### `apps/desktop/src/workflows/`

- `apps/desktop/src/workflows/WorkflowsPage.tsx`

## apps/mobile/src

### `apps/mobile/src/`

- `apps/mobile/src/App.tsx`

### `apps/mobile/src/api/`

- `apps/mobile/src/api/client.ts`

### `apps/mobile/src/assist/`

- `apps/mobile/src/assist/commands.ts`
- `apps/mobile/src/assist/consent.ts`
- `apps/mobile/src/assist/guidance.ts`
- `apps/mobile/src/assist/reviewVoice.ts`
- `apps/mobile/src/assist/speechPlatform.ts`

### `apps/mobile/src/auth/`

- `apps/mobile/src/auth/keys.ts`
- `apps/mobile/src/auth/memoryStore.ts`
- `apps/mobile/src/auth/secureStore.ts`

### `apps/mobile/src/capture/`

- `apps/mobile/src/capture/QrScannerView.tsx`
- `apps/mobile/src/capture/edgeDetection.ts`
- `apps/mobile/src/capture/frameProcessor.tsx`
- `apps/mobile/src/capture/imagePipeline.ts`
- `apps/mobile/src/capture/useDocumentDetector.ts`

### `apps/mobile/src/pairing/`

- `apps/mobile/src/pairing/pairing.ts`

### `apps/mobile/src/screens/`

- `apps/mobile/src/screens/CaptureScreen.tsx`
- `apps/mobile/src/screens/PairingScreen.tsx`
- `apps/mobile/src/screens/QueueScreen.tsx`
- `apps/mobile/src/screens/ReviewScreen.tsx`
- `apps/mobile/src/screens/SignInScreen.tsx`

### `apps/mobile/src/state/`

- `apps/mobile/src/state/queueStorage.ts`
- `apps/mobile/src/state/uploadQueue.ts`

### `apps/mobile/src/ui/`

- `apps/mobile/src/ui/locale.ts`
- `apps/mobile/src/ui/theme.ts`

## packages/shared/src

### `packages/shared/src/`

- `packages/shared/src/constants.ts`
- `packages/shared/src/contracts.ts`
- `packages/shared/src/csv.ts`
- `packages/shared/src/dates.ts`
- `packages/shared/src/dedupe.ts`
- `packages/shared/src/errors.ts`
- `packages/shared/src/i18n.ts`
- `packages/shared/src/ids.ts`
- `packages/shared/src/index.ts`
- `packages/shared/src/money.ts`
- `packages/shared/src/review.ts`

### `packages/shared/src/udm/`

- `packages/shared/src/udm/schema.ts`

## packages/connectors/src

### `packages/connectors/src/`

- `packages/connectors/src/contract.ts`

### `packages/connectors/src/crm/`

- `packages/connectors/src/crm/http.ts`
- `packages/connectors/src/crm/hubspot-connector.ts`
- `packages/connectors/src/crm/odoo-connector.ts`
- `packages/connectors/src/crm/quickbooks-connector.ts`
- `packages/connectors/src/crm/safe-http.ts`

### `packages/connectors/src/`

- `packages/connectors/src/csv-connector.ts`
- `packages/connectors/src/google-sheets-connector.ts`
- `packages/connectors/src/index.ts`
- `packages/connectors/src/mysql-connector.ts`
- `packages/connectors/src/postgres-connector.ts`
- `packages/connectors/src/registry.ts`
- `packages/connectors/src/sqlite-connector.ts`

Current inventory: 199 source modules. Path placement is derived from directory names; see `current-criterion-revalidation.md` for boundaries and known exceptions.
