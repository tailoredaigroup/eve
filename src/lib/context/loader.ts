/**
 * Hierarchical Context — Loader
 *
 * Fetches brokerage, team, and agent context layers.
 */

import { createServiceClient } from '@/lib/db/supabase-client';
import {
  BROKERAGE_CHAR_LIMIT,
  TEAM_CHAR_LIMIT,
  AGENT_CHAR_LIMIT,
  TOTAL_CONTEXT_BUDGET,
  type ContextLayer,
  type ContextStack,
} from './types';

export async function loadContextStack(agentId: string): Promise<ContextStack> {
  const supabase = createServiceClient();
  const layers: ContextLayer[] = [];

  // Layer 1: Brokerage context
  const { data: brokerageData } = await supabase
    .from('brokerage_context')
    .select('content, char_limit')
    .limit(1)
    .single();

  const brokerageContent = (brokerageData as { content: string; char_limit: number } | null)?.content ?? '';
  layers.push({
    name: 'brokerage',
    content: brokerageContent,
    charLimit: BROKERAGE_CHAR_LIMIT,
    charUsed: brokerageContent.length,
  });

  // Layer 2: Team context (if agent has a team, future-proofed)
  // Currently NCC is single-org, so we load all team contexts
  const { data: teamData } = await supabase
    .from('team_context')
    .select('team_name, content, char_limit')
    .limit(1);

  const teamRow = (teamData as Array<{ team_name: string; content: string; char_limit: number }> | null)?.[0];
  const teamContent = teamRow?.content ?? '';
  layers.push({
    name: teamRow?.team_name ?? 'team',
    content: teamContent,
    charLimit: TEAM_CHAR_LIMIT,
    charUsed: teamContent.length,
  });

  // Layer 3: Agent-level context from context_notes
  const { data: agentNotes } = await supabase
    .from('context_notes')
    .select('note')
    .eq('entity_type', 'agent')
    .eq('entity_id', agentId)
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .limit(10);

  const agentContent = (agentNotes ?? [])
    .map((n: { note: string }) => n.note)
    .join(' | ');

  layers.push({
    name: 'agent',
    content: agentContent,
    charLimit: AGENT_CHAR_LIMIT,
    charUsed: agentContent.length,
  });

  const totalChars = layers.reduce((sum, l) => sum + l.charUsed, 0);

  return {
    layers,
    totalChars,
    totalBudget: TOTAL_CONTEXT_BUDGET,
  };
}
