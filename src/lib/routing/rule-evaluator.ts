/**
 * Rule Evaluation Engine
 *
 * Evaluates routing rule conditions against a contact.
 * Supports: equals, not_equals, greater_than, less_than, contains, not_contains
 * Supports: AND/OR logic between conditions
 * Respects opt-in flags per channel.
 */

import type { Contact, RoutingRule, MarketingChannel } from '@/types';

export type Operator =
  | 'equals'
  | 'not_equals'
  | 'greater_than'
  | 'less_than'
  | 'greater_than_or_equal'
  | 'less_than_or_equal'
  | 'contains'
  | 'not_contains';

export interface RuleCondition {
  field: string;
  operator: Operator;
  value: string | number | boolean;
}

export interface RuleConditions {
  logic: 'AND' | 'OR';
  conditions: RuleCondition[];
}

export interface RoutingMatch {
  rule: RoutingRule;
  channel: MarketingChannel;
  delayHours: number;
}

/**
 * Parse rule conditions from the JSONB stored in the DB.
 * Supports both structured format and legacy flat format.
 */
export function parseConditions(raw: Record<string, unknown>): RuleConditions {
  // Structured format: { logic: 'AND', conditions: [...] }
  if (raw.logic && Array.isArray(raw.conditions)) {
    return {
      logic: (raw.logic as string) === 'OR' ? 'OR' : 'AND',
      conditions: (raw.conditions as RuleCondition[]),
    };
  }

  // Legacy flat format: { field: value, field: { gte: value } }
  const conditions: RuleCondition[] = [];
  for (const [key, val] of Object.entries(raw)) {
    if (key === 'logic' || key === 'conditions') continue;

    if (typeof val === 'object' && val !== null && !Array.isArray(val)) {
      const obj = val as Record<string, unknown>;
      if ('gte' in obj) {
        conditions.push({ field: key, operator: 'greater_than_or_equal', value: obj.gte as number });
      } else if ('lte' in obj) {
        conditions.push({ field: key, operator: 'less_than_or_equal', value: obj.lte as number });
      } else if ('gt' in obj) {
        conditions.push({ field: key, operator: 'greater_than', value: obj.gt as number });
      } else if ('lt' in obj) {
        conditions.push({ field: key, operator: 'less_than', value: obj.lt as number });
      } else if ('contains' in obj) {
        conditions.push({ field: key, operator: 'contains', value: obj.contains as string });
      } else if ('not_contains' in obj) {
        conditions.push({ field: key, operator: 'not_contains', value: obj.not_contains as string });
      } else if ('within_days' in obj) {
        // Special: convert within_days to a timestamp comparison
        conditions.push({ field: key, operator: 'greater_than', value: `__within_days_${obj.within_days}` });
      }
    } else {
      conditions.push({ field: key, operator: 'equals', value: val as string | number | boolean });
    }
  }

  return { logic: 'AND', conditions };
}

/**
 * Evaluate a single condition against a contact.
 */
export function evaluateCondition(
  contact: Contact,
  condition: RuleCondition
): boolean {
  const { field, operator, value } = condition;

  // Get the contact field value
  const contactValue = getContactField(contact, field);

  // Handle within_days special value
  if (typeof value === 'string' && value.startsWith('__within_days_')) {
    const days = parseInt(value.replace('__within_days_', ''), 10);
    if (contactValue === null || contactValue === undefined) return false;
    const timestamp = new Date(contactValue as string).getTime();
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    return timestamp >= cutoff;
  }

  switch (operator) {
    case 'equals':
      return contactValue === value || String(contactValue) === String(value);

    case 'not_equals':
      return contactValue !== value && String(contactValue) !== String(value);

    case 'greater_than':
      return typeof contactValue === 'number' && contactValue > Number(value);

    case 'less_than':
      return typeof contactValue === 'number' && contactValue < Number(value);

    case 'greater_than_or_equal':
      return typeof contactValue === 'number' && contactValue >= Number(value);

    case 'less_than_or_equal':
      return typeof contactValue === 'number' && contactValue <= Number(value);

    case 'contains':
      if (Array.isArray(contactValue)) {
        return contactValue.includes(String(value));
      }
      if (typeof contactValue === 'string') {
        return contactValue.toLowerCase().includes(String(value).toLowerCase());
      }
      return false;

    case 'not_contains':
      if (Array.isArray(contactValue)) {
        return !contactValue.includes(String(value));
      }
      if (typeof contactValue === 'string') {
        return !contactValue.toLowerCase().includes(String(value).toLowerCase());
      }
      return true;

    default:
      return false;
  }
}

/**
 * Get a contact field value by name (supports nested access).
 */
function getContactField(contact: Contact, field: string): unknown {
  return (contact as unknown as Record<string, unknown>)[field] ?? null;
}

/**
 * Evaluate all conditions for a rule against a contact.
 */
export function evaluateRuleConditions(
  contact: Contact,
  conditions: RuleConditions
): boolean {
  if (conditions.conditions.length === 0) return true;

  if (conditions.logic === 'OR') {
    return conditions.conditions.some((c) => evaluateCondition(contact, c));
  }

  // AND (default)
  return conditions.conditions.every((c) => evaluateCondition(contact, c));
}

/**
 * Check if a contact respects opt-in for a given channel.
 */
export function checkOptIn(
  contact: Contact,
  channel: MarketingChannel
): boolean {
  if (contact.do_not_contact) return false;

  switch (channel) {
    case 'email':
      return contact.email_opted_in && !!contact.email;
    case 'sms':
    case 'ringless_voicemail':
      return contact.sms_opted_in && !!contact.phone;
    case 'postcard':
      return contact.mail_opted_in && !!contact.street_address;
    case 'phone_call':
      return !!contact.phone && contact.phone_status !== 'dnc';
    case 'facebook_ad':
    case 'google_ad':
      return true; // Ads don't require explicit opt-in
    default:
      return false;
  }
}

/**
 * Evaluate all active rules against a contact, in priority order.
 * Returns all matching rules that pass opt-in checks.
 */
export function evaluateRules(
  contact: Contact,
  rules: RoutingRule[]
): RoutingMatch[] {
  // Sort by priority descending (higher = first)
  const sorted = [...rules]
    .filter((r) => r.is_active)
    .sort((a, b) => b.priority - a.priority);

  const matches: RoutingMatch[] = [];

  for (const rule of sorted) {
    const conditions = parseConditions(rule.conditions);

    if (!evaluateRuleConditions(contact, conditions)) continue;

    // Check opt-in for the channel
    if (!checkOptIn(contact, rule.channel)) continue;

    matches.push({
      rule,
      channel: rule.channel,
      delayHours: rule.delay_hours,
    });
  }

  return matches;
}
