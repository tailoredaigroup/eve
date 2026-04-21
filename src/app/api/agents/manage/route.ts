import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { createServiceClient } from '@/lib/db/supabase-client';

/**
 * GET /api/agents/manage
 * Admin only: list all agents (active + inactive) with role, status, last login.
 *
 * Uses the same inline auth pattern as /api/performance (which reliably
 * returns agents) instead of requireAdmin() which was returning 401 due
 * to auth_user_id lookup failures in getAuthenticatedAgent().
 */
export async function GET(_request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const service = createServiceClient();

  // Look up requesting agent — primary by auth_user_id, fallback by email
  let { data: requestingAgent } = await service
    .from('agents')
    .select('id, role')
    .eq('auth_user_id', user.id)
    .single();

  if (!requestingAgent && user.email) {
    const { data: fallback } = await service
      .from('agents')
      .select('id, role')
      .eq('email', user.email)
      .single();

    if (fallback) {
      requestingAgent = fallback;
      // Backfill auth_user_id for future lookups
      await service
        .from('agents')
        .update({ auth_user_id: user.id })
        .eq('id', fallback.id);
    }
  }

  if (!requestingAgent || (requestingAgent.role !== 'admin' && requestingAgent.role !== 'coordinator')) {
    return NextResponse.json(
      { error: 'Insufficient permissions' },
      { status: 403 }
    );
  }

  const { data, error } = await service
    .from('agents')
    .select(
      'id, first_name, last_name, email, role, is_active, last_login, created_at'
    )
    .order('first_name');

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const agents = data ?? [];
  const activeCount = agents.filter(
    (a: { is_active: boolean }) => a.is_active
  ).length;

  return NextResponse.json({
    agents,
    active_count: activeCount,
    total_count: agents.length,
  });
}
