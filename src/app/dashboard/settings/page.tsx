"use client";

import { useCallback, useEffect, useState } from "react";
import {
  RefreshCw,
  CheckCircle,
  XCircle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Link2,
  AlertCircle,
  Loader2,
  Bell,
  Clock,
  MessageSquare,
  BarChart3,
  Save,
  Plus,
  X,
  Users,
  Shield,
  UserX,
  UserCheck,
  Send,
  Trash2,
  RotateCcw,
  Pencil,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
} from "lucide-react";
import { useToast } from "@/components/ui/toast";

// ============================================================
// Interfaces
// ============================================================

interface SyncStatus {
  configured: boolean;
  linkedContacts: number;
  lastInbound: SyncRecord | null;
  lastOutbound: SyncRecord | null;
  recentSyncs: SyncRecord[];
}

interface SyncRecord {
  id: string;
  direction: string;
  status: string;
  records_processed: number;
  records_created: number;
  records_updated: number;
  records_failed: number;
  error_message: string | null;
  started_at: string | null;
  completed_at: string | null;
}

interface AlertPrefs {
  user_id: string;
  email_enabled: boolean;
  slack_enabled: boolean;
  slack_webhook_url: string | null;
  alert_types: string[];
}

interface StalenessRow {
  id: string;
  lead_temperature: string;
  stale_days: number;
  escalation_days: number;
}

interface ContextNoteRow {
  id: string;
  entity_type: string;
  entity_id: string;
  note: string;
  is_active: boolean;
  created_at: string;
  expires_at: string | null;
}

interface AiUsage {
  month: string;
  total_cost: number;
  total_calls: number;
  features: Array<{
    feature: string;
    calls: number;
    tokens_in: number;
    tokens_out: number;
    cost: number;
    errors: number;
  }>;
}

interface TeamMember {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  role: "admin" | "coordinator" | "agent";
  is_active: boolean;
  last_login: string | null;
  created_at: string;
}

interface TeamManageResult {
  agents: TeamMember[];
  active_count: number;
  total_count: number;
}

interface ComplianceStatus {
  agent_id: string;
  agent_name: string;
  license_ok: boolean;
  eo_ok: boolean;
  ce_ok: boolean;
  issues: string[];
}

// ============================================================
// Page
// ============================================================

