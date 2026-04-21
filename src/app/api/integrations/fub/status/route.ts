import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { createServiceClient } from '@/lib/db/supabase-client';

export async function GET() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const serviceClient = createServiceClient();

  // Get latest sync statuses
  const { data: recentSyncs } = await serviceClient
    .from('sync_status')
    .select('*')
    .eq('integration', 'fub')
    .order('created_at', { ascending: false })
    .limit(10);

  const lastInbound = recentSyncs?.find((s) => s.direction === 'inbound');
  const lastOutbound = recentSyncs?.find((s) => s.direction === 'outbound');

  // Count FUB-linked contacts (exclude soft-deleted)
  const { count } = await serviceClient
    .from('contacts')
    .select('id', { count: 'exact', head: true })
    .or('is_deleted.eq.false,is_deleted.is.null')
    .not('fub_contact_id', 'is', null);

  return NextResponse.json({
    configured: !!process.env.FUB_API_KEY,
    linkedContacts: count ?? 0,
    lastInbound: lastInbound ?? null,
    lastOutbound: lastOutbound ?? null,
    recentSyncs: recentSyncs ?? [],
  });
}
