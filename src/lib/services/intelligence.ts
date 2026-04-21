import { createServiceClient } from '@/lib/db/supabase-client';
import type {
  Contact,
  ContactEvent,
  ContactIntelligence,
  StalenessConfig,
  JobRun,
  ScoreTrajectory,
  RelationshipHealth,
} from '@/types';

// ============================================================
// Staleness Config
// ============================================================

export async function getStalenessConfigs(): Promise<StalenessConfig[]> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from('staleness_config')
    .select('*')
    .order('stale_days', { ascending: true });

  if (error) throw new Error(`Failed to fetch staleness config: ${error.message}`);
  return (data ?? []) as StalenessConfig[];
}

// ============================================================
// Contact Intelligence (read)
// ============================================================

export async function getContactIntelligence(
  contactId: string
): Promise<ContactIntelligence | null> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from('contact_intelligence')
    .select('*')
    .eq('contact_id', contactId)
    .single();

  if (error && error.code !== 'PGRST116') {
    throw new Error(`Failed to fetch intelligence: ${error.message}`);
  }
  return (data as ContactIntelligence) ?? null;
}

// ============================================================
// Job Runs
// ============================================================

export async function getJobRun(
  jobName: string,
  runDate: string
): Promise<JobRun | null> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from('job_runs')
    .select('*')
    .eq('job_name', jobName)
    .eq('run_date', runDate)
    .single();

  if (error && error.code !== 'PGRST116') {
    throw new Error(`Failed to fetch job run: ${error.message}`);
  }
  return (data as JobRun) ?? null;
}

export async function createJobRun(
  jobName: string,
  runDate: string
): Promise<JobRun> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from('job_runs')
    .insert({ job_name: jobName, run_date: runDate, status: 'running' })
    .select()
    .single();

  if (error) throw new Error(`Failed to create job run: ${error.message}`);
  return data as JobRun;
}

export async function completeJobRun(
  id: string,
  recordsProcessed: number,
  status: 'completed' | 'failed' = 'completed',
  metadata: Record<string, unknown> = {}
): Promise<void> {
  const supabase = createServiceClient();
  const { error } = await supabase
    .from('job_runs')
    .update({
      status,
      completed_at: new Date().toISOString(),
      records_processed: recordsProcessed,
      metadata,
    })
    .eq('id', id);

  if (error) throw new Error(`Failed to update job run: ${error.message}`);
}

// ============================================================
// Intelligence Computation
// ============================================================

export interface ComputedIntelligence {
  contact_id: string;
  score_trajectory: ScoreTrajectory;
  score_30d_delta: number;
  last_meaningful_contact_at: string | null;
  last_contact_note: string | null;
  days_since_contact: number | null;
  relationship_health: RelationshipHealth | null;
  key_events_since_last_contact: unknown[];
  needs_attention: boolean;
  attention_reason: string | null;
  is_stale: boolean;
  stale_reason: string | null;
  computed_at: string;
}

/**
 * Compute intelligence for a single contact.
 * Pure function: takes data in, returns computed result.
 */
