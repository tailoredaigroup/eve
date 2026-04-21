import { createServiceClient } from '@/lib/db/supabase-client';
import type { Agent, Contact, ContactEvent } from '@/types';

// ============================================================
// Types
// ============================================================

export interface AgentMetrics {
  agent_id: string;
  agent_name: string;
  response_time_days: number | null;
  check_in_count: number;
  conversion_rate: number | null;
  conversions_positive: number;
  conversions_negative: number;
  weekly_meaningful_contacts: number;
  pipeline_value: number;
  active_contacts: number;
  color: MetricColors;
}

export interface MetricColors {
  response_time: 'green' | 'yellow' | 'red' | 'neutral';
  conversion_rate: 'green' | 'yellow' | 'red' | 'neutral';
  activity_cadence: 'green' | 'yellow' | 'red' | 'neutral';
  pipeline_value: 'green' | 'yellow' | 'red' | 'neutral';
}

export interface DrillDownContact {
  id: string;
  first_name: string;
  last_name: string;
  lead_stage: string;
  lead_temperature: string | null;
  ncc_composite_score: number | null;
  last_agent_contact: string | null;
  last_note: string | null;
  days_since_contact: number | null;
}

// ============================================================
// Core Computation (Pure Functions)
// ============================================================

/**
 * Compute response time: average days from assignment to first noted contact.
 * Only counts contacts WITH notes (timestamp-only = check-in, counted separately).
 */
export function computeResponseTime(
  contacts: Pick<Contact, 'id'>[],
  events: ContactEvent[],
  now: Date = new Date()
): { responseTimeDays: number | null; checkInCount: number } {
  const responseTimes: number[] = [];
  let checkInCount = 0;

  for (const contact of contacts) {
    const contactEvents = events.filter((e) => e.contact_id === contact.id);

    // Find assignment event (or earliest event as proxy for creation)
    const assignmentEvent = contactEvents
      .filter((e) => e.event_type === 'assignment_change')
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())[0];

    const assignedAt = assignmentEvent
      ? new Date(assignmentEvent.created_at)
      : null;

    // Find agent_contact events
    const agentContacts = contactEvents
      .filter((e) => e.event_type === 'agent_contact')
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

    // First WITH note = meaningful response
    const firstNoted = agentContacts.find(
      (e) => e.metadata && (e.metadata as Record<string, unknown>).note
    );

    // Count timestamp-only as check-ins
    for (const ac of agentContacts) {
      if (!ac.metadata || !(ac.metadata as Record<string, unknown>).note) {
        checkInCount++;
      }
    }

    if (assignedAt && firstNoted) {
      const delta = (new Date(firstNoted.created_at).getTime() - assignedAt.getTime()) / (1000 * 60 * 60 * 24);
      if (delta >= 0) responseTimes.push(delta);
    }
  }

  const avg = responseTimes.length > 0
    ? Math.round((responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length) * 10) / 10
    : null;

  return { responseTimeDays: avg, checkInCount };
}

/**
 * Compute conversion rate from stage change events.
 * Positive = moved to qualified or beyond. Negative = moved to lost.
 */
export function computeConversionRate(
  events: ContactEvent[]
): { rate: number | null; positive: number; negative: number } {
  const advancedStages = new Set(['qualified', 'appointment_set', 'listing_signed', 'under_contract', 'closed']);
  const contactOutcomes = new Map<string, 'positive' | 'negative'>();

  const stageEvents = events
    .filter((e) => e.event_type === 'stage_change')
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

  for (const evt of stageEvents) {
    const newStage = parseStringValue(evt.new_value);
    if (advancedStages.has(newStage)) {
      contactOutcomes.set(evt.contact_id, 'positive');
    } else if (newStage === 'lost') {
      contactOutcomes.set(evt.contact_id, 'negative');
    }
  }

  let positive = 0;
  let negative = 0;
  for (const outcome of contactOutcomes.values()) {
    if (outcome === 'positive') positive++;
    else negative++;
  }

  const total = positive + negative;
  const rate = total > 0 ? Math.round((positive / total) * 100) : null;
  return { rate, positive, negative };
}

