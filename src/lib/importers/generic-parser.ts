/**
 * Generic CSV Parser
 *
 * Fully manual column mapping. User selects which CSV column maps to which contact field.
 * Used as fallback when neither Fello nor Open House format is detected.
 */

import { parseCsvText } from './csv-parser';
import type {
  ColumnMapping,
  ImportParseResult,
  ParsedContactRow,
  RowParseResult,
} from './types';
import type { ContactSource } from '@/types';

function parseRow(
  row: Record<string, string>,
  mappings: ColumnMapping[]
): RowParseResult {
  const mapped: Record<string, string> = {};

  // Build a case-insensitive lookup for row keys to handle header mismatches
  const rowLower: Record<string, string> = {};
  for (const key of Object.keys(row)) {
    rowLower[key.trim().toLowerCase()] = row[key];
  }

  for (const mapping of mappings) {
    if (!mapping.contactField) continue;
    // Try exact match first, then case-insensitive fallback
    const rawValue = row[mapping.csvHeader]
      ?? rowLower[mapping.csvHeader.trim().toLowerCase()];
    if (rawValue !== undefined) {
      const value = rawValue.trim();
      if (value.length > 0) {
        mapped[mapping.contactField] = value;
      }
    }
  }

  if (!mapped.first_name || !mapped.last_name) {
    return {
      success: false,
      error: 'Missing first name or last name',
      rawRow: row,
    };
  }

  const data: ParsedContactRow = {
    first_name: mapped.first_name,
    last_name: mapped.last_name,
    email: mapped.email || undefined,
    phone: normalizePhone(mapped.phone),
    phone_secondary: normalizePhone(mapped.phone_secondary),
    street_address: mapped.street_address || undefined,
    city: mapped.city || undefined,
    state: mapped.state || 'SC',
    zip: mapped.zip || undefined,
    county: mapped.county || undefined,
    community: mapped.community || undefined,
    property_value: parseNumber(mapped.property_value),
    equity_amount: parseNumber(mapped.equity_amount),
    equity_percentage: parseNumber(mapped.equity_percentage),
    mortgage_balance: parseNumber(mapped.mortgage_balance),
    ltv_ratio: parseNumber(mapped.ltv_ratio),
    years_owned: parseNumber(mapped.years_owned),
    last_sold_date: mapped.last_sold_date || undefined,
    last_sold_price: parseNumber(mapped.last_sold_price),
    fello_lead_score: parseIntScore(mapped.fello_lead_score),
    fello_propensity_score: normalizePropensity(mapped.fello_propensity_score),
    fello_contact_id: mapped.fello_contact_id || undefined,
    fub_contact_id: mapped.fub_contact_id || undefined,
    tags: parseTags(mapped.tags),
    source_detail: 'generic_csv_import',
  };

  return { success: true, data, rawRow: row };
}

/**
 * Parse a CSV with user-provided column mappings.
 */
export function parseGenericCsv(
  csvText: string,
  mappings: ColumnMapping[],
  source: ContactSource = 'manual'
): ImportParseResult {
  const { rows } = parseCsvText(csvText);

  const parsedRows: RowParseResult[] = rows.map((row) =>
    parseRow(row, mappings)
  );
  const successCount = parsedRows.filter((r) => r.success).length;

  return {
    source,
    sourceDetail: 'generic_csv_import',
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

function parseNumber(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/[$,%]/g, '').trim();
  const num = parseFloat(cleaned);
  return isNaN(num) ? undefined : num;
}

function parseIntScore(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const num = parseInt(raw, 10);
  if (isNaN(num)) return undefined;
  return Math.max(0, Math.min(100, num));
}

function normalizePropensity(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const lower = raw.toLowerCase().trim();
  if (lower === 'high' || lower === 'h') return 'high';
  if (lower === 'medium' || lower === 'med' || lower === 'm') return 'medium';
  if (lower === 'low' || lower === 'l') return 'low';
  return undefined;
}

function parseTags(raw: string | undefined): string[] | undefined {
  if (!raw) return undefined;
  return raw
    .split(/[,;|]/)
    .map((t) => t.trim().toLowerCase())
    .filter((t) => t.length > 0);
}
