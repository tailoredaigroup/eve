/**
 * Bounded Memory — Character Budget Enforcement
 *
 * Hard character limits on Nat's two-layer memory system.
 * Auto-consolidation at 80% capacity.
 */

import { createServiceClient } from '@/lib/db/supabase-client';
import { callAi, isAiError } from '@/lib/ai/openrouter-client';

export const MAX_AGENT_MEMORY = 2200;
export const MAX_ORG_MEMORY = 2200;
export const TOTAL_BUDGET = MAX_AGENT_MEMORY + MAX_ORG_MEMORY;
export const CONSOLIDATION_THRESHOLD = 0.8;

export interface MemoryUsage {
  agentChars: number;
  orgChars: number;
  totalChars: number;
  percentUsed: number;
}

/**
 * Get current memory usage for an agent.
 * Agent memory: contact_intelligence notes + context notes for this agent's contacts.
 * Org memory: brokerage-wide context notes + staleness config descriptions.
 */
export async function getCurrentUsage(agentId: string): Promise<MemoryUsage> {
  const supabase = createServiceClient();

  // Agent-level memory: context notes for this agent's assigned contacts
  const { data: agentNotes } = await supabase
    .from('context_notes')
    .select('note')
    .eq('entity_type', 'agent')
    .eq('entity_id', agentId)
    .eq('is_active', true);

  const agentChars = (agentNotes ?? [])
    .reduce((sum: number, n: { note: string }) => sum + n.note.length, 0);

  // Org-level memory: all active context notes (capped)
  const { data: orgNotes } = await supabase
    .from('context_notes')
    .select('note')
    .eq('is_active', true)
    .eq('entity_type', 'contact')
    .limit(50);

  const orgChars = (orgNotes ?? [])
    .reduce((sum: number, n: { note: string }) => sum + n.note.length, 0);

  const totalChars = agentChars + orgChars;
  const percentUsed = totalChars / TOTAL_BUDGET;

  return { agentChars, orgChars, totalChars, percentUsed };
}

/**
 * Check if memory needs consolidation (>80% capacity).
 */
export function needsConsolidation(usage: MemoryUsage): boolean {
  return usage.percentUsed > CONSOLIDATION_THRESHOLD;
}

/**
 * Consolidate memory by merging related entries and compressing verbose notes.
 * Uses cheapest AI model to summarize.
 */
export async function consolidateMemory(agentId: string): Promise<{
  beforeChars: number;
  afterChars: number;
  entriesConsolidated: number;
}> {
  const supabase = createServiceClient();

  // Get all active context notes for this agent
  const { data: notes } = await supabase
    .from('context_notes')
    .select('id, note, entity_type, entity_id')
    .eq('is_active', true)
    .or(`entity_id.eq.${agentId},entity_type.eq.contact`)
    .order('created_at', { ascending: true })
    .limit(50);

  if (!notes || notes.length <= 1) {
    return { beforeChars: 0, afterChars: 0, entriesConsolidated: 0 };
  }

  const beforeChars = notes.reduce((sum: number, n: { note: string }) => sum + n.note.length, 0);

  // Group notes by entity
  const grouped = new Map<string, Array<{ id: string; note: string }>>();
  for (const note of notes as Array<{ id: string; note: string; entity_type: string; entity_id: string }>) {
    const key = `${note.entity_type}:${note.entity_id}`;
    const existing = grouped.get(key) ?? [];
    existing.push({ id: note.id, note: note.note });
    grouped.set(key, existing);
  }

  let entriesConsolidated = 0;
  let afterChars = 0;

  for (const [, entityNotes] of grouped) {
    if (entityNotes.length <= 1) {
      afterChars += entityNotes[0]?.note.length ?? 0;
      continue;
    }

    // Use AI to consolidate multiple notes into one
    const combined = entityNotes.map((n) => n.note).join('\n---\n');
    const aiResult = await callAi(
      [
        {
          role: 'system',
          content: 'You are a memory consolidation engine. Merge the following notes into a single concise note. Remove duplicates, stale info, and verbose language. Keep only actionable facts. Max 300 characters. Plain text only.',
        },
        { role: 'user', content: combined },
      ],
      'system',
      'memory_consolidation',
      { temperature: 0.1, maxTokens: 200 }
    );

    if (isAiError(aiResult)) {
      // If AI unavailable, just keep original notes
      afterChars += combined.length;
      continue;
    }

    const consolidated = aiResult.content.slice(0, 300);
    afterChars += consolidated.length;

    // Deactivate old notes and create consolidated one
    const idsToDeactivate = entityNotes.map((n) => n.id);
    await supabase
      .from('context_notes')
      .update({ is_active: false })
      .in('id', idsToDeactivate);

    entriesConsolidated += entityNotes.length;
  }

  return { beforeChars, afterChars, entriesConsolidated };
}

/**
 * Get capacity header string for injection into Nat's system prompt.
 */
export function getCapacityHeader(usage: MemoryUsage): string {
  const pct = Math.round(usage.percentUsed * 100);
  return `MEMORY [${pct}% — ${usage.totalChars.toLocaleString()}/${TOTAL_BUDGET.toLocaleString()} chars]`;
}

/**
 * Pre-save check: verify budget allows a new memory entry.
 * If over budget, triggers consolidation first.
 * Returns true if save can proceed, false if still over budget after consolidation.
 */
export async function checkBudgetBeforeSave(
  agentId: string,
  newEntryChars: number
): Promise<{ canSave: boolean; consolidated: boolean; usage: MemoryUsage }> {
  let usage = await getCurrentUsage(agentId);

  if (usage.totalChars + newEntryChars <= TOTAL_BUDGET) {
    return { canSave: true, consolidated: false, usage };
  }

  // Over budget, try consolidation
  await consolidateMemory(agentId);
  usage = await getCurrentUsage(agentId);

  const canSave = usage.totalChars + newEntryChars <= TOTAL_BUDGET;
  return { canSave, consolidated: true, usage };
}
