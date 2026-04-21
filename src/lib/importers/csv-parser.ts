/**
 * Core CSV parsing utility.
 * Parses raw CSV text into an array of row objects keyed by header name.
 */

export interface CsvParseResult {
  headers: string[];
  rows: Record<string, string>[];
  totalRows: number;
}

export function parseCsvText(text: string): CsvParseResult {
  const lines = text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((line) => line.trim().length > 0);

  if (lines.length === 0) {
    return { headers: [], rows: [], totalRows: 0 };
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.trim());
  const rows: Record<string, string>[] = [];

  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i]);
    const row: Record<string, string> = {};
    for (let j = 0; j < headers.length; j++) {
      row[headers[j]] = (values[j] ?? '').trim();
    }
    rows.push(row);
  }

  return { headers, rows, totalRows: rows.length };
}

/**
 * Parse a single CSV line, respecting quoted fields with commas inside.
 */
function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];

    if (inQuotes) {
      if (char === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          // Escaped quote
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += char;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
      } else if (char === ',') {
        fields.push(current);
        current = '';
      } else {
        current += char;
      }
    }
  }
  fields.push(current);

  return fields;
}

/**
 * Validate a file for CSV import.
 */
export interface FileValidationResult {
  valid: boolean;
  error?: string;
}

export function validateCsvFile(
  filename: string,
  sizeBytes: number,
  maxSizeMb: number = 10
): FileValidationResult {
  const maxBytes = maxSizeMb * 1024 * 1024;

  if (!filename.toLowerCase().endsWith('.csv')) {
    return { valid: false, error: 'Only .csv files are accepted' };
  }

  if (sizeBytes > maxBytes) {
    return {
      valid: false,
      error: `File exceeds maximum size of ${maxSizeMb}MB`,
    };
  }

  if (sizeBytes === 0) {
    return { valid: false, error: 'File is empty' };
  }

  return { valid: true };
}
