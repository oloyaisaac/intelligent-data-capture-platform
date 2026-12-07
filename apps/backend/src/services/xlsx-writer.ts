import { defuseFormula } from '@idcp/shared';
import { zipSync, strToU8 } from 'fflate';

/**
 * Minimal OOXML (XLSX) writer for export tables (EXPORT-002).
 *
 * Replaces ExcelJS: ExcelJS 4.4 pulls `archiver` -> `zip-stream` -> `archiver-utils` ->
 * `readdir-glob` -> `minimatch`, whose only patched releases are breaking (archiver 8 is ESM-only
 * and cannot be loaded by CommonJS ExcelJS). Writing the four parts we actually need removes that
 * chain entirely rather than excepting it.
 *
 * The output is deliberately plain: one sheet, a bold frozen header row, sized columns, and every
 * data cell written as an inline string. No formulas are ever emitted, so a value that looks like
 * `=1+1` is stored as text by construction and cannot be evaluated by a spreadsheet.
 */

/** Anything the CSV path can serialise must round-trip here too, `Date` and `undefined` included. */
export type XlsxCell = string | number | boolean | null | undefined | Date;

export interface XlsxSheet {
  name: string;
  headers: string[];
  rows: XlsxCell[][];
}

/** Excel forbids these characters in sheet names and caps them at 31 characters. */
function sanitiseSheetName(name: string): string {
  const cleaned = name.replace(/[[\]:*?/\\]/g, ' ').trim();
  return (cleaned.length === 0 ? 'Sheet1' : cleaned).slice(0, 31);
}

/** XML 1.0 valid characters only; control characters are stripped rather than escaped. */
function stripInvalidXmlChars(value: string): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
}

function escapeXml(value: string): string {
  return stripInvalidXmlChars(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** 0 -> A, 25 -> Z, 26 -> AA. */
function columnName(index: number): string {
  let name = '';
  let remaining = index;
  while (remaining >= 0) {
    name = String.fromCharCode(65 + (remaining % 26)) + name;
    remaining = Math.floor(remaining / 26) - 1;
  }
  return name;
}

interface CellXml {
  xml: string;
  /** 1-based column index, used to emit blank cells only where a row is not contiguous. */
  column: number;
}

function cellXml(value: XlsxCell, column: number, row: number, styleId?: number): CellXml {
  const ref = `${columnName(column - 1)}${row}`;
  // `s` must precede `t` inside the cell element; Excel rejects attributes out of place.
  const style = styleId === undefined ? '' : ` s="${styleId}"`;
  // Emit an explicitly empty cell rather than omitting it: omitting shifts every later cell and
  // a reader that resolves cells by their `r` reference would see the wrong column.
  if (value === null || value === undefined) return { xml: `<c r="${ref}"${style}></c>`, column };
  // A Date is written the same way the CSV path serialises it, as an ISO-8601 string.
  if (value instanceof Date) value = Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (value === null) return { xml: `<c r="${ref}"${style}></c>`, column };
  if (typeof value === 'number' && Number.isFinite(value)) {
    return { xml: `<c r="${ref}"${style} t="n"><v>${value}</v></c>`, column };
  }
  if (typeof value === 'boolean') {
    return { xml: `<c r="${ref}"${style} t="b"><v>${value ? 1 : 0}</v></c>`, column };
  }
  // Inline strings carry their own flag; no shared-string table is needed and no value can
  // be reinterpreted as a formula.
  const text = escapeXml(String(value));
  return {
    xml: `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${text}</t></is></c>`,
    column,
  };
}

function rowXml(rowNumber: number, cells: string[]): string {
  return `<row r="${rowNumber}">${cells.join('')}</row>`;
}

function sheetXml(sheet: XlsxSheet): string {
  const lastColumn = columnName(Math.max(sheet.headers.length, 1) - 1);
  const headerCells = sheet.headers.map((header, index) => {
    // Header text is defused for the same reason CSV headers are: a column name is user input.
    // Style 1 is the bold font; data cells stay at the default style 0.
    return cellXml(defuseFormula(header), index + 1, 1, 1).xml;
  });

  const head = rowXml(1, headerCells);
  const body = sheet.rows
    .map((row, rowIndex) => {
      const cells = row
        .slice(0, sheet.headers.length)
        .map((value, columnIndex) => cellXml(value, columnIndex + 1, rowIndex + 2).xml);
      return rowXml(rowIndex + 2, cells);
    })
    .join('');

  const cols = sheet.headers
    .map((header, index) => {
      const width = Math.min(Math.max(header.length + 4, 14), 48);
      return `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`;
    })
    .join('');

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<dimension ref="A1:${lastColumn}${sheet.rows.length + 1}"/>` +
    `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<sheetFormatPr defaultRowHeight="15"/>` +
    `<cols>${cols}</cols>` +
    `<sheetData>${head}${body}</sheetData>` +
    `</worksheet>`
  );
}

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`;

const ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;

const WORKBOOK_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;

/** Style 0 is the default; style 1 is bold, used for the header row. */
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

export function buildXlsx(sheet: XlsxSheet): Buffer {
  const name = sanitiseSheetName(sheet.name);
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${escapeXml(name)}" sheetId="1" r:id="rId1"/></sheets></workbook>`;

  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(CONTENT_TYPES),
    '_rels/.rels': strToU8(ROOT_RELS),
    'xl/workbook.xml': strToU8(workbook),
    'xl/_rels/workbook.xml.rels': strToU8(WORKBOOK_RELS),
    'xl/styles.xml': strToU8(STYLES),
    'xl/worksheets/sheet1.xml': strToU8(sheetXml(sheet)),
  };
  // DEFLATE level 6 matches what spreadsheet tools emit; stored entries would also be valid.
  return Buffer.from(zipSync(files, { level: 6 }));
}
