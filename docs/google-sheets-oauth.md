# Google Sheets OAuth refresh credentials

The connector supports two auth forms:

- Legacy: `accessToken` only. This expires and requires manual reconnection.
- Durable: place `refreshToken`, `clientId`, and `clientSecret` in the connector's **credentials** fields (not its ordinary configuration). IDCP encrypts connector credentials at rest. The connector exchanges the refresh token with Google's fixed OAuth token endpoint before each Sheets API operation and never logs or returns the token response.

The Google Cloud project owner must enable the Sheets API, configure OAuth consent and an authorized client, obtain a refresh token with the Sheets scope required by the chosen operation, and share the spreadsheet with the authorized Google identity. The application does not yet provide an interactive Google OAuth consent/callback flow, rotate/revoke tokens in the UI, or perform a live vendor-account acceptance test. Obtain refresh tokens through the organization's approved OAuth process; never paste credentials into source, issues, or logs. A revoked/expired refresh token fails closed with a reconnect message.

For connector config, use `spreadsheetId` and `sheetName`; for encrypted connector credentials, use the exact keys `refreshToken`, `clientId`, `clientSecret`. Do not provide a plaintext `accessToken` when durable refresh credentials are configured: the connector will prefer refresh credentials and fetch a fresh access token for each HTTP operation.
