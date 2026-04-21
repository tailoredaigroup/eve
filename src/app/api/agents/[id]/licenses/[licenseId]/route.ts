import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/permissions';
import { agentProfileService } from '@/lib/services';

/**
 * DELETE /api/agents/[id]/licenses/[licenseId]
 * Remove a state license.
 * Admin: any agent. Agent: own only.
 */
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string; licenseId: string }> }
) {
  const result = await requireAuth();
  if ('error' in result) return result.error;

  const { id, licenseId } = await params;
  const { agent } = result.auth;

  if (agent.role !== 'admin' && agent.id !== id) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    await agentProfileService.removeLicense(licenseId, id);
    return NextResponse.json({ success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
