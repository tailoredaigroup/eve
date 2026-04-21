/**
 * Score Service
 *
 * Orchestrates scoring: calculate, persist to contact, log to score_history.
 */

import { createServiceClient } from '@/lib/db/supabase-client';
import type { Contact } from '@/types';
import {
  calculateCompositeScore,
  classifyTemperature,
  calculateDataQuality,
} from './composite-score';

export interface ScoreResult {
  contactId: string;
  compositeScore: number;
  leadTemperature: string;
  dataQualityScore: number;
}

/**
 * Score a single contact: calculate, persist, and log history.
 */
export async function scoreContact(contact: Contact): Promise<ScoreResult> {
  const supabase = createServiceClient();

  const { score, components } = calculateCompositeScore(contact);
  const temperature = classifyTemperature(score, contact);
  const qualityScore = calculateDataQuality(contact);

  // Update contact with scores
  await supabase
    .from('contacts')
    .update({
      ncc_composite_score: score,
      lead_temperature: temperature,
      data_quality_score: qualityScore,
    })
    .eq('id', contact.id);

  // Log to score_history
  await supabase.from('score_history').insert({
    contact_id: contact.id,
    composite_score: score,
    lead_temperature: temperature,
    score_components: components,
  });

  return {
    contactId: contact.id,
    compositeScore: score,
    leadTemperature: temperature,
    dataQualityScore: qualityScore,
  };
}

/**
 * Score a contact by ID (fetches, then scores).
 */
export async function scoreContactById(contactId: string): Promise<ScoreResult> {
  const supabase = createServiceClient();

  const { data, error } = await supabase
    .from('contacts')
    .select('*')
    .eq('id', contactId)
    .single();

  if (error || !data) {
    throw new Error(`Contact not found: ${contactId}`);
  }

  return scoreContact(data as Contact);
}

/**
 * Score all contacts in a batch (after import).
 */
export async function scoreBatch(contactIds: string[]): Promise<ScoreResult[]> {
  const supabase = createServiceClient();

  const { data, error } = await supabase
    .from('contacts')
    .select('*')
    .in('id', contactIds);

  if (error || !data) {
    throw new Error(`Failed to fetch contacts for scoring: ${error?.message}`);
  }

  const results: ScoreResult[] = [];
  for (const contact of data as Contact[]) {
    const result = await scoreContact(contact);
    results.push(result);
  }

  return results;
}

/**
 * Rescore all contacts (maintenance operation).
 */
export async function rescoreAll(): Promise<{ scored: number }> {
  const supabase = createServiceClient();
  let scored = 0;
  let offset = 0;
  const batchSize = 100;

  while (true) {
    const { data, error } = await supabase
      .from('contacts')
      .select('*')
      .range(offset, offset + batchSize - 1)
      .order('id');

    if (error) throw new Error(`Failed to fetch contacts: ${error.message}`);
    if (!data || data.length === 0) break;

    for (const contact of data as Contact[]) {
      await scoreContact(contact);
      scored++;
    }

    offset += batchSize;
  }

  return { scored };
}
