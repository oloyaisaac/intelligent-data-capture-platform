#!/usr/bin/env node
/** Read-only acceptance probe for a real Google Sheets integration. Never prints credentials or sheet rows. */
import { GoogleSheetsConnector } from '../packages/connectors/src/google-sheets-connector.ts';

const required = ['GOOGLE_SHEETS_SPREADSHEET_ID', 'GOOGLE_SHEETS_TAB'];
const missing = required.filter((key) => !process.env[key]);
if (!process.env.GOOGLE_SHEETS_ACCESS_TOKEN && !process.env.GOOGLE_SHEETS_REFRESH_TOKEN) {
  missing.push('GOOGLE_SHEETS_ACCESS_TOKEN or GOOGLE_SHEETS_REFRESH_TOKEN');
}
if (process.env.GOOGLE_SHEETS_REFRESH_TOKEN) {
  for (const key of ['GOOGLE_SHEETS_CLIENT_ID', 'GOOGLE_SHEETS_CLIENT_SECRET']) {
    if (!process.env[key]) missing.push(key);
  }
}
if (missing.length) {
  console.error(`Missing required environment settings: ${missing.join(', ')}`);
  process.exit(2);
}

const config = {
  spreadsheetId: process.env.GOOGLE_SHEETS_SPREADSHEET_ID,
  sheetName: process.env.GOOGLE_SHEETS_TAB,
  accessToken: process.env.GOOGLE_SHEETS_ACCESS_TOKEN,
  refreshToken: process.env.GOOGLE_SHEETS_REFRESH_TOKEN,
  clientId: process.env.GOOGLE_SHEETS_CLIENT_ID,
  clientSecret: process.env.GOOGLE_SHEETS_CLIENT_SECRET,
  timeoutMs: 15000,
};
const connector = new GoogleSheetsConnector();
const context = {
  organisationId: 'live-acceptance-probe',
  logger: { info() {}, warn() {}, debug() {}, error() {} },
};
try {
  const health = await connector.healthCheck(config, context);
  if (!health.ok) throw new Error(health.error || 'health check failed');
  const schema = await connector.describeSchema(config, context);
  if (!schema.fields.length) throw new Error('sheet has no header fields');
  const records = await connector.read({ limit: 1 }, config, context);
  console.log(
    JSON.stringify(
      {
        result: 'passed',
        operations: [
          'oauth-or-token-authentication',
          'health-check',
          'read-header',
          'read-one-row',
        ],
        fieldCount: schema.fields.length,
        rowRead: records.length > 0,
        note: 'No row values or secrets were emitted; this probe is read-only.',
      },
      null,
      2,
    ),
  );
} catch (error) {
  console.error(
    `Google Sheets live acceptance failed: ${error instanceof Error ? error.message : 'unknown error'}`,
  );
  process.exitCode = 1;
}
