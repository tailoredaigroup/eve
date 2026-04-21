import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  calculateCompositeScore,
  classifyTemperature,
  calculateDataQuality,
  calcFelloLeadComponent,
  calcFelloPropensityComponent,
  calcEngagementRecencyComponent,
  calcDataCompletenessComponent,
  calcPropertyValueComponent,
  calcSourceQualityComponent,
} from '@/lib/scoring/composite-score';
import type { Contact } from '@/types';

function makeContact(overrides: Partial<Contact> = {}): Contact {
  return {
    id: '550e8400-e29b-41d4-a716-446655440000',
    first_name: 'John',
    last_name: 'Smith',
    email: null,
    email_status: null,
    phone: null,
    phone_status: null,
    phone_secondary: null,
    street_address: null,
    city: null,
    state: 'SC',
    zip: null,
    county: null,
    community: null,
    property_value: null,
    equity_amount: null,
    equity_percentage: null,
    mortgage_balance: null,
    ltv_ratio: null,
    years_owned: null,
    last_sold_date: null,
    last_sold_price: null,
    fello_lead_score: null,
    fello_propensity_score: null,
    ncc_composite_score: null,
    lead_temperature: null,
    assigned_agent_id: null,
    lead_stage: 'new',
    tags: [],
    segments: [],
    original_source: 'manual',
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

// ============================================================
// Component tests
// ============================================================

describe('calcFelloLeadComponent', () => {
  it('returns 0 for null', () => expect(calcFelloLeadComponent(null)).toBe(0));
  it('returns score directly for valid range', () => expect(calcFelloLeadComponent(85)).toBe(85));
  it('clamps to 100', () => expect(calcFelloLeadComponent(150)).toBe(100));
  it('clamps to 0', () => expect(calcFelloLeadComponent(-10)).toBe(0));
});

describe('calcFelloPropensityComponent', () => {
  it('returns 100 for high', () => expect(calcFelloPropensityComponent('high')).toBe(100));
  it('returns 60 for medium', () => expect(calcFelloPropensityComponent('medium')).toBe(60));
  it('returns 25 for low', () => expect(calcFelloPropensityComponent('low')).toBe(25));
  it('returns 0 for null', () => expect(calcFelloPropensityComponent(null)).toBe(0));
});

describe('calcEngagementRecencyComponent', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-27T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns 100 for interaction within 7 days', () => {
    const contact = makeContact({
      last_email_open: '2026-03-25T10:00:00Z',
    });
    expect(calcEngagementRecencyComponent(contact)).toBe(100);
  });

  it('returns 75 for interaction within 30 days', () => {
    const contact = makeContact({
      last_website_visit: '2026-03-05T10:00:00Z',
    });
    expect(calcEngagementRecencyComponent(contact)).toBe(75);
  });

  it('returns 50 for interaction within 90 days', () => {
    const contact = makeContact({
      last_agent_contact: '2026-01-15T10:00:00Z',
    });
    expect(calcEngagementRecencyComponent(contact)).toBe(50);
  });

  it('returns 25 for interaction within 180 days', () => {
    const contact = makeContact({
      last_email_click: '2025-11-01T10:00:00Z',
    });
    expect(calcEngagementRecencyComponent(contact)).toBe(25);
  });

  it('returns 0 for no engagement', () => {
    const contact = makeContact();
    expect(calcEngagementRecencyComponent(contact)).toBe(0);
  });

  it('uses most recent timestamp across all channels', () => {
    const contact = makeContact({
      last_email_open: '2025-01-01T10:00:00Z', // old
      last_form_submission: '2026-03-26T10:00:00Z', // yesterday
    });
    expect(calcEngagementRecencyComponent(contact)).toBe(100);
  });
});

describe('calcDataCompletenessComponent', () => {
  it('returns 100 for all key fields filled', () => {
    const contact = makeContact({
      first_name: 'John',
      last_name: 'Smith',
      email: 'john@test.com',
      phone: '8435550100',
      street_address: '123 Main',
      city: 'Bluffton',
      zip: '29910',
      community: 'Palmetto Bluff',
      property_value: 850000,
      equity_amount: 400000,
    });
    expect(calcDataCompletenessComponent(contact)).toBe(100);
  });

  it('returns lower score for minimal data', () => {
    const contact = makeContact({
      first_name: 'John',
      last_name: 'Smith',
    });
    // 2/10 fields filled = 20%
    expect(calcDataCompletenessComponent(contact)).toBe(20);
  });
});

