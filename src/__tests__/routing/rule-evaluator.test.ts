import { describe, it, expect } from 'vitest';
import {
  evaluateCondition,
  evaluateRuleConditions,
  evaluateRules,
  checkOptIn,
  parseConditions,
  type RuleCondition,
  type RuleConditions,
} from '@/lib/routing/rule-evaluator';
import type { Contact, RoutingRule, MarketingChannel } from '@/types';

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
    tags: ['high-value', 'golf'], segments: [],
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

function makeRule(overrides: Partial<RoutingRule> = {}): RoutingRule {
  return {
    id: 'rule-1', name: 'Test Rule', description: null,
    priority: 50, is_active: true,
    conditions: { logic: 'AND', conditions: [{ field: 'lead_temperature', operator: 'equals', value: 'hot' }] },
    channel: 'email' as MarketingChannel,
    action_template: null, delay_hours: 0,
    created_at: '2026-03-27T00:00:00Z', updated_at: '2026-03-27T00:00:00Z',
    ...overrides,
  };
}

// ============================================================
// evaluateCondition — every operator
// ============================================================

describe('evaluateCondition', () => {
  const contact = makeContact();

  it('equals: matches string', () => {
    expect(evaluateCondition(contact, { field: 'lead_temperature', operator: 'equals', value: 'hot' })).toBe(true);
    expect(evaluateCondition(contact, { field: 'lead_temperature', operator: 'equals', value: 'cold' })).toBe(false);
  });

  it('equals: matches number', () => {
    expect(evaluateCondition(contact, { field: 'ncc_composite_score', operator: 'equals', value: 82 })).toBe(true);
  });

  it('equals: matches boolean', () => {
    expect(evaluateCondition(contact, { field: 'email_opted_in', operator: 'equals', value: true })).toBe(true);
    expect(evaluateCondition(contact, { field: 'email_opted_in', operator: 'equals', value: false })).toBe(false);
  });

  it('not_equals: works', () => {
    expect(evaluateCondition(contact, { field: 'lead_temperature', operator: 'not_equals', value: 'cold' })).toBe(true);
    expect(evaluateCondition(contact, { field: 'lead_temperature', operator: 'not_equals', value: 'hot' })).toBe(false);
  });

  it('greater_than: works with numbers', () => {
    expect(evaluateCondition(contact, { field: 'ncc_composite_score', operator: 'greater_than', value: 50 })).toBe(true);
    expect(evaluateCondition(contact, { field: 'ncc_composite_score', operator: 'greater_than', value: 90 })).toBe(false);
  });

  it('less_than: works with numbers', () => {
    expect(evaluateCondition(contact, { field: 'ncc_composite_score', operator: 'less_than', value: 90 })).toBe(true);
    expect(evaluateCondition(contact, { field: 'ncc_composite_score', operator: 'less_than', value: 50 })).toBe(false);
  });

  it('greater_than_or_equal: works', () => {
    expect(evaluateCondition(contact, { field: 'equity_percentage', operator: 'greater_than_or_equal', value: 47 })).toBe(true);
    expect(evaluateCondition(contact, { field: 'equity_percentage', operator: 'greater_than_or_equal', value: 48 })).toBe(false);
  });

  it('less_than_or_equal: works', () => {
    expect(evaluateCondition(contact, { field: 'equity_percentage', operator: 'less_than_or_equal', value: 47 })).toBe(true);
    expect(evaluateCondition(contact, { field: 'equity_percentage', operator: 'less_than_or_equal', value: 46 })).toBe(false);
  });

  it('contains: works with arrays (tags)', () => {
    expect(evaluateCondition(contact, { field: 'tags', operator: 'contains', value: 'high-value' })).toBe(true);
    expect(evaluateCondition(contact, { field: 'tags', operator: 'contains', value: 'expired' })).toBe(false);
  });

  it('contains: works with strings', () => {
    expect(evaluateCondition(contact, { field: 'community', operator: 'contains', value: 'Palmetto' })).toBe(true);
    expect(evaluateCondition(contact, { field: 'community', operator: 'contains', value: 'palmetto' })).toBe(true); // case insensitive
  });

  it('not_contains: works with arrays', () => {
    expect(evaluateCondition(contact, { field: 'tags', operator: 'not_contains', value: 'expired' })).toBe(true);
    expect(evaluateCondition(contact, { field: 'tags', operator: 'not_contains', value: 'high-value' })).toBe(false);
  });

  it('returns false for null field with greater_than', () => {
    const c = makeContact({ property_value: null });
    expect(evaluateCondition(c, { field: 'property_value', operator: 'greater_than', value: 100 })).toBe(false);
  });
});

