import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/permissions';
import { createServiceClient } from '@/lib/db/supabase-client';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { runBootChecklist } from '@/lib/boot/runner';
import { DEFAULT_BOOT_CHECKLIST } from '@/lib/boot/default-checklist';

export async function POST() {
  if (!isFeatureEnabled('boot_automation')) {
    return NextResponse.json({ error: 'Feature not enabled' }, { status: 404 });
  }

  const result = await requireAuth();
  if ('error' in result) return result.error;

  const supabase = createServiceClient();

  // Get agent's boot config (or use defaults)
  const { data: config } = await supabase
    .from('org_boot_config')
    .select('steps')
    .eq('agent_id', result.auth.agent.id)
    .single();

  const checklist = config?.steps
    ? {
        steps: (config.steps as string[]).map((name) => {
          const defaultStep = DEFAULT_BOOT_CHECKLIST.steps.find((s) => s.name === name);
          return defaultStep ?? { name, timeoutMs: 15000, required: false };
        }),
      }
    : DEFAULT_BOOT_CHECKLIST;

  const bootResult = await runBootChecklist(result.auth.agent.id, checklist);

  return NextResponse.json(bootResult);
}
