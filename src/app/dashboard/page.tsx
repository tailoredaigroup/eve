"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Users,
  TrendingUp,
  AlertCircle,
  Flame,
  ThermometerSun,
  Snowflake,
  Skull,
  Activity,
  Mail,
  Printer,
  MessageSquare,
  Megaphone,
  Clock,
  BarChart3,
  Upload,
  RefreshCw,
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  DollarSign,
} from "lucide-react";
import { useToast } from "@/components/ui/toast";

interface DashboardData {
  pipeline: {
    total: number;
    byStage: Record<string, number>;
    byTemperature: Record<string, number>;
    bySource: Record<string, number>;
  };
  scoreDistribution: {
    ranges: Array<{ label: string; min: number; max: number; count: number }>;
    average: number;
    median: number | null;
  };
  sourceAttribution: {
    sources: Array<{ source: string; count: number; avgScore: number; hotCount: number }>;
  };
  agentStats: {
    agents: Array<{ id: string; name: string; assigned: number; contactedThisWeek: number }>;
  };
  channelPerformance: {
    channels: Array<{ channel: string; queued: number; exported: number; total: number }>;
  };
}

interface HealthData {
  totalContacts: number;
  qualityScore: number;
  missingEmail: number;
  missingPhone: number;
  missingAddress: number;
  unassigned: number;
  channelReady: Record<string, number>;
}

interface ActivityEvent {
  id: string;
  type: string;
  description: string;
  timestamp: string;
}

interface AgentMetrics {
  agent_id: string;
  agent_name: string;
  response_time_days: number | null;
  check_in_count: number;
  conversion_rate: number | null;
  conversions_positive: number;
  conversions_negative: number;
  weekly_meaningful_contacts: number;
  pipeline_value: number;
  active_contacts: number;
  color: {
    response_time: string;
    conversion_rate: string;
    activity_cadence: string;
    pipeline_value: string;
  };
}

interface DrillDownContact {
  id: string;
  first_name: string;
  last_name: string;
  lead_stage: string;
  lead_temperature: string | null;
  ncc_composite_score: number | null;
  last_agent_contact: string | null;
  last_note: string | null;
  days_since_contact: number | null;
}

type SortKey = "agent_name" | "response_time_days" | "conversion_rate" | "weekly_meaningful_contacts" | "pipeline_value";

const PERIODS = [
  { value: "7d", label: "7 Days" },
  { value: "30d", label: "30 Days" },
  { value: "90d", label: "90 Days" },
  { value: "all", label: "All Time" },
];

const TEMP_CONFIG: Record<string, { icon: React.ComponentType<{ className?: string }>; color: string; bg: string }> = {
  hot: { icon: Flame, color: "text-red-600", bg: "bg-red-50" },
  warm: { icon: ThermometerSun, color: "text-orange-500", bg: "bg-orange-50" },
  cool: { icon: Snowflake, color: "text-blue-500", bg: "bg-blue-50" },
  cold: { icon: Snowflake, color: "text-slate-400", bg: "bg-slate-50" },
  dead: { icon: Skull, color: "text-gray-400", bg: "bg-gray-50" },
};

const CHANNEL_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  email: Mail, postcard: Printer, sms: MessageSquare,
  facebook_ad: Megaphone, google_ad: Megaphone,
  ringless_voicemail: MessageSquare, phone_call: MessageSquare,
};

const STAGE_ORDER = [
  "new", "contacted", "engaged", "qualified", "appointment_set",
  "listing_signed", "under_contract", "closed", "lost", "nurture",
];

const colorClasses: Record<string, string> = {
  green: "text-green-700 bg-green-50",
  yellow: "text-amber-700 bg-amber-50",
  red: "text-red-700 bg-red-50",
  neutral: "text-slate-700 bg-slate-50",
};

