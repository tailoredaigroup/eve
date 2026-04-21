/**
 * Weekly Ownership Digest
 *
 * Generates a fact-checked, confidence-calibrated digest
 * from intelligence data, events, and performance metrics.
 */

import { createServiceClient } from '@/lib/db/supabase-client';
import { sendEmail } from '@/lib/services/email-sender';
import { computeAllAgentMetrics } from './performance';
import { getJobRun, createJobRun, completeJobRun } from './intelligence';
import { getEmitter } from '@/lib/hooks';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { checkSuppression } from './suppression';
import type { WeeklyDigest, Agent } from '@/types';

export interface DigestData {
  weekStart: string;
  newHotLeads: Array<{ first_name: string; last_name: string }>;
  newContactsImported: number;
  pipelineValue: number;
  pipelineValueDelta: number | null;
  staleLeadCount: number;
  staleByAgent: Array<{ agent_name: string; count: number }>;
  unactedAlertCount: number;
  contextNotes: Array<{ note: string; entity_type: string }>;
  topPerformer: { name: string; metric: string } | null;
  needsCoaching: { name: string; metric: string } | null;
  agentsWithUncontacted: Array<{ name: string; count: number }>;
  topSource: { name: string; count: number; percentage: number } | null;
  dataAgeDays: number;
}

/**
 * Get the Monday of the current week (or given date).
 */
export function getWeekStart(date: Date = new Date()): string {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  return d.toISOString().split('T')[0];
}

/**
 * Query all the data needed for the digest.
 */
