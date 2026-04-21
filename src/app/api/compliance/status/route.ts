import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/permissions';
import { agentProfileService } from '@/lib/services';

/**
 * GET /api/compliance/status
 * Admin only: returns compliance status for all active agents.
 */
export async function GET() {
  const result = await requireAdmin();
  if ('error' in result) return result.error;

  try {
    const statuses = await agentProfileService.getAllComplianceStatuses();
    return NextResponse.json(statuses);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
