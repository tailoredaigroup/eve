import { NextResponse, type NextRequest } from 'next/server';
import { requireAuth, requireAdmin } from '@/lib/permissions';
import { createServiceClient } from '@/lib/db/supabase-client';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { z } from 'zod';

const createSchema = z.object({
  team_name: z.string().min(1).max(100),
  content: z.string().max(1000),
});

export async function GET() {
  if (!isFeatureEnabled('hierarchical_context')) {
    return NextResponse.json({ error: 'Feature not enabled' }, { status: 404 });
  }

  const result = await requireAuth();
  if ('error' in result) return result.error;

  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from('team_context')
    .select('*')
    .order('team_name');

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ teams: data ?? [] });
}

export async function POST(request: NextRequest) {
  if (!isFeatureEnabled('hierarchical_context')) {
    return NextResponse.json({ error: 'Feature not enabled' }, { status: 404 });
  }

  const result = await requireAdmin();
  if ('error' in result) return result.error;

  const body = await request.json();
  const validation = createSchema.safeParse(body);
  if (!validation.success) {
    return NextResponse.json({ error: validation.error.issues }, { status: 400 });
  }

  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from('team_context')
    .insert(validation.data)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(data, { status: 201 });
}
