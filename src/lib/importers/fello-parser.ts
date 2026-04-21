/**
 * Fello CSV Parser
 *
 * Auto-maps known Fello export column names to contact fields.
 * This is the critical path — first real data through the clearinghouse.
 */

import { parseCsvText } from './csv-parser';
import type {
  ColumnMapping,
  ImportParseResult,
  ParsedContactRow,
  RowParseResult,
} from './types';

/**
 * Known Fello CSV column names mapped to our contact fields.
 * Fello exports use these headers (case-insensitive matching).
 */
const FELLO_COLUMN_MAP: Record<string, string> = {
  // Identity — generic headers
  'first name': 'first_name',
  'last name': 'last_name',
  'first': 'first_name',
  'last': 'last_name',
  'email': 'email',
  'email address': 'email',
  'phone': 'phone',
  'phone number': 'phone',
  'mobile': 'phone',
  'mobile phone': 'phone',
  'secondary phone': 'phone_secondary',
  'home phone': 'phone_secondary',

  // Identity — real Fello export headers (prefixed with "Contact")
  'contact first name': 'first_name',
  'contact last name': 'last_name',
  'contact phone': 'phone',
  'contact email': 'email',

  // Address
  'property address': 'street_address',
  'address': 'street_address',
  'street address': 'street_address',
  'street': 'street_address',
  'city': 'city',
  'state': 'state',
  'zip': 'zip',
  'zip code': 'zip',
  'zipcode': 'zip',
  'postal code': 'zip',
  'county': 'county',
  'community': 'community',
  'subdivision': 'community',
  'neighborhood': 'community',

  // Property intelligence
  'home value': 'property_value',
  'property value': 'property_value',
  'estimated value': 'property_value',
  'avm': 'property_value',
  'equity': 'equity_amount',
  'equity amount': 'equity_amount',
  'equity %': 'equity_percentage',
  'equity percent': 'equity_percentage',
  'equity percentage': 'equity_percentage',
  'mortgage balance': 'mortgage_balance',
  'loan balance': 'mortgage_balance',
  'ltv': 'ltv_ratio',
  'ltv ratio': 'ltv_ratio',
  'years owned': 'years_owned',
  'length of ownership': 'years_owned',
  'last sold date': 'last_sold_date',
  'last sale date': 'last_sold_date',
  'last sold price': 'last_sold_price',
  'last sale price': 'last_sold_price',

  // Scoring
  'lead score': 'fello_lead_score',
  'score': 'fello_lead_score',
  'propensity score': 'fello_propensity_score',
  'propensity': 'fello_propensity_score',
  'likelihood to sell': 'fello_propensity_score',

  // Tags / segmentation
  'tags': 'tags',
  'labels': 'tags',
  'segment': 'tags',

  // External IDs
  'contact id': 'fello_contact_id',
  'fello id': 'fello_contact_id',
  'id': 'fello_contact_id',

  // Agent assignment (real Fello export)
  'assigned user name': 'assigned_agent_name',
  'assigned user email': '_skip',

  // Source and stage (real Fello export)
  'system source': 'source',
  'record status': 'lead_stage',
  'crm stage': 'lead_stage',
  'crm source': 'source',

  // Email opt-in (real Fello export — handled specially in parseRow)
  'email unsubscribed': '_skip',
  'email status': '_skip',

  // CRM integration (real Fello export — handled specially in parseRow)
  'crm name': '_skip',
  'crm user id': '_skip',
  'crm link': '_skip',

  // Fello activity columns — skip
  '# of submissions for contact': '_skip',
  '# of emails sent': '_skip',
  '# of emails opened': '_skip',
  '# of dashboard opened': '_skip',
  '# of dashboard clicked': '_skip',

  // Additional emails — skip (no secondary email field)
  'additional email 1': '_skip',
  'additional email 2': '_skip',
  'additional email 3': '_skip',
  'additional email 4': '_skip',
};

/**
 * Resolve a header to a mapped field name.
 * Tries exact match first, then strips "contact " prefix as fallback.
 */
function resolveHeader(raw: string): string | null {
  const normalized = raw.toLowerCase().trim();
  if (normalized in FELLO_COLUMN_MAP) {
    const field = FELLO_COLUMN_MAP[normalized];
    return field === '_skip' ? null : field;
  }
  // Fallback: strip "contact " prefix
  if (normalized.startsWith('contact ')) {
    const stripped = normalized.slice('contact '.length);
    if (stripped in FELLO_COLUMN_MAP) {
      const field = FELLO_COLUMN_MAP[stripped];
      return field === '_skip' ? null : field;
    }
  }
  return null;
}

/**
 * Fello-specific headers that distinguish it from other formats.
 * Must match at least 2 of these to be considered a Fello export.
 */
const FELLO_SIGNATURE_HEADERS = [
  'contact first name',
  'contact last name',
  'contact phone',
  'contact email',
  'system source',
  'record status',
  'assigned user name',
  'lead score',
  'email unsubscribed',
  '# of dashboard opened',
  'fello lead score',
  'fello id',
];

