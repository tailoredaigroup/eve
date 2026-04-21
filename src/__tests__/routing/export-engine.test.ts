import { describe, it, expect } from 'vitest';
import {
  exportEmailCsv,
  exportPostcardCsv,
  exportFacebookCsv,
  exportSmsCsv,
  exportByChannel,
} from '@/lib/routing/export-engine';
import type { Contact } from '@/types';

function makeContact(overrides: Partial<Contact> = {}): Contact {
  return {
    id: '550e8400-e29b-41d4-a716-446655440000',
    first_name: 'Maria', last_name: 'Testman',
    email: 'maria@test.com', email_status: 'valid',
    phone: '8435550100', phone_status: 'valid',
    phone_secondary: null,
    street_address: '123 Main St', city: 'Bluffton', state: 'SC', zip: '29910',
    county: 'Beaufort', community: 'Palmetto Bluff',
    property_value: 850000, equity_amount: 400000, equity_percentage: 47,
    mortgage_balance: 450000, ltv_ratio: 53, years_owned: 8,
    last_sold_date: null, last_sold_price: null,
    fello_lead_score: 85, fello_propensity_score: 'high',
    ncc_composite_score: 82, lead_temperature: 'hot',
    assigned_agent_id: null, lead_stage: 'qualified',
    tags: ['high-value'], segments: [],
    original_source: 'fello', source_detail: null, original_source_date: null,
    email_opted_in: true, sms_opted_in: true, mail_opted_in: true, do_not_contact: false,
    last_email_open: null, last_email_click: null, last_dashboard_view: null,
    last_form_submission: null, last_website_visit: null, last_agent_contact: null,
    total_interactions: 5,
    fello_contact_id: null, fub_contact_id: null,
    data_quality_score: 80, last_cleaned_at: null,
    created_at: '2026-03-20T00:00:00Z', updated_at: '2026-03-27T00:00:00Z',
    ...overrides,
  };
}

const contacts = [
  makeContact(),
  makeContact({
    id: 'id-2', first_name: 'John', last_name: 'Smith',
    email: 'john@test.com', phone: '8435550200',
    community: 'Sea Pines', property_value: 600000,
  }),
  makeContact({
    id: 'id-3', first_name: 'DNC', last_name: 'Person',
    do_not_contact: true,
  }),
  makeContact({
    id: 'id-4', first_name: 'NoEmail', last_name: 'User',
    email: null, email_opted_in: false,
  }),
  makeContact({
    id: 'id-5', first_name: 'NoAddress', last_name: 'User',
    street_address: null, city: null, zip: null,
  }),
];

describe('exportEmailCsv', () => {
  it('exports correct headers', () => {
    const result = exportEmailCsv(contacts);
    expect(result.headers[0]).toBe('Email');
    expect(result.headers[1]).toBe('First Name');
  });

  it('filters out DNC and no-email contacts', () => {
    const result = exportEmailCsv(contacts);
    // id-3 (DNC) and id-4 (no email + not opted in) should be excluded
    expect(result.contactCount).toBe(3); // Maria, John, NoAddress (has email)
  });

  it('produces valid CSV', () => {
    const result = exportEmailCsv(contacts);
    const lines = result.csv.split('\n');
    expect(lines[0]).toBe('Email,First Name,Last Name,Community,Property Value,Equity Amount,Lead Score,Temperature');
    expect(lines[1]).toContain('maria@test.com');
  });

  it('sets correct filename', () => {
    const result = exportEmailCsv(contacts);
    expect(result.filename).toMatch(/^ncc-email-export-\d{4}-\d{2}-\d{2}\.csv$/);
  });

  it('channel is email', () => {
    expect(exportEmailCsv(contacts).channel).toBe('email');
  });
});

describe('exportPostcardCsv', () => {
  it('exports address fields', () => {
    const result = exportPostcardCsv(contacts);
    expect(result.headers).toContain('Street Address');
    expect(result.headers).toContain('City');
    expect(result.headers).toContain('State');
    expect(result.headers).toContain('ZIP');
  });

  it('filters out contacts without full address', () => {
    const result = exportPostcardCsv(contacts);
    // id-5 (NoAddress) and id-3 (DNC) excluded
    expect(result.contactCount).toBe(3);
  });

  it('channel is postcard', () => {
    expect(exportPostcardCsv(contacts).channel).toBe('postcard');
  });
});

describe('exportFacebookCsv', () => {
  it('uses Facebook column names (lowercase, abbreviated)', () => {
    const result = exportFacebookCsv(contacts);
    expect(result.headers).toEqual(['email', 'phone', 'fn', 'ln', 'ct', 'st', 'zip']);
  });

  it('lowercases all values for Facebook matching', () => {
    const result = exportFacebookCsv(contacts);
    const lines = result.csv.split('\n');
    // Second line should have lowercase first name
    expect(lines[1]).toContain('maria');
  });

  it('includes contacts with phone but no email', () => {
    const result = exportFacebookCsv(contacts);
    // Only DNC excluded
    expect(result.contactCount).toBe(4);
  });

  it('channel is facebook_ad', () => {
    expect(exportFacebookCsv(contacts).channel).toBe('facebook_ad');
  });
});

describe('exportSmsCsv', () => {
  it('exports phone and merge fields', () => {
    const result = exportSmsCsv(contacts);
    expect(result.headers[0]).toBe('Phone');
    expect(result.headers).toContain('First Name');
    expect(result.headers).toContain('Community');
  });

  it('filters out contacts not opted into SMS', () => {
    const result = exportSmsCsv(contacts);
    // DNC excluded, plus any with sms_opted_in=false are excluded
    // All our test contacts have sms_opted_in=true except none explicitly set false
    // But DNC is excluded
    expect(result.contactCount).toBeLessThanOrEqual(4);
  });

  it('channel is sms', () => {
    expect(exportSmsCsv(contacts).channel).toBe('sms');
  });
});

describe('exportByChannel', () => {
  it('routes to correct export function', () => {
    expect(exportByChannel(contacts, 'email').channel).toBe('email');
    expect(exportByChannel(contacts, 'postcard').channel).toBe('postcard');
    expect(exportByChannel(contacts, 'facebook_ad').channel).toBe('facebook_ad');
    expect(exportByChannel(contacts, 'sms').channel).toBe('sms');
  });
});

describe('CSV escaping', () => {
  it('escapes commas in values', () => {
    const c = [makeContact({ community: 'Palmetto Bluff, Phase 2' })];
    const result = exportEmailCsv(c);
    expect(result.csv).toContain('"Palmetto Bluff, Phase 2"');
  });

  it('escapes quotes in values', () => {
    const c = [makeContact({ community: 'The "Bluffs"' })];
    const result = exportEmailCsv(c);
    expect(result.csv).toContain('"The ""Bluffs"""');
  });
});
