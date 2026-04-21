import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { createServiceClient } from '@/lib/db/supabase-client';
import { runOvernightBatch } from '@/lib/batch/overnight-processor';

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Admin only
  const service = createServiceClient();
  const { data: agent } = await service
    .from('agents')
    .select('role')
    .eq('auth_user_id', user.id)
    .single();

  if (!agent || agent.role !== 'admin') {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  const batchDate = body.date ? new Date(body.date) : new Date();

  const result = await runOvernightBatch(batchDate);

  return NextResponse.json(result);
}
