/**
 * Bulk rescore all contacts. Standalone script with scoring logic inlined
 * to avoid Next.js path alias issues.
 *
 * Usage: npx tsx scripts/rescore-all.mts
 */

import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type C = Record<string, any>;

// --- Scoring logic (inlined from composite-score.ts) ---

const WEIGHTS = {
  fello_lead_score: 0.3,
  fello_propensity: 0.2,
  engagement_recency: 0.2,
  data_completeness: 0.1,
  property_value_tier: 0.1,
  source_quality: 0.1,
};

const KEY_FIELDS = ['first_name','last_name','email','phone','street_address','city','zip','community','property_value','equity_amount'];
const REQUIRED_FIELDS = ['first_name','last_name','email','phone','street_address'];
const IMPORTANT_FIELDS = ['city','zip','community','property_value','equity_amount'];

function calcFelloLead(s: number | null): number {
  if (s === null || s === undefined) return 0;
  return Math.max(0, Math.min(100, s));
}

function calcPropensity(p: string | null): number {
  if (p === 'high') return 100;
  if (p === 'medium') return 60;
  if (p === 'low') return 25;
  return 0;
}

function calcEngagement(c: C): number {
  const ts = [c.last_email_open, c.last_email_click, c.last_dashboard_view, c.last_form_submission, c.last_website_visit, c.last_agent_contact].filter(Boolean) as string[];
  if (ts.length === 0) return 0;
  const most = ts.reduce((a, b) => b > a ? b : a);
  const days = Math.floor((Date.now() - new Date(most).getTime()) / 86400000);
  if (days <= 7) return 100;
  if (days <= 30) return 75;
  if (days <= 90) return 50;
  if (days <= 180) return 25;
  return 0;
}

function calcCompleteness(c: C): number {
  let n = 0;
  for (const f of KEY_FIELDS) if (c[f] !== null && c[f] !== undefined && c[f] !== '') n++;
  return Math.round((n / KEY_FIELDS.length) * 100);
}

function calcPropertyValue(v: number | null): number {
  if (v === null || v === undefined) return 0;
  if (v >= 500000) return 100;
  if (v >= 300000) return 70;
  if (v >= 150000) return 50;
  return 30;
}

function calcSource(c: C): number {
  if (c.last_form_submission) return 100;
  if (c.last_dashboard_view) return 80;
  if (c.last_email_click) return 60;
  const s = c.original_source;
  if (s === 'website' || s === 'facebook') return 50;
  if (s === 'fello' || s === 'fub') return 40;
  if (s === 'zillow' || s === 'realtor_com') return 30;
  if (s === 'open_house') return 40;
  return 20;
}

function compositeScore(c: C): number {
  const fl = calcFelloLead(c.fello_lead_score);
  const fp = calcPropensity(c.fello_propensity_score);
  const er = calcEngagement(c);
  const dc = calcCompleteness(c);
  const pv = calcPropertyValue(c.property_value);
  const sq = calcSource(c);
  const score = Math.round(fl*WEIGHTS.fello_lead_score + fp*WEIGHTS.fello_propensity + er*WEIGHTS.engagement_recency + dc*WEIGHTS.data_completeness + pv*WEIGHTS.property_value_tier + sq*WEIGHTS.source_quality);
  return Math.max(0, Math.min(100, score));
}

function temperature(score: number, c: C): string {
  if (c.do_not_contact) return 'dead';
  if (c.email_status === 'invalid' && c.phone_status === 'invalid') return 'dead';
  const daysSince = (ts: string | null) => ts ? Math.floor((Date.now() - new Date(ts).getTime()) / 86400000) : Infinity;
  if (score >= 80) return 'hot';
  if (daysSince(c.last_form_submission) <= 7) return 'hot';
  if (score >= 60) return 'warm';
  const engagement = [c.last_email_open, c.last_email_click, c.last_dashboard_view, c.last_form_submission, c.last_website_visit, c.last_agent_contact];
  if (engagement.some(ts => daysSince(ts) <= 30)) return 'warm';
  if (score >= 40) return 'cool';
  if (engagement.some(ts => daysSince(ts) <= 90)) return 'cool';
  return 'cold';
}

function dataQuality(c: C): number {
  let score = 0;
  for (const f of REQUIRED_FIELDS) if (c[f] !== null && c[f] !== undefined && c[f] !== '') score += 10;
  for (const f of IMPORTANT_FIELDS) if (c[f] !== null && c[f] !== undefined && c[f] !== '') score += 5;
  return Math.min(100, Math.round((score / 75) * 100));
}

// --- Main ---

async function main() {
  let scored = 0;
  let errors = 0;
  let offset = 0;
  const batchSize = 100;

  const { count } = await supabase
    .from('contacts')
    .select('id', { count: 'exact', head: true })
    .eq('is_deleted', false);

  console.log(`Total contacts to score: ${count}\n`);

  while (true) {
    const { data, error } = await supabase
      .from('contacts')
      .select('*')
      .eq('is_deleted', false)
      .range(offset, offset + batchSize - 1)
      .order('id');

    if (error) { console.error('Fetch error:', error.message); break; }
    if (!data || data.length === 0) break;

    for (const c of data) {
      try {
        const score = compositeScore(c);
        const temp = temperature(score, c);
        const dq = dataQuality(c);

        await supabase
          .from('contacts')
          .update({ ncc_composite_score: score, lead_temperature: temp, data_quality_score: dq })
          .eq('id', c.id);

        scored++;
      } catch {
        errors++;
      }
    }

    offset += batchSize;
    console.log(`Scored ${scored}/${count} (errors: ${errors})`);
  }

  console.log(`\nDone. Scored: ${scored}, Errors: ${errors}`);
}

main().catch(err => { console.error('Fatal:', err); process.exit(1); });