export function computeForContact(
  contact: Pick<Contact, 'id' | 'ncc_composite_score' | 'lead_temperature' | 'assigned_agent_id'>,
  events: ContactEvent[],
  stalenessMap: Map<string, StalenessConfig>,
  now: Date = new Date()
): ComputedIntelligence {
  const nowIso = now.toISOString();

  // 1. Score trajectory: compare current score vs score from 30 days ago
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const scoreEvents = events
    .filter((e) => e.event_type === 'score_change' && e.field_name === 'ncc_composite_score')
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

  let oldScore: number | null = null;
  for (const evt of scoreEvents) {
    if (new Date(evt.created_at) <= thirtyDaysAgo) {
      oldScore = parseNumericValue(evt.new_value);
    }
  }
  if (oldScore === null && scoreEvents.length > 0) {
    // Use the oldest known score as baseline
    oldScore = parseNumericValue(scoreEvents[0].old_value);
  }

  const currentScore = contact.ncc_composite_score ?? 0;
  const score30dDelta = oldScore !== null ? currentScore - oldScore : 0;
  let scoreTrajectory: ScoreTrajectory = 'stable';
  if (score30dDelta > 5) scoreTrajectory = 'rising';
  else if (score30dDelta < -5) scoreTrajectory = 'falling';

  // 2. Last meaningful contact: agent contact WITH a note
  const meaningfulContacts = events
    .filter(
      (e) =>
        e.event_type === 'agent_contact' &&
        e.actor_type === 'agent' &&
        e.metadata &&
        (e.metadata as Record<string, unknown>).note
    )
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  const lastMeaningful = meaningfulContacts[0] ?? null;
  const lastMeaningfulAt = lastMeaningful?.created_at ?? null;
  const lastContactNote = lastMeaningful
    ? ((lastMeaningful.metadata as Record<string, unknown>).note as string)
    : null;

  let daysSinceContact: number | null = null;
  if (lastMeaningfulAt) {
    daysSinceContact = Math.floor(
      (now.getTime() - new Date(lastMeaningfulAt).getTime()) / (1000 * 60 * 60 * 24)
    );
  }

  // 3. Staleness detection
  const temp = contact.lead_temperature ?? 'cold';
  const config = stalenessMap.get(temp);
  const staleDays = config?.stale_days ?? 30;

  let isStale = false;
  let staleReason: string | null = null;

  if (daysSinceContact !== null && daysSinceContact > staleDays) {
    isStale = true;
    staleReason = `No agent contact in ${daysSinceContact} days (threshold: ${staleDays} for ${temp} leads)`;
  } else if (daysSinceContact === null) {
    // Never been meaningfully contacted
    isStale = true;
    staleReason = `No meaningful agent contact on record (threshold: ${staleDays} days for ${temp} leads)`;
  }

  // 4. Relationship health
  let relationshipHealth: RelationshipHealth | null = null;
  if (daysSinceContact !== null) {
    if (daysSinceContact <= staleDays / 2) relationshipHealth = 'strong';
    else if (daysSinceContact <= staleDays) relationshipHealth = 'cooling';
    else if (daysSinceContact <= staleDays * 2) relationshipHealth = 'cold';
    else relationshipHealth = 'lost';
  }

  // 5. Key events since last meaningful contact (max 5)
  const sinceDate = lastMeaningfulAt ? new Date(lastMeaningfulAt) : new Date(0);
  const keyEvents = events
    .filter((e) => new Date(e.created_at) > sinceDate)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 5)
    .map((e) => ({
      event_type: e.event_type,
      field_name: e.field_name,
      old_value: e.old_value,
      new_value: e.new_value,
      created_at: e.created_at,
    }));

  // 6. Needs attention
  const attentionReasons: string[] = [];
  if (isStale) attentionReasons.push('stale');
  if (scoreTrajectory === 'falling') attentionReasons.push('score declining');
  if (!contact.assigned_agent_id) attentionReasons.push('unassigned');

  const needsAttention = attentionReasons.length > 0;
  const attentionReason = needsAttention ? attentionReasons.join(', ') : null;

  return {
    contact_id: contact.id,
    score_trajectory: scoreTrajectory,
    score_30d_delta: score30dDelta,
    last_meaningful_contact_at: lastMeaningfulAt,
    last_contact_note: lastContactNote,
    days_since_contact: daysSinceContact,
    relationship_health: relationshipHealth,
    key_events_since_last_contact: keyEvents,
    needs_attention: needsAttention,
    attention_reason: attentionReason,
    is_stale: isStale,
    stale_reason: staleReason,
    computed_at: nowIso,
  };
}

/**
 * Run the full intelligence computation job for all contacts.
 * Returns the number of contacts processed.
 */
export async function runIntelligenceJob(): Promise<{
  processed: number;
  alreadyRan: boolean;
}> {
  const supabase = createServiceClient();
  const today = new Date().toISOString().split('T')[0];
  const jobName = 'compute-intelligence';

  // Check idempotency
  const existing = await getJobRun(jobName, today);
  if (existing && existing.status === 'completed') {
    return { processed: existing.records_processed, alreadyRan: true };
  }

  // Create or reuse job run
  let jobRun: JobRun;
  if (existing && existing.status === 'running') {
    jobRun = existing;
  } else {
    jobRun = await createJobRun(jobName, today);
  }

  try {
    // Fetch all contacts
    const { data: contacts, error: contactsErr } = await supabase
      .from('contacts')
      .select('id, ncc_composite_score, lead_temperature, assigned_agent_id');

    if (contactsErr) throw new Error(`Failed to fetch contacts: ${contactsErr.message}`);
    if (!contacts || contacts.length === 0) {
      await completeJobRun(jobRun.id, 0);
      return { processed: 0, alreadyRan: false };
    }

    // Fetch staleness configs
    const configs = await getStalenessConfigs();
    const stalenessMap = new Map<string, StalenessConfig>();
    for (const config of configs) {
      stalenessMap.set(config.lead_temperature, config);
    }

    // Process each contact
    const now = new Date();
    const results: ComputedIntelligence[] = [];

    for (const contact of contacts) {
      // Fetch events for this contact
      const { data: events, error: eventsErr } = await supabase
        .from('contact_events')
        .select('*')
        .eq('contact_id', contact.id)
        .order('created_at', { ascending: false })
        .limit(200);

      if (eventsErr) {
        console.error(`Failed to fetch events for ${contact.id}: ${eventsErr.message}`);
        continue;
      }

      const computed = computeForContact(
        contact as Pick<Contact, 'id' | 'ncc_composite_score' | 'lead_temperature' | 'assigned_agent_id'>,
        (events ?? []) as ContactEvent[],
        stalenessMap,
        now
      );
      results.push(computed);
    }

    // Upsert all intelligence records
    if (results.length > 0) {
      const { error: upsertErr } = await supabase
        .from('contact_intelligence')
        .upsert(results, { onConflict: 'contact_id' });

      if (upsertErr) throw new Error(`Failed to upsert intelligence: ${upsertErr.message}`);
    }

    await completeJobRun(jobRun.id, results.length);
    return { processed: results.length, alreadyRan: false };
  } catch (err) {
    await completeJobRun(jobRun.id, 0, 'failed', {
      error: err instanceof Error ? err.message : 'Unknown error',
    });
    throw err;
  }
}

function parseNumericValue(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const s = typeof val === 'string' ? val.replace(/^"|"$/g, '') : String(val);
  const n = Number(s);
  return isNaN(n) ? null : n;
}
