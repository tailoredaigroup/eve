import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/permissions';
import { agentProfileService } from '@/lib/services';
import { agentLicenseCreateSchema } from '@/lib/validators/agent-profiles';

/**
 * GET /api/agents/[id]/licenses
 * List all state licenses for an agent.
 * Admin: any agent. Agent: own only.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const result = await requireAuth();
  if ('error' in result) return result.error;

  const { id } = await params;
  const { agent } = result.auth;

  if (agent.role !== 'admin' && agent.id !== id) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const licenses = await agentProfileService.listLicenses(id);
    return NextResponse.json(licenses);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * POST /api/agents/[id]/licenses
 * Add a new state license for an agent.
 * Admin: any agent. Agent: own only.
 */
export async function POST(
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
  const validation = agentLicenseCreateSchema.safeParse(body);

  if (!validation.success) {
    return NextResponse.json(
      { error: 'Invalid license data', details: validation.error.issues },
      { status: 400 }
    );
  }

  try {
    const license = await agentProfileService.addLicense({
      agent_id: id,
      ...validation.data,
      license_type: validation.data.license_type ?? null,
      license_expiration: validation.data.license_expiration ?? null,
      license_status: validation.data.license_status ?? 'active',
      is_primary: validation.data.is_primary ?? false,
    });
    return NextResponse.json(license, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    const status = message.includes('already has a license') ? 409 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