describe('calcPropertyValueComponent', () => {
  it('returns 100 for >= $500K', () => expect(calcPropertyValueComponent(850000)).toBe(100));
  it('returns 70 for $300-500K', () => expect(calcPropertyValueComponent(400000)).toBe(70));
  it('returns 50 for $150-300K', () => expect(calcPropertyValueComponent(250000)).toBe(50));
  it('returns 30 for < $150K', () => expect(calcPropertyValueComponent(100000)).toBe(30));
  it('returns 0 for null', () => expect(calcPropertyValueComponent(null)).toBe(0));
});

describe('calcSourceQualityComponent', () => {
  it('returns 100 for form submission', () => {
    const contact = makeContact({ last_form_submission: '2026-03-26T10:00:00Z' });
    expect(calcSourceQualityComponent(contact)).toBe(100);
  });

  it('returns 80 for dashboard view', () => {
    const contact = makeContact({ last_dashboard_view: '2026-03-26T10:00:00Z' });
    expect(calcSourceQualityComponent(contact)).toBe(80);
  });

  it('returns 40 for fello source with no engagement signals', () => {
    const contact = makeContact({ original_source: 'fello' });
    expect(calcSourceQualityComponent(contact)).toBe(40);
  });

  it('returns 20 for manual source with no engagement signals', () => {
    const contact = makeContact({ original_source: 'manual' });
    expect(calcSourceQualityComponent(contact)).toBe(20);
  });
});

// ============================================================
// Composite score tests - Persona scenarios
// ============================================================

describe('calculateCompositeScore', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-27T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('scores hot seller with full data high (>= 80)', () => {
    const contact = makeContact({
      fello_lead_score: 90,
      fello_propensity_score: 'high',
      last_form_submission: '2026-03-25T10:00:00Z',
      email: 'maria@test.com',
      phone: '8435550100',
      street_address: '123 Main',
      city: 'Bluffton',
      zip: '29910',
      community: 'Palmetto Bluff',
      property_value: 850000,
      equity_amount: 400000,
      original_source: 'fello',
    });

    const { score } = calculateCompositeScore(contact);
    expect(score).toBeGreaterThanOrEqual(80);
  });

  it('scores cold lead with minimal data low (<= 30)', () => {
    const contact = makeContact({
      first_name: 'Unknown',
      last_name: 'Person',
      original_source: 'manual',
    });

    const { score } = calculateCompositeScore(contact);
    expect(score).toBeLessThanOrEqual(30);
  });

  it('scores expired listing contact mid-range', () => {
    const contact = makeContact({
      fello_lead_score: 60,
      fello_propensity_score: 'medium',
      email: 'owner@test.com',
      phone: '8435550100',
      street_address: '789 Marsh View',
      property_value: 450000,
      equity_amount: 200000,
      original_source: 'fello',
      last_email_open: '2026-03-10T10:00:00Z',
    });

    const { score } = calculateCompositeScore(contact);
    expect(score).toBeGreaterThanOrEqual(40);
    expect(score).toBeLessThanOrEqual(80);
  });

  it('scores long-time owner (high equity, no recent engagement)', () => {
    const contact = makeContact({
      fello_lead_score: 50,
      fello_propensity_score: 'low',
      email: 'longtime@test.com',
      phone: '8435550100',
      street_address: '321 Old Oak',
      city: 'Beaufort',
      zip: '29902',
      property_value: 750000,
      equity_amount: 600000,
      equity_percentage: 80,
      years_owned: 20,
      original_source: 'fello',
    });

    const { score } = calculateCompositeScore(contact);
    expect(score).toBeGreaterThanOrEqual(25);
    expect(score).toBeLessThanOrEqual(60);
  });

  it('scores new import with basic info', () => {
    const contact = makeContact({
      email: 'new@test.com',
      phone: '8435550100',
      original_source: 'open_house',
      last_agent_contact: '2026-03-26T10:00:00Z',
    });

    const { score } = calculateCompositeScore(contact);
    expect(score).toBeGreaterThanOrEqual(15);
    expect(score).toBeLessThanOrEqual(50);
  });

  it('returns all 6 score components', () => {
    const contact = makeContact({ fello_lead_score: 70 });
    const { components } = calculateCompositeScore(contact);

    expect(components).toHaveProperty('fello_lead_score');
    expect(components).toHaveProperty('fello_propensity');
    expect(components).toHaveProperty('engagement_recency');
    expect(components).toHaveProperty('data_completeness');
    expect(components).toHaveProperty('property_value_tier');
    expect(components).toHaveProperty('source_quality');
  });

  it('clamps score to 0-100 range', () => {
    const low = makeContact();
    const { score: lowScore } = calculateCompositeScore(low);
    expect(lowScore).toBeGreaterThanOrEqual(0);
    expect(lowScore).toBeLessThanOrEqual(100);
  });
});