export default function DashboardPage() {
  const { toast } = useToast();
  const [data, setData] = useState<DashboardData | null>(null);
  const [health, setHealth] = useState<HealthData | null>(null);
  const [activity, setActivity] = useState<ActivityEvent[]>([]);
  const [period, setPeriod] = useState("30d");
  const [loading, setLoading] = useState(true);

  // Section open/close state
  const [pipelineOpen, setPipelineOpen] = useState(true);
  const [teamOpen, setTeamOpen] = useState(true);
  const [opsOpen, setOpsOpen] = useState(false);

  // Performance metrics state
  const [perfMetrics, setPerfMetrics] = useState<AgentMetrics[]>([]);
  const [perfLoading, setPerfLoading] = useState(false);
  const [perfRole, setPerfRole] = useState<string>("");
  const [sortBy, setSortBy] = useState<SortKey>("agent_name");
  const [sortAsc, setSortAsc] = useState(true);
  const [drillAgent, setDrillAgent] = useState<string | null>(null);
  const [drillAgentName, setDrillAgentName] = useState("");
  const [drillContacts, setDrillContacts] = useState<DrillDownContact[]>([]);
  const [drillLoading, setDrillLoading] = useState(false);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [statsRes, healthRes, actRes, perfRes] = await Promise.all([
        fetch(`/api/dashboard/stats?period=${period}`),
        fetch("/api/dashboard/health"),
        fetch("/api/dashboard/activity?limit=20"),
        fetch("/api/performance"),
      ]);

      if (statsRes.ok) setData(await statsRes.json());
      if (healthRes.ok) setHealth(await healthRes.json());
      if (actRes.ok) setActivity(await actRes.json());
      if (perfRes.ok) {
        const perfData = await perfRes.json();
        setPerfMetrics(perfData.agents);
        setPerfRole(perfData.role);
      }
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const openDrillDown = async (agentId: string, agentName: string) => {
    setDrillAgent(agentId);
    setDrillAgentName(agentName);
    setDrillLoading(true);
    try {
      const res = await fetch(`/api/performance/${agentId}`);
      if (res.ok) {
        const drillData = await res.json();
        setDrillContacts(drillData.contacts);
      } else if (res.status === 403) {
        toast("Insufficient permissions for drill-down.", "error");
        setDrillAgent(null);
      }
    } finally {
      setDrillLoading(false);
    }
  };

  const sortedMetrics = [...perfMetrics].sort((a, b) => {
    const aVal = a[sortBy] ?? 0;
    const bVal = b[sortBy] ?? 0;
    if (typeof aVal === "string" && typeof bVal === "string") {
      return sortAsc ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
    }
    return sortAsc ? Number(aVal) - Number(bVal) : Number(bVal) - Number(aVal);
  });

  const toggleSort = (key: SortKey) => {
    if (sortBy === key) setSortAsc(!sortAsc);
    else { setSortBy(key); setSortAsc(true); }
  };

  const totalContacts = data?.pipeline.total ?? 0;
  const hotCount = data?.pipeline.byTemperature.hot ?? 0;
  const warmCount = data?.pipeline.byTemperature.warm ?? 0;

  // Drill-down view
  if (drillAgent) {
    return (
      <div>
        <button
          onClick={() => setDrillAgent(null)}
          className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700"
        >
          <ChevronDown className="h-4 w-4 rotate-90" /> Back to Dashboard
        </button>
        <h1 className="mb-6 text-2xl font-bold text-[#1B2A4A]">
          {drillAgentName} — Contact Drill-Down
        </h1>
        {drillLoading ? (
          <p className="text-slate-400">Loading...</p>
        ) : drillContacts.length === 0 ? (
          <p className="text-slate-400">No contacts assigned to this agent.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 bg-slate-50">
                <tr>
                  <th className="px-4 py-3 text-left font-medium text-slate-600">Contact</th>
                  <th className="px-4 py-3 text-left font-medium text-slate-600">Stage</th>
                  <th className="px-4 py-3 text-left font-medium text-slate-600">Score</th>
                  <th className="px-4 py-3 text-left font-medium text-slate-600">Last Touch</th>
                  <th className="px-4 py-3 text-left font-medium text-slate-600">Days</th>
                  <th className="px-4 py-3 text-left font-medium text-slate-600">Last Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {drillContacts.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <Link
                        href={`/dashboard/contacts/${c.id}`}
                        className="font-medium text-[#1B2A4A] hover:underline"
                      >
                        {c.first_name} {c.last_name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 capitalize">{c.lead_stage.replace(/_/g, " ")}</td>
                    <td className="px-4 py-3">{c.ncc_composite_score ?? "—"}</td>
                    <td className="px-4 py-3">
                      {c.last_agent_contact
                        ? new Date(c.last_agent_contact).toLocaleDateString("en-US", { month: "short", day: "numeric" })
                        : "Never"}
                    </td>
                    <td className="px-4 py-3">
                      <span className={c.days_since_contact !== null && c.days_since_contact > 7 ? "text-red-600 font-medium" : ""}>
                        {c.days_since_contact ?? "—"}
                      </span>
                    </td>
                    <td className="max-w-xs truncate px-4 py-3 text-slate-600">
                      {c.last_note ?? <span className="text-slate-400">No notes</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  return (
    <div>
      {/* Header */}
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#1B2A4A]">Dashboard</h1>
          <p className="mt-1 text-sm text-slate-500">NCC Clearinghouse command center</p>
        </div>
        <div className="flex items-center gap-2">
          {PERIODS.map((p) => (
            <button
              key={p.value}
              onClick={() => setPeriod(p.value)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                period === p.value
                  ? "bg-[#1B2A4A] text-white"
                  : "bg-white text-slate-600 hover:bg-slate-100"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Top stats row */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link href="/dashboard/contacts">
          <StatCard icon={Users} label="Total Contacts" value={totalContacts} color="bg-[#1B2A4A]" />
        </Link>
        <Link href="/dashboard/contacts?lead_temperature=hot">
          <StatCard icon={Flame} label="Hot Leads" value={hotCount} color="bg-red-500" />
        </Link>
        <Link href="/dashboard/contacts?lead_temperature=warm">
          <StatCard icon={ThermometerSun} label="Warm Leads" value={warmCount} color="bg-orange-500" />
        </Link>
        <Link href="/dashboard/contacts?assigned_agent_id=unassigned">
          <StatCard icon={AlertCircle} label="Needs Attention" value={health?.unassigned ?? 0} color="bg-yellow-500" />
        </Link>
      </div>

      {/* Pipeline Section */}
      <div className="mb-6 space-y-3">
        <button
          onClick={() => setPipelineOpen(!pipelineOpen)}
          className="flex w-full items-center justify-between rounded-lg bg-white px-4 py-3 border border-slate-200 shadow-sm hover:bg-slate-50"
        >
          <h2 className="text-base font-semibold text-[#1B2A4A]">Pipeline</h2>
          <ChevronDown className={`h-5 w-5 text-slate-400 transition-transform ${pipelineOpen ? "rotate-180" : ""}`} />
        </button>
        {pipelineOpen && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Temperature distribution */}
            <Card title="Lead Temperature Distribution">
              {totalContacts === 0 ? (
                <EmptyState text="Import contacts to see temperature distribution" />
              ) : (
                <div className="space-y-3">
                  {["hot", "warm", "cool", "cold", "dead"].map((temp) => {
                    const count = data?.pipeline.byTemperature[temp] ?? 0;
                    const pct = totalContacts > 0 ? Math.round((count / totalContacts) * 100) : 0;
                    const cfg = TEMP_CONFIG[temp] ?? TEMP_CONFIG.cold;
                    const Icon = cfg.icon;
                    return (
                      <div key={temp} className="flex items-center gap-3">
                        <div className={`rounded-lg p-1.5 ${cfg.bg}`}>
                          <Icon className={`h-4 w-4 ${cfg.color}`} />
                        </div>
                        <span className="w-14 text-sm font-medium capitalize text-slate-700">{temp}</span>
                        <div className="flex-1">
                          <div className="h-6 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full rounded-full transition-all ${
                                temp === "hot" ? "bg-red-500" :
                                temp === "warm" ? "bg-orange-400" :
                                temp === "cool" ? "bg-blue-400" :
                                temp === "cold" ? "bg-slate-300" : "bg-gray-300"
                              }`}
                              style={{ width: `${Math.max(pct, 1)}%` }}
                            />
                          </div>
                        </div>
                        <span className="w-20 text-right text-sm text-slate-600">
                          {count} ({pct}%)
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            {/* Pipeline funnel */}
            <Card title="Pipeline by Stage">
              {totalContacts === 0 ? (
                <EmptyState text="No contacts in pipeline" />
              ) : (
                <div className="space-y-2">
                  {STAGE_ORDER.map((stage) => {
                    const count = data?.pipeline.byStage[stage] ?? 0;
                    if (count === 0) return null;
                    const pct = Math.round((count / totalContacts) * 100);
                    return (
                      <div key={stage} className="flex items-center gap-3">
                        <span className="w-32 text-sm capitalize text-slate-600">
                          {stage.replace(/_/g, " ")}
                        </span>
                        <div className="flex-1">
                          <div className="h-5 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-[#1B2A4A] transition-all"
                              style={{ width: `${Math.max(pct, 2)}%` }}
                            />
                          </div>
                        </div>
                        <span className="w-16 text-right text-sm font-medium text-slate-700">{count}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            {/* Source attribution */}
            <Card title="Source Attribution">
              {!data?.sourceAttribution.sources.length ? (
                <EmptyState text="No source data yet" />
              ) : (
                <div className="overflow-hidden rounded-lg border border-slate-100">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="px-3 py-2 text-left font-medium text-slate-600">Source</th>
                        <th className="px-3 py-2 text-right font-medium text-slate-600">Count</th>
                        <th className="px-3 py-2 text-right font-medium text-slate-600">Avg Score</th>
                        <th className="px-3 py-2 text-right font-medium text-slate-600">Hot</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.sourceAttribution.sources.map((s) => (
                        <tr key={s.source}>
                          <td className="px-3 py-2 font-medium capitalize text-slate-700">{s.source.replace(/_/g, " ")}</td>
                          <td className="px-3 py-2 text-right text-slate-600">{s.count}</td>
                          <td className="px-3 py-2 text-right">
                            <span className={`font-medium ${s.avgScore >= 60 ? "text-green-600" : s.avgScore >= 40 ? "text-yellow-600" : "text-slate-500"}`}>
                              {s.avgScore}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right text-red-600 font-medium">{s.hotCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            {/* Score distribution */}
            <Card title="Score Distribution">
              {!data?.scoreDistribution.ranges.some((r) => r.count > 0) ? (
                <EmptyState text="No scores yet" />
              ) : (
                <div>
                  <div className="mb-3 flex items-center justify-between text-sm">
                    <span className="text-slate-500">Average: <span className="font-bold text-slate-900">{data?.scoreDistribution.average}</span></span>
                    <span className="text-slate-500">Median: <span className="font-bold text-slate-900">{data?.scoreDistribution.median ?? "—"}</span></span>
                  </div>
                  <div className="space-y-2">
                    {data?.scoreDistribution.ranges.map((r) => {
                      const maxCount = Math.max(...(data?.scoreDistribution.ranges.map((x) => x.count) ?? [1]));
                      const pct = maxCount > 0 ? Math.round((r.count / maxCount) * 100) : 0;
                      return (
                        <div key={r.label} className="flex items-center gap-2">
                          <span className="w-12 text-xs text-slate-500">{r.label}</span>
                          <div className="flex-1">
                            <div className="h-4 overflow-hidden rounded bg-slate-100">
                              <div
                                className={`h-full rounded transition-all ${
                                  r.min >= 80 ? "bg-red-500" :
                                  r.min >= 60 ? "bg-orange-400" :
                                  r.min >= 40 ? "bg-blue-400" :
                                  r.min >= 20 ? "bg-slate-400" : "bg-slate-300"
                                }`}
                                style={{ width: `${Math.max(pct, 2)}%` }}
                              />
                            </div>
                          </div>
                          <span className="w-8 text-right text-xs font-medium text-slate-700">{r.count}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </Card>
          </div>
        )}
      </div>

      {/* Team Section */}
      <div className="mb-6 space-y-3">
        <button
          onClick={() => setTeamOpen(!teamOpen)}
          className="flex w-full items-center justify-between rounded-lg bg-white px-4 py-3 border border-slate-200 shadow-sm hover:bg-slate-50"
        >
          <h2 className="text-base font-semibold text-[#1B2A4A]">Team</h2>
          <ChevronDown className={`h-5 w-5 text-slate-400 transition-transform ${teamOpen ? "rotate-180" : ""}`} />
        </button>
        {teamOpen && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Agent Leaderboard */}
            <Card title="Agent Leaderboard">
              {!data?.agentStats.agents.length ? (
                <EmptyState text="No agents assigned yet" />
              ) : (
                <div className="space-y-3">
                  {data.agentStats.agents.map((agent, i) => (
                    <div key={agent.id} className="flex items-center gap-3">
                      <div className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold text-white ${
                        i === 0 ? "bg-[#C9A84C]" : "bg-[#1B2A4A]"
                      }`}>
                        {i + 1}
                      </div>
                      <div className="flex-1">
                        <p className="text-sm font-medium text-slate-900">{agent.name}</p>
                        <p className="text-xs text-slate-500">
                          {agent.assigned} assigned · {agent.contactedThisWeek} contacted this week
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            {/* Agent Performance Table */}
            <Card title="Agent Performance">
              {perfRole === "agent" && perfMetrics.length === 1 ? (
                /* Agent view: own scorecard */
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {perfMetrics.map((m) => (
                    <div key={m.agent_id}>
                      <MetricCard
                        icon={Clock}
                        label="Avg Response Time"
                        value={m.response_time_days !== null ? `${m.response_time_days}d` : "N/A"}
                        sub={`${m.check_in_count} check-ins`}
                        color={m.color.response_time}
                      />
                      <MetricCard
                        icon={TrendingUp}
                        label="Conversion Rate"
                        value={m.conversion_rate !== null ? `${m.conversion_rate}%` : "N/A"}
                        sub={`${m.conversions_positive} won / ${m.conversions_negative} lost`}
                        color={m.color.conversion_rate}
                      />
                      <MetricCard
                        icon={Activity}
                        label="Weekly Activity"
                        value={`${m.weekly_meaningful_contacts}`}
                        sub="meaningful contacts/week"
                        color={m.color.activity_cadence}
                      />
                      <MetricCard
                        icon={DollarSign}
                        label="Pipeline Value"
                        value={`$${m.pipeline_value.toLocaleString()}`}
                        sub={`${m.active_contacts} active contacts`}
                        color={m.color.pipeline_value}
                      />
                    </div>
                  ))}
                </div>
              ) : perfMetrics.length === 0 ? (
                <EmptyState text="No agent metrics available" />
              ) : (
                /* Admin view: sortable table */
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr>
                        <SortHeader label="Agent" sortKey="agent_name" current={sortBy} asc={sortAsc} onSort={toggleSort} />
                        <SortHeader label="Resp. Time" sortKey="response_time_days" current={sortBy} asc={sortAsc} onSort={toggleSort} />
                        <SortHeader label="Conv. Rate" sortKey="conversion_rate" current={sortBy} asc={sortAsc} onSort={toggleSort} />
                        <SortHeader label="Activity/wk" sortKey="weekly_meaningful_contacts" current={sortBy} asc={sortAsc} onSort={toggleSort} />
                        <SortHeader label="Pipeline" sortKey="pipeline_value" current={sortBy} asc={sortAsc} onSort={toggleSort} />
                        <th className="px-2 py-2 text-left font-medium text-slate-600">Contacts</th>
                        <th className="px-2 py-2" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sortedMetrics.map((m) => (
                        <tr key={m.agent_id} className="hover:bg-slate-50">
                          <td className="px-2 py-2 font-medium text-slate-900">{m.agent_name}</td>
                          <td className="px-2 py-2">
                            <span className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium ${colorClasses[m.color.response_time]}`}>
                              {m.response_time_days !== null ? `${m.response_time_days}d` : "N/A"}
                            </span>
                          </td>
                          <td className="px-2 py-2">
                            <span className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium ${colorClasses[m.color.conversion_rate]}`}>
                              {m.conversion_rate !== null ? `${m.conversion_rate}%` : "N/A"}
                            </span>
                          </td>
                          <td className="px-2 py-2">
                            <span className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium ${colorClasses[m.color.activity_cadence]}`}>
                              {m.weekly_meaningful_contacts}
                            </span>
                          </td>
                          <td className="px-2 py-2">
                            <span className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium ${colorClasses[m.color.pipeline_value]}`}>
                              ${m.pipeline_value.toLocaleString()}
                            </span>
                          </td>
                          <td className="px-2 py-2 text-slate-600">{m.active_contacts}</td>
                          <td className="px-2 py-2">
                            <button
                              onClick={() => openDrillDown(m.agent_id, m.agent_name)}
                              className="flex items-center gap-0.5 text-xs text-[#1B2A4A] hover:underline"
                            >
                              Details <ChevronRight className="h-3 w-3" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

          </div>
        )}
      </div>

      {/* Operations Section */}
      <div className="space-y-3">
        <button
          onClick={() => setOpsOpen(!opsOpen)}
          className="flex w-full items-center justify-between rounded-lg bg-white px-4 py-3 border border-slate-200 shadow-sm hover:bg-slate-50"
        >
          <h2 className="text-base font-semibold text-[#1B2A4A]">Operations</h2>
          <ChevronDown className={`h-5 w-5 text-slate-400 transition-transform ${opsOpen ? "rotate-180" : ""}`} />
        </button>
        {opsOpen && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Channel performance */}
            <Card title="Channel Performance">
              {!data?.channelPerformance.channels.length ? (
                <EmptyState text="No routing data yet" />
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {data.channelPerformance.channels.map((ch) => {
                    const Icon = CHANNEL_ICONS[ch.channel] ?? Mail;
                    return (
                      <div key={ch.channel} className="rounded-lg border border-slate-100 p-3 text-center">
                        <Icon className="mx-auto mb-1 h-5 w-5 text-[#1B2A4A]" />
                        <p className="text-lg font-bold text-slate-900">{ch.total}</p>
                        <p className="text-xs capitalize text-slate-500">{ch.channel.replace(/_/g, " ")}</p>
                        <div className="mt-1 flex justify-center gap-2 text-xs">
                          <span className="text-blue-600">{ch.queued} queued</span>
                          <span className="text-green-600">{ch.exported} exported</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            {/* Data health */}
            <Card title="Data Health">
              <div className="mb-3 flex items-center gap-3">
                <div className="relative h-16 w-16 flex-shrink-0">
                  <svg className="h-16 w-16 -rotate-90" viewBox="0 0 36 36">
                    <circle cx="18" cy="18" r="16" fill="none" className="stroke-slate-100" strokeWidth="3" />
                    <circle cx="18" cy="18" r="16" fill="none"
                      className={`${(health?.qualityScore ?? 0) >= 70 ? "stroke-green-500" : (health?.qualityScore ?? 0) >= 40 ? "stroke-yellow-500" : "stroke-red-500"}`}
                      strokeWidth="3"
                      strokeDasharray={`${health?.qualityScore ?? 0} ${100 - (health?.qualityScore ?? 0)}`}
                      strokeLinecap="round"
                    />
                  </svg>
                  <span className="absolute inset-0 flex items-center justify-center text-sm font-bold text-slate-900">
                    {health?.qualityScore ?? 0}%
                  </span>
                </div>
                <div className="text-sm text-slate-600">
                  <p>Database quality score</p>
                  <p className="text-xs text-slate-400">{health?.totalContacts ?? 0} contacts</p>
                </div>
              </div>
              <div className="space-y-1.5 text-xs">
                <HealthRow label="Missing email" count={health?.missingEmail ?? 0} />
                <HealthRow label="Missing phone" count={health?.missingPhone ?? 0} />
                <HealthRow label="Missing address" count={health?.missingAddress ?? 0} />
                <HealthRow label="Unassigned" count={health?.unassigned ?? 0} />
              </div>
            </Card>

            {/* Recent activity */}
            <Card title="Recent Activity">
              {activity.length === 0 ? (
                <EmptyState text="No activity yet" />
              ) : (
                <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
                  {activity.slice(0, 12).map((evt) => {
                    const Icon = evt.type === "import" ? Upload
                      : evt.type === "routing" ? ArrowUpDown
                      : evt.type === "sync" ? RefreshCw
                      : Activity;
                    return (
                      <div key={evt.id} className="flex items-start gap-2">
                        <Icon className="mt-0.5 h-4 w-4 flex-shrink-0 text-slate-400" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs text-slate-700">{evt.description}</p>
                          <p className="text-xs text-slate-400">
                            {new Date(evt.timestamp).toLocaleString("en-US", {
                              month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
                            })}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================
// Shared components
// ============================================================

function StatCard({
  icon: Icon,
  label,
  value,
  color,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: number;
  color: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm cursor-pointer transition-all hover:shadow-md hover:border-slate-300">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-slate-500">{label}</p>
          <p className="mt-1 text-3xl font-bold text-slate-900">{value.toLocaleString()}</p>
        </div>
        <div className={`rounded-lg p-3 ${color}`}>
          <Icon className="h-6 w-6 text-white" />
        </div>
      </div>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="mb-4 text-base font-semibold text-slate-900">{title}</h2>
      {children}
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="flex h-24 items-center justify-center rounded-lg bg-slate-50 text-sm text-slate-400">
      {text}
    </div>
  );
}

function HealthRow({ label, count }: { label: string; count: number }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-slate-600">{label}</span>
      <span className={`font-medium ${count > 0 ? "text-yellow-600" : "text-green-600"}`}>
        {count > 0 ? count : "✓"}
      </span>
    </div>
  );
}

function MetricCard({
  icon: Icon,
  label,
  value,
  sub,
  color,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  sub: string;
  color: string;
}) {
  return (
    <div className={`mb-3 rounded-lg border p-4 text-sm ${color === "green" ? "border-green-200 bg-green-50/50" : color === "red" ? "border-red-200 bg-red-50/50" : color === "yellow" ? "border-amber-200 bg-amber-50/50" : "border-slate-200 bg-white"}`}>
      <div className="mb-2 flex items-center gap-2">
        <Icon className="h-4 w-4 text-slate-400" />
        <span className="font-medium text-slate-600">{label}</span>
      </div>
      <p className="text-lg font-bold text-[#1B2A4A]">{value}</p>
      <p className="mt-0.5 text-xs text-slate-500">{sub}</p>
    </div>
  );
}

function SortHeader({
  label,
  sortKey,
  current,
  asc,
  onSort,
}: {
  label: string;
  sortKey: SortKey;
  current: SortKey;
  asc: boolean;
  onSort: (key: SortKey) => void;
}) {
  return (
    <th className="px-2 py-2 text-left">
      <button
        onClick={() => onSort(sortKey)}
        className="flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900"
      >
        {label}
        {current === sortKey && (
          <span className="text-xs">{asc ? "\u25B2" : "\u25BC"}</span>
        )}
      </button>
    </th>
  );
}
