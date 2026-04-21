import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/permissions';
import { createServiceClient } from '@/lib/db/supabase-client';
import { isFeatureEnabled } from '@/lib/feature-flags';

export async function GET() {
  if (!isFeatureEnabled('boot_automation')) {
    return NextResponse.json({ error: 'Feature not enabled' }, { status: 404 });
  }

  const result = await requireAuth();
  if ('error' in result) return result.error;

  const supabase = createServiceClient();

  // Boot history is stored in last_boot_result on the config row
  // For full history, we'd need a separate table. For now, return the last boot result.
  const { data, error } = await supabase
    .from('org_boot_config')
    .select('last_boot_at, last_boot_result')
    .eq('agent_id', result.auth.agent.id)
    .single();

  if (error && error.code === 'PGRST116') {
    return NextResponse.json({ history: [] });
  }

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const history = data?.last_boot_result ? [data.last_boot_result] : [];
  return NextResponse.json({ history });
}