export async function gatherDigestData(now: Date = new Date()): Promise<DigestData> {
  const supabase = createServiceClient();
  const weekStart = getWeekStart(now);
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();

  // 1. New hot leads this week
  const { data: hotEvents } = await supabase
    .from('contact_events')
    .select('contact_id')
    .eq('event_type', 'temperature_change')
    .eq('field_name', 'lead_temperature')
    .gte('created_at', sevenDaysAgo);

  let newHotLeads: Array<{ first_name: string; last_name: string }> = [];
  if (hotEvents && hotEvents.length > 0) {
    const ids = [...new Set(hotEvents.map((e: { contact_id: string }) => e.contact_id))];
    const { data: contacts } = await supabase
      .from('contacts')
      .select('first_name, last_name')
      .in('id', ids)
      .eq('lead_temperature', 'hot')
      .or('is_deleted.eq.false,is_deleted.is.null');
    newHotLeads = (contacts ?? []) as Array<{ first_name: string; last_name: string }>;
  }

  // 2. New contacts imported this week
  const { count: newContactsImported } = await supabase
    .from('contacts')
    .select('id', { count: 'exact', head: true })
    .or('is_deleted.eq.false,is_deleted.is.null')
    .gte('created_at', sevenDaysAgo);

  // 3. Pipeline value (current total)
  const { data: activeContacts } = await supabase
    .from('contacts')
    .select('property_value')
    .or('is_deleted.eq.false,is_deleted.is.null')
    .not('lead_stage', 'in', '("lost","closed")');

  const pipelineValue = (activeContacts ?? [])
    .reduce((sum: number, c: { property_value: number | null }) => sum + (c.property_value ?? 0), 0);

  // 4. Stale leads
  const { data: staleData } = await supabase
    .from('contact_intelligence')
    .select('contact_id')
    .eq('is_stale', true);

  const staleLeadCount = staleData?.length ?? 0;

  // Stale by agent breakdown
  let staleByAgent: Array<{ agent_name: string; count: number }> = [];
  if (staleData && staleData.length > 0) {
    const staleIds = staleData.map((s: { contact_id: string }) => s.contact_id);
    const { data: staleContacts } = await supabase
      .from('contacts')
      .select('assigned_agent_id, agent:agents!assigned_agent_id(first_name, last_name)')
      .in('id', staleIds)
      .or('is_deleted.eq.false,is_deleted.is.null')
      .not('assigned_agent_id', 'is', null);

    const agentCounts = new Map<string, { agent_name: string; count: number }>();
    for (const c of (staleContacts ?? []) as unknown as Array<{ assigned_agent_id: string; agent: { first_name: string; last_name: string } | null }>) {
      if (c.agent) {
        const agent_name = `${c.agent.first_name} ${c.agent.last_name}`;
        const existing = agentCounts.get(c.assigned_agent_id) ?? { agent_name, count: 0 };
        existing.count++;
        agentCounts.set(c.assigned_agent_id, existing);
      }
    }
    staleByAgent = [...agentCounts.values()].sort((a, b) => b.count - a.count);
  }

  // 5. Unacted alerts this week
  const { count: unactedAlertCount } = await supabase
    .from('alert_events')
    .select('id', { count: 'exact', head: true })
    .in('status', ['pending', 'sent'])
    .gte('created_at', sevenDaysAgo);

  // 6. Context notes
  const { data: notes } = await supabase
    .from('context_notes')
    .select('note, entity_type')
    .eq('is_active', true)
    .limit(10);

  // 7. Agent performance
  const metrics = await computeAllAgentMetrics();

  let topPerformer: { name: string; metric: string } | null = null;
  let needsCoaching: { name: string; metric: string } | null = null;

  if (metrics.length > 0) {
    const byActivity = [...metrics].sort((a, b) => b.weekly_meaningful_contacts - a.weekly_meaningful_contacts);
    if (byActivity[0].weekly_meaningful_contacts > 0) {
      topPerformer = {
        name: byActivity[0].agent_name,
        metric: `${byActivity[0].weekly_meaningful_contacts} meaningful contacts/week`,
      };
    }
    const lowest = byActivity[byActivity.length - 1];
    if (lowest.weekly_meaningful_contacts === 0 || (lowest.response_time_days !== null && lowest.response_time_days > 5)) {
      needsCoaching = {
        name: lowest.agent_name,
        metric: lowest.weekly_meaningful_contacts === 0
          ? 'no meaningful contacts this month'
          : `${lowest.response_time_days}d avg response time`,
      };
    }
  }

  // Agents with 5+ uncontacted leads
  const agentsWithUncontacted: Array<{ name: string; count: number }> = [];
  for (const m of metrics) {
    if (m.active_contacts >= 5 && m.weekly_meaningful_contacts === 0) {
      agentsWithUncontacted.push({ name: m.agent_name, count: m.active_contacts });
    }
  }

  // 8. Top source
  const { data: sourceData } = await supabase
    .rpc('contact_count_by_field', { field_name: 'original_source' });

  let topSource: { name: string; count: number; percentage: number } | null = null;
  if (sourceData && sourceData.length > 0) {
    const sorted = [...sourceData].sort((a: { count: number }, b: { count: number }) => b.count - a.count);
    const totalContacts = sorted.reduce((sum: number, s: { count: number }) => sum + s.count, 0);
    if (sorted[0] && totalContacts > 0) {
      topSource = {
        name: sorted[0].value as string,
        count: sorted[0].count as number,
        percentage: Math.round(((sorted[0].count as number) / totalContacts) * 100),
      };
    }
  }

  // 9. Data age (for confidence note)
  const { data: oldestEvent } = await supabase
    .from('contact_events')
    .select('created_at')
    .order('created_at', { ascending: true })
    .limit(1)
    .single();

  let dataAgeDays = 0;
  if (oldestEvent) {
    dataAgeDays = Math.floor(
      (now.getTime() - new Date((oldestEvent as { created_at: string }).created_at).getTime()) / (1000 * 60 * 60 * 24)
    );
  }

  return {
    weekStart,
    newHotLeads,
    newContactsImported: newContactsImported ?? 0,
    pipelineValue,
    pipelineValueDelta: null, // Would need previous week's data to compute
    staleLeadCount,
    staleByAgent,
    unactedAlertCount: unactedAlertCount ?? 0,
    contextNotes: (notes ?? []) as Array<{ note: string; entity_type: string }>,
    topPerformer,
    needsCoaching,
    agentsWithUncontacted,
    topSource,
    dataAgeDays,
  };
}

/**
 * Build the digest text from data.
 */
