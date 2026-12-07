import { unzipSync, strFromU8 } from 'fflate';
import { parseCsv } from '@idcp/shared';
import {
  approveDocument,
  createHarness,
  drainWorker,
  fakePng,
  registerAccount,
  uploadDocument,
  SAMPLE_INVOICE_TEXT,
  type Harness,
  type TestAccount,
} from './helpers';

/**
 * Read the sheet of an XLSX produced by the export writer. The writer only ever emits inline
 * strings, numbers and booleans, so a cell holding untrusted text can never come back as a
 * formula. Values are returned as the raw XML text with entities decoded.
 */
function readSheet(buffer: Buffer): { headers: string[]; rows: (string | null)[][] } {
  const files = unzipSync(new Uint8Array(buffer));
  const part = files['xl/worksheets/sheet1.xml'];
  if (!part) throw new Error('export is missing its worksheet part');
  const decode = (value: string): string =>
    value
      .replace(/&lt;/gu, '<')
      .replace(/&gt;/gu, '>')
      .replace(/&quot;/gu, '"')
      .replace(/&apos;/gu, "'")
      .replace(/&amp;/gu, '&');
  const rows = [...strFromU8(part).matchAll(/<row r="(\d+)">(.*?)<\/row>/gu)].map((match) =>
    [...match[2]!.matchAll(/<c r="([A-Z]+)\d+"[^>]*>(.*?)<\/c>/gu)].map((cell) => {
      const inner = cell[2] ?? '';
      const value = /<v>([^<]*)<\/v>/u.exec(inner) ?? /<t[^>]*>([^<]*)<\/t>/u.exec(inner);
      return value ? decode(value[1]!) : null;
    }),
  );
  return { headers: (rows[0] ?? []).map((cell) => cell ?? ''), rows: rows.slice(1) };
}

/** The worksheet as a single string, for assertions about what must never be written. */
function readWorksheetXml(buffer: Buffer): string {
  return strFromU8(unzipSync(new Uint8Array(buffer))['xl/worksheets/sheet1.xml']!);
}