/**
 * Detect if a set of CSV headers looks like a Fello export.
 * Uses Fello-specific signature headers to avoid false positives on FUB exports.
 */
export function isFelloExport(headers: string[]): boolean {
  const normalized = new Set(headers.map((h) => h.toLowerCase().trim()));
  let signatureMatches = 0;
  for (const sig of FELLO_SIGNATURE_HEADERS) {
    if (normalized.has(sig)) {
      signatureMatches++;
    }
  }
  // Also count total mapped columns for confidence
  let totalMapped = 0;
  for (const header of headers) {
    if (resolveHeader(header) !== null) {
      totalMapped++;
    }
  }
  // Need at least 2 signature matches AND 3 total mapped columns
  return signatureMatches >= 2 && totalMapped >= 3;
}

/**
 * Build column mappings for a Fello CSV.
 */
export function buildFelloMapping(headers: string[]): ColumnMapping[] {
  return headers.map((csvHeader) => {
    const contactField = resolveHeader(csvHeader);
    return { csvHeader, contactField };
  });
}

/**
 * Parse a raw CSV row into a ParsedContactRow using Fello mappings.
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
        mapped[mapping.contactField] = value;
      }
    }
  }

  // Require at minimum a first and last name
  if (!mapped.first_name && !mapped.last_name) {
    // Try to split a "full name" or "name" field if present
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

  // Derive email_opted_in from "Email Unsubscribed" column (inverted: "Yes" = opted out)
  let emailOptedIn: boolean | undefined;
  const unsubKey = findRowKey(row, 'email unsubscribed');
  if (unsubKey) {
    const val = row[unsubKey].toLowerCase().trim();
    if (val.length > 0) {
      emailOptedIn = val !== 'yes' && val !== 'true' && val !== '1';
    }
  }

  // Derive FUB contact ID from CRM fields
  let fubContactId: string | undefined;
  const crmNameKey = findRowKey(row, 'crm name');
  const crmUserIdKey = findRowKey(row, 'crm user id');
  if (crmNameKey && crmUserIdKey) {
    const crmName = row[crmNameKey].toLowerCase().trim();
    const crmUserId = row[crmUserIdKey].trim();
    if (crmUserId && (crmName.includes('followupboss') || crmName.includes('fub'))) {
      fubContactId = crmUserId;
    }
  }

  // Normalize lead stage from Fello's "Record Status" or "CRM Stage"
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
    fub_contact_id: fubContactId,
    tags: parseTags(mapped.tags),
    source_detail: 'fello_csv_import',
    assigned_agent_name: mapped.assigned_agent_name || undefined,
    lead_stage: leadStage,
    email_opted_in: emailOptedIn,
    source: mapped.source || undefined,
  };

  return { success: true, data, rawRow: row };
}

/**
 * Parse an entire Fello CSV export.
 */
export function parseFelloCsv(csvText: string): ImportParseResult {
  const { headers, rows } = parseCsvText(csvText);
  const mappings = buildFelloMapping(headers);

  const parsedRows: RowParseResult[] = rows.map((row) => parseRow(row, mappings));
  const successCount = parsedRows.filter((r) => r.success).length;

  return {
    source: 'fello',
    sourceDetail: 'fello_csv_import',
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

/**
 * Find a row key by case-insensitive match.
 */
function findRowKey(row: Record<string, string>, target: string): string | undefined {
  return Object.keys(row).find((k) => k.toLowerCase().trim() === target);
}

/**
 * Map Fello "Record Status" / "CRM Stage" values to our LeadStage.
 */
function normalizeLeadStage(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const lower = raw.toLowerCase().trim();
  const stageMap: Record<string, string> = {
    'new': 'new',
    'marketing': 'nurture',
    'contacted': 'contacted',
    'engaged': 'engaged',
    'qualified': 'qualified',
    'appointment set': 'appointment_set',
    'appointment': 'appointment_set',
    'listing signed': 'listing_signed',
    'listing': 'listing_signed',
    'under contract': 'under_contract',
    'contract': 'under_contract',
    'closed': 'closed',
    'closed won': 'closed',
    'lost': 'lost',
    'closed lost': 'lost',
    'nurture': 'nurture',
    'active': 'engaged',
    'prospect': 'new',
    'lead': 'new',
  };
  return stageMap[lower] ?? 'new';
}

function normalizePhone(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  // Strip everything except digits and leading +
  const digits = raw.replace(/[^\d+]/g, '');
  if (digits.length < 7) return undefined;
  return digits;
}

function parseNumber(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  // Remove $, commas, % signs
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
  // Try numeric: >= 70 high, >= 40 medium, else low
  const num = parseInt(raw, 10);
  if (!isNaN(num)) {
    if (num >= 70) return 'high';
    if (num >= 40) return 'medium';
    return 'low';
  }
  return undefined;
}

function parseTags(raw: string | undefined): string[] | undefined {
  if (!raw) return undefined;
  return raw
    .split(/[,;|]/)
    .map((t) => t.trim().toLowerCase())
    .filter((t) => t.length > 0);
}
