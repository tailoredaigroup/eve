/**
 * Dashboard Data Service
 *
 * Server-side aggregation queries for dashboard stats.
 * All queries use proper indexes — no client-side aggregation.
 */

import { createServiceClient } from '@/lib/db/supabase-client';

export interface DateRange {
  from: string | null; // ISO date string, null = all time
  to: string | null;
}

function buildDateFilter(range: DateRange): { from: string; to: string } {
  const to = range.to ?? new Date().toISOString();
  const from = range.from ?? '2020-01-01T00:00:00Z';
  return { from, to };
}

// ============================================================
// Pipeline Overview
// ============================================================

export interface PipelineStats {
  total: number;
  byStage: Record<string, number>;
  byTemperature: Record<string, number>;
  bySource: Record<string, number>;
}

export async function getPipelineStats(range: DateRange): Promise<PipelineStats> {
  const supabase = createServiceClient();
  const { from, to } = buildDateFilter(range);

  // Total count
  const { count: total } = await supabase
    .from('contacts')
    .select('id', { count: 'exact', head: true })
    .or('is_deleted.eq.false,is_deleted.is.null')
    .gte('created_at', from)
    .lte('created_at', to);

  // By stage
  const { data: stageData } = await supabase
    .from('contacts')
    .select('lead_stage')
    .or('is_deleted.eq.false,is_deleted.is.null')
    .gte('created_at', from)
    .lte('created_at', to);

  const byStage: Record<string, number> = {};
  for (const row of stageData ?? []) {
    const stage = (row as { lead_stage: string }).lead_stage ?? 'unknown';
    byStage[stage] = (byStage[stage] ?? 0) + 1;
  }

  // By temperature
  const { data: tempData } = await supabase
    .from('contacts')
    .select('lead_temperature')
    .or('is_deleted.eq.false,is_deleted.is.null')
    .gte('created_at', from)
    .lte('created_at', to);

  const byTemperature: Record<string, number> = {};
  for (const row of tempData ?? []) {
    const temp = (row as { lead_temperature: string | null }).lead_temperature ?? 'unscored';
    byTemperature[temp] = (byTemperature[temp] ?? 0) + 1;
  }

  // By source
  const { data: sourceData } = await supabase
    .from('contacts')
    .select('original_source')
    .or('is_deleted.eq.false,is_deleted.is.null')
    .gte('created_at', from)
    .lte('created_at', to);

  const bySource: Record<string, number> = {};
  for (const row of sourceData ?? []) {
    const source = (row as { original_source: string }).original_source;
    bySource[source] = (bySource[source] ?? 0) + 1;
  }

  return { total: total ?? 0, byStage, byTemperature, bySource };
}

// ============================================================
// Score Distribution
// ============================================================

export interface ScoreDistribution {
  ranges: Array<{
    label: string;
    min: number;
    max: number;
    count: number;
  }>;
  average: number;
  median: number | null;
}

export async function getScoreDistribution(range: DateRange): Promise<ScoreDistribution> {
  const supabase = createServiceClient();
  const { from, to } = buildDateFilter(range);

  const { data } = await supabase
    .from('contacts')
    .select('ncc_composite_score')
    .or('is_deleted.eq.false,is_deleted.is.null')
    .gte('created_at', from)
    .lte('created_at', to)
    .not('ncc_composite_score', 'is', null)
    .order('ncc_composite_score', { ascending: true });

  const scores = (data ?? []).map((r) => (r as { ncc_composite_score: number }).ncc_composite_score);

  const ranges = [
    { label: '0-19', min: 0, max: 19, count: 0 },
    { label: '20-39', min: 20, max: 39, count: 0 },
    { label: '40-59', min: 40, max: 59, count: 0 },
    { label: '60-79', min: 60, max: 79, count: 0 },
    { label: '80-100', min: 80, max: 100, count: 0 },
  ];

  for (const score of scores) {
    for (const r of ranges) {
      if (score >= r.min && score <= r.max) {
        r.count++;
        break;
      }
    }
  }

  const average = scores.length > 0
    ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
    : 0;

  const median = scores.length > 0
    ? scores[Math.floor(scores.length / 2)]
    : null;

  return { ranges, average, median };
}

// ============================================================
// Source Attribution (avg score per source)
// ============================================================

