/**
 * Overnight Batch Processor
 *
 * Runs at 5am (or manually via admin API). For each agent, evaluates
 * their assigned contacts, generates prioritized actions with AI content,
 * and stores them in daily_actions for the morning queue.
 */

import { createServiceClient } from '@/lib/db/supabase-client';
import { logUsage } from '@/lib/ai/openrouter-client';
import type { Contact, Agent, DailyActionInsert } from '@/types';
import { evaluateTriggers, prioritizeActions } from './triggers';
import { generateActionContent } from './generators';

export interface BatchResult {
  batchDate: string;
  agentsProcessed: number;
  actionsGenerated: number;
  errors: string[];
  byAgent: Record<string, { actions: number; urgent: number; routine: number }>;
}

/**
 * Run the overnight batch for a specific date.
 */
export async function runOvernightBatch(batchDate?: Date): Promise<BatchResult> {
  const supabase = createServiceClient();
  const date = batchDate ?? new Date();
  const dateStr = date.toISOString().slice(0, 10);

  const result: BatchResult = {
    batchDate: dateStr,
    agentsProcessed: 0,
    actionsGenerated: 0,
    errors: [],
    byAgent: {},
  };

  // Fetch active agents
  const { data: agents, error: agentErr } = await supabase
    .from('agents')
    .select('*')
    .eq('is_active', true);

  if (agentErr || !agents) {
    result.errors.push(`Failed to fetch agents: ${agentErr?.message}`);
    return result;
  }

  // Delete any existing actions for this batch date (idempotent re-runs)
  await supabase.from('daily_actions').delete().eq('batch_date', dateStr);

  // Fetch previous scores for score-change detection
  const { data: scoreHistory } = await supabase
    .from('score_history')
    .select('contact_id, composite_score')
    .gte('created_at', new Date(date.getTime() - 48 * 60 * 60 * 1000).toISOString())
    .order('created_at', { ascending: true });

  const previousScores = new Map<string, number>();
  for (const entry of (scoreHistory ?? []) as Array<{ contact_id: string; composite_score: number }>) {
    if (!previousScores.has(entry.contact_id)) {
      previousScores.set(entry.contact_id, entry.composite_score);
    }
  }

  // Process each agent
  for (const agent of agents as Agent[]) {
    const agentName = `${agent.first_name} ${agent.last_name}`;
    result.agentsProcessed++;
    result.byAgent[agent.first_name] = { actions: 0, urgent: 0, routine: 0 };

    // Fetch agent's assigned contacts (not DNC, not dead)
    const { data: contacts, error: contactErr } = await supabase
      .from('contacts')
      .select('*')
      .eq('assigned_agent_id', agent.id)
      .eq('do_not_contact', false)
      .neq('lead_temperature', 'dead')
      .order('ncc_composite_score', { ascending: false });

    if (contactErr || !contacts) {
      result.errors.push(`Agent ${agent.first_name}: failed to fetch contacts — ${contactErr?.message}`);
      continue;
    }

    // Evaluate triggers for all contacts
    const allActions = (contacts as Contact[]).flatMap(contact =>
      evaluateTriggers(contact, previousScores.get(contact.id) ?? null)
    );

    // Prioritize and cap
    const prioritized = prioritizeActions(allActions);

    // Generate AI content for each action
    for (const action of prioritized) {
      try {
        const start = Date.now();
        const content = await generateActionContent(
          action.contact,
          action.actionType,
          action.triggerReason,
          action.messageTone,
          agent.first_name
        );
        const durationMs = Date.now() - start;

        const insert: DailyActionInsert = {
          agent_id: agent.id,
          contact_id: action.contact.id,
          action_type: action.actionType,
          priority: action.priority,
          trigger_reason: action.triggerReason,
          context_summary: content.contextSummary,
          message_subject: content.messageSubject,
          message_body: content.messageBody,
          message_tone: action.messageTone,
          status: 'pending',
          skip_reason: null,
          error_message: null,
          sent_at: null,
          batch_date: dateStr,
        };

        const { error: insertErr } = await supabase
          .from('daily_actions')
          .insert(insert);

        if (insertErr) {
          result.errors.push(`Agent ${agent.first_name}, ${action.contact.first_name}: insert failed — ${insertErr.message}`);
          continue;
        }

        result.actionsGenerated++;
        result.byAgent[agent.first_name].actions++;
        if (action.priority === 'urgent') result.byAgent[agent.first_name].urgent++;
        else result.byAgent[agent.first_name].routine++;

        // Log AI usage
        await logUsage(
          'batch-processor',
          `batch_${action.actionType}`,
          null,
          durationMs
        ).catch(() => {});

      } catch (err) {
        // Save partial work — don't discard what's generated
        result.errors.push(
          `Agent ${agent.first_name}, ${action.contact.first_name} ${action.contact.last_name}: ${(err as Error).message}`
        );
      }
    }
  }

  return result;
}
