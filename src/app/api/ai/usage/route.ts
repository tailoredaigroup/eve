import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { createServiceClient } from '@/lib/db/supabase-client';

export async function GET(_request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Admin only
  const service = createServiceClient();
  const { data: agent } = await service
    .from('agents')
    .select('id, role')
    .eq('auth_user_id', user.id)
    .single();

  if (!agent || agent.role !== 'admin') {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  }

  try {
    // Get aggregated usage by feature for current month
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);

    const { data: usage, error } = await service
      .from('ai_usage')
      .select('feature, tokens_in, tokens_out, estimated_cost, success')
      .gte('created_at', monthStart.toISOString());

    if (error) throw new Error(error.message);

    // Aggregate by feature
    const byFeature = new Map<string, {
      feature: string;
      calls: number;
      tokens_in: number;
      tokens_out: number;
      cost: number;
      errors: number;
    }>();

    for (const row of (usage ?? []) as Array<{ feature: string; tokens_in: number; tokens_out: number; estimated_cost: number; success: boolean }>) {
      const existing = byFeature.get(row.feature) ?? {
        feature: row.feature,
        calls: 0,
        tokens_in: 0,
        tokens_out: 0,
        cost: 0,
        errors: 0,
      };
      existing.calls++;
      existing.tokens_in += row.tokens_in ?? 0;
      existing.tokens_out += row.tokens_out ?? 0;
      existing.cost += Number(row.estimated_cost ?? 0);
      if (!row.success) existing.errors++;
      byFeature.set(row.feature, existing);
    }

    const features = [...byFeature.values()].sort((a, b) => b.cost - a.cost);
    const totalCost = features.reduce((sum, f) => sum + f.cost, 0);
    const totalCalls = features.reduce((sum, f) => sum + f.calls, 0);

    return NextResponse.json({
      month: monthStart.toISOString().slice(0, 7),
      total_cost: Math.round(totalCost * 100) / 100,
      total_calls: totalCalls,
      features,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch usage';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
