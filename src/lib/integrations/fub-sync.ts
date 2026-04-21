/**
 * FUB Bidirectional Sync Engine
 *
 * Inbound: FUB -> NCC (pull contacts, merge/create)
 * Outbound: NCC -> FUB (push scores, tags, assignments)
 */

import { createServiceClient } from '@/lib/db/supabase-client';
import type { Contact } from '@/types';
import * as fubClient from './fub-client';
import {
  fubPersonToContact,
  contactToFubPerson,
  resolveConflicts,
} from './fub-mapper';
import { scoreContactById } from '@/lib/scoring/score-service';
import { routeContact } from '@/lib/routing/routing-service';

export interface SyncResult {
  direction: 'inbound' | 'outbound';
  processed: number;
  created: number;
  updated: number;
  failed: number;
  errors: Array<{ id: string; error: string }>;
}

// ============================================================
// Inbound sync: FUB -> NCC
// ============================================================

export async function syncInbound(
  updatedSince?: string
): Promise<SyncResult> {
  const supabase = createServiceClient();
  const result: SyncResult = {
    direction: 'inbound',
    processed: 0,
    created: 0,
    updated: 0,
    failed: 0,
    errors: [],
  };

  // Create sync status record
  const { data: syncRecord } = await supabase
    .from('sync_status')
    .insert({
      integration: 'fub',
      direction: 'inbound',
      status: 'running',
      started_at: new Date().toISOString(),
    })
    .select()
    .single();

  const syncId = syncRecord?.id;

  try {
    let offset = 0;
    let hasMore = true;

    while (hasMore) {
      const response = await fubClient.listPeople(offset, 100, updatedSince);
      const people = response.people ?? [];

      if (people.length === 0) {
        hasMore = false;
        break;
      }

      for (const person of people) {
        result.processed++;

        try {
          const contactData = fubPersonToContact(person);

          // Check for existing contact by fub_contact_id or email
          const { data: existing } = await supabase
            .from('contacts')
            .select('*')
            .or(`fub_contact_id.eq.${person.id},email.eq.${person.emails?.[0]?.value ?? '__none__'}`)
            .limit(1)
            .single();

          if (existing) {
            // Merge with conflict resolution
            const { updates, conflicts } = resolveConflicts(
              existing as Contact,
              contactData,
              person.updated
            );

            if (Object.keys(updates).length > 0) {
              await supabase
                .from('contacts')
                .update(updates)
                .eq('id', existing.id);

              // Log conflicts in ingestion_log
              if (conflicts.length > 0) {
                await supabase.from('ingestion_log').insert({
                  source: 'fub_sync',
                  raw_data: { person_id: person.id, conflicts },
                  status: 'matched',
                  matched_contact_id: existing.id,
                  processed_at: new Date().toISOString(),
                });
              }

              // Re-score after merge
              try {
                await scoreContactById(existing.id);
              } catch { /* non-fatal */ }

              result.updated++;
            } else {
              result.processed--; // Don't count no-ops
            }
          } else {
            // Create new contact
            const fullContact = {
              ...contactData,
              original_source: 'fub' as const,
              original_source_date: person.created,
            };

            const { data: newContact, error } = await supabase
              .from('contacts')
              .insert(fullContact)
              .select()
              .single();

            if (error) throw new Error(error.message);

            // Score and route new contact
            try {
              await scoreContactById(newContact.id);
              const contact = (await supabase
                .from('contacts')
                .select('*')
                .eq('id', newContact.id)
                .single()).data as Contact;
              if (contact) await routeContact(contact);
            } catch { /* non-fatal */ }

            result.created++;
          }
        } catch (err) {
          result.failed++;
          result.errors.push({
            id: String(person.id),
            error: err instanceof Error ? err.message : 'Unknown error',
          });
        }
      }

      offset += people.length;
      if (people.length < 100) hasMore = false;
    }
  } catch (err) {
    // Top-level API failure
    result.errors.push({
      id: 'api',
      error: err instanceof Error ? err.message : 'FUB API error',
    });
  }

  // Update sync status
  if (syncId) {
    await supabase
      .from('sync_status')
      .update({
        status: result.failed > 0 && result.created === 0 && result.updated === 0 ? 'failed' : 'completed',
        records_processed: result.processed,
        records_created: result.created,
        records_updated: result.updated,
        records_failed: result.failed,
        error_message: result.errors.length > 0 ? result.errors[0].error : null,
        completed_at: new Date().toISOString(),
      })
      .eq('id', syncId);
  }

  return result;
}

