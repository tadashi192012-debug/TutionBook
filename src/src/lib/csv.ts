/** CSV parsing / serialisation and an Excel-compatible (SpreadsheetML) export. */

export type CsvValue = string | number | null | undefined;

export function escapeCsvValue(value: CsvValue): string {
  const text = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function toCsv(rows: CsvValue[][], withBom = true): string {
  const body = rows.map((row) => row.map(escapeCsvValue).join(',')).join('\r\n');
  // BOM keeps Bangla text readable when the file is opened in Excel.
  return `${withBom ? '\uFEFF' : ''}${body}`;
}

/** RFC4180-ish parser with quote support, CRLF and blank line handling. */
export function parseCsv(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (inQuotes) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      field = '';
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
    } else if (char === '\r') {
      // ignored; \r\n is handled by the \n branch
    } else {
      field += char;
    }
  }
  row.push(field);
  if (row.some((cell) => cell.trim() !== '')) rows.push(row);
  return rows;
}

export function downloadFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeXml(value: CsvValue): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * SpreadsheetML 2003 workbook — opens natively in Excel, Numbers and Google
 * Sheets, keeps Bangla text intact, needs no extra dependency.
 */
export function toExcelXml(sheets: { name: string; rows: CsvValue[][] }[]): string {
  const sheetXml = sheets
    .map((sheet) => {
      const rowsXml = sheet.rows
        .map((row, rowIndex) => {
          const cells = row
            .map((cell) => {
              const isNumber = typeof cell === 'number' && Number.isFinite(cell);
              const type = isNumber ? 'Number' : 'String';
              return `<Cell><Data ss:Type="${type}">${escapeXml(cell)}</Data></Cell>`;
            })
            .join('');
          const isHeader = rowIndex === 0;
          return `<Row${isHeader ? ' ss:StyleID="header"' : ''}>${cells}</Row>`;
        })
        .join('');
      return `<Worksheet ss:Name="${escapeXml(sheet.name.slice(0, 31))}"><Table>${rowsXml}</Table></Worksheet>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="header"><Font ss:Bold="1"/><Interior ss:Color="#EDF2EF" ss:Pattern="Solid"/></Style>
  </Styles>
  ${sheetXml}
</Workbook>`;
}

/** TSV helpers used by spreadsheet copy/paste. */
export function toTsv(rows: CsvValue[][]): string {
  return rows
    .map((row) =>
      row
        .map((cell) => String(cell ?? '').replace(/\t/g, ' ').replace(/\r?\n/g, ' '))
        .join('\t'),
    )
    .join('\n');
}

export function parseTsv(text: string): string[][] {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((line, index, all) => !(index === all.length - 1 && line === ''))
    .map((line) => line.split('\t'));
}
