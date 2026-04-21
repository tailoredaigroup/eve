import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { createServiceClient } from '@/lib/db/supabase-client';
import { performanceService } from '@/lib/services';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ agentId: string }> }
) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Admin-only drill-down
  const service = createServiceClient();
  const { data: agent } = await service
    .from('agents')
    .select('id, role')
    .eq('auth_user_id', user.id)
    .single();

  if (!agent || (agent.role !== 'admin' && agent.role !== 'coordinator')) {
    return NextResponse.json({ error: 'Admin or coordinator access required' }, { status: 403 });
  }

  const { agentId } = await params;

  try {
    const contacts = await performanceService.getAgentDrillDown(agentId);
    return NextResponse.json({ contacts });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch drill-down';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
