import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { createServiceClient } from '@/lib/db/supabase-client';
import { alertFilterSchema } from '@/lib/validators/alerts';
import { alertService } from '@/lib/services';

export async function GET(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Get the agent ID for this auth user
  const service = createServiceClient();
  const { data: agent } = await service
    .from('agents')
    .select('id')
    .eq('auth_user_id', user.id)
    .single();

  if (!agent) {
    return NextResponse.json({ error: 'Agent not found' }, { status: 404 });
  }

  const { searchParams } = new URL(request.url);
  const rawQuery: Record<string, unknown> = {};
  for (const [key, value] of searchParams.entries()) {
    rawQuery[key] = value;
  }

  const validation = alertFilterSchema.safeParse(rawQuery);
  if (!validation.success) {
    return NextResponse.json(
      { error: 'Invalid filters', details: validation.error.issues },
      { status: 400 }
    );
  }

  try {
    const result = await alertService.listAlerts(agent.id, validation.data);
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to list alerts';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