// ============================================================
// AND / OR logic
// ============================================================

describe('evaluateRuleConditions', () => {
  const contact = makeContact();

  it('AND: all must match', () => {
    const conditions: RuleConditions = {
      logic: 'AND',
      conditions: [
        { field: 'lead_temperature', operator: 'equals', value: 'hot' },
        { field: 'email_opted_in', operator: 'equals', value: true },
      ],
    };
    expect(evaluateRuleConditions(contact, conditions)).toBe(true);
  });

  it('AND: fails if one doesnt match', () => {
    const conditions: RuleConditions = {
      logic: 'AND',
      conditions: [
        { field: 'lead_temperature', operator: 'equals', value: 'hot' },
        { field: 'lead_temperature', operator: 'equals', value: 'cold' },
      ],
    };
    expect(evaluateRuleConditions(contact, conditions)).toBe(false);
  });

  it('OR: passes if any matches', () => {
    const conditions: RuleConditions = {
      logic: 'OR',
      conditions: [
        { field: 'lead_temperature', operator: 'equals', value: 'cold' },
        { field: 'lead_temperature', operator: 'equals', value: 'hot' },
      ],
    };
    expect(evaluateRuleConditions(contact, conditions)).toBe(true);
  });

  it('OR: fails if none match', () => {
    const conditions: RuleConditions = {
      logic: 'OR',
      conditions: [
        { field: 'lead_temperature', operator: 'equals', value: 'cold' },
        { field: 'lead_temperature', operator: 'equals', value: 'dead' },
      ],
    };
    expect(evaluateRuleConditions(contact, conditions)).toBe(false);
  });

  it('empty conditions match everything', () => {
    expect(evaluateRuleConditions(contact, { logic: 'AND', conditions: [] })).toBe(true);
  });
});

// ============================================================
// parseConditions — legacy and structured
// ============================================================

describe('parseConditions', () => {
  it('parses structured format', () => {
    const raw = {
      logic: 'AND',
      conditions: [
        { field: 'lead_temperature', operator: 'equals', value: 'hot' },
      ],
    };
    const result = parseConditions(raw);
    expect(result.logic).toBe('AND');
    expect(result.conditions).toHaveLength(1);
  });

  it('parses legacy flat format', () => {
    const raw = { lead_temperature: 'hot', email_opted_in: true };
    const result = parseConditions(raw);
    expect(result.logic).toBe('AND');
    expect(result.conditions).toHaveLength(2);
    expect(result.conditions[0].operator).toBe('equals');
  });

  it('parses legacy gte/lte format', () => {
    const raw = { equity_percentage: { gte: 50 }, years_owned: { gte: 7 } };
    const result = parseConditions(raw);
    expect(result.conditions).toHaveLength(2);
    expect(result.conditions[0].operator).toBe('greater_than_or_equal');
    expect(result.conditions[0].value).toBe(50);
  });
});

// ============================================================
// checkOptIn
// ============================================================