/**
 * Compute activity cadence: average noted contacts per week over last 4 weeks.
 */
export function computeActivityCadence(
  events: ContactEvent[],
  now: Date = new Date()
): number {
  const fourWeeksAgo = new Date(now.getTime() - 28 * 24 * 60 * 60 * 1000);

  const meaningfulContacts = events.filter(
    (e) =>
      e.event_type === 'agent_contact' &&
      e.metadata &&
      (e.metadata as Record<string, unknown>).note &&
      new Date(e.created_at) >= fourWeeksAgo
  );

  return Math.round((meaningfulContacts.length / 4) * 10) / 10;
}

/**
 * Compute pipeline value: sum of property_value for active contacts.
 */
export function computePipelineValue(
  contacts: Pick<Contact, 'property_value' | 'lead_stage'>[]
): number {
  const inactiveStages = new Set(['lost', 'closed']);
  return contacts
    .filter((c) => !inactiveStages.has(c.lead_stage))
    .reduce((sum, c) => sum + (c.property_value ?? 0), 0);
}

/**
 * Apply color coding: Green (top 33%), Yellow (middle 33%), Red (bottom 33%).
 */
export function applyColorCoding(metrics: AgentMetrics[]): AgentMetrics[] {
  if (metrics.length === 0) return metrics;

  function colorize(
    values: (number | null)[],
    higherIsBetter: boolean
  ): Array<'green' | 'yellow' | 'red' | 'neutral'> {
    const validPairs = values
      .map((v, i) => ({ v, i }))
      .filter((p): p is { v: number; i: number } => p.v !== null);

    if (validPairs.length === 0) return values.map(() => 'neutral');

    // Sort by value — for higherIsBetter, highest rank=0 (green)
    const ranked = [...validPairs].sort((a, b) =>
      higherIsBetter ? b.v - a.v : a.v - b.v
    );

    const result: Array<'green' | 'yellow' | 'red' | 'neutral'> = values.map(() => 'neutral');
    const third = Math.ceil(ranked.length / 3);

    for (let r = 0; r < ranked.length; r++) {
      const idx = ranked[r].i;
      if (r < third) result[idx] = 'green';
      else if (r < third * 2) result[idx] = 'yellow';
      else result[idx] = 'red';
    }

    return result;
  }

  const rtColors = colorize(metrics.map((m) => m.response_time_days), false);
  const crColors = colorize(metrics.map((m) => m.conversion_rate), true);
  const acColors = colorize(metrics.map((m) => m.weekly_meaningful_contacts), true);
  const pvColors = colorize(metrics.map((m) => m.pipeline_value), true);

  return metrics.map((m, i) => ({
    ...m,
    color: {
      response_time: rtColors[i],
      conversion_rate: crColors[i],
      activity_cadence: acColors[i],
      pipeline_value: pvColors[i],
    },
  }));
}

// ============================================================
// Full Computation (DB queries + computation)
// ============================================================

