import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/permissions';
import { agentProfileService } from '@/lib/services';
import { agentProfileUpdateSchema } from '@/lib/validators/agent-profiles';

/**
 * GET /api/agents/[id]/profile
 * Admin: read any agent's profile. Agent: read own profile only.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const result = await requireAuth();
  if ('error' in result) return result.error;

  const { id } = await params;
  const { agent } = result.auth;

  // Agents can only read their own profile
  if (agent.role !== 'admin' && agent.id !== id) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const profile = await agentProfileService.getProfile(id);
    return NextResponse.json(profile ?? {});
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * PUT /api/agents/[id]/profile
 * Admin: update any agent's profile. Agent: update own profile only.
 */
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const result = await requireAuth();
  if ('error' in result) return result.error;

  const { id } = await params;
  const { agent } = result.auth;

  if (agent.role !== 'admin' && agent.id !== id) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = await request.json();
  const validation = agentProfileUpdateSchema.safeParse(body);

  if (!validation.success) {
    return NextResponse.json(
      { error: 'Invalid profile data', details: validation.error.issues },
      { status: 400 }
    );
  }

  try {
    // Extract name fields (these go to agents table, not agent_profiles)
    const { first_name, last_name, ...profileData } = validation.data;

    // Update agent name if provided
    if (first_name !== undefined || last_name !== undefined) {
      const { createServiceClient } = await import('@/lib/db/supabase-client');
      const supabase = createServiceClient();
      const nameUpdate: Record<string, string> = {};
      if (first_name !== undefined) nameUpdate.first_name = first_name;
      if (last_name !== undefined) nameUpdate.last_name = last_name;
      const { error: nameError } = await supabase
        .from('agents')
        .update(nameUpdate)
        .eq('id', id);
      if (nameError) throw new Error(`Failed to update agent name: ${nameError.message}`);
    }

    const profile = await agentProfileService.upsertProfile(id, profileData);
    return NextResponse.json(profile);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