describe('exports (EXPORT-001, EXPORT-002)', () => {
  let harness: Harness;

  beforeAll(async () => {
    harness = await createHarness();
  });

  afterAll(async () => {
    await harness.close();
  });

  async function approvedInvoice(
    account: TestAccount,
    text = SAMPLE_INVOICE_TEXT,
  ): Promise<string> {
    harness.ocr.setText(text);
    const upload = await uploadDocument(harness, account, {
      content: fakePng(`export-${Math.random()}`),
    });
    const documentId = upload.json<{ id: string }>().id;
    await drainWorker(harness);
    await approveDocument(harness, account, documentId);
    return documentId;
  }

  it('exports approved records as CSV with a stable header (EXPORT-002)', async () => {
    const account = await registerAccount(harness);
    const documentId = await approvedInvoice(account);

    const created = await harness.api.json('POST', '/api/v1/exports', {
      token: account.accessToken,
      body: { format: 'csv' },
    });
    expect(created.statusCode).toBe(201);
    const exportRecord = created.json<{ id: string; status: string; rowCount: number }>();
    expect(exportRecord.status).toBe('ready');
    expect(exportRecord.rowCount).toBeGreaterThanOrEqual(1);

    const download = await harness.api.download(
      `/api/v1/exports/${exportRecord.id}/download`,
      account.accessToken,
    );
    expect(download.statusCode).toBe(200);
    const rows = parseCsv(download.body);
    expect(rows[0]).toContain('document_id');
    expect(rows[0]).toContain('document_type');
    expect(rows.some((row) => row[0] === documentId)).toBe(true);
    expect(download.headers.get('content-disposition')).toContain('attachment');
  });

  it('neutralises spreadsheet formula injection in exported values', async () => {
    const account = await registerAccount(harness);
    harness.ocr.setText(`ACME SUPPLIES LIMITED
INVOICE
Invoice No: =1+1
Date: 2026-10-20
Total: UGX 10,000`);
    const upload = await uploadDocument(harness, account, { content: fakePng('formula') });
    const documentId = upload.json<{ id: string }>().id;
    await drainWorker(harness);

    // Force a formula-looking value through a human correction, the way a user could.
    const review = await harness.api.json('POST', `/api/v1/documents/${documentId}/review`, {
      token: account.accessToken,
    });
    const reviewBody = review.json<{
      reviewId: string;
      documentType: string;
      blocking: Array<{ path: string }>;
    }>();
    await harness.api.json('PATCH', `/api/v1/review/${reviewBody.reviewId}/fields`, {
      token: account.accessToken,
      body: {
        changes: [
          { fieldPath: 'invoice.number', value: '=1+1' },
          ...reviewBody.blocking
            .filter((field) => field.path !== 'documentType' && field.path !== 'invoice.number')
            .map((field) => ({ fieldPath: field.path, value: 'ok' })),
        ],
        documentType: reviewBody.documentType,
      },
    });
    const approve = await harness.api.json(
      'POST',
      `/api/v1/review/${reviewBody.reviewId}/approve`,
      {
        token: account.accessToken,
        body: {},
      },
    );
    expect(approve.statusCode).toBe(200);

    const created = await harness.api.json('POST', '/api/v1/exports', {
      token: account.accessToken,
      body: { format: 'csv' },
    });
    const exportId = created.json<{ id: string }>().id;
    const download = await harness.api.download(
      `/api/v1/exports/${exportId}/download`,
      account.accessToken,
    );

    expect(download.body).toContain("'=1+1");
    expect(download.body).not.toMatch(/(^|,)=1\+1/m);

    const xlsx = await harness.api.json('POST', '/api/v1/exports', {
      token: account.accessToken,
      body: { format: 'xlsx', columns: ['invoice.number'] },
    });
    expect(xlsx.statusCode).toBe(201);
    const xlsxDownload = await harness.api.download(
      `/api/v1/exports/${xlsx.json<{ id: string }>().id}/download`,
      account.accessToken,
    );
    const cell = readSheet(xlsxDownload.buffer()).rows[0]![2];
    expect(cell).toBe('=1+1');
    // Untrusted text must never be emitted as a <f> formula element.
    expect(readWorksheetXml(xlsxDownload.buffer())).not.toMatch(/<f>/u);
  });

  it('escapes user-selected formula-like CSV column headers', async () => {
    const account = await registerAccount(harness);
    const created = await harness.api.json('POST', '/api/v1/exports', {
      token: account.accessToken,
      body: { format: 'csv', columns: ['=1+1', '  +cmd', '\n@cmd', 'plain'] },
    });
    expect(created.statusCode).toBe(201);
    const exportId = created.json<{ id: string }>().id;
    const download = await harness.api.download(
      `/api/v1/exports/${exportId}/download`,
      account.accessToken,
    );
    expect(download.statusCode).toBe(200);
    expect(parseCsv(download.body)[0]).toEqual([
      'document_id',
      'document_type',
      "'=1+1",
      "'  +cmd",
      "'\n@cmd",
      'plain',
    ]);
  });

  it('fails a CSV export instead of emitting colliding protected headers', async () => {
    const account = await registerAccount(harness);
    const put = jest.spyOn(harness.storage, 'put');
    try {
      const created = await harness.api.json('POST', '/api/v1/exports', {
        token: account.accessToken,
        body: { format: 'csv', columns: ['=sensitive', "'=sensitive"] },
      });
      expect(created.statusCode).toBe(500);
      expect(created.body).not.toContain('=sensitive');
      expect(put).not.toHaveBeenCalled();
      const row = await harness.db.one<{ status: string; storage_key: string | null }>(
        'SELECT status, storage_key FROM exports WHERE organisation_id = ?',
        [account.organisationId],
      );
      expect(row).toEqual({ status: 'failed', storage_key: null });
    } finally {
      put.mockRestore();
    }
  });

  it('stores formula-like XLSX column names as literal text', async () => {
    const account = await registerAccount(harness);
    const created = await harness.api.json('POST', '/api/v1/exports', {
      token: account.accessToken,
      body: { format: 'xlsx', columns: ['=1+1'] },
    });
    expect(created.statusCode).toBe(201);
    const exportId = created.json<{ id: string }>().id;
    const download = await harness.api.download(
      `/api/v1/exports/${exportId}/download`,
      account.accessToken,
    );
    const sheet = readSheet(download.buffer());
    expect(sheet.headers[2]).toBe("'=1+1");
    expect(readWorksheetXml(download.buffer())).not.toMatch(/<f>/u);
  });

  it('preserves positions when XLSX projections repeat or collide with metadata columns', async () => {
    const account = await registerAccount(harness);
    const documentId = await approvedInvoice(account);
    const columns = ['document_id', 'invoice.number', 'invoice.number'];
    const downloadExport = async (format: 'csv' | 'xlsx') => {
      const created = await harness.api.json('POST', '/api/v1/exports', {
        token: account.accessToken,
        body: { format, columns },
      });
      expect(created.statusCode).toBe(201);
      return harness.api.download(
        `/api/v1/exports/${created.json<{ id: string }>().id}/download`,
        account.accessToken,
      );
    };
    const csv = parseCsv((await downloadExport('csv')).body);
    const sheet = readSheet((await downloadExport('xlsx')).buffer());
    expect(csv[0]).toEqual(['document_id', 'document_type', ...columns]);
    expect(csv[1]![0]).toBe(documentId);
    expect(csv[1]![3]).not.toBe('');
    for (let index = 0; index < csv[0]!.length; index++) {
      // Excel header cells are formula-defused exactly as CSV headers are.
      expect(sheet.headers[index]!.replace(/^'/u, '')).toBe(csv[0]![index]!.replace(/^'/u, ''));
      expect(String(sheet.rows[0]![index] ?? '')).toBe(csv[1]![index]);
    }
  });

  it('treats absent prototype-named projected fields as empty in both formats', async () => {
    const account = await registerAccount(harness);
    await approvedInvoice(account);
    for (const format of ['csv', 'xlsx'] as const) {
      const created = await harness.api.json('POST', '/api/v1/exports', {
        token: account.accessToken,
        body: { format, columns: ['constructor', 'toString', '__proto__'] },
      });
      expect(created.statusCode).toBe(201);
      const download = await harness.api.download(
        `/api/v1/exports/${created.json<{ id: string }>().id}/download`,
        account.accessToken,
      );
      if (format === 'csv') {
        expect(parseCsv(download.body)[1]!.slice(2)).toEqual(['', '', '']);
      } else {
        const row = readSheet(download.buffer()).rows[0]!;
        expect([row[2] ?? null, row[3] ?? null, row[4] ?? null]).toEqual([null, null, null]);
      }
    }
  });

  it('exports prototype-named fields when they are actually present in an approved snapshot', async () => {
    const account = await registerAccount(harness);
    const documentId = await approvedInvoice(account);
    const review = await harness.db.one<{ approved_udm: string }>(
      "SELECT approved_udm FROM reviews WHERE document_id = ? AND status = 'approved'",
      [documentId],
    );
    const udm = JSON.parse(review!.approved_udm) as { fields: Record<string, unknown> };
    // Inject a synthetic stored snapshot, rather than assuming the review UI permits these names.
    for (const [key, value] of Object.entries({ constructor: 'one', toString: 'two' })) {
      Object.defineProperty(udm.fields, key, {
        value: { type: 'string', value, confidence: 1 },
        enumerable: true,
        configurable: true,
      });
    }
    Object.defineProperty(udm.fields, '__proto__', {
      value: { type: 'string', value: 'three', confidence: 1 },
      enumerable: true,
      configurable: true,
    });
    await harness.db.execute(
      "UPDATE reviews SET approved_udm = ? WHERE document_id = ? AND status = 'approved'",
      [JSON.stringify(udm), documentId],
    );
    for (const format of ['csv', 'xlsx'] as const) {
      const created = await harness.api.json('POST', '/api/v1/exports', {
        token: account.accessToken,
        body: { format, columns: ['constructor', 'toString', '__proto__'] },
      });
      expect(created.statusCode).toBe(201);
      const download = await harness.api.download(
        `/api/v1/exports/${created.json<{ id: string }>().id}/download`,
        account.accessToken,
      );
      if (format === 'csv') {
        expect(parseCsv(download.body)[1]!.slice(2)).toEqual(['one', 'two', 'three']);
      } else {
        const row = readSheet(download.buffer()).rows[0]!;
        expect([row[2], row[3], row[4]]).toEqual(['one', 'two', 'three']);
      }
    }
  });

  it('writes a valid .xlsx workbook that opens in Excel', async () => {
    const account = await registerAccount(harness);
    await approvedInvoice(account);

    const created = await harness.api.json('POST', '/api/v1/exports', {
      token: account.accessToken,
      body: { format: 'xlsx' },
    });
    expect(created.statusCode).toBe(201);
    const exportId = created.json<{ id: string }>().id;

    const download = await harness.api.download(
      `/api/v1/exports/${exportId}/download`,
      account.accessToken,
    );
    expect(download.statusCode).toBe(200);

    const files = unzipSync(new Uint8Array(download.buffer()));
    for (const part of [
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/workbook.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/worksheets/sheet1.xml',
    ]) {
      expect(Object.keys(files)).toContain(part);
    }
    const { headers, rows } = readSheet(download.buffer());
    expect(headers).toContain('document_id');
    expect(headers).toContain('total.amount');
    expect(rows.length).toBeGreaterThanOrEqual(1);
    expect(headers.length).toBeGreaterThan(2);
  });

  it('writes schema-valid OOXML parts, bold header and frozen pane', async () => {
    const account = await registerAccount(harness);
    await approvedInvoice(account);
    const created = await harness.api.json('POST', '/api/v1/exports', {
      token: account.accessToken,
      body: { format: 'xlsx' },
    });
    const download = await harness.api.download(
      `/api/v1/exports/${created.json<{ id: string }>().id}/download`,
      account.accessToken,
    );
    const xml = readWorksheetXml(download.buffer());

    // Element order inside <worksheet> is fixed by the schema: dimension before sheetViews.
    expect(xml.indexOf('<dimension')).toBeLessThan(xml.indexOf('<sheetViews'));
    expect(xml.indexOf('<sheetViews')).toBeLessThan(xml.indexOf('<cols'));
    expect(xml.indexOf('<cols')).toBeLessThan(xml.indexOf('<sheetData'));
    // Every cell carries an absolute reference; a bare column letter would shift cells on read.
    expect(xml).toMatch(/<c r="[A-Z]+1"/u);
    // Header row is bold (style 1), data rows are not.
    expect(xml).toMatch(/<c r="A1" s="1"/u);
    expect(xml).toMatch(/<c r="A2"(?! s=)/u);
    // Untrusted text is never written as a formula element.
    expect(xml).not.toMatch(/<f>/u);
    expect(strFromU8(unzipSync(new Uint8Array(download.buffer()))['xl/styles.xml']!)).toContain(
      '<b/>',
    );
  });

  it('produces a headers-only file when nothing matches', async () => {
    const account = await registerAccount(harness);
    const created = await harness.api.json('POST', '/api/v1/exports', {
      token: account.accessToken,
      body: { format: 'csv', documentType: 'contract' },
    });
    const exportId = created.json<{ id: string; rowCount: number }>().id;
    expect(created.json<{ rowCount: number }>().rowCount).toBe(0);

    const download = await harness.api.download(
      `/api/v1/exports/${exportId}/download`,
      account.accessToken,
    );
    const rows = parseCsv(download.body);
    expect(rows).toHaveLength(1);
    expect(rows[0]![0]).toBe('document_id');
  });

  it('honours a column projection', async () => {
    const account = await registerAccount(harness);
    await approvedInvoice(account);

    const created = await harness.api.json('POST', '/api/v1/exports', {
      token: account.accessToken,
      body: { format: 'csv', columns: ['total.amount', 'invoice.number'] },
    });
    const exportId = created.json<{ id: string }>().id;
    const download = await harness.api.download(
      `/api/v1/exports/${exportId}/download`,
      account.accessToken,
    );

    const header = parseCsv(download.body)[0]!;
    expect(header).toEqual(['document_id', 'document_type', 'total.amount', 'invoice.number']);
  });

  it('does not export records that are not approved yet', async () => {
    const account = await registerAccount(harness);
    harness.ocr.setText(SAMPLE_INVOICE_TEXT);
    const upload = await uploadDocument(harness, account, { content: fakePng('not approved') });
    const documentId = upload.json<{ id: string }>().id;
    await drainWorker(harness);

    const created = await harness.api.json('POST', '/api/v1/exports', {
      token: account.accessToken,
      body: { format: 'csv' },
    });
    const exportId = created.json<{ id: string }>().id;
    const download = await harness.api.download(
      `/api/v1/exports/${exportId}/download`,
      account.accessToken,
    );
    const ids = parseCsv(download.body).map((row) => row[0]);
    expect(ids).not.toContain(documentId);
  });

  it('scopes exports and downloads to the organisation', async () => {
    const owner = await registerAccount(harness);
    const stranger = await registerAccount(harness, { email: 'export-stranger@example.com' });
    await approvedInvoice(owner);

    const created = await harness.api.json('POST', '/api/v1/exports', {
      token: owner.accessToken,
      body: { format: 'csv' },
    });
    const exportId = created.json<{ id: string }>().id;

    const attempt = await harness.api.download(
      `/api/v1/exports/${exportId}/download`,
      stranger.accessToken,
    );
    expect(attempt.statusCode).toBe(404);

    const read = await harness.api.get(`/api/v1/exports/${exportId}`, stranger.accessToken);
    expect(read.statusCode).toBe(404);
  });

  it('rejects an unsupported format', async () => {
    const account = await registerAccount(harness);
    const response = await harness.api.json('POST', '/api/v1/exports', {
      token: account.accessToken,
      body: { format: 'pdf' },
    });
    expect(response.statusCode).toBe(400);
  });
});
