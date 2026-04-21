/**
 * Follow Up Boss (FUB) CSV Parser
 *
 * Auto-maps FUB export column names to contact fields.
 * FUB exports have 141+ columns with "Address 1 - Street" style naming.
 */

import { parseCsvText } from './csv-parser';
import type {
  ColumnMapping,
  ImportParseResult,
  ParsedContactRow,
  RowParseResult,
} from './types';

/**
 * Known FUB CSV column names mapped to our contact fields.
 * Case-insensitive matching applied at lookup time.
 */
const FUB_COLUMN_MAP: Record<string, string> = {
  // Identity
  'first name': 'first_name',
  'last name': 'last_name',
  'email 1': 'email',
  'email 2': '_skip',
  'email 3': '_skip',
  'phone 1': 'phone',
  'phone 2': 'phone_secondary',
  'phone 3': '_skip',

  // Assignment and stage
  'stage': 'lead_stage',
  'lead source': 'source',
  'assigned to': 'assigned_agent_name',
  'tags': 'tags',

  // Address 1 (mailing/contact address)
  'address 1 - street': 'street_address',
  'address 1 - city': 'city',
  'address 1 - state': 'state',
  'address 1 - zip': 'zip',

  // Property address (fallback if Address 1 is empty)
  'property address': '_property_address',
  'property city': '_property_city',
  'property state': '_property_state',
  'property postal code': '_property_zip',
  'property county': 'county',

  // Property data
  'property price': 'property_value',
  'listing price': 'listing_price',

  // Community
  'community': 'community',

  // External ID
  'id': 'fub_contact_id',

  // Metadata we can use
  'notes': 'notes',
  'birthday': 'birthday',

  // Deal fields
  'deal stage': 'deal_stage',
  'deal price': 'deal_price',
  'deal close date': 'deal_close_date',

  // Fields to explicitly skip
  'date added': '_skip',
  'is contacted': '_skip',
  'date created': '_skip',
  'last activity': '_skip',
  'last communication': '_skip',
  'last incoming communication': '_skip',
  'last outgoing communication': '_skip',
  'property beds': '_skip',
  'property baths': '_skip',
  'property sq ft': '_skip',
  'property lot size': '_skip',
  'property year built': '_skip',
  'property type': '_skip',
  'property mls': '_skip',
  'property url': '_skip',
  'address 2 - street': '_skip',
  'address 2 - city': '_skip',
  'address 2 - state': '_skip',
  'address 2 - zip': '_skip',
  'collaborators': '_skip',
  'source url': '_skip',
  'background': '_skip',
  'entered stage date': '_skip',
  'price range': '_skip',
};

/**
 * Resolve a FUB header to a mapped field name.
 */
function resolveHeader(raw: string): string | null {
  const normalized = raw.toLowerCase().trim();
  if (normalized in FUB_COLUMN_MAP) {
    const field = FUB_COLUMN_MAP[normalized];
    return field === '_skip' ? null : field;
  }
  return null;
}

/**
 * Detect if a set of CSV headers looks like a Follow Up Boss export.
 * FUB exports have "Date Added", "Assigned To", "Is Contacted", "Email 1", "Phone 1".
 */
export function isFubExport(headers: string[]): boolean {
  const normalized = new Set(headers.map((h) => h.toLowerCase().trim()));
  const fubSignatures = ['date added', 'assigned to', 'email 1'];
  const matchCount = fubSignatures.filter((sig) => normalized.has(sig)).length;
  return matchCount >= 3;
}

/**
 * Build column mappings for a FUB CSV.
 */
export function buildFubMapping(headers: string[]): ColumnMapping[] {
  return headers.map((csvHeader) => {
    const contactField = resolveHeader(csvHeader);
    return { csvHeader, contactField };
  });
}

/**
 * Parse a raw CSV row into a ParsedContactRow using FUB mappings.
 */