export async function computeAllAgentMetrics(
  agentFilter?: string,
  assignableOnly?: boolean
): Promise<AgentMetrics[]> {
  const supabase = createServiceClient();

  // Get agents
  let agentQuery = supabase
    .from('agents')
    .select('id, first_name, last_name')
    .eq('is_active', true);

  if (agentFilter) {
    agentQuery = agentQuery.eq('id', agentFilter);
  }

  // Only show realtors on performance views
  if (assignableOnly) {
    agentQuery = agentQuery.eq('is_realtor', true);
  }

  const { data: agents, error: agentErr } = await agentQuery;
  if (agentErr) throw new Error(`Failed to fetch agents: ${agentErr.message}`);
  if (!agents || agents.length === 0) return [];

  const now = new Date();
  const results: AgentMetrics[] = [];

  for (const agent of agents as Pick<Agent, 'id' | 'first_name' | 'last_name'>[]) {
    // Get contacts for this agent (exclude soft-deleted)
    const { data: contacts } = await supabase
      .from('contacts')
      .select('id, property_value, lead_stage')
      .eq('assigned_agent_id', agent.id)
      .or('is_deleted.eq.false,is_deleted.is.null');

    const contactList = (contacts ?? []) as Pick<Contact, 'id' | 'property_value' | 'lead_stage'>[];
    const contactIds = contactList.map((c) => c.id);

    // Get events for these contacts
    let events: ContactEvent[] = [];
    if (contactIds.length > 0) {
      const { data: eventsData } = await supabase
        .from('contact_events')
        .select('*')
        .in('contact_id', contactIds)
        .order('created_at', { ascending: true });

      events = (eventsData ?? []) as ContactEvent[];
    }

    const { responseTimeDays, checkInCount } = computeResponseTime(contactList, events, now);
    const { rate, positive, negative } = computeConversionRate(events);
    const cadence = computeActivityCadence(events, now);
    const pipelineValue = computePipelineValue(contactList);

    results.push({
      agent_id: agent.id,
      agent_name: `${agent.first_name} ${agent.last_name}`,
      response_time_days: responseTimeDays,
      check_in_count: checkInCount,
      conversion_rate: rate,
      conversions_positive: positive,
      conversions_negative: negative,
      weekly_meaningful_contacts: cadence,
      pipeline_value: pipelineValue,
      active_contacts: contactList.filter((c) => c.lead_stage !== 'lost' && c.lead_stage !== 'closed').length,
      color: { response_time: 'neutral', conversion_rate: 'neutral', activity_cadence: 'neutral', pipeline_value: 'neutral' },
    });
  }

  return agentFilter ? results : applyColorCoding(results);
}

export async function getAgentDrillDown(agentId: string): Promise<DrillDownContact[]> {
  const supabase = createServiceClient();
  const now = new Date();

  const { data: contacts, error } = await supabase
    .from('contacts')
    .select('id, first_name, last_name, lead_stage, lead_temperature, ncc_composite_score, last_agent_contact')
    .eq('assigned_agent_id', agentId)
    .or('is_deleted.eq.false,is_deleted.is.null')
    .order('last_agent_contact', { ascending: true, nullsFirst: true });

  if (error) throw new Error(`Failed to fetch contacts: ${error.message}`);
  if (!contacts || contacts.length === 0) return [];

  const contactIds = contacts.map((c: { id: string }) => c.id);

  // Get latest noted agent_contact for each contact
  const { data: noteEvents } = await supabase
    .from('contact_events')
    .select('contact_id, metadata, created_at')
    .in('contact_id', contactIds)
    .eq('event_type', 'agent_contact')
    .order('created_at', { ascending: false });

  const noteMap = new Map<string, string>();
  for (const evt of (noteEvents ?? []) as Array<{ contact_id: string; metadata: Record<string, unknown>; created_at: string }>) {
    if (!noteMap.has(evt.contact_id) && evt.metadata?.note) {
      noteMap.set(evt.contact_id, evt.metadata.note as string);
    }
  }

  return contacts.map((c: { id: string; first_name: string; last_name: string; lead_stage: string; lead_temperature: string | null; ncc_composite_score: number | null; last_agent_contact: string | null }) => ({
    id: c.id,
    first_name: c.first_name,
    last_name: c.last_name,
    lead_stage: c.lead_stage,
    lead_temperature: c.lead_temperature,
    ncc_composite_score: c.ncc_composite_score,
    last_agent_contact: c.last_agent_contact,
    last_note: noteMap.get(c.id) ?? null,
    days_since_contact: c.last_agent_contact
      ? Math.floor((now.getTime() - new Date(c.last_agent_contact).getTime()) / (1000 * 60 * 60 * 24))
      : null,
  }));
}

function parseStringValue(val: unknown): string {
  if (val === null || val === undefined) return '';
  const s = typeof val === 'string' ? val : JSON.stringify(val);
  return s.replace(/^"|"$/g, '');
}