// ============================================================
// Temperature classification
// ============================================================

describe('classifyTemperature', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-27T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns dead for do_not_contact', () => {
    const contact = makeContact({ do_not_contact: true });
    expect(classifyTemperature(90, contact)).toBe('dead');
  });

  it('returns dead for invalid email AND phone', () => {
    const contact = makeContact({
      email_status: 'invalid',
      phone_status: 'invalid',
    });
    expect(classifyTemperature(90, contact)).toBe('dead');
  });

  it('does NOT return dead if only email is invalid', () => {
    const contact = makeContact({ email_status: 'invalid' });
    expect(classifyTemperature(90, contact)).not.toBe('dead');
  });

  it('returns hot for score >= 80', () => {
    const contact = makeContact();
    expect(classifyTemperature(80, contact)).toBe('hot');
    expect(classifyTemperature(95, contact)).toBe('hot');
  });

  it('returns hot for form submission in last 7 days regardless of score', () => {
    const contact = makeContact({
      last_form_submission: '2026-03-25T10:00:00Z',
    });
    expect(classifyTemperature(30, contact)).toBe('hot');
  });

  it('returns warm for score >= 60', () => {
    const contact = makeContact();
    expect(classifyTemperature(60, contact)).toBe('warm');
    expect(classifyTemperature(79, contact)).toBe('warm');
  });

  it('returns warm for engagement in last 30 days', () => {
    const contact = makeContact({
      last_email_open: '2026-03-05T10:00:00Z',
    });
    expect(classifyTemperature(30, contact)).toBe('warm');
  });

  it('returns cool for score >= 40', () => {
    const contact = makeContact();
    expect(classifyTemperature(40, contact)).toBe('cool');
    expect(classifyTemperature(59, contact)).toBe('cool');
  });

  it('returns cool for engagement in last 90 days', () => {
    const contact = makeContact({
      last_website_visit: '2026-02-01T10:00:00Z',
    });
    expect(classifyTemperature(20, contact)).toBe('cool');
  });

  it('returns cold for low score and no engagement', () => {
    const contact = makeContact();
    expect(classifyTemperature(20, contact)).toBe('cold');
    expect(classifyTemperature(0, contact)).toBe('cold');
  });

  it('dead overrides all other classifications', () => {
    const contact = makeContact({
      do_not_contact: true,
      last_form_submission: '2026-03-26T10:00:00Z',
    });
    expect(classifyTemperature(95, contact)).toBe('dead');
  });
});

// ============================================================
// Data quality score
// ============================================================

describe('calculateDataQuality', () => {
  it('returns 100 for contact with all fields', () => {
    const contact = makeContact({
      first_name: 'John',
      last_name: 'Smith',
      email: 'john@test.com',
      phone: '8435550100',
      street_address: '123 Main',
      city: 'Bluffton',
      zip: '29910',
      community: 'Palmetto Bluff',
      property_value: 850000,
      equity_amount: 400000,
    });
    expect(calculateDataQuality(contact)).toBe(100);
  });

  it('returns lower score for missing required fields', () => {
    const contact = makeContact({
      first_name: 'John',
      last_name: 'Smith',
      // missing email, phone, street_address
    });
    // 2 required (20pts) + 0 important = 20/75 = 27%
    expect(calculateDataQuality(contact)).toBe(27);
  });

  it('weights required fields higher than important fields', () => {
    const withRequired = makeContact({
      first_name: 'John',
      last_name: 'Smith',
      email: 'john@test.com',
      phone: '555',
      street_address: '123 Main',
    });

    const withImportant = makeContact({
      first_name: 'John',
      last_name: 'Smith',
      city: 'Bluffton',
      zip: '29910',
      community: 'PB',
    });

    // Required: 5*10=50pts/75 vs Important: 2*10+3*5=35pts/75
    expect(calculateDataQuality(withRequired)).toBeGreaterThan(
      calculateDataQuality(withImportant)
    );
  });

  it('handles contact with no data (just name)', () => {
    const contact = makeContact();
    const score = calculateDataQuality(contact);
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(100);
  });
});
