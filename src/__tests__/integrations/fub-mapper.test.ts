import { describe, it, expect } from 'vitest';
import {
  fubPersonToContact,
  contactToFubPerson,
  resolveConflicts,
  mapFubStageToNcc,
  mapNccStageToFub,
} from '@/lib/integrations/fub-mapper';
import type { Contact } from '@/types';
import type { FubPerson } from '@/lib/integrations/fub-client';

function makeFubPerson(overrides: Partial<FubPerson> = {}): FubPerson {
  return {
    id: 12345,
    firstName: 'Maria',
    lastName: 'Testman',
    emails: [{ value: 'maria@test.com', type: 'home' }],
    phones: [{ value: '843-555-0100', type: 'mobile' }],
    addresses: [{
      street: '123 Main St',
      city: 'Bluffton',
      state: 'SC',
      code: '29910',
      country: 'US',
    }],
    stage: 'Qualified',
    tags: ['vip', 'golf-community'],
    assignedTo: 1,
    assignedLenderName: null,
    source: 'Website',
    sourceUrl: null,
    contacted: true,
    price: 850000,
    lastActivity: '2026-03-27T10:00:00Z',
    created: '2026-03-01T00:00:00Z',
    updated: '2026-03-27T10:00:00Z',
    ...overrides,
  };
}

function makeContact(overrides: Partial<Contact> = {}): Contact {
  return {
    id: '550e8400-e29b-41d4-a716-446655440000',
    first_name: 'Maria', last_name: 'Testman',
    email: 'maria@test.com', email_status: 'valid',
    phone: '8435550100', phone_status: 'valid',
    phone_secondary: null,
    street_address: '123 Main St', city: 'Bluffton', state: 'SC', zip: '29910',
    county: null, community: null,
    property_value: null, equity_amount: null, equity_percentage: null,
    mortgage_balance: null, ltv_ratio: null, years_owned: null,
    last_sold_date: null, last_sold_price: null,
    fello_lead_score: 70, fello_propensity_score: 'medium',
    ncc_composite_score: 55, lead_temperature: 'warm',
    assigned_agent_id: null, lead_stage: 'engaged',
    tags: ['existing-tag'], segments: [],
    original_source: 'fello', source_detail: null, original_source_date: null,
    email_opted_in: true, sms_opted_in: false, mail_opted_in: true, do_not_contact: false,
    last_email_open: null, last_email_click: null, last_dashboard_view: null,
    last_form_submission: null, last_website_visit: null, last_agent_contact: null,
    total_interactions: 3,
    fello_contact_id: 'fello_123', fub_contact_id: '12345',
    data_quality_score: 60, last_cleaned_at: null,
    created_at: '2026-03-20T00:00:00Z', updated_at: '2026-03-25T00:00:00Z',
    ...overrides,
  };
}

// ============================================================
// Stage mapping
// ============================================================

describe('mapFubStageToNcc', () => {
  it('maps known FUB stages', () => {
    expect(mapFubStageToNcc('New Lead')).toBe('new');
    expect(mapFubStageToNcc('Contacted')).toBe('contacted');
    expect(mapFubStageToNcc('Qualified')).toBe('qualified');
    expect(mapFubStageToNcc('Active Client')).toBe('listing_signed');
    expect(mapFubStageToNcc('Under Contract')).toBe('under_contract');
    expect(mapFubStageToNcc('Closed')).toBe('closed');
    expect(mapFubStageToNcc('Lost')).toBe('lost');
    expect(mapFubStageToNcc('Past Client')).toBe('nurture');
  });

  it('defaults unknown stages to new', () => {
    expect(mapFubStageToNcc('Custom Stage')).toBe('new');
  });

  it('handles null stage', () => {
    expect(mapFubStageToNcc(null)).toBe('new');
  });
});

describe('mapNccStageToFub', () => {
  it('maps all NCC stages', () => {
    expect(mapNccStageToFub('new')).toBe('New Lead');
    expect(mapNccStageToFub('qualified')).toBe('Qualified');
    expect(mapNccStageToFub('closed')).toBe('Closed');
    expect(mapNccStageToFub('nurture')).toBe('Past Client');
  });
});

// ============================================================
// FUB -> NCC mapping
// ============================================================

describe('fubPersonToContact', () => {
  it('maps all fields correctly', () => {
    const person = makeFubPerson();
    const contact = fubPersonToContact(person);

    expect(contact.first_name).toBe('Maria');
    expect(contact.last_name).toBe('Testman');
    expect(contact.email).toBe('maria@test.com');
    expect(contact.phone).toBe('843-555-0100');
    expect(contact.street_address).toBe('123 Main St');
    expect(contact.city).toBe('Bluffton');
    expect(contact.state).toBe('SC');
    expect(contact.zip).toBe('29910');
    expect(contact.lead_stage).toBe('qualified');
    expect(contact.tags).toEqual(['vip', 'golf-community']);
    expect(contact.fub_contact_id).toBe('12345');
    expect(contact.original_source).toBe('fub');
  });

  it('handles missing emails/phones', () => {
    const person = makeFubPerson({ emails: [], phones: [] });
    const contact = fubPersonToContact(person);
    expect(contact.email).toBeUndefined();
    expect(contact.phone).toBeUndefined();
  });

  it('handles missing address', () => {
    const person = makeFubPerson({ addresses: [] });
    const contact = fubPersonToContact(person);
    expect(contact.street_address).toBeUndefined();
  });

  it('extracts secondary phone', () => {
    const person = makeFubPerson({
      phones: [
        { value: '843-555-0100', type: 'mobile' },
        { value: '843-555-0200', type: 'home' },
      ],
    });
    const contact = fubPersonToContact(person);
    expect(contact.phone).toBe('843-555-0100');
    expect(contact.phone_secondary).toBe('843-555-0200');
  });
});

