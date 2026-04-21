/**
 * Deduplication Engine
 *
 * Three-stage duplicate detection:
 * 1. Exact email match
 * 2. Exact phone match
 * 3. Fuzzy name + address match via pg_trgm (similarity > 0.7)
 *
 * Merge strategy on duplicate:
 * - Update empty fields with new data
 * - Keep highest scores
 * - Preserve original source
 * - Log the merge in ingestion_log
 */

import { createServiceClient } from '@/lib/db/supabase-client';
import type { Contact, ContactInsert } from '@/types';
import type { ParsedContactRow } from './types';

export interface DedupResult {
  isDuplicate: boolean;
  matchType: 'exact_email' | 'exact_phone' | 'fuzzy_name_address' | 'none';
  existingContact: Contact | null;
  mergedData: Partial<ContactInsert> | null;
}

/**
 * Check for duplicates against the existing database.
 */
export async function findDuplicate(
  row: ParsedContactRow
): Promise<DedupResult> {
  const supabase = createServiceClient();

  // Stage 1: Exact email match
  if (row.email) {
    const { data } = await supabase
      .from('contacts')
      .select('*')
      .eq('email', row.email.toLowerCase())
      .limit(1)
      .single();

    if (data) {
      return {
        isDuplicate: true,
        matchType: 'exact_email',
        existingContact: data as Contact,
        mergedData: buildMerge(data as Contact, row),
      };
    }
  }

  // Stage 2: Exact phone match
  if (row.phone) {
    const normalizedPhone = row.phone.replace(/[^\d]/g, '');
    const { data } = await supabase
      .from('contacts')
      .select('*')
      .eq('phone', normalizedPhone)
      .limit(1)
      .single();

    if (data) {
      return {
        isDuplicate: true,
        matchType: 'exact_phone',
        existingContact: data as Contact,
        mergedData: buildMerge(data as Contact, row),
      };
    }
  }

  // Stage 3: Fuzzy name + address match
  if (row.street_address) {
    const fullName = `${row.first_name} ${row.last_name}`;
    const { data } = await supabase.rpc('find_fuzzy_duplicates', {
      p_name: fullName,
      p_address: row.street_address,
      p_threshold: 0.7,
    });

    if (data && data.length > 0) {
      const existing = data[0] as Contact;
      return {
        isDuplicate: true,
        matchType: 'fuzzy_name_address',
        existingContact: existing,
        mergedData: buildMerge(existing, row),
      };
    }
  }

  return {
    isDuplicate: false,
    matchType: 'none',
    existingContact: null,
    mergedData: null,
  };
}

/**
 * Build a merged record: fill empty fields from new data, keep highest scores.
 */
export function buildMerge(
  existing: Contact,
  incoming: ParsedContactRow
): Partial<ContactInsert> {
  const updates: Record<string, unknown> = {};

  // Fill empty fields with new data (never overwrite existing non-null values)
  const fillIfEmpty = (field: keyof Contact, value: unknown) => {
    if (
      (existing[field] === null || existing[field] === undefined || existing[field] === '') &&
      value !== undefined &&
      value !== null &&
      value !== ''
    ) {
      updates[field] = value;
    }
  };

  fillIfEmpty('email', incoming.email?.toLowerCase());
  fillIfEmpty('phone', incoming.phone);
  fillIfEmpty('phone_secondary', incoming.phone_secondary);
  fillIfEmpty('street_address', incoming.street_address);
  fillIfEmpty('city', incoming.city);
  fillIfEmpty('state', incoming.state);
  fillIfEmpty('zip', incoming.zip);
  fillIfEmpty('county', incoming.county);
  fillIfEmpty('community', incoming.community);
  fillIfEmpty('property_value', incoming.property_value);
  fillIfEmpty('equity_amount', incoming.equity_amount);
  fillIfEmpty('equity_percentage', incoming.equity_percentage);
  fillIfEmpty('mortgage_balance', incoming.mortgage_balance);
  fillIfEmpty('ltv_ratio', incoming.ltv_ratio);
  fillIfEmpty('years_owned', incoming.years_owned);
  fillIfEmpty('last_sold_date', incoming.last_sold_date);
  fillIfEmpty('last_sold_price', incoming.last_sold_price);
  fillIfEmpty('fello_contact_id', incoming.fello_contact_id);
  fillIfEmpty('fub_contact_id', incoming.fub_contact_id);

  // Keep highest scores (overwrite if incoming is higher)
  if (
    incoming.fello_lead_score !== undefined &&
    (existing.fello_lead_score === null ||
      incoming.fello_lead_score > existing.fello_lead_score)
  ) {
    updates.fello_lead_score = incoming.fello_lead_score;
  }

  // For propensity, prefer high > medium > low
  if (incoming.fello_propensity_score) {
    const rank = { high: 3, medium: 2, low: 1 };
    const existingRank = existing.fello_propensity_score
      ? rank[existing.fello_propensity_score]
      : 0;
    const incomingRank =
      rank[incoming.fello_propensity_score as keyof typeof rank] ?? 0;
    if (incomingRank > existingRank) {
      updates.fello_propensity_score = incoming.fello_propensity_score;
    }
  }

  // Merge tags (union)
  if (incoming.tags && incoming.tags.length > 0) {
    const existingTags = new Set(existing.tags ?? []);
    const newTags = incoming.tags.filter((t) => !existingTags.has(t));
    if (newTags.length > 0) {
      updates.tags = [...(existing.tags ?? []), ...newTags];
    }
  }

  return updates as Partial<ContactInsert>;
}