function parseRow(
  row: Record<string, string>,
  mappings: ColumnMapping[]
): RowParseResult {
  const mapped: Record<string, string> = {};

  for (const mapping of mappings) {
    if (mapping.contactField && row[mapping.csvHeader] !== undefined) {
      const value = row[mapping.csvHeader].trim();
      if (value.length > 0) {
        // For fallback fields, only set if the primary isn't already populated
        if (mapping.contactField.startsWith('_property_')) {
          const primaryField = mapping.contactField.replace('_property_', '');
          const targetField =
            primaryField === 'address' ? 'street_address' :
            primaryField === 'zip' ? 'zip' :
            primaryField;
          if (!mapped[targetField]) {
            mapped[targetField] = value;
          }
        } else {
          mapped[mapping.contactField] = value;
        }
      }
    }
  }

  // Require at minimum a first and last name
  if (!mapped.first_name && !mapped.last_name) {
    const fullNameKey = Object.keys(row).find(
      (k) => k.toLowerCase().trim() === 'name' || k.toLowerCase().trim() === 'full name'
    );
    if (fullNameKey && row[fullNameKey]) {
      const parts = row[fullNameKey].trim().split(/\s+/);
      mapped.first_name = parts[0] ?? '';
      mapped.last_name = parts.slice(1).join(' ') || '';
    }
  }

  if (!mapped.first_name || !mapped.last_name) {
    return {
      success: false,
      error: 'Missing first name or last name',
      rawRow: row,
    };
  }

  const leadStage = normalizeLeadStage(mapped.lead_stage);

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
    listing_price: parseNumber(mapped.listing_price),
    fub_contact_id: mapped.fub_contact_id || undefined,
    tags: parseTags(mapped.tags),
    source_detail: 'fub_csv_import',
    assigned_agent_name: mapped.assigned_agent_name || undefined,
    lead_stage: leadStage,
    source: mapped.source || undefined,
    notes: mapped.notes || undefined,
    birthday: mapped.birthday || undefined,
    deal_stage: mapped.deal_stage || undefined,
    deal_price: parseNumber(mapped.deal_price),
    deal_close_date: mapped.deal_close_date || undefined,
  };

  return { success: true, data, rawRow: row };
}

/**
 * Parse an entire Follow Up Boss CSV export.
 */
export function parseFubCsv(csvText: string): ImportParseResult {
  const { headers, rows } = parseCsvText(csvText);
  const mappings = buildFubMapping(headers);

  const parsedRows: RowParseResult[] = rows.map((row) => parseRow(row, mappings));
  const successCount = parsedRows.filter((r) => r.success).length;

  return {
    source: 'fub',
    sourceDetail: 'fub_csv_import',
    rows: parsedRows,
    totalRows: parsedRows.length,
    successCount,
    errorCount: parsedRows.length - successCount,
    detectedMapping: mappings,
  };
}

// ============================================================
// Utility functions
// ============================================================

function normalizeLeadStage(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const lower = raw.toLowerCase().trim();
  const stageMap: Record<string, string> = {
    'new': 'new',
    'new lead': 'new',
    'contacted': 'contacted',
    'engaged': 'engaged',
    'appointment set': 'appointment_set',
    'appointment': 'appointment_set',
    'active': 'engaged',
    'past client': 'nurture',
    'past clients': 'nurture',
    'prospect': 'new',
    'qualified': 'qualified',
    'listing signed': 'listing_signed',
    'under contract': 'under_contract',
    'closed': 'closed',
    'closed won': 'closed',
    'lost': 'lost',
    'closed lost': 'lost',
    'trash': 'lost',
    'unqualified': 'lost',
    'nurture': 'nurture',
    'sphere': 'nurture',
  };
  return stageMap[lower] ?? 'new';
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

function parseTags(raw: string | undefined): string[] | undefined {
  if (!raw) return undefined;
  return raw
    .split(/[,;|]/)
    .map((t) => t.trim().toLowerCase())
    .filter((t) => t.length > 0);
}
