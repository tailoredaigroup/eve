import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import {
  getPipelineStats,
  getScoreDistribution,
  getSourceAttribution,
  getAgentStats,
  getChannelPerformance,
  type DateRange,
} from '@/lib/services/dashboard';

export async function GET(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const period = searchParams.get('period') ?? 'all';

  const range: DateRange = { from: null, to: null };
  if (period !== 'all') {
    const days = period === '7d' ? 7 : period === '30d' ? 30 : period === '90d' ? 90 : 0;
    if (days > 0) {
      range.from = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
    }
  }

  try {
    const [pipeline, scoreDistribution, sourceAttribution, agentStats, channelPerformance] =
      await Promise.all([
        getPipelineStats(range),
        getScoreDistribution(range),
        getSourceAttribution(range),
        getAgentStats(range),
        getChannelPerformance(range),
      ]);

    return NextResponse.json({
      pipeline,
      scoreDistribution,
      sourceAttribution,
      agentStats,
      channelPerformance,
      period,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to fetch stats' },
      { status: 500 }
    );
  }
}
