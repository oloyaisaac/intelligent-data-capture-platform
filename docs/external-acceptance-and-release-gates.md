# External acceptance and release gates

This document defines repeatable checks for dependencies that cannot be proved with unit tests. A local pass is not production acceptance: retain redacted outputs, target/version, timestamp and the identity of the person who authorized the test. Never commit tokens, sample customer documents, private keys or signing profiles.

## Google Sheets live check

`npm run acceptance:google-sheets` performs a read-only health/schema/read probe against a dedicated test spreadsheet. Provide `GOOGLE_SHEETS_SPREADSHEET_ID`, `GOOGLE_SHEETS_TAB`, and either `GOOGLE_SHEETS_ACCESS_TOKEN` or refresh credentials (`GOOGLE_SHEETS_REFRESH_TOKEN`, `GOOGLE_SHEETS_CLIENT_ID`, `GOOGLE_SHEETS_CLIENT_SECRET`) in the process environment or secret manager. The refresh-token path verifies refresh at runtime. The probe emits operation names and counts only, not sheet contents or credentials. Use a disposable sheet and a least-privilege test identity. Real acceptance still requires an operator to run this with authorized credentials and retain the result. Other vendor connectors still require their own authorized sandbox credentials and vendor-side evidence; mocked tests are not live acceptance.

## Extraction accuracy and confidence

Create a held-out JSON corpus with rows shaped like:

```json
[
  {
    "id": "opaque-case-id",
    "expected": { "invoice": { "number": "A-1", "total": 12.5 } },
    "predicted": { "invoice": { "number": "A-1", "total": 12.5 } },
    "confidence": { "invoice.number": 0.98, "invoice.total": 0.8 }
  }
]
```

Keep source documents and labels in controlled storage; do not include PII in IDs or commit real corpus data. Run `npm run evaluate:extraction -- /secure/path/cases.json`. The report contains exact field accuracy, unexpected fields, per-field scores and Brier score for supplied confidence values. Normalize/define domain-specific equivalence (dates, currency, OCR punctuation) before using scores for release decisions. Separate development/tuning documents from a representative held-out set; have a domain operator adjudicate labels and define acceptance thresholds before interpreting results. The tool does not claim accuracy without that work.

## External security test

Commission a scoped penetration test against an isolated, production-like deployment. Supply the tester with approved test accounts, role matrix, data-retention boundaries, connector test tenants, rate limits, and a written authorization window. Triage each finding, track remediation and retest evidence. Automated CI tests and dependency scans do not substitute for this assessment.

## Platform builds and release evidence

CI builds unsigned desktop packages and mobile simulator/debug artifacts. Release acceptance additionally requires successful install/launch on supported physical device/OS combinations, upgrade and data-migration checks, crash/telemetry review, and a signed release artifact. Store build IDs, artifact hashes, device/OS versions and smoke results. Do not distribute unsigned CI artifacts as production releases. Android CI must be green before calling Android build/install verification complete.

## Owner decisions and secrets required before production

- **Code signing:** owner supplies platform accounts/certificates/profiles through the CI secret manager, identifies the legal publisher, and approves key custody/rotation. Validate a signed artifact on each target platform; never add signing keys to the repository.
- **Legal identity and licensing:** owner/legal counsel supplies the entity name, registered address, jurisdiction, privacy contact, governing law, and selected software license. Replace legal placeholders only from that approved source; do not infer these values.
- **Billing:** product owner chooses pricing, metering dimensions, tax/region rules, payment provider, refund/cancellation behavior, and invoice ownership. Then implement and verify provider webhooks/idempotency. No provider or terms are assumed here.
- **SSO:** owner selects an identity provider and protocol/tenant model, supplies registered redirect URIs and test tenant, and decides domain verification, JIT provisioning, role mapping, and account-linking policy. Do not enable an unconfigured SSO path.

These are explicit release blockers, not completed controls. A checked-in harness makes evidence collection repeatable but does not imply that external acceptance has occurred.
