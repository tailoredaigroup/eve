import type { ContactSource } from '@/types';

/**
 * A column mapping entry: maps a CSV header to a contact field.
 */
export interface ColumnMapping {
  csvHeader: string;
  contactField: string | null; // null = skip this column
}

/**
 * A parsed contact row ready for import (pre-validation).
 */
export interface ParsedContactRow {
  first_name: string;
  last_name: string;
  email?: string;
  phone?: string;
  phone_secondary?: string;
  street_address?: string;
  city?: string;
  state?: string;
  zip?: string;
  county?: string;
  community?: string;
  property_value?: number;
  equity_amount?: number;
  equity_percentage?: number;
  mortgage_balance?: number;
  ltv_ratio?: number;
  years_owned?: number;
  last_sold_date?: string;
  last_sold_price?: number;
  fello_lead_score?: number;
  fello_propensity_score?: string;
  fello_contact_id?: string;
  fub_contact_id?: string;
  tags?: string[];
  source_detail?: string;
  assigned_agent_name?: string;
  lead_stage?: string;
  email_opted_in?: boolean;
  source?: string;
  listing_price?: number;
  notes?: string;
  birthday?: string;
  deal_stage?: string;
  deal_price?: number;
  deal_close_date?: string;
}

/**
 * Result of parsing a single row.
 */
export interface RowParseResult {
  success: boolean;
  data?: ParsedContactRow;
  error?: string;
  rawRow: Record<string, string>;
}

/**
 * Result of parsing an entire CSV file.
 */
export interface ImportParseResult {
  source: ContactSource;
  sourceDetail: string;
  rows: RowParseResult[];
  totalRows: number;
  successCount: number;
  errorCount: number;
  detectedMapping: ColumnMapping[];
}

/**
 * All mappable contact fields with labels for the UI.
 */
export const MAPPABLE_FIELDS: { value: string; label: string; group: string }[] = [
  // Identity
  { value: 'first_name', label: 'First Name', group: 'Identity' },
  { value: 'last_name', label: 'Last Name', group: 'Identity' },
  { value: 'email', label: 'Email', group: 'Identity' },
  { value: 'phone', label: 'Phone', group: 'Identity' },
  { value: 'phone_secondary', label: 'Secondary Phone', group: 'Identity' },
  // Address
  { value: 'street_address', label: 'Street Address', group: 'Address' },
  { value: 'city', label: 'City', group: 'Address' },
  { value: 'state', label: 'State', group: 'Address' },
  { value: 'zip', label: 'ZIP Code', group: 'Address' },
  { value: 'county', label: 'County', group: 'Address' },
  { value: 'community', label: 'Community', group: 'Address' },
  // Property
  { value: 'property_value', label: 'Property Value', group: 'Property' },
  { value: 'equity_amount', label: 'Equity Amount', group: 'Property' },
  { value: 'equity_percentage', label: 'Equity %', group: 'Property' },
  { value: 'mortgage_balance', label: 'Mortgage Balance', group: 'Property' },
  { value: 'ltv_ratio', label: 'LTV Ratio', group: 'Property' },
  { value: 'years_owned', label: 'Years Owned', group: 'Property' },
  { value: 'last_sold_date', label: 'Last Sold Date', group: 'Property' },
  { value: 'last_sold_price', label: 'Last Sold Price', group: 'Property' },
  // Scoring
  { value: 'fello_lead_score', label: 'Fello Lead Score', group: 'Scoring' },
  { value: 'fello_propensity_score', label: 'Fello Propensity', group: 'Scoring' },
  // Tags
  { value: 'tags', label: 'Tags', group: 'Other' },
  // Assignment
  { value: 'assigned_agent_name', label: 'Assigned Agent', group: 'Other' },
  { value: 'lead_stage', label: 'Lead Stage', group: 'Other' },
  { value: 'email_opted_in', label: 'Email Opted In', group: 'Other' },
  { value: 'source', label: 'Source', group: 'Other' },
  // FUB-specific
  { value: 'listing_price', label: 'Listing Price', group: 'Property' },
  { value: 'notes', label: 'Notes', group: 'Other' },
  { value: 'birthday', label: 'Birthday', group: 'Other' },
  { value: 'deal_stage', label: 'Deal Stage', group: 'Other' },
  { value: 'deal_price', label: 'Deal Price', group: 'Other' },
  { value: 'deal_close_date', label: 'Deal Close Date', group: 'Other' },
  // External IDs
  { value: 'fello_contact_id', label: 'Fello Contact ID', group: 'Other' },
  { value: 'fub_contact_id', label: 'FUB Contact ID', group: 'Other' },
];
