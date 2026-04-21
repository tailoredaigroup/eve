import { describe, it, expect } from 'vitest';
import {
  contactInsertSchema,
  contactUpdateSchema,
  contactFilterSchema,
} from '@/lib/validators/contacts';

describe('contactInsertSchema', () => {
  it('validates a minimal valid contact', () => {
    const result = contactInsertSchema.safeParse({
      first_name: 'Maria',
      last_name: 'Testman',
      original_source: 'fello',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.first_name).toBe('Maria');
      expect(result.data.last_name).toBe('Testman');
      expect(result.data.original_source).toBe('fello');
      expect(result.data.lead_stage).toBe('new');
      expect(result.data.state).toBe('SC');
      expect(result.data.tags).toEqual([]);
      expect(result.data.email_opted_in).toBe(true);
    }
  });

  it('validates a fully populated contact', () => {
    const result = contactInsertSchema.safeParse({
      first_name: 'John',
      last_name: 'Smith',
      email: 'john@example.com',
      email_status: 'valid',
      phone: '843-555-0123',
      phone_status: 'valid',
      street_address: '123 Main St',
      city: 'Bluffton',
      state: 'SC',
      zip: '29910',
      county: 'Beaufort',
      community: 'Palmetto Bluff',
      property_value: 850000,
      equity_amount: 400000,
      equity_percentage: 47,
      fello_lead_score: 85,
      fello_propensity_score: 'high',
      assigned_agent_id: '550e8400-e29b-41d4-a716-446655440000',
      lead_stage: 'qualified',
      tags: ['high-value', 'golf-community'],
      segments: ['equity-rich'],
      original_source: 'fello',
      source_detail: 'fello_home_value_lead',
      fello_contact_id: 'fello_123',
    });
    expect(result.success).toBe(true);
  });

  it('rejects missing first_name', () => {
    const result = contactInsertSchema.safeParse({
      last_name: 'Smith',
      original_source: 'fello',
    });
    expect(result.success).toBe(false);
  });

  it('rejects missing last_name', () => {
    const result = contactInsertSchema.safeParse({
      first_name: 'John',
      original_source: 'fello',
    });
    expect(result.success).toBe(false);
  });

  it('rejects missing original_source', () => {
    const result = contactInsertSchema.safeParse({
      first_name: 'John',
      last_name: 'Smith',
    });
    expect(result.success).toBe(false);
  });

  it('rejects invalid original_source', () => {
    const result = contactInsertSchema.safeParse({
      first_name: 'John',
      last_name: 'Smith',
      original_source: 'craigslist',
    });
    expect(result.success).toBe(false);
  });

  it('rejects invalid email format', () => {
    const result = contactInsertSchema.safeParse({
      first_name: 'John',
      last_name: 'Smith',
      original_source: 'manual',
      email: 'not-an-email',
    });
    expect(result.success).toBe(false);
  });

  it('rejects invalid lead_stage', () => {
    const result = contactInsertSchema.safeParse({
      first_name: 'John',
      last_name: 'Smith',
      original_source: 'manual',
      lead_stage: 'super_hot',
    });
    expect(result.success).toBe(false);
  });

  it('rejects fello_lead_score out of range', () => {
    const result = contactInsertSchema.safeParse({
      first_name: 'John',
      last_name: 'Smith',
      original_source: 'fello',
      fello_lead_score: 150,
    });
    expect(result.success).toBe(false);
  });

  it('rejects negative property_value', () => {
    const result = contactInsertSchema.safeParse({
      first_name: 'John',
      last_name: 'Smith',
      original_source: 'fello',
      property_value: -100000,
    });
    expect(result.success).toBe(false);
  });

  it('accepts all valid source types', () => {
    const sources = ['fello', 'fub', 'website', 'facebook', 'zillow', 'realtor_com', 'open_house', 'manual'];
    for (const source of sources) {
      const result = contactInsertSchema.safeParse({
        first_name: 'Test',
        last_name: 'User',
        original_source: source,
      });
      expect(result.success, `Expected source "${source}" to be valid`).toBe(true);
    }
  });

  it('accepts all valid lead stages', () => {
    const stages = [
      'new', 'contacted', 'engaged', 'qualified',
      'appointment_set', 'listing_signed', 'under_contract',
      'closed', 'lost', 'nurture',
    ];
    for (const stage of stages) {
      const result = contactInsertSchema.safeParse({
        first_name: 'Test',
        last_name: 'User',
        original_source: 'manual',
        lead_stage: stage,
      });
      expect(result.success, `Expected stage "${stage}" to be valid`).toBe(true);
    }
  });
});

describe('contactUpdateSchema', () => {
  it('allows partial updates', () => {
    const result = contactUpdateSchema.safeParse({
      lead_stage: 'contacted',
    });
    expect(result.success).toBe(true);
  });

  it('allows empty update (no fields)', () => {
    const result = contactUpdateSchema.safeParse({});
    expect(result.success).toBe(true);
  });

  it('strips unknown fields (lead_temperature is computed, not user-settable)', () => {
    const result = contactUpdateSchema.safeParse({
      lead_stage: 'contacted',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.lead_stage).toBe('contacted');
      // lead_temperature should not be in the update schema
      expect('lead_temperature' in result.data).toBe(false);
    }
  });
});

describe('contactFilterSchema', () => {
  it('provides default pagination values', () => {
    const result = contactFilterSchema.safeParse({});
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.page).toBe(1);
      expect(result.data.per_page).toBe(25);
      expect(result.data.sort_by).toBe('ncc_composite_score');
      expect(result.data.sort_order).toBe('desc');
    }
  });

  it('validates filter with all options', () => {
    const result = contactFilterSchema.safeParse({
      search: 'maria',
      lead_temperature: 'hot',
      lead_stage: 'qualified',
      original_source: 'fello',
      assigned_agent_id: '550e8400-e29b-41d4-a716-446655440000',
      community: 'Palmetto Bluff',
      tags: ['vip'],
      min_score: 50,
      max_score: 100,
      page: 2,
      per_page: 50,
      sort_by: 'created_at',
      sort_order: 'asc',
    });
    expect(result.success).toBe(true);
  });

  it('rejects per_page over 100', () => {
    const result = contactFilterSchema.safeParse({
      per_page: 500,
    });
    expect(result.success).toBe(false);
  });

  it('rejects page of 0', () => {
    const result = contactFilterSchema.safeParse({
      page: 0,
    });
    expect(result.success).toBe(false);
  });
});