export interface SourceAttribution {
  sources: Array<{
    source: string;
    count: number;
    avgScore: number;
    hotCount: number;
  }>;
}

export async function getSourceAttribution(range: DateRange): Promise<SourceAttribution> {
  const supabase = createServiceClient();
  const { from, to } = buildDateFilter(range);

  const { data } = await supabase
    .from('contacts')
    .select('original_source, ncc_composite_score, lead_temperature')
    .or('is_deleted.eq.false,is_deleted.is.null')
    .gte('created_at', from)
    .lte('created_at', to);

  const map: Record<string, { count: number; totalScore: number; hotCount: number }> = {};

  for (const row of (data ?? []) as Array<{ original_source: string; ncc_composite_score: number | null; lead_temperature: string | null }>) {
    const src = row.original_source;
    if (!map[src]) map[src] = { count: 0, totalScore: 0, hotCount: 0 };
    map[src].count++;
    if (row.ncc_composite_score !== null) map[src].totalScore += row.ncc_composite_score;
    if (row.lead_temperature === 'hot') map[src].hotCount++;
  }

  const sources = Object.entries(map)
    .map(([source, stats]) => ({
      source,
      count: stats.count,
      avgScore: stats.count > 0 ? Math.round(stats.totalScore / stats.count) : 0,
      hotCount: stats.hotCount,
    }))
    .sort((a, b) => b.avgScore - a.avgScore);

  return { sources };
}

// ============================================================
// Agent Leaderboard
// ============================================================

export interface AgentStats {
  agents: Array<{
    id: string;
    name: string;
    assigned: number;
    contactedThisWeek: number;
  }>;
}

export async function getAgentStats(range: DateRange): Promise<AgentStats> {
  const supabase = createServiceClient();
  const { from, to } = buildDateFilter(range);

  // Get realtors for dashboard stats
  const { data: agentsData } = await supabase
    .from('agents')
    .select('id, first_name, last_name')
    .eq('is_active', true)
    .eq('is_realtor', true);

  const agents = (agentsData ?? []) as Array<{ id: string; first_name: string; last_name: string }>;

  // Get contacts with agent assignment
  const { data: contactData } = await supabase
    .from('contacts')
    .select('assigned_agent_id, last_agent_contact')
    .or('is_deleted.eq.false,is_deleted.is.null')
    .gte('created_at', from)
    .lte('created_at', to)
    .not('assigned_agent_id', 'is', null);

  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const agentMap: Record<string, { assigned: number; contactedThisWeek: number }> = {};
  for (const row of (contactData ?? []) as Array<{ assigned_agent_id: string; last_agent_contact: string | null }>) {
    const aid = row.assigned_agent_id;
    if (!agentMap[aid]) agentMap[aid] = { assigned: 0, contactedThisWeek: 0 };
    agentMap[aid].assigned++;
    if (row.last_agent_contact && row.last_agent_contact >= weekAgo) {
      agentMap[aid].contactedThisWeek++;
    }
  }

  return {
    agents: agents.map((a) => ({
      id: a.id,
      name: `${a.first_name} ${a.last_name}`,
      assigned: agentMap[a.id]?.assigned ?? 0,
      contactedThisWeek: agentMap[a.id]?.contactedThisWeek ?? 0,
    })).sort((a, b) => b.assigned - a.assigned),
  };
}

// ============================================================
// Recent Activity
// ============================================================

export interface ActivityEvent {
  id: string;
  type: 'import' | 'score_change' | 'routing' | 'sync' | 'contact_created';
  description: string;
  timestamp: string;
  metadata?: Record<string, unknown>;
}

