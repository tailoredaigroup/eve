"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Route,
  Plus,
  Trash2,
  Mail,
  Printer,
  MessageSquare,
  Phone,
  Megaphone,
  Download,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import type { RoutingRule, MarketingChannel } from "@/types";
import type { RuleCondition } from "@/lib/routing/rule-evaluator";

const CHANNEL_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  email: Mail,
  postcard: Printer,
  sms: MessageSquare,
  ringless_voicemail: Phone,
  phone_call: Phone,
  facebook_ad: Megaphone,
  google_ad: Megaphone,
};

const CHANNEL_LABELS: Record<string, string> = {
  email: "Email",
  postcard: "Postcard",
  sms: "SMS",
  ringless_voicemail: "Ringless VM",
  phone_call: "Phone Call",
  facebook_ad: "Facebook Ad",
  google_ad: "Google Ad",
};

const CONDITION_FIELDS = [
  { value: "lead_temperature", label: "Lead Temperature", type: "select", options: ["hot", "warm", "cool", "cold", "dead"] },
  { value: "ncc_composite_score", label: "NCC Score", type: "number" },
  { value: "lead_stage", label: "Lead Stage", type: "select", options: ["new", "contacted", "engaged", "qualified", "appointment_set", "listing_signed", "under_contract", "closed", "lost", "nurture"] },
  { value: "original_source", label: "Source", type: "select", options: ["fello", "fub", "website", "facebook", "zillow", "realtor_com", "open_house", "manual"] },
  { value: "tags", label: "Tags", type: "text" },
  { value: "segments", label: "Segments", type: "text" },
  { value: "community", label: "Community", type: "text" },
  { value: "email_opted_in", label: "Email Opted In", type: "boolean" },
  { value: "sms_opted_in", label: "SMS Opted In", type: "boolean" },
  { value: "mail_opted_in", label: "Mail Opted In", type: "boolean" },
  { value: "years_owned", label: "Years Owned", type: "number" },
  { value: "equity_percentage", label: "Equity %", type: "number" },
  { value: "property_value", label: "Property Value", type: "number" },
  { value: "assigned_agent_id", label: "Assigned Agent", type: "text" },
];

const OPERATORS = [
  { value: "equals", label: "equals" },
  { value: "not_equals", label: "not equals" },
  { value: "greater_than", label: ">" },
  { value: "less_than", label: "<" },
  { value: "greater_than_or_equal", label: ">=" },
  { value: "less_than_or_equal", label: "<=" },
  { value: "contains", label: "contains" },
  { value: "not_contains", label: "not contains" },
];

const CHANNELS: MarketingChannel[] = ["email", "postcard", "facebook_ad", "google_ad", "sms", "ringless_voicemail", "phone_call"];

