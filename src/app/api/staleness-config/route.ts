import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { createServiceClient } from '@/lib/db/supabase-client';
import { z } from 'zod';

async function requireAdmin(userId: string) {
  const supabase = createServiceClient();
  const { data } = await supabase
    .from('agents')
    .select('id, role')
    .eq('auth_user_id', userId)
    .single();
  return data?.role === 'admin' ? data : null;
}

export async function GET(_request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const service = createServiceClient();
  const { data, error } = await service
    .from('staleness_config')
    .select('*')
    .order('stale_days', { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data);
}

const updateSchema = z.object({
  configs: z.array(z.object({
    id: z.string().uuid(),
    stale_days: z.number().int().min(1).max(365),
    escalation_days: z.number().int().min(1).max(365),
  })),
});

export async function PUT(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const admin = await requireAdmin(user.id);
  if (!admin) return NextResponse.json({ error: 'Admin access required' }, { status: 403 });

  const body = await request.json();
  const validation = updateSchema.safeParse(body);
  if (!validation.success) {
    return NextResponse.json({ error: 'Invalid data', details: validation.error.issues }, { status: 400 });
  }

  const service = createServiceClient();
  for (const config of validation.data.configs) {
    const { error } = await service
      .from('staleness_config')
      .update({ stale_days: config.stale_days, escalation_days: config.escalation_days })
      .eq('id', config.id);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Return updated configs
  const { data } = await service
    .from('staleness_config')
    .select('*')
    .order('stale_days', { ascending: true });

  return NextResponse.json(data);
}
