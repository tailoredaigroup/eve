import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { createServiceClient } from '@/lib/db/supabase-client';

export async function GET(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const date = searchParams.get('date') ?? new Date().toISOString().slice(0, 10);

  const service = createServiceClient();

  // Find agent for this user
  const { data: agent } = await service
    .from('agents')
    .select('id')
    .eq('auth_user_id', user.id)
    .single();

  if (!agent) {
    return NextResponse.json({ error: 'Agent not found' }, { status: 404 });
  }

  // Fetch actions with contact data
  const { data: actions, error } = await service
    .from('daily_actions')
    .select(`
      *,
      contact:contacts!contact_id (
        first_name, last_name, email, phone, community,
        ncc_composite_score, lead_temperature, is_deleted
      )
    `)
    .eq('agent_id', agent.id)
    .eq('batch_date', date)
    .order('priority', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Filter out actions for soft-deleted contacts
  const active = (actions ?? []).filter((a) => {
    const c = a.contact as Record<string, unknown> | null;
    return c && (c.is_deleted === false || c.is_deleted === null || c.is_deleted === undefined);
  });

  // Sort: urgent first, then by score descending
  const sorted = active.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority === 'urgent' ? -1 : 1;
    const scoreA = a.contact?.ncc_composite_score ?? 0;
    const scoreB = b.contact?.ncc_composite_score ?? 0;
    return scoreB - scoreA;
  });

  const stats = {
    total: sorted.length,
    urgent: sorted.filter(a => a.priority === 'urgent').length,
    pending: sorted.filter(a => a.status === 'pending').length,
    completed: sorted.filter(a => ['sent', 'approved'].includes(a.status)).length,
    skipped: sorted.filter(a => a.status === 'skipped').length,
  };

  return NextResponse.json({ actions: sorted, stats, date });
}