// ============================================================
// NCC -> FUB mapping
// ============================================================

describe('contactToFubPerson', () => {
  it('maps contact to FUB format', () => {
    const contact = makeContact();
    const person = contactToFubPerson(contact);

    expect(person.firstName).toBe('Maria');
    expect(person.lastName).toBe('Testman');
    expect(person.stage).toBe('Engaged');
    expect(person.emails?.[0].value).toBe('maria@test.com');
    expect(person.phones?.[0].value).toBe('8435550100');
    expect(person.addresses?.[0].street).toBe('123 Main St');
  });

  it('omits email if null', () => {
    const contact = makeContact({ email: null });
    const person = contactToFubPerson(contact);
    expect(person.emails).toBeUndefined();
  });

  it('includes tags', () => {
    const contact = makeContact({ tags: ['a', 'b'] });
    const person = contactToFubPerson(contact);
    expect(person.tags).toEqual(['a', 'b']);
  });
});

// ============================================================
// Conflict Resolution
// ============================================================

describe('resolveConflicts', () => {
  it('fills empty NCC fields from FUB', () => {
    const existing = makeContact({ county: null, community: null });
    const incoming = { county: 'Beaufort', community: 'Palmetto Bluff' };
    const { updates } = resolveConflicts(existing, incoming, '2026-03-28T00:00:00Z');

    expect(updates.county).toBe('Beaufort');
    expect(updates.community).toBe('Palmetto Bluff');
  });

  it('FUB wins when FUB record is newer (scalar fields)', () => {
    const existing = makeContact({
      city: 'Bluffton',
      updated_at: '2026-03-25T00:00:00Z',
    });
    const incoming = { city: 'Beaufort' };
    const { updates, conflicts } = resolveConflicts(existing, incoming, '2026-03-27T00:00:00Z');

    expect(updates.city).toBe('Beaufort');
    expect(conflicts[0].resolution).toBe('fub_wins');
  });

  it('NCC wins when NCC record is newer (scalar fields)', () => {
    const existing = makeContact({
      city: 'Bluffton',
      updated_at: '2026-03-27T00:00:00Z',
    });
    const incoming = { city: 'Beaufort' };
    const { updates, conflicts } = resolveConflicts(existing, incoming, '2026-03-25T00:00:00Z');

    expect(updates.city).toBeUndefined();
    expect(conflicts[0].resolution).toBe('ncc_wins');
  });

  it('merges tags as union', () => {
    const existing = makeContact({ tags: ['a', 'b'] });
    const incoming = { tags: ['b', 'c'] };
    const { updates, conflicts } = resolveConflicts(existing, incoming, '2026-03-28T00:00:00Z');

    expect(updates.tags).toEqual(['a', 'b', 'c']);
    expect(conflicts.some((c) => c.resolution === 'merged')).toBe(true);
  });

  it('does not add duplicate tags', () => {
    const existing = makeContact({ tags: ['a', 'b'] });
    const incoming = { tags: ['a', 'b'] };
    const { updates } = resolveConflicts(existing, incoming, '2026-03-28T00:00:00Z');

    expect(updates.tags).toBeUndefined();
  });

  it('updates lead_stage when FUB is newer', () => {
    const existing = makeContact({
      lead_stage: 'engaged',
      updated_at: '2026-03-25T00:00:00Z',
    });
    const incoming = { lead_stage: 'qualified' as const };
    const { updates } = resolveConflicts(existing, incoming, '2026-03-27T00:00:00Z');

    expect(updates.lead_stage).toBe('qualified');
  });

  it('keeps NCC lead_stage when NCC is newer', () => {
    const existing = makeContact({
      lead_stage: 'qualified',
      updated_at: '2026-03-27T00:00:00Z',
    });
    const incoming = { lead_stage: 'engaged' as const };
    const { updates } = resolveConflicts(existing, incoming, '2026-03-25T00:00:00Z');

    expect(updates.lead_stage).toBeUndefined();
  });

  it('always updates fub_contact_id', () => {
    const existing = makeContact({ fub_contact_id: null });
    const incoming = { fub_contact_id: '99999' };
    const { updates } = resolveConflicts(existing, incoming, '2026-03-28T00:00:00Z');

    expect(updates.fub_contact_id).toBe('99999');
  });

  it('returns empty updates when nothing changed', () => {
    const existing = makeContact();
    const incoming = {
      first_name: 'Maria',
      last_name: 'Testman',
      email: 'maria@test.com',
    };
    const { updates } = resolveConflicts(existing, incoming, '2026-03-25T00:00:00Z');

    // Nothing should change — all values match
    expect(Object.keys(updates).length).toBe(0);
  });

  it('logs all conflicts with reasons', () => {
    const existing = makeContact({
      city: 'Bluffton',
      state: 'SC',
      updated_at: '2026-03-25T00:00:00Z',
    });
    const incoming = { city: 'Beaufort', state: 'GA' };
    const { conflicts } = resolveConflicts(existing, incoming, '2026-03-27T00:00:00Z');

    expect(conflicts).toHaveLength(2);
    for (const c of conflicts) {
      expect(c.reason).toBeTruthy();
      expect(c.nccValue).toBeDefined();
      expect(c.fubValue).toBeDefined();
    }
  });
});
