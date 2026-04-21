/**
 * NCC Composite Score Engine
 *
 * Calculates a 0-100 score from 6 weighted dimensions:
 *   - Fello lead score:     30%
 *   - Fello propensity:     20%
 *   - Engagement recency:   20%
 *   - Data completeness:    10%
 *   - Property value tier:  10%
 *   - Source quality:        10%
 */

import type { Contact, LeadTemperature, ScoreComponents } from '@/types';

// ============================================================
// Component calculators (each returns 0-100 normalized)
// ============================================================

export function calcFelloLeadComponent(felloScore: number | null): number {
  if (felloScore === null || felloScore === undefined) return 0;
  return Math.max(0, Math.min(100, felloScore));
}

export function calcFelloPropensityComponent(
  propensity: string | null
): number {
  switch (propensity) {
    case 'high':
      return 100;
    case 'medium':
      return 60;
    case 'low':
      return 25;
    default:
      return 0;
  }
}

export function calcEngagementRecencyComponent(contact: Contact): number {
  const timestamps = [
    contact.last_email_open,
    contact.last_email_click,
    contact.last_dashboard_view,
    contact.last_form_submission,
    contact.last_website_visit,
    contact.last_agent_contact,
  ].filter(Boolean) as string[];

  if (timestamps.length === 0) return 0;

  const mostRecent = timestamps.reduce((latest, ts) =>
    ts > latest ? ts : latest
  );

  const daysSince = Math.floor(
    (Date.now() - new Date(mostRecent).getTime()) / (1000 * 60 * 60 * 24)
  );

  if (daysSince <= 7) return 100;
  if (daysSince <= 30) return 75;
  if (daysSince <= 90) return 50;
  if (daysSince <= 180) return 25;
  return 0;
}

const KEY_FIELDS: (keyof Contact)[] = [
  'first_name',
  'last_name',
  'email',
  'phone',
  'street_address',
  'city',
  'zip',
  'community',
  'property_value',
  'equity_amount',
];

export function calcDataCompletenessComponent(contact: Contact): number {
  let filled = 0;
  for (const field of KEY_FIELDS) {
    const val = contact[field];
    if (val !== null && val !== undefined && val !== '') {
      filled++;
    }
  }
  return Math.round((filled / KEY_FIELDS.length) * 100);
}

export function calcPropertyValueComponent(
  propertyValue: number | null
): number {
  if (propertyValue === null || propertyValue === undefined) return 0;
  if (propertyValue >= 500000) return 100;
  if (propertyValue >= 300000) return 70;
  if (propertyValue >= 150000) return 50;
  return 30;
}

export function calcSourceQualityComponent(contact: Contact): number {
  // Rank by most meaningful engagement signal
  if (contact.last_form_submission) return 100;
  if (contact.last_dashboard_view) return 80;
  if (contact.last_email_click) return 60;

  // Fall back to source type
  switch (contact.original_source) {
    case 'website':
    case 'facebook':
      return 50;
    case 'fello':
    case 'fub':
      return 40;
    case 'zillow':
    case 'realtor_com':
      return 30;
    case 'open_house':
      return 40;
    case 'manual':
      return 20;
    default:
      return 20;
  }
}

// ============================================================
// Composite score
// ============================================================

const WEIGHTS = {
  fello_lead_score: 0.3,
  fello_propensity: 0.2,
  engagement_recency: 0.2,
  data_completeness: 0.1,
  property_value_tier: 0.1,
  source_quality: 0.1,
};

export function calculateCompositeScore(contact: Contact): {
  score: number;
  components: ScoreComponents;
} {
  const components: ScoreComponents = {
    fello_lead_score: calcFelloLeadComponent(contact.fello_lead_score),
    fello_propensity: calcFelloPropensityComponent(
      contact.fello_propensity_score
    ),
    engagement_recency: calcEngagementRecencyComponent(contact),
    data_completeness: calcDataCompletenessComponent(contact),
    property_value_tier: calcPropertyValueComponent(contact.property_value),
    source_quality: calcSourceQualityComponent(contact),
  };

  const score = Math.round(
    components.fello_lead_score * WEIGHTS.fello_lead_score +
      components.fello_propensity * WEIGHTS.fello_propensity +
      components.engagement_recency * WEIGHTS.engagement_recency +
      components.data_completeness * WEIGHTS.data_completeness +
      components.property_value_tier * WEIGHTS.property_value_tier +
      components.source_quality * WEIGHTS.source_quality
  );

  return { score: Math.max(0, Math.min(100, score)), components };
}

// ============================================================
// Lead temperature classification
// ============================================================

export function classifyTemperature(
  compositeScore: number,
  contact: Contact
): LeadTemperature {
  // Dead: DNC or both email and phone invalid
  if (contact.do_not_contact) return 'dead';
  if (
    contact.email_status === 'invalid' &&
    contact.phone_status === 'invalid'
  ) {
    return 'dead';
  }

  const now = Date.now();
  const daysSince = (ts: string | null) => {
    if (!ts) return Infinity;
    return Math.floor((now - new Date(ts).getTime()) / (1000 * 60 * 60 * 24));
  };

  // Hot: score >= 80 OR form submission in last 7 days
  if (compositeScore >= 80) return 'hot';
  if (daysSince(contact.last_form_submission) <= 7) return 'hot';

  // Warm: score >= 60 OR any engagement in last 30 days
  if (compositeScore >= 60) return 'warm';
  const recentEngagement = [
    contact.last_email_open,
    contact.last_email_click,
    contact.last_dashboard_view,
    contact.last_form_submission,
    contact.last_website_visit,
    contact.last_agent_contact,
  ].some((ts) => daysSince(ts) <= 30);
  if (recentEngagement) return 'warm';

  // Cool: score >= 40 OR any engagement in last 90 days
  if (compositeScore >= 40) return 'cool';
  const someEngagement = [
    contact.last_email_open,
    contact.last_email_click,
    contact.last_dashboard_view,
    contact.last_form_submission,
    contact.last_website_visit,
    contact.last_agent_contact,
  ].some((ts) => daysSince(ts) <= 90);
  if (someEngagement) return 'cool';

  // Cold: everything else
  return 'cold';
}

// ============================================================
// Data quality score
// ============================================================

const REQUIRED_FIELDS: (keyof Contact)[] = [
  'first_name',
  'last_name',
  'email',
  'phone',
  'street_address',
];

const IMPORTANT_FIELDS: (keyof Contact)[] = [
  'city',
  'zip',
  'community',
  'property_value',
  'equity_amount',
];

export function calculateDataQuality(contact: Contact): number {
  let score = 0;

  for (const field of REQUIRED_FIELDS) {
    const val = contact[field];
    if (val !== null && val !== undefined && val !== '') {
      score += 10;
    }
  }

  for (const field of IMPORTANT_FIELDS) {
    const val = contact[field];
    if (val !== null && val !== undefined && val !== '') {
      score += 5;
    }
  }

  // Max possible: 5*10 + 5*5 = 75. Scale to 100.
  return Math.min(100, Math.round((score / 75) * 100));
}
