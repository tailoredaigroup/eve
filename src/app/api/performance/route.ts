import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { createServiceClient } from '@/lib/db/supabase-client';
import { performanceService } from '@/lib/services';

export async function GET(_request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const service = createServiceClient();
  const { data: agent } = await service
    .from('agents')
    .select('id, role')
    .eq('auth_user_id', user.id)
    .single();

  if (!agent) {
    return NextResponse.json({ error: 'Agent not found' }, { status: 404 });
  }

  try {
    if (agent.role === 'admin' || agent.role === 'coordinator') {
      // Admin/coordinator sees all assignable agents (role='agent' only)
      const metrics = await performanceService.computeAllAgentMetrics(undefined, true);
      return NextResponse.json({ agents: metrics, role: agent.role });
    } else {
      // Agent sees only own metrics
      const metrics = await performanceService.computeAllAgentMetrics(agent.id);
      return NextResponse.json({ agents: metrics, role: 'agent' });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to compute performance';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
