import { NextResponse, type NextRequest } from 'next/server';
import { requireAuth } from '@/lib/permissions';
import { createServiceClient } from '@/lib/db/supabase-client';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { z } from 'zod';

const updateSchema = z.object({
  boot_time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  enabled: z.boolean().optional(),
  steps: z.array(z.string()).optional(),
});

export async function GET() {
  if (!isFeatureEnabled('boot_automation')) {
    return NextResponse.json({ error: 'Feature not enabled' }, { status: 404 });
  }

  const result = await requireAuth();
  if ('error' in result) return result.error;

  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from('org_boot_config')
    .select('*')
    .eq('agent_id', result.auth.agent.id)
    .single();

  if (error && error.code === 'PGRST116') {
    // No config exists yet, return default
    return NextResponse.json({
      agentId: result.auth.agent.id,
      bootTime: '07:00',
      enabled: true,
      steps: ['health_check', 'overnight_alerts', 'briefing_generation', 'memory_status'],
      lastBootAt: null,
      lastBootResult: null,
    });
  }

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(data);
}

export async function PUT(request: NextRequest) {
  if (!isFeatureEnabled('boot_automation')) {
    return NextResponse.json({ error: 'Feature not enabled' }, { status: 404 });
  }

  const result = await requireAuth();
  if ('error' in result) return result.error;

  const body = await request.json();
  const validation = updateSchema.safeParse(body);
  if (!validation.success) {
    return NextResponse.json({ error: validation.error.issues }, { status: 400 });
  }

  const supabase = createServiceClient();
  const updates: Record<string, unknown> = {};
  if (validation.data.boot_time !== undefined) updates.boot_time = validation.data.boot_time;
  if (validation.data.enabled !== undefined) updates.enabled = validation.data.enabled;
  if (validation.data.steps !== undefined) updates.steps = validation.data.steps;

  const { data, error } = await supabase
    .from('org_boot_config')
    .upsert(
      { agent_id: result.auth.agent.id, ...updates },
      { onConflict: 'agent_id' }
    )
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(data);
}
