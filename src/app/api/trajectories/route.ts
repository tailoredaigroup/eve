import { NextResponse, type NextRequest } from 'next/server';
import { requireAuth } from '@/lib/permissions';
import { createServiceClient } from '@/lib/db/supabase-client';
import { isFeatureEnabled } from '@/lib/feature-flags';

export async function GET(request: NextRequest) {
  if (!isFeatureEnabled('trajectory_capture')) {
    return NextResponse.json({ error: 'Feature not enabled' }, { status: 404 });
  }

  const result = await requireAuth();
  if ('error' in result) return result.error;

  const { searchParams } = new URL(request.url);
  const skillCandidate = searchParams.get('skill_candidate');
  const limit = Math.min(Number(searchParams.get('limit') ?? '50'), 100);
  const offset = Number(searchParams.get('offset') ?? '0');

  const supabase = createServiceClient();
  let query = supabase
    .from('trajectories')
    .select('id, agent_id, contact_id, step_count, skill_candidate, duration_ms, created_at', { count: 'exact' })
    .eq('agent_id', result.auth.agent.id);

  if (skillCandidate === 'true') {
    query = query.eq('skill_candidate', true);
  }

  const { data, error, count } = await query
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    trajectories: data ?? [],
    total: count ?? 0,
    limit,
    offset,
  });
}
