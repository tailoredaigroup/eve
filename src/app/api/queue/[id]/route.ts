import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { createServiceClient } from '@/lib/db/supabase-client';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;
  const body = await request.json();
  const service = createServiceClient();

  // Verify ownership
  const { data: agent } = await service
    .from('agents')
    .select('id')
    .eq('auth_user_id', user.id)
    .single();

  if (!agent) {
    return NextResponse.json({ error: 'Agent not found' }, { status: 404 });
  }

  const { data: action } = await service
    .from('daily_actions')
    .select('id, agent_id')
    .eq('id', id)
    .single();

  if (!action || action.agent_id !== agent.id) {
    return NextResponse.json({ error: 'Action not found' }, { status: 404 });
  }

  // Allowed updates: message_body, message_subject, status, skip_reason
  const updates: Record<string, unknown> = {};
  if (body.message_body !== undefined) updates.message_body = body.message_body;
  if (body.message_subject !== undefined) updates.message_subject = body.message_subject;
  if (body.status !== undefined) updates.status = body.status;
  if (body.skip_reason !== undefined) updates.skip_reason = body.skip_reason;
  if (body.status === 'sent') updates.sent_at = new Date().toISOString();

  const { data: updated, error } = await service
    .from('daily_actions')
    .update(updates)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(updated);
}