export default function RoutingPage() {
  const [rules, setRules] = useState<RoutingRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingRule, setEditingRule] = useState<RoutingRule | null>(null);

  const fetchRules = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/routing/rules");
      if (res.ok) setRules(await res.json());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchRules(); }, [fetchRules]);

  const toggleRule = async (id: string, isActive: boolean) => {
    await fetch(`/api/routing/rules/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: isActive }),
    });
    fetchRules();
  };

  const deleteRule = async (id: string) => {
    if (!confirm("Delete this routing rule?")) return;
    await fetch(`/api/routing/rules/${id}`, { method: "DELETE" });
    fetchRules();
  };

  const handleExport = async (channel: MarketingChannel) => {
    const res = await fetch("/api/routing/export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel }),
    });
    if (!res.ok) return;
    const data = await res.json();
    const blob = new Blob([data.csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = data.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#1B2A4A]">Channel Routing</h1>
          <p className="mt-1 text-sm text-slate-500">
            Define rules that automatically route contacts to marketing channels
          </p>
        </div>
        <button
          onClick={() => { setEditingRule(null); setShowForm(true); }}
          className="flex items-center gap-2 rounded-lg bg-[#1B2A4A] px-4 py-2 text-sm font-medium text-white hover:bg-[#2a3d63]"
        >
          <Plus className="h-4 w-4" /> New Rule
        </button>
      </div>

      {/* Quick export buttons */}
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(["email", "postcard", "sms", "facebook_ad"] as MarketingChannel[]).map((ch) => {
          const Icon = CHANNEL_ICONS[ch] ?? Mail;
          return (
            <button
              key={ch}
              onClick={() => handleExport(ch)}
              className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm hover:border-[#1B2A4A] hover:shadow-md transition-all"
            >
              <div className="rounded-lg bg-[#1B2A4A]/10 p-2">
                <Icon className="h-5 w-5 text-[#1B2A4A]" />
              </div>
              <div className="flex-1">
                <p className="text-sm font-medium text-slate-900">{CHANNEL_LABELS[ch]}</p>
                <p className="text-xs text-slate-500">Export ready</p>
              </div>
              <Download className="h-4 w-4 text-slate-400" />
            </button>
          );
        })}
      </div>

      {/* Rule creation form */}
      {showForm && (
        <RuleForm
          rule={editingRule}
          onSave={() => { setShowForm(false); fetchRules(); }}
          onCancel={() => setShowForm(false)}
        />
      )}

      {/* Rules list */}
      <div className="space-y-3">
        {loading ? (
          <div className="py-12 text-center text-slate-400">Loading rules...</div>
        ) : rules.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white py-12 text-center">
            <Route className="mx-auto mb-2 h-8 w-8 text-slate-300" />
            <p className="text-sm text-slate-500">No routing rules yet</p>
          </div>
        ) : (
          rules.map((rule) => {
            const Icon = CHANNEL_ICONS[rule.channel] ?? Mail;
            const conditions = rule.conditions as { conditions?: RuleCondition[]; logic?: string };
            const condList = conditions.conditions ?? [];

            return (
              <div
                key={rule.id}
                className={`rounded-xl border bg-white p-4 shadow-sm ${
                  rule.is_active ? "border-slate-200" : "border-slate-100 opacity-60"
                }`}
              >
                <div className="flex items-center gap-4">
                  <div className="rounded-lg bg-[#1B2A4A]/10 p-2">
                    <Icon className="h-5 w-5 text-[#1B2A4A]" />
                  </div>

                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-slate-900">{rule.name}</p>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500">
                        P{rule.priority}
                      </span>
                      <span className="rounded bg-blue-50 px-1.5 py-0.5 text-xs text-blue-600">
                        {CHANNEL_LABELS[rule.channel] ?? rule.channel}
                      </span>
                      {rule.delay_hours > 0 && (
                        <span className="rounded bg-yellow-50 px-1.5 py-0.5 text-xs text-yellow-600">
                          {rule.delay_hours}h delay
                        </span>
                      )}
                    </div>
                    {rule.description && (
                      <p className="mt-0.5 text-base text-slate-600">{rule.description}</p>
                    )}
                    {condList.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {condList.map((c: RuleCondition, i: number) => (
                          <span key={i} className="rounded bg-slate-50 px-2 py-0.5 text-base text-slate-700">
                            {c.field} {c.operator} {String(c.value)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="relative inline-flex cursor-pointer items-center">
                      <input
                        type="checkbox"
                        checked={rule.is_active}
                        onChange={(e) => toggleRule(rule.id, e.target.checked)}
                        className="peer sr-only"
                      />
                      <div className="h-6 w-11 rounded-full bg-slate-200 after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-all peer-checked:bg-green-500 peer-checked:after:translate-x-full" />
                    </label>
                    <button
                      onClick={() => { setEditingRule(rule); setShowForm(true); }}
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                    >
                      <ChevronDown className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => deleteRule(rule.id)}
                      className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

// ============================================================
// Rule Form Component
// ============================================================

function RuleForm({
  rule,
  onSave,
  onCancel,
}: {
  rule: RoutingRule | null;
  onSave: () => void;
  onCancel: () => void;
}) {
  const existing = rule?.conditions as { logic?: string; conditions?: RuleCondition[] } | undefined;

  const [name, setName] = useState(rule?.name ?? "");
  const [description, setDescription] = useState(rule?.description ?? "");
  const [priority, setPriority] = useState(rule?.priority ?? 50);
  const [channel, setChannel] = useState<MarketingChannel>(rule?.channel ?? "email");
  const [delayHours, setDelayHours] = useState(rule?.delay_hours ?? 0);
  const [logic, setLogic] = useState<"AND" | "OR">(
    (existing?.logic as "AND" | "OR") ?? "AND"
  );
  const [conditions, setConditions] = useState<RuleCondition[]>(
    existing?.conditions ?? [{ field: "lead_temperature", operator: "equals", value: "hot" }]
  );
  const [saving, setSaving] = useState(false);

  const addCondition = () => {
    setConditions([...conditions, { field: "lead_temperature", operator: "equals", value: "" }]);
  };

  const removeCondition = (i: number) => {
    setConditions(conditions.filter((_, idx) => idx !== i));
  };

  const updateCondition = (i: number, updates: Partial<RuleCondition>) => {
    setConditions(conditions.map((c, idx) => (idx === i ? { ...c, ...updates } : c)));
  };

  const handleSubmit = async () => {
    if (!name.trim()) return;
    setSaving(true);

    const body = {
      name,
      description: description || null,
      priority,
      channel,
      delay_hours: delayHours,
      conditions: { logic, conditions },
      is_active: true,
    };

    const url = rule ? `/api/routing/rules/${rule.id}` : "/api/routing/rules";
    const method = rule ? "PATCH" : "POST";

    await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    setSaving(false);
    onSave();
  };

  return (
    <div className="mb-6 rounded-xl border border-[#1B2A4A] bg-white p-6 shadow-lg">
      <h3 className="mb-4 text-lg font-semibold text-[#1B2A4A]">
        {rule ? "Edit Rule" : "New Routing Rule"}
      </h3>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Name</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            placeholder="Rule name..."
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Description</label>
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            placeholder="Optional description..."
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Channel</label>
          <select
            value={channel}
            onChange={(e) => setChannel(e.target.value as MarketingChannel)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {CHANNELS.map((ch) => (
              <option key={ch} value={ch}>{CHANNEL_LABELS[ch]}</option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Priority</label>
            <input
              type="number"
              value={priority}
              onChange={(e) => setPriority(parseInt(e.target.value, 10) || 0)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Delay (hours)</label>
            <input
              type="number"
              value={delayHours}
              onChange={(e) => setDelayHours(parseInt(e.target.value, 10) || 0)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>
      </div>

      {/* Conditions builder */}
      <div className="mt-4">
        <div className="mb-2 flex items-center gap-3">
          <label className="text-sm font-medium text-slate-700">Conditions</label>
          <select
            value={logic}
            onChange={(e) => setLogic(e.target.value as "AND" | "OR")}
            className="rounded border border-slate-300 px-2 py-1 text-xs"
          >
            <option value="AND">Match ALL (AND)</option>
            <option value="OR">Match ANY (OR)</option>
          </select>
        </div>

        <div className="space-y-2">
          {conditions.map((cond, i) => {
            const fieldDef = CONDITION_FIELDS.find((f) => f.value === cond.field);
            return (
              <div key={i} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
                <select
                  value={cond.field}
                  onChange={(e) => updateCondition(i, { field: e.target.value })}
                  className="rounded border border-slate-300 px-2 py-1 text-sm"
                >
                  {CONDITION_FIELDS.map((f) => (
                    <option key={f.value} value={f.value}>{f.label}</option>
                  ))}
                </select>
                <select
                  value={cond.operator}
                  onChange={(e) => updateCondition(i, { operator: e.target.value as RuleCondition["operator"] })}
                  className="rounded border border-slate-300 px-2 py-1 text-sm"
                >
                  {OPERATORS.map((op) => (
                    <option key={op.value} value={op.value}>{op.label}</option>
                  ))}
                </select>
                {fieldDef?.type === "select" ? (
                  <select
                    value={String(cond.value)}
                    onChange={(e) => updateCondition(i, { value: e.target.value })}
                    className="flex-1 rounded border border-slate-300 px-2 py-1 text-sm"
                  >
                    <option value="">Select...</option>
                    {fieldDef.options?.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                ) : fieldDef?.type === "boolean" ? (
                  <select
                    value={String(cond.value)}
                    onChange={(e) => updateCondition(i, { value: e.target.value === "true" })}
                    className="flex-1 rounded border border-slate-300 px-2 py-1 text-sm"
                  >
                    <option value="true">true</option>
                    <option value="false">false</option>
                  </select>
                ) : (
                  <input
                    type={fieldDef?.type === "number" ? "number" : "text"}
                    value={String(cond.value)}
                    onChange={(e) =>
                      updateCondition(i, {
                        value: fieldDef?.type === "number" ? Number(e.target.value) : e.target.value,
                      })
                    }
                    className="flex-1 rounded border border-slate-300 px-2 py-1 text-sm"
                    placeholder="Value..."
                  />
                )}
                <button
                  onClick={() => removeCondition(i)}
                  className="rounded p-1 text-red-400 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            );
          })}
        </div>
        <button
          onClick={addCondition}
          className="mt-2 text-sm text-[#1B2A4A] hover:underline"
        >
          + Add condition
        </button>
      </div>

      {/* Actions */}
      <div className="mt-4 flex justify-end gap-3">
        <button
          onClick={onCancel}
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </button>
        <button
          onClick={handleSubmit}
          disabled={saving || !name.trim()}
          className="rounded-lg bg-[#1B2A4A] px-6 py-2 text-sm font-medium text-white hover:bg-[#2a3d63] disabled:opacity-50"
        >
          {saving ? "Saving..." : rule ? "Update Rule" : "Create Rule"}
        </button>
      </div>
    </div>
  );
}
