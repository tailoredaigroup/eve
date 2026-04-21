import { NextResponse, type NextRequest } from 'next/server';
import { requireAdmin } from '@/lib/permissions';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { analyzeTrajectory } from '@/lib/trajectory/analyzer';
import { z } from 'zod';

const analyzeSchema = z.object({
  trajectory_id: z.string().uuid(),
});

export async function POST(request: NextRequest) {
  if (!isFeatureEnabled('trajectory_capture')) {
    return NextResponse.json({ error: 'Feature not enabled' }, { status: 404 });
  }

  const result = await requireAdmin();
  if ('error' in result) return result.error;

  const body = await request.json();
  const validation = analyzeSchema.safeParse(body);
  if (!validation.success) {
    return NextResponse.json({ error: validation.error.issues }, { status: 400 });
  }

  const analysis = await analyzeTrajectory(validation.data.trajectory_id);

  if (!analysis) {
    return NextResponse.json({ error: 'Trajectory not found or analysis failed' }, { status: 404 });
  }

  return NextResponse.json(analysis);
}