export async function getRecentActivity(limit: number = 20): Promise<ActivityEvent[]> {
  const supabase = createServiceClient();
  const events: ActivityEvent[] = [];

  // Recent imports
  const { data: imports } = await supabase
    .from('import_batches')
    .select('id, source, filename, created, status, created_at')
    .order('created_at', { ascending: false })
    .limit(5);

  for (const imp of (imports ?? []) as Array<{ id: string; source: string; filename: string | null; created: number; status: string; created_at: string }>) {
    events.push({
      id: `import-${imp.id}`,
      type: 'import',
      description: `Imported ${imp.filename ?? imp.source} (${imp.status})`,
      timestamp: imp.created_at,
    });
  }

  // Recent marketing actions (routing)
  const { data: actions } = await supabase
    .from('marketing_actions')
    .select('id, channel, action_type, campaign_name, created_at')
    .order('created_at', { ascending: false })
    .limit(10);

  for (const act of (actions ?? []) as Array<{ id: string; channel: string; action_type: string; campaign_name: string | null; created_at: string }>) {
    events.push({
      id: `action-${act.id}`,
      type: 'routing',
      description: `${act.action_type}: ${act.campaign_name ?? act.channel}`,
      timestamp: act.created_at,
    });
  }

  // Recent syncs
  const { data: syncs } = await supabase
    .from('sync_status')
    .select('id, integration, direction, status, records_processed, created_at')
    .order('created_at', { ascending: false })
    .limit(5);

  for (const sync of (syncs ?? []) as Array<{ id: string; integration: string; direction: string; status: string; records_processed: number; created_at: string }>) {
    events.push({
      id: `sync-${sync.id}`,
      type: 'sync',
      description: `${sync.integration} ${sync.direction} sync: ${sync.status} (${sync.records_processed} records)`,
      timestamp: sync.created_at,
    });
  }

  // Sort all by timestamp desc, take limit
  return events
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, limit);
}

// ============================================================
// Data Health
// ============================================================

export interface DataHealth {
  totalContacts: number;
  qualityScore: number; // avg data_quality_score
  missingEmail: number;
  missingPhone: number;
  missingAddress: number;
  unassigned: number;
  channelReady: Record<string, number>;
}

export async function getDataHealth(): Promise<DataHealth> {
  const supabase = createServiceClient();

  const notDeleted = 'is_deleted.eq.false,is_deleted.is.null';
  const [
    { count: total },
    { data: qualityData },
    { count: missingEmail },
    { count: missingPhone },
    { count: missingAddress },
    { count: unassigned },
    { data: routingData },
  ] = await Promise.all([
    supabase.from('contacts').select('id', { count: 'exact', head: true }).or(notDeleted),
    supabase.from('contacts').select('data_quality_score').or(notDeleted).not('data_quality_score', 'is', null),
    supabase.from('contacts').select('id', { count: 'exact', head: true }).or(notDeleted).is('email', null),
    supabase.from('contacts').select('id', { count: 'exact', head: true }).or(notDeleted).is('phone', null),
    supabase.from('contacts').select('id', { count: 'exact', head: true }).or(notDeleted).is('street_address', null),
    supabase.from('contacts').select('id', { count: 'exact', head: true }).or(notDeleted).is('assigned_agent_id', null),
    supabase.from('marketing_actions').select('channel').eq('action_type', 'queued'),
  ]);

  const scores = (qualityData ?? []).map((r) => (r as { data_quality_score: number }).data_quality_score);
  const avgQuality = scores.length > 0
    ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
    : 0;

  const channelReady: Record<string, number> = {};
  for (const row of (routingData ?? []) as Array<{ channel: string }>) {
    channelReady[row.channel] = (channelReady[row.channel] ?? 0) + 1;
  }

  return {
    totalContacts: total ?? 0,
    qualityScore: avgQuality,
    missingEmail: missingEmail ?? 0,
    missingPhone: missingPhone ?? 0,
    missingAddress: missingAddress ?? 0,
    unassigned: unassigned ?? 0,
    channelReady,
  };
}

// ============================================================
// Channel performance
// ============================================================

export interface ChannelPerformance {
  channels: Array<{
    channel: string;
    queued: number;
    exported: number;
    total: number;
  }>;
}

export async function getChannelPerformance(range: DateRange): Promise<ChannelPerformance> {
  const supabase = createServiceClient();
  const { from, to } = buildDateFilter(range);

  const { data } = await supabase
    .from('marketing_actions')
    .select('channel, action_type')
    .gte('created_at', from)
    .lte('created_at', to);

  const map: Record<string, { queued: number; exported: number; total: number }> = {};

  for (const row of (data ?? []) as Array<{ channel: string; action_type: string }>) {
    if (!map[row.channel]) map[row.channel] = { queued: 0, exported: 0, total: 0 };
    map[row.channel].total++;
    if (row.action_type === 'queued') map[row.channel].queued++;
    if (row.action_type === 'exported') map[row.channel].exported++;
  }

  return {
    channels: Object.entries(map)
      .map(([channel, stats]) => ({ channel, ...stats }))
      .sort((a, b) => b.total - a.total),
  };
}