describe('checkOptIn', () => {
  it('blocks email when email_opted_in=false', () => {
    const c = makeContact({ email_opted_in: false });
    expect(checkOptIn(c, 'email')).toBe(false);
  });

  it('blocks email when no email address', () => {
    const c = makeContact({ email: null });
    expect(checkOptIn(c, 'email')).toBe(false);
  });

  it('allows email when opted in and has email', () => {
    expect(checkOptIn(makeContact(), 'email')).toBe(true);
  });

  it('blocks SMS when sms_opted_in=false', () => {
    const c = makeContact({ sms_opted_in: false });
    expect(checkOptIn(c, 'sms')).toBe(false);
  });

  it('blocks SMS when no phone', () => {
    const c = makeContact({ phone: null, sms_opted_in: true });
    expect(checkOptIn(c, 'sms')).toBe(false);
  });

  it('blocks postcard when no address', () => {
    const c = makeContact({ street_address: null });
    expect(checkOptIn(c, 'postcard')).toBe(false);
  });

  it('blocks postcard when mail_opted_in=false', () => {
    const c = makeContact({ mail_opted_in: false });
    expect(checkOptIn(c, 'postcard')).toBe(false);
  });

  it('blocks phone_call when phone_status=dnc', () => {
    const c = makeContact({ phone_status: 'dnc' });
    expect(checkOptIn(c, 'phone_call')).toBe(false);
  });

  it('allows facebook_ad always (no opt-in needed)', () => {
    const c = makeContact({ email_opted_in: false, sms_opted_in: false });
    expect(checkOptIn(c, 'facebook_ad')).toBe(true);
  });

  it('blocks everything when do_not_contact=true', () => {
    const c = makeContact({ do_not_contact: true });
    expect(checkOptIn(c, 'email')).toBe(false);
    expect(checkOptIn(c, 'sms')).toBe(false);
    expect(checkOptIn(c, 'postcard')).toBe(false);
  });
});

// ============================================================
// evaluateRules — priority ordering + full flow
// ============================================================

describe('evaluateRules', () => {
  it('returns matches sorted by priority (highest first)', () => {
    const contact = makeContact({ lead_temperature: 'hot', sms_opted_in: true });
    const rules = [
      makeRule({ id: 'low', priority: 10, conditions: { logic: 'AND', conditions: [{ field: 'lead_temperature', operator: 'equals', value: 'hot' }] }, channel: 'email' as MarketingChannel }),
      makeRule({ id: 'high', priority: 100, conditions: { logic: 'AND', conditions: [{ field: 'lead_temperature', operator: 'equals', value: 'hot' }] }, channel: 'sms' as MarketingChannel }),
    ];

    const matches = evaluateRules(contact, rules);
    expect(matches).toHaveLength(2);
    expect(matches[0].rule.id).toBe('high');
    expect(matches[1].rule.id).toBe('low');
  });

  it('skips inactive rules', () => {
    const contact = makeContact();
    const rules = [
      makeRule({ is_active: false }),
    ];

    const matches = evaluateRules(contact, rules);
    expect(matches).toHaveLength(0);
  });

  it('skips rules where opt-in fails', () => {
    const contact = makeContact({ sms_opted_in: false });
    const rules = [
      makeRule({ channel: 'sms' as MarketingChannel }),
    ];

    const matches = evaluateRules(contact, rules);
    expect(matches).toHaveLength(0);
  });

  it('returns multiple matches for multi-channel contact', () => {
    const contact = makeContact({ lead_temperature: 'hot', sms_opted_in: true });
    const rules = [
      makeRule({ id: 'r1', channel: 'email' as MarketingChannel, priority: 100 }),
      makeRule({ id: 'r2', channel: 'sms' as MarketingChannel, priority: 90 }),
      makeRule({ id: 'r3', channel: 'postcard' as MarketingChannel, priority: 80 }),
    ];

    const matches = evaluateRules(contact, rules);
    expect(matches).toHaveLength(3);
  });

  it('does not match contact that fails conditions', () => {
    const contact = makeContact({ lead_temperature: 'cold' });
    const rules = [
      makeRule({
        conditions: { logic: 'AND', conditions: [{ field: 'lead_temperature', operator: 'equals', value: 'hot' }] },
      }),
    ];

    const matches = evaluateRules(contact, rules);
    expect(matches).toHaveLength(0);
  });
});

