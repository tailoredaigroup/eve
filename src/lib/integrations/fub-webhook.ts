/**
 * FUB Webhook Event Processing
 *
 * Handles: new_lead, stage_change, note_added, tag_added
 */

import { createServiceClient } from '@/lib/db/supabase-client';
import type { Contact } from '@/types';
import { fubPersonToContact, resolveConflicts } from './fub-mapper';
import { scoreContactById } from '@/lib/scoring/score-service';
import { routeContact } from '@/lib/routing/routing-service';
import type { FubPerson } from './fub-client';
import * as crypto from 'crypto';

export interface FubWebhookPayload {
  event: string;
  resourceId: number;
  data: {
    person?: FubPerson;
    stage?: string;
    note?: { subject: string; body: string };
    tag?: string;
  };
  timestamp: string;
}

/**
 * Verify FUB webhook signature.
 */
export function verifyWebhookSignature(
  payload: string,
  signature: string,
  secret: string
): boolean {
  const expected = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex');

  if (signature.length !== expected.length) return false;

  return crypto.timingSafeEqual(
    Buffer.from(signature),
    Buffer.from(expected)
  );
}

/**
 * Process a FUB webhook event.
 */
export async function processWebhookEvent(
  payload: FubWebhookPayload
): Promise<{ action: string; contactId?: string }> {
  switch (payload.event) {
    case 'new_lead':
      return handleNewLead(payload);
    case 'stage_change':
      return handleStageChange(payload);
    case 'note_added':
      return handleNoteAdded(payload);
    case 'tag_added':
      return handleTagAdded(payload);
    default:
      return { action: 'ignored' };
  }
}

async function handleNewLead(
  payload: FubWebhookPayload
): Promise<{ action: string; contactId?: string }> {
  const supabase = createServiceClient();
  const person = payload.data.person;
  if (!person) return { action: 'no_person_data' };

  const contactData = fubPersonToContact(person);
  const fubId = String(person.id);

  // Check for existing
  const { data: existing } = await supabase
    .from('contacts')
    .select('*')
    .eq('fub_contact_id', fubId)
    .limit(1)
    .single();

  if (existing) {
    // Merge
    const { updates } = resolveConflicts(
      existing as Contact,
      contactData,
      person.updated
    );

    if (Object.keys(updates).length > 0) {
      await supabase.from('contacts').update(updates).eq('id', existing.id);
    }

    try {
      await scoreContactById(existing.id);
      const freshContact = (await supabase.from('contacts').select('*').eq('id', existing.id).single()).data as Contact;
      if (freshContact) await routeContact(freshContact);
    } catch { /* non-fatal */ }

    return { action: 'merged', contactId: existing.id };
  }

  // Create new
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

  if (error) throw new Error(`Failed to create contact: ${error.message}`);

  try {
    await scoreContactById(newContact.id);
    const freshContact = (await supabase.from('contacts').select('*').eq('id', newContact.id).single()).data as Contact;
    if (freshContact) await routeContact(freshContact);
  } catch { /* non-fatal */ }

  return { action: 'created', contactId: newContact.id };
}

async function handleStageChange(
  payload: FubWebhookPayload
): Promise<{ action: string; contactId?: string }> {
  const supabase = createServiceClient();
  const fubId = String(payload.resourceId);
  const newStage = payload.data.stage;
  if (!newStage) return { action: 'no_stage_data' };

  const { data: contact } = await supabase
    .from('contacts')
    .select('*')
    .eq('fub_contact_id', fubId)
    .limit(1)
    .single();

  if (!contact) return { action: 'contact_not_found' };

  const { updates } = resolveConflicts(
    contact as Contact,
    { lead_stage: newStage as Contact['lead_stage'] },
    payload.timestamp
  );

  if (Object.keys(updates).length > 0) {
    await supabase.from('contacts').update(updates).eq('id', contact.id);
  }

  try {
    await scoreContactById(contact.id);
    const freshContact = (await supabase.from('contacts').select('*').eq('id', contact.id).single()).data as Contact;
    if (freshContact) await routeContact(freshContact);
  } catch { /* non-fatal */ }

  return { action: 'stage_updated', contactId: contact.id };
}

async function handleNoteAdded(
  payload: FubWebhookPayload
): Promise<{ action: string; contactId?: string }> {
  const supabase = createServiceClient();
  const fubId = String(payload.resourceId);

  const { data: contact } = await supabase
    .from('contacts')
    .select('id')
    .eq('fub_contact_id', fubId)
    .limit(1)
    .single();

  if (!contact) return { action: 'contact_not_found' };

  // Update last_agent_contact timestamp and increment interactions
  await supabase
    .from('contacts')
    .update({
      last_agent_contact: payload.timestamp,
      total_interactions: (contact as Contact).total_interactions
        ? (contact as Contact).total_interactions + 1
        : 1,
    })
    .eq('id', contact.id);

  // Log in ingestion_log
  await supabase.from('ingestion_log').insert({
    source: 'fub_webhook',
    raw_data: { event: 'note_added', ...payload.data },
    status: 'matched',
    matched_contact_id: contact.id,
    processed_at: new Date().toISOString(),
  });

  return { action: 'note_logged', contactId: contact.id };
}

async function handleTagAdded(
  payload: FubWebhookPayload
): Promise<{ action: string; contactId?: string }> {
  const supabase = createServiceClient();
  const fubId = String(payload.resourceId);
  const newTag = payload.data.tag;
  if (!newTag) return { action: 'no_tag_data' };

  const { data: contact } = await supabase
    .from('contacts')
    .select('id, tags')
    .eq('fub_contact_id', fubId)
    .limit(1)
    .single();

  if (!contact) return { action: 'contact_not_found' };

  const existingTags = (contact as Contact).tags ?? [];
  if (!existingTags.includes(newTag)) {
    await supabase
      .from('contacts')
      .update({ tags: [...existingTags, newTag] })
      .eq('id', contact.id);
  }

  return { action: 'tag_added', contactId: contact.id };
}
