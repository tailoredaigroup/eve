import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { createServiceClient } from '@/lib/db/supabase-client';
import { alertPreferencesUpdateSchema } from '@/lib/validators/alerts';
import { alertService } from '@/lib/services';

async function getAgentId(userId: string): Promise<string | null> {
  const supabase = createServiceClient();
  const { data } = await supabase
    .from('agents')
    .select('id')
    .eq('auth_user_id', userId)
    .single();
  return data?.id ?? null;
}

export async function GET(_request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const agentId = await getAgentId(user.id);
  if (!agentId) {
    return NextResponse.json({ error: 'Agent not found' }, { status: 404 });
  }

  try {
    const prefs = await alertService.getAlertPreferences(agentId);
    // Return defaults if no preferences set
    return NextResponse.json(prefs ?? {
      user_id: agentId,
      email_enabled: true,
      slack_enabled: false,
      slack_webhook_url: null,
      alert_types: ['hot_lead', 'stale_lead', 'score_spike', 'unassigned_hot'],
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch preferences';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const agentId = await getAgentId(user.id);
  if (!agentId) {
    return NextResponse.json({ error: 'Agent not found' }, { status: 404 });
  }

  const body = await request.json();
  const validation = alertPreferencesUpdateSchema.safeParse(body);
  if (!validation.success) {
    return NextResponse.json(
      { error: 'Invalid data', details: validation.error.issues },
      { status: 400 }
    );
  }

  try {
    const prefs = await alertService.upsertAlertPreferences(agentId, validation.data);
    return NextResponse.json(prefs);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update preferences';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