// ============================================================
// Outbound sync: NCC -> FUB
// ============================================================

export async function syncOutbound(
  contactIds?: string[]
): Promise<SyncResult> {
  const supabase = createServiceClient();
  const result: SyncResult = {
    direction: 'outbound',
    processed: 0,
    created: 0,
    updated: 0,
    failed: 0,
    errors: [],
  };

  const { data: syncRecord } = await supabase
    .from('sync_status')
    .insert({
      integration: 'fub',
      direction: 'outbound',
      status: 'running',
      started_at: new Date().toISOString(),
    })
    .select()
    .single();

  const syncId = syncRecord?.id;

  try {
    let query = supabase.from('contacts').select('*');

    if (contactIds && contactIds.length > 0) {
      query = query.in('id', contactIds);
    } else {
      // Only sync contacts that have been updated recently or have FUB IDs
      query = query.not('fub_contact_id', 'is', null);
    }

    const { data: contacts, error } = await query;
    if (error) throw new Error(error.message);

    for (const contact of (contacts ?? []) as Contact[]) {
      result.processed++;

      try {
        const fubData = contactToFubPerson(contact);

        // Add NCC score as a tag
        if (contact.ncc_composite_score !== null) {
          const scoreTags = [`ncc_score_${contact.ncc_composite_score}`];
          if (contact.lead_temperature) {
            scoreTags.push(`ncc_temp_${contact.lead_temperature}`);
          }
          fubData.tags = [...(fubData.tags ?? []), ...scoreTags];
        }

        if (contact.fub_contact_id) {
          // Update existing FUB person
          await fubClient.updatePerson(
            parseInt(contact.fub_contact_id, 10),
            fubData
          );
          result.updated++;
        } else {
          // Create new FUB person
          const newPerson = await fubClient.createPerson(fubData);

          // Store the FUB ID back
          await supabase
            .from('contacts')
            .update({ fub_contact_id: String(newPerson.id) })
            .eq('id', contact.id);

          result.created++;
        }
      } catch (err) {
        result.failed++;
        const errObj = err as { message?: string; status?: number; retryable?: boolean };
        result.errors.push({
          id: contact.id,
          error: errObj.message ?? 'FUB push failed',
        });
      }
    }
  } catch (err) {
    result.errors.push({
      id: 'query',
      error: err instanceof Error ? err.message : 'Failed to query contacts',
    });
  }

  if (syncId) {
    await supabase
      .from('sync_status')
      .update({
        status: result.failed > 0 && result.created === 0 && result.updated === 0 ? 'failed' : 'completed',
        records_processed: result.processed,
        records_created: result.created,
        records_updated: result.updated,
        records_failed: result.failed,
        error_message: result.errors.length > 0 ? result.errors[0].error : null,
        completed_at: new Date().toISOString(),
      })
      .eq('id', syncId);
  }

  return result;
}

/**
 * Push routing tags to FUB for a specific contact.
 */
export async function pushRoutingTags(
  contact: Contact,
  channels: string[]
): Promise<void> {
  if (!contact.fub_contact_id) return;

  const fubId = parseInt(contact.fub_contact_id, 10);
  const routingTags = channels.map((ch) => `routed_${ch}`);

  await fubClient.addTags(fubId, routingTags);
}
