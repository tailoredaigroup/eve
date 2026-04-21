import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { getAgents, getAssignableAgents } from '@/lib/services/agents';

export async function GET(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const assignableOnly = searchParams.get('assignable') === 'true';
    const agents = assignableOnly ? await getAssignableAgents() : await getAgents();
    return NextResponse.json(agents);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch agents';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
