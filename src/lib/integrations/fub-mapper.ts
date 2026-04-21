/**
 * FUB <-> NCC Field Mapping & Conflict Resolution
 *
 * Maps FUB data structures to NCC contact fields and vice versa.
 * Handles conflict resolution: newest wins for scalars, highest for scores, union for tags.
 */

import type { Contact, ContactInsert, LeadStage } from '@/types';
import type { FubPerson } from './fub-client';

// ============================================================
// Stage mapping
// ============================================================

const FUB_TO_NCC_STAGE: Record<string, LeadStage> = {
  'New Lead': 'new',
  'Prospect': 'new',
  'Attempted Contact': 'contacted',
  'Contacted': 'contacted',
  'Engaged': 'engaged',
  'Qualified': 'qualified',
  'Appointment Set': 'appointment_set',
  'Active Client': 'listing_signed',
  'Under Contract': 'under_contract',
  'Closed': 'closed',
  'Lost': 'lost',
  'Past Client': 'nurture',
  'Sphere': 'nurture',
  'Trash': 'lost',
};

const NCC_TO_FUB_STAGE: Record<LeadStage, string> = {
  'new': 'New Lead',
  'contacted': 'Contacted',
  'engaged': 'Engaged',
  'qualified': 'Qualified',
  'appointment_set': 'Appointment Set',
  'listing_signed': 'Active Client',
  'under_contract': 'Under Contract',
  'closed': 'Closed',
  'lost': 'Lost',
  'nurture': 'Past Client',
};

export function mapFubStageToNcc(fubStage: string | null): LeadStage {
  if (!fubStage) return 'new';
  return FUB_TO_NCC_STAGE[fubStage] ?? 'new';
}

export function mapNccStageToFub(nccStage: LeadStage): string {
  return NCC_TO_FUB_STAGE[nccStage] ?? 'New Lead';
}

// ============================================================
// FUB Person -> NCC Contact mapping
// ============================================================

export function fubPersonToContact(person: FubPerson): Partial<ContactInsert> {
  const primaryEmail = person.emails?.[0]?.value ?? null;
  const primaryPhone = person.phones?.[0]?.value ?? null;
  const secondaryPhone = person.phones?.[1]?.value ?? null;
  const address = person.addresses?.[0];

  return {
    first_name: person.firstName || 'Unknown',
    last_name: person.lastName || 'Unknown',
    email: primaryEmail ?? undefined,
    phone: primaryPhone ?? undefined,
    phone_secondary: secondaryPhone ?? undefined,
    street_address: address?.street ?? undefined,
    city: address?.city ?? undefined,
    state: address?.state ?? 'SC',
    zip: address?.code ?? undefined,
    lead_stage: mapFubStageToNcc(person.stage),
    tags: person.tags ?? [],
    original_source: 'fub' as const,
    source_detail: person.source ?? 'fub_sync',
    fub_contact_id: String(person.id),
  };
}

// ============================================================
// NCC Contact -> FUB Person mapping
// ============================================================

export function contactToFubPerson(contact: Contact): Partial<FubPerson> {
  const result: Partial<FubPerson> = {
    firstName: contact.first_name,
    lastName: contact.last_name,
    stage: mapNccStageToFub(contact.lead_stage),
    tags: contact.tags,
  };

  if (contact.email) {
    result.emails = [{ value: contact.email, type: 'home' }];
  }
  if (contact.phone) {
    result.phones = [{ value: contact.phone, type: 'mobile' }];
  }
  if (contact.street_address) {
    result.addresses = [{
      street: contact.street_address,
      city: contact.city ?? '',
      state: contact.state ?? 'SC',
      code: contact.zip ?? '',
      country: 'US',
    }];
  }

  return result;
}

// ============================================================
// Conflict Resolution
// ============================================================

export interface ConflictLog {
  field: string;
  nccValue: unknown;
  fubValue: unknown;
  resolution: 'ncc_wins' | 'fub_wins' | 'merged';
  reason: string;
}

/**
 * Resolve conflicts between NCC and FUB data.
 * Returns the merged update and a log of all resolutions.
 */
export function resolveConflicts(
  existing: Contact,
  incoming: Partial<ContactInsert>,
  incomingUpdatedAt: string
): { updates: Partial<ContactInsert>; conflicts: ConflictLog[] } {
  const updates: Record<string, unknown> = {};
  const conflicts: ConflictLog[] = [];

  const existingTime = new Date(existing.updated_at).getTime();
  const incomingTime = new Date(incomingUpdatedAt).getTime();
  const incomingIsNewer = incomingTime > existingTime;

  // Scalar fields: newest timestamp wins
  const scalarFields: (keyof Contact)[] = [
    'first_name', 'last_name', 'email', 'phone', 'phone_secondary',
    'street_address', 'city', 'state', 'zip', 'county', 'community',
  ];

  for (const field of scalarFields) {
    const incomingVal = (incoming as Record<string, unknown>)[field];
    const existingVal = existing[field];

    if (incomingVal === undefined || incomingVal === null) continue;
    if (existingVal === null || existingVal === undefined || existingVal === '') {
      // Fill empty — no conflict
      updates[field] = incomingVal;
      continue;
    }

    if (String(incomingVal) !== String(existingVal)) {
      if (incomingIsNewer) {
        updates[field] = incomingVal;
        conflicts.push({
          field,
          nccValue: existingVal,
          fubValue: incomingVal,
          resolution: 'fub_wins',
          reason: `FUB record is newer (${incomingUpdatedAt} > ${existing.updated_at})`,
        });
      } else {
        conflicts.push({
          field,
          nccValue: existingVal,
          fubValue: incomingVal,
          resolution: 'ncc_wins',
          reason: `NCC record is newer (${existing.updated_at} > ${incomingUpdatedAt})`,
        });
      }
    }
  }

  // Lead stage: newest wins
  if (incoming.lead_stage && incoming.lead_stage !== existing.lead_stage) {
    if (incomingIsNewer) {
      updates.lead_stage = incoming.lead_stage;
      conflicts.push({
        field: 'lead_stage',
        nccValue: existing.lead_stage,
        fubValue: incoming.lead_stage,
        resolution: 'fub_wins',
        reason: 'FUB stage change is more recent',
      });
    }
  }

  // Tags: union merge
  if (incoming.tags && incoming.tags.length > 0) {
    const existingTags = new Set(existing.tags ?? []);
    const newTags = (incoming.tags as string[]).filter((t) => !existingTags.has(t));
    if (newTags.length > 0) {
      updates.tags = [...(existing.tags ?? []), ...newTags];
      conflicts.push({
        field: 'tags',
        nccValue: existing.tags,
        fubValue: incoming.tags,
        resolution: 'merged',
        reason: `Union merge: added ${newTags.length} new tags`,
      });
    }
  }

  // FUB contact ID: always update
  if (incoming.fub_contact_id && incoming.fub_contact_id !== existing.fub_contact_id) {
    updates.fub_contact_id = incoming.fub_contact_id;
  }

  return { updates: updates as Partial<ContactInsert>, conflicts };
}
