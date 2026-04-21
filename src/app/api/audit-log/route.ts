import { NextResponse, type NextRequest } from 'next/server';
import { requireAdmin } from '@/lib/permissions';
import { createServiceClient } from '@/lib/db/supabase-client';
import { isFeatureEnabled } from '@/lib/feature-flags';

export async function GET(request: NextRequest) {
  if (!isFeatureEnabled('event_hooks')) {
    return NextResponse.json({ error: 'Feature not enabled' }, { status: 404 });
  }

  const result = await requireAdmin();
  if ('error' in result) return result.error;

  const { searchParams } = new URL(request.url);
  const eventType = searchParams.get('event_type');
  const limit = Math.min(Number(searchParams.get('limit') ?? '50'), 200);
  const offset = Number(searchParams.get('offset') ?? '0');

  const supabase = createServiceClient();

  let query = supabase
    .from('audit_hooks_log')
    .select('*', { count: 'exact' });

  if (eventType) {
    query = query.eq('event_type', eventType);
  }

  const { data, error, count } = await query
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    entries: data ?? [],
    total: count ?? 0,
    limit,
    offset,
  });
}
