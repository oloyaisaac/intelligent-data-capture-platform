# API documentation drift for R20

This note records API documentation changes for the documentation owner. `API.md` was not edited.

## Add authenticated page-file endpoint

Add a `GET /api/v1/documents/{id}/pages/{pageNumber}/file` entry under Documents:

- **Authentication:** standard API bearer token, device credential, or scoped API key accepted by the existing document routes.
- **Authorization:** the document must exist in the authenticated actor's organisation and must not be deleted; otherwise return 404. `pageNumber` is a positive integer.
- **Success:** `200` with raw page-file bytes, content type sniffed from the stored content (currently JPEG, PNG, or PDF); `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff` are set.
- **Errors:** standard error envelope; `404` when the document/page is not available in the actor's organisation.
- **OpenAPI:** `docs/openapi.yaml` has the operation `getDocumentPageFile`.

## Expand `GET /api/v1/me/export`

The existing JSON export now includes account MFA state, session metadata (never token/IP hashes), device metadata (never credential hashes), API-key metadata/scopes (never key hashes), each owned document's authenticated `fileUrl`, page OCR text/word data and authenticated per-page file URLs, all extraction attempts and flattened fields, approved UDM/review notes, and review correction history. File URLs require the same authenticated session and are not public or self-contained binary attachments; the response note explains this limitation. `docs/openapi.yaml`/`API.md` should be updated by R20 to describe these additional fields and that file links require authentication.