// ============================================================
// Pre-built rule matching against test personas
// ============================================================

describe('Pre-built rule matching', () => {
  const hotLeadRule = makeRule({
    id: 'hot-alert', name: 'Hot Lead Alert', priority: 100, channel: 'sms' as MarketingChannel,
    conditions: { logic: 'AND', conditions: [{ field: 'lead_temperature', operator: 'equals', value: 'hot' }] },
  });

  const warmEmailRule = makeRule({
    id: 'warm-email', name: 'Warm Email', priority: 80, channel: 'email' as MarketingChannel,
    conditions: { logic: 'AND', conditions: [
      { field: 'lead_temperature', operator: 'equals', value: 'warm' },
      { field: 'email_opted_in', operator: 'equals', value: true },
    ] },
  });

  const highEquityRule = makeRule({
    id: 'equity-postcard', name: 'High Equity Postcard', priority: 60, channel: 'postcard' as MarketingChannel,
    conditions: { logic: 'AND', conditions: [
      { field: 'equity_percentage', operator: 'greater_than_or_equal', value: 50 },
      { field: 'years_owned', operator: 'greater_than_or_equal', value: 7 },
      { field: 'mail_opted_in', operator: 'equals', value: true },
    ] },
  });

  const expiredRule = makeRule({
    id: 'expired', name: 'Expired Listing', priority: 75, channel: 'email' as MarketingChannel,
    conditions: { logic: 'AND', conditions: [
      { field: 'tags', operator: 'contains', value: 'expired_listing' },
      { field: 'email_opted_in', operator: 'equals', value: true },
    ] },
  });

  const coldRule = makeRule({
    id: 'cold-reactivation', name: 'Cold Reactivation', priority: 30, channel: 'email' as MarketingChannel,
    conditions: { logic: 'AND', conditions: [
      { field: 'lead_temperature', operator: 'equals', value: 'cold' },
      { field: 'email_opted_in', operator: 'equals', value: true },
    ] },
  });

  const allRules = [hotLeadRule, warmEmailRule, highEquityRule, expiredRule, coldRule];

  it('hot seller matches hot lead alert + high equity postcard', () => {
    const contact = makeContact({
      lead_temperature: 'hot',
      equity_percentage: 60,
      years_owned: 10,
      sms_opted_in: true,
    });
    const matches = evaluateRules(contact, allRules);
    const ruleIds = matches.map((m) => m.rule.id);
    expect(ruleIds).toContain('hot-alert');
    expect(ruleIds).toContain('equity-postcard');
  });

  it('warm lead with email matches warm email rule', () => {
    const contact = makeContact({
      lead_temperature: 'warm',
      email_opted_in: true,
      sms_opted_in: false,
    });
    const matches = evaluateRules(contact, allRules);
    const ruleIds = matches.map((m) => m.rule.id);
    expect(ruleIds).toContain('warm-email');
    expect(ruleIds).not.toContain('hot-alert');
  });

  it('expired listing contact matches expired rule', () => {
    const contact = makeContact({
      lead_temperature: 'cool',
      tags: ['expired_listing', 'high-value'],
    });
    const matches = evaluateRules(contact, allRules);
    expect(matches.some((m) => m.rule.id === 'expired')).toBe(true);
  });

  it('cold lead matches cold reactivation', () => {
    const contact = makeContact({
      lead_temperature: 'cold',
      email_opted_in: true,
      sms_opted_in: false,
      equity_percentage: 20,
      years_owned: 2,
    });
    const matches = evaluateRules(contact, allRules);
    const ruleIds = matches.map((m) => m.rule.id);
    expect(ruleIds).toContain('cold-reactivation');
    expect(ruleIds).not.toContain('hot-alert');
    expect(ruleIds).not.toContain('equity-postcard');
  });

  it('DNC contact matches nothing', () => {
    const contact = makeContact({ do_not_contact: true, lead_temperature: 'hot' });
    const matches = evaluateRules(contact, allRules);
    expect(matches).toHaveLength(0);
  });
});