export default function SettingsPage() {
  const { toast } = useToast();

  // Accordion state
  const [alertOpen, setAlertOpen] = useState(true);
  const [teamOpen, setTeamOpen] = useState(true);
  const [deletedOpen, setDeletedOpen] = useState(false);
  const [stalenessOpen, setStalenessOpen] = useState(false);
  const [aiUsageOpen, setAiUsageOpen] = useState(false);
  const [fubOpen, setFubOpen] = useState(false);

  // Purge state
  const [showPurgeConfirm, setShowPurgeConfirm] = useState(false);
  const [purgeConfirmText, setPurgeConfirmText] = useState("");
  const [purging, setPurging] = useState(false);

  // FUB config state
  const [fubApiKey, setFubApiKey] = useState("");
  const [fubWebhookSecret, setFubWebhookSecret] = useState("");
  const [fubConfigSaving, setFubConfigSaving] = useState(false);

  // Role
  const [isAdmin, setIsAdmin] = useState(false);
  const [isCoordinator, setIsCoordinator] = useState(false);
  const [roleLoaded, setRoleLoaded] = useState(false);

  // FUB
  const [fubStatus, setFubStatus] = useState<SyncStatus | null>(null);
  const [syncing, setSyncing] = useState<string | null>(null);
  const [fubLoading, setFubLoading] = useState(true);

  // Alert Preferences
  const [alertPrefs, setAlertPrefs] = useState<AlertPrefs | null>(null);
  const [alertSaving, setAlertSaving] = useState(false);

  // Staleness Config (admin)
  const [stalenessConfigs, setStalenessConfigs] = useState<StalenessRow[]>([]);

  // Context Notes (admin)
  const [contextNotes, setContextNotes] = useState<ContextNoteRow[]>([]);
  const [showAddContextNote, setShowAddContextNote] = useState(false);
  const [newNoteType, setNewNoteType] = useState("contact");
  const [newNoteEntityId, setNewNoteEntityId] = useState("");
  const [newNoteText, setNewNoteText] = useState("");

  // AI Usage (admin)
  const [aiUsage, setAiUsage] = useState<AiUsage | null>(null);

  // Team Management (admin)
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [teamActiveCount, setTeamActiveCount] = useState(0);
  const [teamLoading, setTeamLoading] = useState(false);
  const [showInviteForm, setShowInviteForm] = useState(false);
  const [inviteData, setInviteData] = useState({ email: "", firstName: "", lastName: "", password: "" });
  const [inviting, setInviting] = useState(false);
  const [updatingAgent, setUpdatingAgent] = useState<string | null>(null);
  const [complianceStatuses, setComplianceStatuses] = useState<ComplianceStatus[]>([]);

  // Deleted Contacts (admin)
  const [deletedContacts, setDeletedContacts] = useState<Array<{ id: string; first_name: string; last_name: string; email: string | null; phone: string | null; deleted_at: string | null; deleted_by: string | null }>>([]);
  const [deletedLoading, setDeletedLoading] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  // ============================================================
  // Fetch
  // ============================================================

  const fetchRole = useCallback(async () => {
    try {
      const res = await fetch("/api/me");
      if (res.ok) {
        const data = await res.json();
        setIsAdmin(data.role === "admin");
        setIsCoordinator(data.role === "coordinator");
      } else {
        setIsAdmin(false);
        setIsCoordinator(false);
      }
    } catch {
      setIsAdmin(false);
      setIsCoordinator(false);
    } finally {
      setRoleLoaded(true);
    }
  }, []);

  const fetchFubStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/integrations/fub/status");
      if (res.ok) setFubStatus(await res.json());
    } finally {
      setFubLoading(false);
    }
  }, []);

  const fetchAlertPrefs = useCallback(async () => {
    const res = await fetch("/api/alert-preferences");
    if (res.ok) setAlertPrefs(await res.json());
  }, []);

  const fetchStalenessConfig = useCallback(async () => {
    try {
      const res = await fetch("/api/staleness-config");
      if (res.ok) {
        const data = await res.json();
        setStalenessConfigs(data);
      } else {
        console.error("[Settings] staleness-config failed:", res.status);
      }
    } catch (err) {
      console.error("[Settings] staleness-config error:", err);
    }
  }, []);

  const fetchContextNotes = useCallback(async () => {
    // Fetch for all entities — admin only route
    const res = await fetch("/api/context-notes?entity_type=contact&entity_id=00000000-0000-0000-0000-000000000000&include_inactive=true");
    if (res.status === 403) return; // Not admin
    // We need a dedicated list-all endpoint — for now, use search
    // Actually, let's fetch from a broader query
    try {
      const res2 = await fetch("/api/context-notes?entity_type=contact&entity_id=all&include_inactive=true");
      if (res2.ok) setContextNotes(await res2.json());
    } catch {
      // Silently fail
    }
  }, []);

  const fetchTeamMembers = useCallback(async () => {
    setTeamLoading(true);
    try {
      const res = await fetch("/api/agents/manage");
      if (res.ok) {
        const data: TeamManageResult = await res.json();
        setTeamMembers(data.agents);
        setTeamActiveCount(data.active_count);
      } else {
        const body = await res.json().catch(() => ({}));
        console.error("[Settings] team fetch failed:", res.status, body);
        toast(body.error ?? "Failed to load team members.", "error");
      }
    } catch (err) {
      console.error("[Settings] team fetch error:", err);
      toast("Failed to load team members.", "error");
    } finally {
      setTeamLoading(false);
    }
  }, []);

  const fetchComplianceStatuses = useCallback(async () => {
    try {
      const res = await fetch("/api/compliance/status");
      if (res.ok) {
        setComplianceStatuses(await res.json());
      }
    } catch (err) {
      console.error("[Settings] compliance status fetch error:", err);
    }
  }, []);

  const fetchAiUsage = useCallback(async () => {
    try {
      const res = await fetch("/api/ai/usage");
      if (res.ok) {
        setAiUsage(await res.json());
      } else {
        console.error("[Settings] ai/usage failed:", res.status);
      }
    } catch (err) {
      console.error("[Settings] ai/usage error:", err);
    }
  }, []);

  const fetchDeletedContacts = useCallback(async () => {
    setDeletedLoading(true);
    try {
      const res = await fetch("/api/contacts/deleted");
      if (res.ok) {
        const data = await res.json();
        setDeletedContacts(data.contacts ?? []);
      }
    } catch (err) {
      console.error("[Settings] deleted contacts fetch error:", err);
    } finally {
      setDeletedLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRole();
    fetchFubStatus();
    fetchAlertPrefs();
  }, [fetchRole, fetchFubStatus, fetchAlertPrefs]);

  useEffect(() => {
    if (roleLoaded && (isAdmin || isCoordinator)) {
      fetchTeamMembers();
      fetchComplianceStatuses();
    }
    if (roleLoaded && isAdmin) {
      fetchStalenessConfig();
      fetchAiUsage();
      fetchDeletedContacts();
    }
  }, [isAdmin, isCoordinator, roleLoaded, fetchStalenessConfig, fetchAiUsage, fetchTeamMembers, fetchDeletedContacts, fetchComplianceStatuses]);

  // ============================================================
  // Actions
  // ============================================================

  const triggerSync = async (direction: "inbound" | "outbound" | "both") => {
    setSyncing(direction);
    try {
      await fetch("/api/integrations/fub/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ direction }),
      });
      await fetchFubStatus();
    } finally {
      setSyncing(null);
    }
  };

  const saveAlertPrefs = async () => {
    if (!alertPrefs) return;
    setAlertSaving(true);
    try {
      // Validate Slack webhook
      if (alertPrefs.slack_enabled && alertPrefs.slack_webhook_url) {
        if (!alertPrefs.slack_webhook_url.startsWith("https://hooks.slack.com/")) {
          toast("Slack webhook URL must start with https://hooks.slack.com/", "error");
          return;
        }
      }
      const res = await fetch("/api/alert-preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(alertPrefs),
      });
      if (res.ok) {
        toast("Alert preferences saved.", "success");
      }
    } finally {
      setAlertSaving(false);
    }
  };

  const saveStalenessConfig = async () => {
    const res = await fetch("/api/staleness-config", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        configs: stalenessConfigs.map((c) => ({
          id: c.id,
          stale_days: c.stale_days,
          escalation_days: c.escalation_days,
        })),
      }),
    });
    if (res.ok) {
      toast("Staleness thresholds saved. Changes take effect on next nightly job.", "success");
      setStalenessConfigs(await res.json());
    } else {
      toast("Failed to save staleness config.", "error");
    }
  };

  const inviteAgent = async () => {
    if (!inviteData.email || !inviteData.firstName || !inviteData.lastName || !inviteData.password) {
      toast("All fields are required.", "error");
      return;
    }
    if (inviteData.password.length < 6) {
      toast("Password must be at least 6 characters.", "error");
      return;
    }
    setInviting(true);
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(inviteData),
      });
      if (res.ok) {
        toast(`Invited ${inviteData.firstName} ${inviteData.lastName}.`, "success");
        setInviteData({ email: "", firstName: "", lastName: "", password: "" });
        setShowInviteForm(false);
        fetchTeamMembers();
      } else {
        const data = await res.json().catch(() => ({}));
        toast(data.error ?? "Failed to invite agent.", "error");
      }
    } finally {
      setInviting(false);
    }
  };

  const updateAgentRole = async (agentId: string, role: "admin" | "coordinator" | "agent") => {
    setUpdatingAgent(agentId);
    try {
      const res = await fetch(`/api/agents/${agentId}/manage`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      if (res.ok) {
        toast(`Role updated to ${role}.`, "success");
        fetchTeamMembers();
      } else {
        const data = await res.json().catch(() => ({}));
        toast(data.error ?? "Failed to update role.", "error");
      }
    } finally {
      setUpdatingAgent(null);
    }
  };

  const toggleAgentActive = async (agentId: string, currentActive: boolean) => {
    setUpdatingAgent(agentId);
    try {
      const res = await fetch(`/api/agents/${agentId}/manage`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: !currentActive }),
      });
      if (res.ok) {
        toast(currentActive ? "Agent deactivated." : "Agent reactivated.", "success");
        fetchTeamMembers();
      } else {
        const data = await res.json().catch(() => ({}));
        toast(data.error ?? "Failed to update status.", "error");
      }
    } finally {
      setUpdatingAgent(null);
    }
  };

  const restoreContact = async (contactId: string, contactName: string) => {
    setRestoringId(contactId);
    try {
      const res = await fetch(`/api/contacts/${contactId}/restore`, { method: "POST" });
      if (res.ok) {
        toast(`Restored ${contactName}.`, "success");
        fetchDeletedContacts();
      } else {
        const data = await res.json().catch(() => ({}));
        toast(data.error ?? "Failed to restore contact.", "error");
      }
    } finally {
      setRestoringId(null);
    }
  };

  const purgeAllDeleted = async () => {
    if (purgeConfirmText !== "DELETE") return;
    setPurging(true);
    try {
      const res = await fetch("/api/contacts/deleted/purge", { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        toast(`Permanently deleted ${data.count} contacts.`, "success");
        setDeletedContacts([]);
        setShowPurgeConfirm(false);
        setPurgeConfirmText("");
      } else {
        const data = await res.json().catch(() => ({}));
        toast(data.error ?? "Failed to purge contacts.", "error");
      }
    } finally {
      setPurging(false);
    }
  };

  const saveFubConfig = async () => {
    if (!fubApiKey.trim() || !fubWebhookSecret.trim()) {
      toast("Both API key and webhook secret are required.", "error");
      return;
    }
    setFubConfigSaving(true);
    try {
      const res = await fetch("/api/integrations/fub/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ api_key: fubApiKey.trim(), webhook_secret: fubWebhookSecret.trim() }),
      });
      if (res.ok) {
        toast("FUB configuration saved. Connection active.", "success");
        setFubApiKey("");
        setFubWebhookSecret("");
        fetchFubStatus();
      } else {
        const data = await res.json().catch(() => ({}));
        toast(data.error ?? "Failed to save FUB configuration.", "error");
      }
    } finally {
      setFubConfigSaving(false);
    }
  };

  const addContextNote = async () => {
    if (!newNoteText.trim() || !newNoteEntityId.trim()) return;
    const res = await fetch("/api/context-notes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        entity_type: newNoteType,
        entity_id: newNoteEntityId.trim(),
        note: newNoteText.trim(),
      }),
    });
    if (res.ok) {
      toast("Context note added.", "success");
      setNewNoteText("");
      setNewNoteEntityId("");
      setShowAddContextNote(false);
    } else {
      toast("Failed to add context note.", "error");
    }
  };

  // ============================================================
  // Render
  // ============================================================

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#1B2A4A]">Settings</h1>
        <p className="mt-1 text-sm text-slate-500">Preferences, integrations, and configuration</p>
      </div>

      {/* Alert Preferences */}
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <button onClick={() => setAlertOpen(!alertOpen)} className="flex w-full items-center gap-3">
          <div className="rounded-lg bg-purple-100 p-2">
            <Bell className="h-5 w-5 text-purple-600" />
          </div>
          <div className="flex-1 text-left">
            <h2 className="text-lg font-semibold text-slate-900">Alert Preferences</h2>
            <p className="text-sm text-slate-500">Configure how you receive alerts</p>
          </div>
          <ChevronDown className={`h-5 w-5 text-slate-400 transition-transform ${alertOpen ? "rotate-180" : ""}`} />
        </button>

        {alertOpen && alertPrefs && (
          <div className="mt-4 space-y-4">
            <div className="flex items-center justify-between">
              <label className="text-sm text-slate-700">Email notifications</label>
              <input
                type="checkbox"
                checked={alertPrefs.email_enabled}
                onChange={(e) => setAlertPrefs({ ...alertPrefs, email_enabled: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300"
              />
            </div>
            <div className="flex items-center justify-between">
              <label className="text-sm text-slate-700">Slack notifications</label>
              <input
                type="checkbox"
                checked={alertPrefs.slack_enabled}
                onChange={(e) => setAlertPrefs({ ...alertPrefs, slack_enabled: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300"
              />
            </div>
            {alertPrefs.slack_enabled && (
              <div>
                <label className="mb-1 block text-sm text-slate-700">Slack Webhook URL</label>
                <input
                  type="url"
                  value={alertPrefs.slack_webhook_url ?? ""}
                  onChange={(e) => setAlertPrefs({ ...alertPrefs, slack_webhook_url: e.target.value || null })}
                  placeholder="https://hooks.slack.com/services/..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            )}
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">Alert types</label>
              <div className="space-y-1">
                {["hot_lead", "stale_lead", "score_spike", "unassigned_hot", "license_expiring", "eo_expiring", "ce_incomplete"].map((type) => (
                  <label key={type} className="flex items-center gap-2 text-sm text-slate-600">
                    <input
                      type="checkbox"
                      checked={alertPrefs.alert_types.includes(type)}
                      onChange={(e) => {
                        const types = e.target.checked
                          ? [...alertPrefs.alert_types, type]
                          : alertPrefs.alert_types.filter((t) => t !== type);
                        setAlertPrefs({ ...alertPrefs, alert_types: types });
                      }}
                      className="h-4 w-4 rounded border-slate-300"
                    />
                    {type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
                  </label>
                ))}
              </div>
            </div>
            <button
              onClick={saveAlertPrefs}
              disabled={alertSaving}
              className="flex items-center gap-2 rounded-lg bg-[#1B2A4A] px-4 py-2 text-sm text-white hover:bg-[#2a3d63] disabled:opacity-50"
            >
              {alertSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Preferences
            </button>
          </div>
        )}
      </div>

      {/* Team Management (admin + coordinator) */}
      {(isAdmin || isCoordinator) && roleLoaded && (
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between">
            <button onClick={() => setTeamOpen(!teamOpen)} className="flex flex-1 items-center gap-3">
              <div className="rounded-lg bg-indigo-100 p-2">
                <Users className="h-5 w-5 text-indigo-600" />
              </div>
              <div className="flex-1 text-left">
                <h2 className="text-lg font-semibold text-slate-900">Team Management</h2>
                <p className="text-sm text-slate-500">
                  {teamActiveCount} active agent{teamActiveCount !== 1 ? "s" : ""}
                </p>
              </div>
              <ChevronDown className={`h-5 w-5 text-slate-400 transition-transform ${teamOpen ? "rotate-180" : ""}`} />
            </button>
            <button
              onClick={() => setShowInviteForm(!showInviteForm)}
              className="ml-3 flex items-center gap-2 rounded-lg bg-[#1B2A4A] px-4 py-2 text-sm font-medium text-white hover:bg-[#2a3d63]"
            >
              <Plus className="h-4 w-4" />
              Invite Agent
            </button>
          </div>

          {teamOpen && <>
          {/* Invite Form */}
          {showInviteForm && (
            <div className="mb-4 rounded-lg border border-indigo-200 bg-indigo-50/50 p-4">
              <h3 className="mb-3 text-sm font-semibold text-slate-800">Invite New Agent</h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-600">First Name</label>
                  <input
                    type="text"
                    value={inviteData.firstName}
                    onChange={(e) => setInviteData({ ...inviteData, firstName: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    placeholder="Jane"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-600">Last Name</label>
                  <input
                    type="text"
                    value={inviteData.lastName}
                    onChange={(e) => setInviteData({ ...inviteData, lastName: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    placeholder="Smith"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-600">Email</label>
                  <input
                    type="email"
                    value={inviteData.email}
                    onChange={(e) => setInviteData({ ...inviteData, email: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    placeholder="jane@example.com"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-600">Temporary Password</label>
                  <input
                    type="text"
                    value={inviteData.password}
                    onChange={(e) => setInviteData({ ...inviteData, password: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    placeholder="Min 6 characters"
                  />
                </div>
              </div>
              <div className="mt-3 flex justify-end gap-2">
                <button
                  onClick={() => { setShowInviteForm(false); setInviteData({ email: "", firstName: "", lastName: "", password: "" }); }}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  onClick={inviteAgent}
                  disabled={inviting}
                  className="flex items-center gap-2 rounded-lg bg-[#1B2A4A] px-4 py-2 text-sm font-medium text-white hover:bg-[#2a3d63] disabled:opacity-50"
                >
                  {inviting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  Create Account
                </button>
              </div>
            </div>
          )}

          {/* Team Table */}
          {teamLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2 text-left text-slate-600">Name</th>
                    <th className="px-3 py-2 text-left text-slate-600">Email</th>
                    <th className="px-3 py-2 text-left text-slate-600">Role</th>
                    <th className="px-3 py-2 text-left text-slate-600">Status</th>
                    <th className="px-3 py-2 text-left text-slate-600">Last Login</th>
                    <th className="px-3 py-2 text-center text-slate-600">Compliance</th>
                    <th className="px-3 py-2 text-right text-slate-600">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {teamMembers.map((member) => (
                    <tr key={member.id} className={!member.is_active ? "opacity-50" : ""}>
                      <td className="px-3 py-2 font-medium text-slate-800">
                        {member.first_name} {member.last_name}
                      </td>
                      <td className="px-3 py-2 text-slate-600">{member.email}</td>
                      <td className="px-3 py-2">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
                          member.role === "admin"
                            ? "bg-purple-100 text-purple-700"
                            : member.role === "coordinator"
                              ? "bg-blue-100 text-blue-700"
                              : "bg-slate-100 text-slate-600"
                        }`}>
                          <Shield className="h-3 w-3" />
                          {member.role === "admin" ? "Admin" : member.role === "coordinator" ? "Coordinator" : "Agent"}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
                          member.is_active
                            ? "bg-green-100 text-green-700"
                            : "bg-red-100 text-red-700"
                        }`}>
                          {member.is_active ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-xs text-slate-500">
                        {member.last_login
                          ? new Date(member.last_login).toLocaleDateString("en-US", {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                              hour: "numeric",
                              minute: "2-digit",
                            })
                          : "Never"}
                      </td>
                      <td className="px-3 py-2 text-center">
                        {(() => {
                          const cs = complianceStatuses.find((c) => c.agent_id === member.id);
                          if (!cs) return <span className="text-xs text-slate-400">--</span>;
                          const allOk = cs.license_ok && cs.eo_ok && cs.ce_ok;
                          const hasExpired = cs.issues.some((i) => i.includes("expired") || i.includes("passed"));
                          if (allOk) {
                            return (
                              <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700" title="All compliant">
                                <CheckCircle2 className="h-3 w-3" />
                                OK
                              </span>
                            );
                          }
                          if (hasExpired) {
                            return (
                              <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700" title={cs.issues.join(", ")}>
                                <AlertTriangle className="h-3 w-3" />
                                Alert
                              </span>
                            );
                          }
                          return (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700" title={cs.issues.join(", ")}>
                              <AlertTriangle className="h-3 w-3" />
                              Warning
                            </span>
                          );
                        })()}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div className="flex items-center justify-end gap-1">
                          {updatingAgent === member.id ? (
                            <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
                          ) : (
                            <>
                              <a
                                href={`/dashboard/agents/${member.id}/profile`}
                                title="Edit Profile"
                                className="rounded p-1 text-slate-400 hover:bg-blue-50 hover:text-blue-600"
                              >
                                <Pencil className="h-4 w-4" />
                              </a>
                              {isAdmin && (
                                <select
                                  value={member.role}
                                  onChange={(e) => updateAgentRole(member.id, e.target.value as "admin" | "coordinator" | "agent")}
                                  title="Change role"
                                  className="rounded border border-slate-200 px-1 py-0.5 text-xs text-slate-600"
                                >
                                  <option value="admin">Admin</option>
                                  <option value="coordinator">Coordinator</option>
                                  <option value="agent">Agent</option>
                                </select>
                              )}
                              {isAdmin && (
                                <button
                                  onClick={() => toggleAgentActive(member.id, member.is_active)}
                                  title={member.is_active ? "Deactivate" : "Reactivate"}
                                  className={`rounded p-1 ${
                                    member.is_active
                                      ? "text-slate-400 hover:bg-red-50 hover:text-red-600"
                                      : "text-slate-400 hover:bg-green-50 hover:text-green-600"
                                  }`}
                                >
                                  {member.is_active ? <UserX className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />}
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          </>}
        </div>
      )}

      {/* Deleted Contacts (admin only) */}
      {isAdmin && roleLoaded && (
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <button onClick={() => setDeletedOpen(!deletedOpen)} className="flex w-full items-center gap-3">
            <div className="rounded-lg bg-red-100 p-2">
              <Trash2 className="h-5 w-5 text-red-600" />
            </div>
            <div className="flex-1 text-left">
              <h2 className="text-lg font-semibold text-slate-900">Deleted Contacts</h2>
              <p className="text-sm text-slate-500">
                {deletedContacts.length} deleted contact{deletedContacts.length !== 1 ? "s" : ""}
              </p>
            </div>
            <ChevronDown className={`h-5 w-5 text-slate-400 transition-transform ${deletedOpen ? "rotate-180" : ""}`} />
          </button>

          {deletedOpen && (<div className="mt-4">
          {deletedContacts.length > 0 && (
            <div className="mb-4">
              {!showPurgeConfirm ? (
                <button
                  onClick={() => setShowPurgeConfirm(true)}
                  className="flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-100"
                >
                  <Trash2 className="h-4 w-4" />
                  Permanently Delete All ({deletedContacts.length})
                </button>
              ) : (
                <div className="rounded-lg border border-red-300 bg-red-50 p-4">
                  <p className="mb-2 text-sm font-medium text-red-800">
                    This will permanently remove {deletedContacts.length} contact{deletedContacts.length !== 1 ? "s" : ""}. This cannot be undone.
                  </p>
                  <p className="mb-3 text-sm text-red-700">
                    Type <span className="font-bold">DELETE</span> to confirm:
                  </p>
                  <div className="flex items-center gap-3">
                    <input
                      type="text"
                      value={purgeConfirmText}
                      onChange={(e) => setPurgeConfirmText(e.target.value)}
                      placeholder="Type DELETE"
                      className="rounded-lg border border-red-300 px-3 py-2 text-sm"
                    />
                    <button
                      onClick={purgeAllDeleted}
                      disabled={purgeConfirmText !== "DELETE" || purging}
                      className="flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      {purging ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                      Confirm Delete
                    </button>
                    <button
                      onClick={() => { setShowPurgeConfirm(false); setPurgeConfirmText(""); }}
                      className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {deletedLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
            </div>
          ) : deletedContacts.length === 0 ? (
            <p className="py-4 text-center text-sm text-slate-400">No deleted contacts.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2 text-left text-slate-600">Name</th>
                    <th className="px-3 py-2 text-left text-slate-600">Email</th>
                    <th className="px-3 py-2 text-left text-slate-600">Deleted At</th>
                    <th className="px-3 py-2 text-right text-slate-600">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {deletedContacts.map((c) => (
                    <tr key={c.id} className="opacity-70">
                      <td className="px-3 py-2 font-medium text-slate-800">
                        {c.first_name} {c.last_name}
                      </td>
                      <td className="px-3 py-2 text-slate-600">{c.email ?? "—"}</td>
                      <td className="px-3 py-2 text-xs text-slate-500">
                        {c.deleted_at
                          ? new Date(c.deleted_at).toLocaleDateString("en-US", {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                              hour: "numeric",
                              minute: "2-digit",
                            })
                          : "—"}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          onClick={() => restoreContact(c.id, `${c.first_name} ${c.last_name}`)}
                          disabled={restoringId === c.id}
                          className="inline-flex items-center gap-1 rounded-lg border border-green-300 bg-green-50 px-3 py-1.5 text-xs font-medium text-green-700 hover:bg-green-100 disabled:opacity-50"
                        >
                          {restoringId === c.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <RotateCcw className="h-3 w-3" />
                          )}
                          Restore
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          </div>)}
        </div>
      )}

      {/* Staleness Thresholds (admin only) */}
      {isAdmin && stalenessConfigs.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <button onClick={() => setStalenessOpen(!stalenessOpen)} className="flex w-full items-center gap-3">
            <div className="rounded-lg bg-orange-100 p-2">
              <Clock className="h-5 w-5 text-orange-600" />
            </div>
            <div className="flex-1 text-left">
              <h2 className="text-lg font-semibold text-slate-900">Staleness Thresholds</h2>
              <p className="text-sm text-slate-500">Configure when leads are flagged as stale</p>
            </div>
            <ChevronDown className={`h-5 w-5 text-slate-400 transition-transform ${stalenessOpen ? "rotate-180" : ""}`} />
          </button>

          {stalenessOpen && (<div className="mt-4">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2 text-left text-slate-600">Temperature</th>
                  <th className="px-3 py-2 text-left text-slate-600">Stale After (days)</th>
                  <th className="px-3 py-2 text-left text-slate-600">Escalate After (days)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stalenessConfigs.map((config, i) => (
                  <tr key={config.id}>
                    <td className="px-3 py-2 font-medium capitalize text-slate-800">{config.lead_temperature}</td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        min={1}
                        max={365}
                        value={config.stale_days}
                        onChange={(e) => {
                          const updated = [...stalenessConfigs];
                          updated[i] = { ...config, stale_days: parseInt(e.target.value) || 1 };
                          setStalenessConfigs(updated);
                        }}
                        className="w-20 rounded border border-slate-300 px-2 py-1 text-sm text-slate-900"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        min={1}
                        max={365}
                        value={config.escalation_days}
                        onChange={(e) => {
                          const updated = [...stalenessConfigs];
                          updated[i] = { ...config, escalation_days: parseInt(e.target.value) || 1 };
                          setStalenessConfigs(updated);
                        }}
                        className="w-20 rounded border border-slate-300 px-2 py-1 text-sm text-slate-900"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            onClick={saveStalenessConfig}
            className="mt-4 flex items-center gap-2 rounded-lg bg-[#1B2A4A] px-4 py-2 text-sm text-white hover:bg-[#2a3d63]"
          >
            <Save className="h-4 w-4" />
            Save Thresholds
          </button>
          </div>)}
        </div>
      )}

      {/* AI Usage (admin only) */}
      {isAdmin && aiUsage && (
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <button onClick={() => setAiUsageOpen(!aiUsageOpen)} className="flex w-full items-center gap-3">
            <div className="rounded-lg bg-emerald-100 p-2">
              <BarChart3 className="h-5 w-5 text-emerald-600" />
            </div>
            <div className="flex-1 text-left">
              <h2 className="text-lg font-semibold text-slate-900">AI Usage</h2>
              <p className="text-sm text-slate-500">Token usage and costs for {aiUsage.month}</p>
            </div>
            <ChevronDown className={`h-5 w-5 text-slate-400 transition-transform ${aiUsageOpen ? "rotate-180" : ""}`} />
          </button>

          {aiUsageOpen && (<div className="mt-4">
          <div className="mb-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
            <div className="rounded-lg bg-slate-50 p-3 text-center">
              <p className="text-2xl font-bold text-slate-900">${aiUsage.total_cost.toFixed(2)}</p>
              <p className="text-xs text-slate-500">Total Cost</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3 text-center">
              <p className="text-2xl font-bold text-slate-900">{aiUsage.total_calls}</p>
              <p className="text-xs text-slate-500">Total Calls</p>
            </div>
          </div>

          {aiUsage.features.length > 0 && (
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2 text-left text-slate-600">Feature</th>
                  <th className="px-3 py-2 text-right text-slate-600">Calls</th>
                  <th className="px-3 py-2 text-right text-slate-600">Tokens In</th>
                  <th className="px-3 py-2 text-right text-slate-600">Tokens Out</th>
                  <th className="px-3 py-2 text-right text-slate-600">Cost</th>
                  <th className="px-3 py-2 text-right text-slate-600">Errors</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {aiUsage.features.map((f) => (
                  <tr key={f.feature}>
                    <td className="px-3 py-2 font-medium text-slate-800">{f.feature.replace(/_/g, " ")}</td>
                    <td className="px-3 py-2 text-right text-slate-700">{f.calls}</td>
                    <td className="px-3 py-2 text-right text-slate-700">{f.tokens_in.toLocaleString()}</td>
                    <td className="px-3 py-2 text-right text-slate-700">{f.tokens_out.toLocaleString()}</td>
                    <td className="px-3 py-2 text-right text-slate-700">${f.cost.toFixed(4)}</td>
                    <td className="px-3 py-2 text-right">{f.errors > 0 ? <span className="text-red-600">{f.errors}</span> : <span className="text-slate-700">0</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {aiUsage.features.length === 0 && (
            <p className="text-sm text-slate-500">No AI usage this month.</p>
          )}
          </div>)}
        </div>
      )}

      {/* FUB Integration Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center justify-between">
          <button onClick={() => setFubOpen(!fubOpen)} className="flex flex-1 items-center gap-3">
            <div className="rounded-lg bg-blue-100 p-2">
              <Link2 className="h-5 w-5 text-blue-600" />
            </div>
            <div className="flex-1 text-left">
              <h2 className="text-lg font-semibold text-slate-900">Follow Up Boss</h2>
              <p className="text-sm text-slate-500">Bidirectional CRM sync</p>
            </div>
            <ChevronDown className={`h-5 w-5 text-slate-400 transition-transform ${fubOpen ? "rotate-180" : ""}`} />
          </button>
          <div className="ml-3">
            {fubLoading ? (
              <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
            ) : fubStatus?.configured ? (
              <span className="flex items-center gap-1 text-sm text-green-600">
                <CheckCircle className="h-4 w-4" /> Connected
              </span>
            ) : (
              <span className="flex items-center gap-1 text-sm text-yellow-600">
                <AlertCircle className="h-4 w-4" /> Not configured
              </span>
            )}
          </div>
        </div>

        {fubOpen && fubStatus && (
          <>
            <div className="mt-4 mb-4 grid grid-cols-3 gap-4">
              <div className="rounded-lg bg-slate-50 p-3 text-center">
                <p className="text-2xl font-bold text-slate-900">{fubStatus.linkedContacts}</p>
                <p className="text-xs text-slate-500">Linked Contacts</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 text-center">
                <p className="text-sm font-medium text-slate-700">Last Inbound</p>
                <p className="text-xs text-slate-500">
                  {fubStatus.lastInbound?.completed_at
                    ? new Date(fubStatus.lastInbound.completed_at).toLocaleString()
                    : "Never"}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 text-center">
                <p className="text-sm font-medium text-slate-700">Last Outbound</p>
                <p className="text-xs text-slate-500">
                  {fubStatus.lastOutbound?.completed_at
                    ? new Date(fubStatus.lastOutbound.completed_at).toLocaleString()
                    : "Never"}
                </p>
              </div>
            </div>

            <div className="flex gap-3">
              {!fubStatus.configured && (
                <p className="flex items-center text-xs text-yellow-600">
                  Configure FUB API key first
                </p>
              )}
              <button
                onClick={() => triggerSync("inbound")}
                disabled={!!syncing || !fubStatus.configured}
                title={!fubStatus.configured ? "Configure FUB API key first" : undefined}
                className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {syncing === "inbound" ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowDownToLine className="h-4 w-4" />}
                Pull from FUB
              </button>
              <button
                onClick={() => triggerSync("outbound")}
                disabled={!!syncing || !fubStatus.configured}
                title={!fubStatus.configured ? "Configure FUB API key first" : undefined}
                className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {syncing === "outbound" ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUpFromLine className="h-4 w-4" />}
                Push to FUB
              </button>
              <button
                onClick={() => triggerSync("both")}
                disabled={!!syncing || !fubStatus.configured}
                title={!fubStatus.configured ? "Configure FUB API key first" : undefined}
                className="flex items-center gap-2 rounded-lg bg-[#1B2A4A] px-4 py-2 text-sm font-medium text-white hover:bg-[#2a3d63] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {syncing === "both" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                Full Sync
              </button>
            </div>

            {fubStatus.recentSyncs.length > 0 && (
              <div className="mt-4">
                <h3 className="mb-2 text-sm font-medium text-slate-700">Recent Syncs</h3>
                <div className="space-y-2">
                  {fubStatus.recentSyncs.slice(0, 5).map((sync) => (
                    <div key={sync.id} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs">
                      <div className="flex items-center gap-2">
                        {sync.status === "completed" ? (
                          <CheckCircle className="h-3 w-3 text-green-500" />
                        ) : sync.status === "failed" ? (
                          <XCircle className="h-3 w-3 text-red-500" />
                        ) : (
                          <Loader2 className="h-3 w-3 animate-spin text-blue-500" />
                        )}
                        <span className="font-medium text-slate-700">
                          {sync.direction === "inbound" ? "FUB \u2192 NCC" : "NCC \u2192 FUB"}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-slate-500">
                        <span>{sync.records_created} created</span>
                        <span>{sync.records_updated} updated</span>
                        {sync.records_failed > 0 && <span className="text-red-500">{sync.records_failed} failed</span>}
                        <span>{sync.completed_at ? new Date(sync.completed_at).toLocaleString() : "Running..."}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {fubOpen && !fubStatus?.configured && !fubLoading && (
          <div className="mt-4 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <p className="text-sm font-medium text-slate-700">Connect Follow Up Boss</p>
            <div>
              <label className="mb-1 block text-xs text-slate-600">FUB API Key</label>
              <input
                type="password"
                value={fubApiKey}
                onChange={(e) => setFubApiKey(e.target.value)}
                placeholder="Enter your FUB API key"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-600">Webhook Secret</label>
              <input
                type="password"
                value={fubWebhookSecret}
                onChange={(e) => setFubWebhookSecret(e.target.value)}
                placeholder="Enter your webhook secret"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              onClick={saveFubConfig}
              disabled={fubConfigSaving || !fubApiKey.trim() || !fubWebhookSecret.trim()}
              className="flex items-center gap-2 rounded-lg bg-[#1B2A4A] px-4 py-2 text-sm font-medium text-white hover:bg-[#2a3d63] disabled:opacity-50"
            >
              {fubConfigSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Configuration
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
