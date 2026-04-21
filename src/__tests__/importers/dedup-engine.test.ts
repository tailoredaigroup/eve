import { describe, it, expect } from 'vitest';
import { buildMerge } from '@/lib/importers/dedup-engine';
import type { Contact } from '@/types';
import type { ParsedContactRow } from '@/lib/importers/types';

// Note: findDuplicate() requires Supabase, so we test it in integration tests.
// Here we test the pure merge logic which is the core dedup strategy.

function makeContact(overrides: Partial<Contact> = {}): Contact {
  return {
    id: '550e8400-e29b-41d4-a716-446655440000',
    first_name: 'Maria',
    last_name: 'Testman',
    email: 'maria@example.com',
    email_status: 'valid',
    phone: '8435550100',
    phone_status: 'valid',
    phone_secondary: null,
    street_address: '123 Palmetto Blvd',
    city: 'Bluffton',
    state: 'SC',
    zip: '29910',
    county: null,
    community: null,
    property_value: 850000,
    equity_amount: null,
    equity_percentage: null,
    mortgage_balance: null,
    ltv_ratio: null,
    years_owned: null,
    last_sold_date: null,
    last_sold_price: null,
    fello_lead_score: 70,
    fello_propensity_score: 'medium',
    ncc_composite_score: null,
    lead_temperature: null,
    assigned_agent_id: null,
    lead_stage: 'new',
    tags: ['existing-tag'],
    segments: [],
    original_source: 'fello',
    source_detail: null,
    original_source_date: null,
    email_opted_in: true,
    sms_opted_in: false,
    mail_opted_in: true,
    do_not_contact: false,
    last_email_open: null,
    last_email_click: null,
    last_dashboard_view: null,
    last_form_submission: null,
    last_website_visit: null,
    last_agent_contact: null,
    total_interactions: 0,
    fello_contact_id: null,
    fub_contact_id: null,
    data_quality_score: null,
    last_cleaned_at: null,
    created_at: '2026-03-20T00:00:00Z',
    updated_at: '2026-03-27T00:00:00Z',
    ...overrides,
  };
}

describe('buildMerge', () => {
  it('fills empty fields from incoming data', () => {
    const existing = makeContact({ county: null, community: null });
    const incoming: ParsedContactRow = {
      first_name: 'Maria',
      last_name: 'Testman',
      county: 'Beaufort',
      community: 'Palmetto Bluff',
    };

    const merged = buildMerge(existing, incoming);
    expect(merged.county).toBe('Beaufort');
    expect(merged.community).toBe('Palmetto Bluff');
  });

  it('does NOT overwrite existing non-null fields', () => {
    const existing = makeContact({
      city: 'Bluffton',
      street_address: '123 Palmetto Blvd',
    });
    const incoming: ParsedContactRow = {
      first_name: 'Maria',
      last_name: 'Testman',
      city: 'Hilton Head', // should NOT overwrite
      street_address: '999 New St', // should NOT overwrite
    };

    const merged = buildMerge(existing, incoming);
    expect(merged.city).toBeUndefined(); // no update
    expect(merged.street_address).toBeUndefined(); // no update
  });

  it('upgrades fello_lead_score if incoming is higher', () => {
    const existing = makeContact({ fello_lead_score: 70 });
    const incoming: ParsedContactRow = {
      first_name: 'Maria',
      last_name: 'Testman',
      fello_lead_score: 85,
    };

    const merged = buildMerge(existing, incoming);
    expect(merged.fello_lead_score).toBe(85);
  });

  it('keeps existing fello_lead_score if incoming is lower', () => {
    const existing = makeContact({ fello_lead_score: 85 });
    const incoming: ParsedContactRow = {
      first_name: 'Maria',
      last_name: 'Testman',
      fello_lead_score: 60,
    };

    const merged = buildMerge(existing, incoming);
    expect(merged.fello_lead_score).toBeUndefined(); // no update
  });

  it('upgrades propensity score (high > medium > low)', () => {
    const existing = makeContact({ fello_propensity_score: 'medium' });
    const incoming: ParsedContactRow = {
      first_name: 'Maria',
      last_name: 'Testman',
      fello_propensity_score: 'high',
    };

    const merged = buildMerge(existing, incoming);
    expect(merged.fello_propensity_score).toBe('high');
  });

  it('does NOT downgrade propensity score', () => {
    const existing = makeContact({ fello_propensity_score: 'high' });
    const incoming: ParsedContactRow = {
      first_name: 'Maria',
      last_name: 'Testman',
      fello_propensity_score: 'low',
    };

    const merged = buildMerge(existing, incoming);
    expect(merged.fello_propensity_score).toBeUndefined();
  });

  it('merges tags (union, no duplicates)', () => {
    const existing = makeContact({ tags: ['existing-tag', 'shared-tag'] });
    const incoming: ParsedContactRow = {
      first_name: 'Maria',
      last_name: 'Testman',
      tags: ['shared-tag', 'new-tag'],
    };

    const merged = buildMerge(existing, incoming);
    expect(merged.tags).toEqual(['existing-tag', 'shared-tag', 'new-tag']);
  });

  it('does not add tags field if no new tags', () => {
    const existing = makeContact({ tags: ['a', 'b'] });
    const incoming: ParsedContactRow = {
      first_name: 'Maria',
      last_name: 'Testman',
      tags: ['a', 'b'], // all already exist
    };

    const merged = buildMerge(existing, incoming);
    expect(merged.tags).toBeUndefined(); // no update needed
  });

  it('returns empty object when nothing to update', () => {
    const existing = makeContact({
      email: 'maria@example.com',
      phone: '8435550100',
      city: 'Bluffton',
      fello_lead_score: 85,
      fello_propensity_score: 'high',
    });
    const incoming: ParsedContactRow = {
      first_name: 'Maria',
      last_name: 'Testman',
      email: 'maria@example.com',
      phone: '8435550100',
      city: 'Bluffton',
      fello_lead_score: 60, // lower, won't update
      fello_propensity_score: 'low', // lower, won't update
    };

    const merged = buildMerge(existing, incoming);
    expect(Object.keys(merged).length).toBe(0);
  });

  it('fills fello_contact_id if existing is null', () => {
    const existing = makeContact({ fello_contact_id: null });
    const incoming: ParsedContactRow = {
      first_name: 'Maria',
      last_name: 'Testman',
      fello_contact_id: 'fello_999',
    };

    const merged = buildMerge(existing, incoming);
    expect(merged.fello_contact_id).toBe('fello_999');
  });

  it('fills property intelligence fields', () => {
    const existing = makeContact({
      equity_amount: null,
      equity_percentage: null,
      mortgage_balance: null,
      years_owned: null,
    });
    const incoming: ParsedContactRow = {
      first_name: 'Maria',
      last_name: 'Testman',
      equity_amount: 400000,
      equity_percentage: 47,
      mortgage_balance: 450000,
      years_owned: 8,
    };

    const merged = buildMerge(existing, incoming);
    expect(merged.equity_amount).toBe(400000);
    expect(merged.equity_percentage).toBe(47);
    expect(merged.mortgage_balance).toBe(450000);
    expect(merged.years_owned).toBe(8);
  });
});
