import { createServiceClient } from '@/lib/db/supabase-client';
import type { Agent, AgentInsert, AgentUpdate } from '@/types';

const TABLE = 'agents';

export async function getAgents(): Promise<Agent[]> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from(TABLE)
    .select('*')
    .eq('is_active', true)
    .order('first_name');

  if (error) throw new Error(`Failed to fetch agents: ${error.message}`);
  return data as Agent[];
}

/**
 * Get agents who are realtors (assignable to contacts, appear on performance views).
 * Uses is_realtor flag, independent of role (so admin realtors like Maria are included).
 */
export async function getAssignableAgents(): Promise<Agent[]> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from(TABLE)
    .select('*')
    .eq('is_active', true)
    .eq('is_realtor', true)
    .order('first_name');

  if (error) throw new Error(`Failed to fetch assignable agents: ${error.message}`);
  return data as Agent[];
}

export async function getAgentById(id: string): Promise<Agent | null> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from(TABLE)
    .select('*')
    .eq('id', id)
    .single();

  if (error && error.code !== 'PGRST116') {
    throw new Error(`Failed to fetch agent: ${error.message}`);
  }
  return (data as Agent) ?? null;
}

export async function getAgentByAuthId(authUserId: string): Promise<Agent | null> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from(TABLE)
    .select('*')
    .eq('auth_user_id', authUserId)
    .single();

  if (error && error.code !== 'PGRST116') {
    throw new Error(`Failed to fetch agent by auth ID: ${error.message}`);
  }
  return (data as Agent) ?? null;
}

export async function createAgent(input: AgentInsert): Promise<Agent> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from(TABLE)
    .insert(input)
    .select()
    .single();

  if (error) throw new Error(`Failed to create agent: ${error.message}`);
  return data as Agent;
}

export async function updateAgent(id: string, input: AgentUpdate): Promise<Agent> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from(TABLE)
    .update(input)
    .eq('id', id)
    .select()
    .single();

  if (error) throw new Error(`Failed to update agent: ${error.message}`);
  return data as Agent;
}

export async function getNextRoundRobinAgent(): Promise<Agent | null> {
  const supabase = createServiceClient();

  // Get active agents weighted by round_robin_weight
  // Agent with fewest assigned contacts (weighted) gets the next lead
  const { data, error } = await supabase
    .rpc('get_next_round_robin_agent');

  if (error) {
    // Fallback: just get the first active realtor
    const { data: fallback } = await supabase
      .from(TABLE)
      .select('*')
      .eq('is_active', true)
      .eq('is_realtor', true)
      .order('first_name')
      .limit(1)
      .single();
    return (fallback as Agent) ?? null;
  }
  return (data as Agent) ?? null;
}
