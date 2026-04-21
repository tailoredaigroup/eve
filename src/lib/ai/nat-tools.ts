/**
 * Nat Tool Functions
 *
 * These functions are called by the AI based on its tool_use decisions.
 * They provide Nat with access to intelligence, events, performance, and context notes.
 */

import { createServiceClient } from '@/lib/db/supabase-client';
import type {
  ContactIntelligence,
  ContactEvent,
  ContextNote,
  Contact,
} from '@/types';
import { computeAllAgentMetrics, type AgentMetrics } from '@/lib/services/performance';

export interface NatToolResult {
  tool: string;
  data: unknown;
  queriedAt: string;
}

export async function getContactIntelligence(contactId: string): Promise<NatToolResult> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from('contact_intelligence')
    .select('*')
    .eq('contact_id', contactId)
    .single();

  return {
    tool: 'get_contact_intelligence',
    data: error ? null : data,
    queriedAt: new Date().toISOString(),
  };
}

export async function getContactEvents(
  contactId: string,
  sinceDate?: string,
  limit = 20
): Promise<NatToolResult> {
  const supabase = createServiceClient();
  let query = supabase
    .from('contact_events')
    .select('*')
    .eq('contact_id', contactId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (sinceDate) {
    query = query.gte('created_at', sinceDate);
  }

  const { data, error } = await query;

  return {
    tool: 'get_contact_events',
    data: error ? [] : (data ?? []),
    queriedAt: new Date().toISOString(),
  };
}

export async function getStaleContacts(): Promise<NatToolResult> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from('contact_intelligence')
    .select('contact_id, days_since_contact, stale_reason, relationship_health')
    .eq('is_stale', true)
    .order('days_since_contact', { ascending: false })
    .limit(25);

  // Fetch contact names
  let enriched: unknown[] = [];
  if (data && data.length > 0) {
    const ids = data.map((d: { contact_id: string }) => d.contact_id);
    const { data: contacts } = await supabase
      .from('contacts')
      .select('id, first_name, last_name, lead_temperature, assigned_agent_id')
      .in('id', ids);

    const contactMap = new Map(
      ((contacts ?? []) as Pick<Contact, 'id' | 'first_name' | 'last_name' | 'lead_temperature' | 'assigned_agent_id'>[])
        .map((c) => [c.id, c])
    );

    enriched = data.map((d: { contact_id: string }) => ({
      ...d,
      contact: contactMap.get(d.contact_id) ?? null,
    }));
  }

  return {
    tool: 'get_stale_contacts',
    data: enriched,
    queriedAt: new Date().toISOString(),
  };
}

export async function getHeatingContacts(): Promise<NatToolResult> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from('contact_intelligence')
    .select('contact_id, score_trajectory, score_30d_delta, relationship_health')
    .eq('score_trajectory', 'rising')
    .order('score_30d_delta', { ascending: false })
    .limit(25);

  let enriched: unknown[] = [];
  if (data && data.length > 0) {
    const ids = data.map((d: { contact_id: string }) => d.contact_id);
    const { data: contacts } = await supabase
      .from('contacts')
      .select('id, first_name, last_name, ncc_composite_score, lead_temperature')
      .in('id', ids);

    const contactMap = new Map(
      ((contacts ?? []) as Pick<Contact, 'id' | 'first_name' | 'last_name' | 'ncc_composite_score' | 'lead_temperature'>[])
        .map((c) => [c.id, c])
    );

    enriched = data.map((d: { contact_id: string }) => ({
      ...d,
      contact: contactMap.get(d.contact_id) ?? null,
    }));
  }

  return {
    tool: 'get_heating_contacts',
    data: enriched,
    queriedAt: new Date().toISOString(),
  };
}

export async function getAgentPerformance(agentId?: string): Promise<NatToolResult> {
  const metrics = await computeAllAgentMetrics(agentId);
  return {
    tool: 'get_agent_performance',
    data: metrics,
    queriedAt: new Date().toISOString(),
  };
}

export async function getContextNotes(
  entityType: string,
  entityId: string
): Promise<NatToolResult> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from('context_notes')
    .select('*')
    .eq('entity_type', entityType)
    .eq('entity_id', entityId)
    .eq('is_active', true)
    .order('created_at', { ascending: false });

  return {
    tool: 'get_context_notes',
    data: error ? [] : (data ?? []),
    queriedAt: new Date().toISOString(),
  };
}

export async function searchContacts(query: string, limit = 10): Promise<NatToolResult> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from('contacts')
    .select(`
      id, first_name, last_name, email, phone, community,
      ncc_composite_score, lead_temperature, lead_stage, assigned_agent_id
    `)
    .or(
      `first_name.ilike.%${query}%,last_name.ilike.%${query}%,email.ilike.%${query}%,community.ilike.%${query}%`
    )
    .order('ncc_composite_score', { ascending: false })
    .limit(limit);

  return {
    tool: 'search_contacts',
    data: error ? [] : (data ?? []),
    queriedAt: new Date().toISOString(),
  };
}

/**
 * Dispatch a tool call by name.
 */
export async function dispatchTool(
  toolName: string,
  args: Record<string, unknown>
): Promise<NatToolResult> {
  switch (toolName) {
    case 'get_contact_intelligence':
      return getContactIntelligence(args.contact_id as string);
    case 'get_contact_events':
      return getContactEvents(
        args.contact_id as string,
        args.since_date as string | undefined,
        args.limit as number | undefined
      );
    case 'get_stale_contacts':
      return getStaleContacts();
    case 'get_heating_contacts':
      return getHeatingContacts();
    case 'get_agent_performance':
      return getAgentPerformance(args.agent_id as string | undefined);
    case 'get_context_notes':
      return getContextNotes(args.entity_type as string, args.entity_id as string);
    case 'search_contacts':
      return searchContacts(args.query as string, args.limit as number | undefined);
    default:
      return { tool: toolName, data: null, queriedAt: new Date().toISOString() };
  }
}
