import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { createServiceClient } from '@/lib/db/supabase-client';

export async function GET() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const service = createServiceClient();

  // Primary lookup by auth_user_id
  let { data: agent, error } = await service
    .from('agents')
    .select('id, first_name, last_name, email, role')
    .eq('auth_user_id', user.id)
    .single();

  // Fallback: match by email if auth_user_id wasn't backfilled
  if ((error || !agent) && user.email) {
    const fallback = await service
      .from('agents')
      .select('id, first_name, last_name, email, role')
      .eq('email', user.email)
      .single();

    if (fallback.data) {
      agent = fallback.data;
      error = null;
      // Backfill auth_user_id so future lookups work directly
      await service
        .from('agents')
        .update({ auth_user_id: user.id })
        .eq('id', agent.id);
    }
  }

  if (error || !agent) {
    return NextResponse.json({ error: 'Agent profile not found' }, { status: 404 });
  }

  return NextResponse.json(agent);
}
