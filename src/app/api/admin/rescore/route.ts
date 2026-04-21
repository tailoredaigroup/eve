import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { createServiceClient } from '@/lib/db/supabase-client';
import { rescoreAll } from '@/lib/scoring/score-service';

export async function POST() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Admin-only
  const service = createServiceClient();
  const { data: agent } = await service
    .from('agents')
    .select('role')
    .eq('auth_user_id', user.id)
    .single();

  if (!agent || agent.role !== 'admin') {
    return NextResponse.json({ error: 'Admin only' }, { status: 403 });
  }

  const result = await rescoreAll();
  return NextResponse.json(result);
}
