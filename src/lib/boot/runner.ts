/**
 * Boot Automation — Checklist Runner
 *
 * Runs each boot step with timeout isolation.
 * One failed step doesn't block others.
 */

import { createServiceClient } from '@/lib/db/supabase-client';
import { getEmitter } from '@/lib/hooks';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { getCurrentUsage, needsConsolidation, consolidateMemory } from '@/lib/memory/budget';
import type { BootChecklist, BootResult, BootStepResult } from './types';

type StepHandler = (agentId: string) => Promise<Record<string, unknown>>;

/**
 * Step handler implementations.
 */
const stepHandlers: Record<string, StepHandler> = {
  async health_check() {
    const supabase = createServiceClient();
    const { error } = await supabase.from('agents').select('id').limit(1);
    if (error) throw new Error(`DB connection failed: ${error.message}`);

    const hasOpenRouter = !!process.env.OPENROUTER_API_KEY;
    return { database: 'connected', openRouter: hasOpenRouter ? 'configured' : 'missing' };
  },

  async overnight_alerts(agentId: string) {
    const supabase = createServiceClient();
    const twelveHoursAgo = new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString();

    const { data, count } = await supabase
      .from('alert_events')
      .select('id, alert_type, message', { count: 'exact' })
      .eq('recipient_id', agentId)
      .gte('created_at', twelveHoursAgo)
      .order('created_at', { ascending: false })
      .limit(10);

    return {
      alertCount: count ?? 0,
      recentAlerts: (data ?? []).map((a: { alert_type: string; message: string | null }) => ({
        type: a.alert_type,
        message: a.message,
      })),
    };
  },

  async briefing_generation(agentId: string) {
    const supabase = createServiceClient();

    // Get contacts assigned to this agent that need attention
    const { data: attention } = await supabase
      .from('contact_intelligence')
      .select('contact_id, attention_reason, is_stale')
      .eq('needs_attention', true);

    // Filter to agent's contacts
    const contactIds = (attention ?? []).map((a: { contact_id: string }) => a.contact_id);
    let needsAttentionCount = 0;

    if (contactIds.length > 0) {
      const { count } = await supabase
        .from('contacts')
        .select('id', { count: 'exact', head: true })
        .eq('assigned_agent_id', agentId)
        .in('id', contactIds);
      needsAttentionCount = count ?? 0;
    }

    return {
      contactsNeedingAttention: needsAttentionCount,
      generated: true,
    };
  },

  async memory_status(agentId: string) {
    if (!isFeatureEnabled('memory_budget')) {
      return { memoryBudget: 'disabled' };
    }

    const usage = await getCurrentUsage(agentId);
    const shouldConsolidate = needsConsolidation(usage);

    if (shouldConsolidate) {
      const result = await consolidateMemory(agentId);
      return {
        ...usage,
        consolidated: true,
        entriesConsolidated: result.entriesConsolidated,
      };
    }

    return { ...usage, consolidated: false };
  },
};

/**
 * Run a single step with timeout isolation.
 */
async function runStep(
  stepName: string,
  agentId: string,
  timeoutMs: number
): Promise<BootStepResult> {
  const start = Date.now();
  const handler = stepHandlers[stepName];

  if (!handler) {
    return {
      name: stepName,
      success: false,
      durationMs: Date.now() - start,
      error: `Unknown step: ${stepName}`,
    };
  }

  try {
    const result = await Promise.race([
      handler(agentId),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`Step timed out after ${timeoutMs}ms`)), timeoutMs)
      ),
    ]);

    return {
      name: stepName,
      success: true,
      durationMs: Date.now() - start,
      data: result,
    };
  } catch (err) {
    return {
      name: stepName,
      success: false,
      durationMs: Date.now() - start,
      error: err instanceof Error ? err.message : 'Unknown error',
    };
  }
}

/**
 * Run the full boot checklist for an agent.
 */
export async function runBootChecklist(
  agentId: string,
  checklist: BootChecklist
): Promise<BootResult> {
  const start = Date.now();
  const stepResults: BootStepResult[] = [];

  for (const step of checklist.steps) {
    const result = await runStep(step.name, agentId, step.timeoutMs);
    stepResults.push(result);
  }

  const overallPass = stepResults.every(
    (r, i) => r.success || !checklist.steps[i].required
  );

  const bootResult: BootResult = {
    agentId,
    steps: stepResults,
    overallPass,
    durationMs: Date.now() - start,
    completedAt: new Date().toISOString(),
  };

  // Save boot result to DB
  const supabase = createServiceClient();
  await supabase
    .from('org_boot_config')
    .update({
      last_boot_at: bootResult.completedAt,
      last_boot_result: bootResult as unknown as Record<string, unknown>,
    })
    .eq('agent_id', agentId);

  // Emit boot:complete event
  if (isFeatureEnabled('event_hooks')) {
    getEmitter().emit('boot:complete', {
      agentId,
      overallPass,
      stepCount: stepResults.length,
      failedSteps: stepResults.filter((r) => !r.success).map((r) => r.name),
    }, agentId).catch(() => {});
  }

  return bootResult;
}

export { stepHandlers };
