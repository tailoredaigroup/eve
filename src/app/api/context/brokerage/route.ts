import { NextResponse, type NextRequest } from 'next/server';
import { requireAuth, requireAdmin } from '@/lib/permissions';
import { createServiceClient } from '@/lib/db/supabase-client';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { z } from 'zod';

const updateSchema = z.object({
  content: z.string().max(1500),
});

export async function GET() {
  if (!isFeatureEnabled('hierarchical_context')) {
    return NextResponse.json({ error: 'Feature not enabled' }, { status: 404 });
  }

  const result = await requireAuth();
  if ('error' in result) return result.error;

  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from('brokerage_context')
    .select('*')
    .limit(1)
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(data);
}

export async function PUT(request: NextRequest) {
  if (!isFeatureEnabled('hierarchical_context')) {
    return NextResponse.json({ error: 'Feature not enabled' }, { status: 404 });
  }

  const result = await requireAdmin();
  if ('error' in result) return result.error;

  const body = await request.json();
  const validation = updateSchema.safeParse(body);
  if (!validation.success) {
    return NextResponse.json({ error: validation.error.issues }, { status: 400 });
  }

  const supabase = createServiceClient();

  // Get existing row ID
  const { data: existing } = await supabase
    .from('brokerage_context')
    .select('id')
    .limit(1)
    .single();

  if (!existing) {
    return NextResponse.json({ error: 'No brokerage context found' }, { status: 404 });
  }

  const { data, error } = await supabase
    .from('brokerage_context')
    .update({ content: validation.data.content })
    .eq('id', (existing as { id: string }).id)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(data);
}
