/**
 * Open House Sign-In Sheet Parser
 *
 * Handles sign-in sheets with basic contact info: name, email, phone, optional address.
 * More flexible header matching since sign-in sheets vary widely.
 */

import { parseCsvText } from './csv-parser';
import type {
  ColumnMapping,
  ImportParseResult,
  ParsedContactRow,
  RowParseResult,
} from './types';

const OPEN_HOUSE_COLUMN_MAP: Record<string, string> = {
  'first name': 'first_name',
  'first': 'first_name',
  'last name': 'last_name',
  'last': 'last_name',
  'name': '_full_name',
  'full name': '_full_name',
  'guest name': '_full_name',
  'visitor name': '_full_name',
  'email': 'email',
  'email address': 'email',
  'e-mail': 'email',
  'phone': 'phone',
  'phone number': 'phone',
  'cell': 'phone',
  'cell phone': 'phone',
  'mobile': 'phone',
  'telephone': 'phone',
  'address': 'street_address',
  'home address': 'street_address',
  'street address': 'street_address',
  'city': 'city',
  'state': 'state',
  'zip': 'zip',
  'zip code': 'zip',
  'notes': '_notes',
  'comments': '_notes',
  'agent': '_notes',
  'how did you hear about us': '_notes',
  'currently working with an agent': '_notes',
};

export function isOpenHouseExport(headers: string[]): boolean {
  const normalized = headers.map((h) => h.toLowerCase().trim());
  // Open house sheets typically have name + email or phone, but NOT property/equity fields
  const hasName = normalized.some(
    (h) => h.includes('name') || h === 'first' || h === 'last'
  );
  const hasContact = normalized.some(
    (h) => h.includes('email') || h.includes('phone') || h.includes('cell')
  );
  const hasPropertyFields = normalized.some(
    (h) => h.includes('equity') || h.includes('home value') || h.includes('lead score')
  );
  return hasName && hasContact && !hasPropertyFields;
}

export function buildOpenHouseMapping(headers: string[]): ColumnMapping[] {
  return headers.map((csvHeader) => {
    const normalized = csvHeader.toLowerCase().trim();
    const contactField = OPEN_HOUSE_COLUMN_MAP[normalized] ?? null;
    return { csvHeader, contactField };
  });
}

function parseRow(
  row: Record<string, string>,
  mappings: ColumnMapping[]
): RowParseResult {
  const mapped: Record<string, string> = {};

  for (const mapping of mappings) {
    if (mapping.contactField && row[mapping.csvHeader] !== undefined) {
      const value = row[mapping.csvHeader].trim();
      if (value.length > 0) {
        mapped[mapping.contactField] = value;
      }
    }
  }

  // Handle full name splitting
  if (mapped._full_name && (!mapped.first_name || !mapped.last_name)) {
    const parts = mapped._full_name.trim().split(/\s+/);
    if (!mapped.first_name) mapped.first_name = parts[0] ?? '';
    if (!mapped.last_name) mapped.last_name = parts.slice(1).join(' ') || '';
  }

  if (!mapped.first_name || !mapped.last_name) {
    return {
      success: false,
      error: 'Missing first name or last name',
      rawRow: row,
    };
  }

  // Require at least email or phone
  if (!mapped.email && !mapped.phone) {
    return {
      success: false,
      error: 'Must have at least an email or phone number',
      rawRow: row,
    };
  }

  const data: ParsedContactRow = {
    first_name: mapped.first_name,
    last_name: mapped.last_name,
    email: mapped.email || undefined,
    phone: normalizePhone(mapped.phone),
    street_address: mapped.street_address || undefined,
    city: mapped.city || undefined,
    state: mapped.state || 'SC',
    zip: mapped.zip || undefined,
    source_detail: 'open_house_sign_in',
  };

  return { success: true, data, rawRow: row };
}

export function parseOpenHouseCsv(csvText: string): ImportParseResult {
  const { headers, rows } = parseCsvText(csvText);
  const mappings = buildOpenHouseMapping(headers);

  const parsedRows: RowParseResult[] = rows.map((row) => parseRow(row, mappings));
  const successCount = parsedRows.filter((r) => r.success).length;

  return {
    source: 'open_house',
    sourceDetail: 'open_house_sign_in',
    rows: parsedRows,
    totalRows: parsedRows.length,
    successCount,
    errorCount: parsedRows.length - successCount,
    detectedMapping: mappings,
  };
}

function normalizePhone(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const digits = raw.replace(/[^\d+]/g, '');
  if (digits.length < 7) return undefined;
  return digits;
}
