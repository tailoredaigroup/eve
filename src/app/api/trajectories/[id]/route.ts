import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/permissions';
import { createServiceClient } from '@/lib/db/supabase-client';
import { isFeatureEnabled } from '@/lib/feature-flags';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isFeatureEnabled('trajectory_capture')) {
    return NextResponse.json({ error: 'Feature not enabled' }, { status: 404 });
  }

  const result = await requireAuth();
  if ('error' in result) return result.error;

  const { id } = await params;
  const supabase = createServiceClient();

  const { data, error } = await supabase
    .from('trajectories')
    .select('*')
    .eq('id', id)
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: error.code === 'PGRST116' ? 404 : 500 });
  }

  // Verify agent owns this trajectory (unless admin)
  const row = data as { agent_id: string };
  if (row.agent_id !== result.auth.agent.id && result.auth.agent.role !== 'admin') {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  return NextResponse.json(data);
}