export function buildDigestContent(data: DigestData): string {
  const lines: string[] = [];

  lines.push(`NCC Clearinghouse Weekly Digest -- Week of ${data.weekStart}`);
  lines.push('');

  // NEW THIS WEEK
  lines.push('NEW THIS WEEK');
  if (data.newHotLeads.length > 0) {
    const names = data.newHotLeads.map((c) => `${c.first_name} ${c.last_name}`).join(', ');
    lines.push(`- ${data.newHotLeads.length} new hot leads: ${names}`);
  } else {
    lines.push('- No new hot leads this week');
  }
  lines.push(`- ${data.newContactsImported} new contacts imported`);
  lines.push(`- Pipeline value: $${data.pipelineValue.toLocaleString()}`);
  lines.push('');

  // NEEDS ATTENTION
  lines.push('NEEDS ATTENTION');
  if (data.staleLeadCount > 0) {
    const breakdown = data.staleByAgent.map((a) => `${a.agent_name}: ${a.count}`).join(', ');
    lines.push(`- ${data.staleLeadCount} stale leads${breakdown ? ` (${breakdown})` : ''}`);
  } else {
    lines.push('- No stale leads');
  }
  if (data.unactedAlertCount > 0) {
    lines.push(`- ${data.unactedAlertCount} unacted alerts from this week`);
  }
  if (data.contextNotes.length > 0) {
    for (const note of data.contextNotes.slice(0, 3)) {
      lines.push(`- Context note (${note.entity_type}): ${note.note}`);
    }
  }
  lines.push('');

  // AGENT PERFORMANCE
  lines.push('AGENT PERFORMANCE');
  if (data.topPerformer) {
    lines.push(`- Top performer: ${data.topPerformer.name} (${data.topPerformer.metric})`);
  }
  if (data.needsCoaching) {
    lines.push(`- Needs coaching: ${data.needsCoaching.name} (${data.needsCoaching.metric})`);
  }
  for (const a of data.agentsWithUncontacted) {
    lines.push(`- ${a.name} has ${a.count} active contacts with no recent meaningful contact`);
  }
  if (!data.topPerformer && !data.needsCoaching && data.agentsWithUncontacted.length === 0) {
    lines.push('- Not enough data for performance analysis yet');
  }
  lines.push('');

  // SOURCES
  if (data.topSource) {
    lines.push('SOURCES');
    lines.push(`- Top source: ${data.topSource.name} (${data.topSource.count} leads, ${data.topSource.percentage}% of total)`);
    lines.push('');
  }

  // CONFIDENCE NOTE
  if (data.dataAgeDays < 90) {
    lines.push(`Note: The intelligence layer has ${data.dataAgeDays} days of data. Patterns and trends should be treated as early signals until 90+ days of history is available.`);
  }

  return lines.join('\n');
}

/**
 * Run the digest generation job.
 */
export async function runDigestJob(now: Date = new Date()): Promise<{
  sent: boolean;
  alreadyRan: boolean;
  weekStart: string;
}> {
  const supabase = createServiceClient();
  const weekStart = getWeekStart(now);
  const jobName = 'generate-digest';

  // Idempotency check
  const existing = await getJobRun(jobName, weekStart);
  if (existing && existing.status === 'completed') {
    return { sent: false, alreadyRan: true, weekStart };
  }

  let jobRun;
  if (existing && existing.status === 'running') {
    jobRun = existing;
  } else {
    jobRun = await createJobRun(jobName, weekStart);
  }

  try {
    // Check if digest already exists for this week
    const { data: existingDigest } = await supabase
      .from('weekly_digests')
      .select('id')
      .eq('week_start', weekStart)
      .single();

    if (existingDigest) {
      await completeJobRun(jobRun.id, 0, 'completed', { reason: 'digest_exists' });
      return { sent: false, alreadyRan: true, weekStart };
    }

    // Gather data and build digest
    const data = await gatherDigestData(now);
    const content = buildDigestContent(data);

    // Check silent suppression
    const suppression = isFeatureEnabled('silent_suppression')
      ? checkSuppression(data)
      : { suppress: false, reason: null };

    // Save to database (always save, even if suppressed)
    const { error: insertErr } = await supabase
      .from('weekly_digests')
      .insert({
        week_start: weekStart,
        content,
        suppress_delivery: suppression.suppress,
        suppression_reason: suppression.reason,
        metadata: {
          hot_leads: data.newHotLeads.length,
          stale_leads: data.staleLeadCount,
          pipeline_value: data.pipelineValue,
          data_age_days: data.dataAgeDays,
          suppressed: suppression.suppress,
        },
      });

    if (insertErr) throw new Error(`Failed to save digest: ${insertErr.message}`);

    // Send to admin users (skip if suppressed)
    let emailsSent = 0;
    if (!suppression.suppress) {
      const { data: admins } = await supabase
        .from('agents')
        .select('email')
        .eq('role', 'admin')
        .eq('is_active', true);

      for (const admin of (admins ?? []) as Pick<Agent, 'email'>[]) {
        const result = await sendEmail(
          admin.email,
          `NCC Weekly Digest -- Week of ${weekStart}`,
          `<pre style="font-family: sans-serif; white-space: pre-wrap;">${content}</pre>`
        );
        if (result.success) emailsSent++;
      }
    }

    await completeJobRun(jobRun.id, 1, 'completed', {
      emails_sent: emailsSent,
      suppressed: suppression.suppress,
    });

    // Emit digest:generated event
    if (isFeatureEnabled('event_hooks')) {
      getEmitter().emit('digest:generated', {
        weekStart,
        hotLeads: data.newHotLeads.length,
        staleLeads: data.staleLeadCount,
        pipelineValue: data.pipelineValue,
        emailsSent,
      }).catch(() => {});
    }

    return { sent: emailsSent > 0, alreadyRan: false, weekStart };
  } catch (err) {
    await completeJobRun(jobRun.id, 0, 'failed', {
      error: err instanceof Error ? err.message : 'Unknown error',
    });
    throw err;
  }
}
