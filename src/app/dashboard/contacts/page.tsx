"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import {
  Search,
  Filter,
  ChevronLeft,
  ChevronRight,
  Users,
  Download,
  UserPlus,
  Tag,
  ArrowUpDown,
  X,
  Trash2,
} from "lucide-react";
import { TemperatureBadge } from "@/components/contacts/temperature-badge";
import { ScoreDisplay } from "@/components/contacts/score-display";
import { useToast } from "@/components/ui/toast";
import type { ContactWithAgent, LeadTemperature, ContactSource, LeadStage } from "@/types";

interface AgentOption {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
}

interface ContactListResult {
  contacts: ContactWithAgent[];
  total: number;
  page: number;
  per_page: number;
  total_pages: number;
}

const SOURCES: { value: ContactSource; label: string }[] = [
  { value: "fello", label: "Fello" },
  { value: "fub", label: "Follow Up Boss" },
  { value: "website", label: "Website" },
  { value: "facebook", label: "Facebook" },
  { value: "zillow", label: "Zillow" },
  { value: "realtor_com", label: "Realtor.com" },
  { value: "open_house", label: "Open House" },
  { value: "manual", label: "Manual" },
];

const TEMPERATURES: LeadTemperature[] = ["hot", "warm", "cool", "cold", "dead"];

const STAGES: { value: LeadStage; label: string }[] = [
  { value: "new", label: "New" },
  { value: "contacted", label: "Contacted" },
  { value: "engaged", label: "Engaged" },
  { value: "qualified", label: "Qualified" },
  { value: "appointment_set", label: "Appointment Set" },
  { value: "listing_signed", label: "Listing Signed" },
  { value: "under_contract", label: "Under Contract" },
  { value: "closed", label: "Closed" },
  { value: "lost", label: "Lost" },
  { value: "nurture", label: "Nurture" },
];

const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;

export default function ContactsPage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-slate-400">Loading contacts...</div>}>
      <ContactsPageInner />
    </Suspense>
  );
}

function ContactsPageInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [result, setResult] = useState<ContactListResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(() => {
    const p = searchParams.get("page");
    return p ? Math.max(1, parseInt(p, 10) || 1) : 1;
  });
  const [perPage, setPerPage] = useState<number>(() => {
    const pp = searchParams.get("per_page");
    if (!pp) return 25;
    const n = parseInt(pp, 10);
    if (n === 1000) return 1000; // "All"
    if (PAGE_SIZE_OPTIONS.includes(n as 25 | 50 | 100)) return n;
    return 25;
  });
  const [sortBy, setSortBy] = useState("ncc_composite_score");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [filters, setFilters] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    const temp = searchParams.get("lead_temperature");
    if (temp) init.lead_temperature = temp;
    const stage = searchParams.get("lead_stage");
    if (stage) init.lead_stage = stage;
    const source = searchParams.get("original_source");
    if (source) init.original_source = source;
    const assigned = searchParams.get("assigned_agent_id");
    if (assigned) init.assigned_agent_id = assigned;
    return init;
  });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [showFilters, setShowFilters] = useState(false);
  const [showStageModal, setShowStageModal] = useState(false);
  const [showTagModal, setShowTagModal] = useState(false);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [tagInput, setTagInput] = useState("");
  const [agents, setAgents] = useState<AgentOption[]>([]);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const { toast } = useToast();

  // Sync page + perPage to URL query params
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    params.set("page", String(page));
    params.set("per_page", String(perPage));
    const newUrl = `${window.location.pathname}?${params}`;
    if (newUrl !== `${window.location.pathname}?${window.location.search.slice(1)}`) {
      router.replace(newUrl, { scroll: false });
    }
  }, [page, perPage, router]);

  const fetchContacts = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({
      page: String(page),
      per_page: String(perPage),
      sort_by: sortBy,
      sort_order: sortOrder,
      ...(search && { search }),
      ...filters,
    });

    try {
      const res = await fetch(`/api/contacts?${params}`);
      if (res.ok) {
        const data = await res.json();
        setResult(data);
      }
    } finally {
      setLoading(false);
    }
  }, [page, perPage, sortBy, sortOrder, search, filters]);

  useEffect(() => {
    fetchContacts();
  }, [fetchContacts]);

  useEffect(() => {
    fetch("/api/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.role === "admin") setIsAdmin(true);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (showAssignModal && agents.length === 0) {
      fetch("/api/agents?assignable=true")
        .then((r) => (r.ok ? r.json() : []))
        .then((data) => setAgents(Array.isArray(data) ? data : []))
        .catch(() => setAgents([]));
    }
  }, [showAssignModal, agents.length]);

  const toggleSort = (field: string) => {
    if (sortBy === field) {
      setSortOrder((o) => (o === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(field);
      setSortOrder("desc");
    }
  };

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () => {
    if (!result) return;
    if (selected.size === result.contacts.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(result.contacts.map((c) => c.id)));
    }
  };

  const handleBulkAction = async (action: string, value?: string) => {
    if (selected.size === 0) return;
    try {
      const res = await fetch("/api/contacts/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contactIds: Array.from(selected),
          action,
          value,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast(data.error ?? "Bulk action failed", "error");
        return;
      }
      const data = await res.json();
      let msg = `${action.replace(/_/g, " ")} applied to ${data.affected} contact(s)`;
      if (action === "change_stage" && value) {
        const stageLabel = STAGES.find((s) => s.value === value)?.label ?? value;
        msg = `Updated ${data.affected} contact(s) to ${stageLabel}`;
      } else if (action === "add_tag" && value) {
        msg = `Added tag '${value}' to ${data.affected} contact(s)`;
      } else if (action === "assign_agent") {
        msg = `Assigned ${data.affected} contact(s) to agent`;
      }
      toast(msg, "success");
      setSelected(new Set());
      fetchContacts();
    } catch {
      toast("Network error during bulk action", "error");
    }
  };

  const exportSelectedCsv = () => {
    if (!result) return;
    const contacts = result.contacts.filter((c) => selected.has(c.id));
    const headers = ["First Name", "Last Name", "Email", "Phone", "Community", "Score", "Temperature"];
    const rows = contacts.map((c) => [
      c.first_name, c.last_name, c.email ?? "", c.phone ?? "",
      c.community ?? "", String(c.ncc_composite_score ?? ""), c.lead_temperature ?? "",
    ]);
    const csv = [headers, ...rows].map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ncc-contacts-export-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const contacts = result?.contacts ?? [];

  return (
    <div>
      {/* Header */}
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#1B2A4A]">Contacts</h1>
          <p className="mt-1 text-sm text-slate-500">
            {result ? `${result.total} total contacts` : "Loading..."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowFilters(!showFilters)}
            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium ${
              showFilters
                ? "border-[#1B2A4A] bg-[#1B2A4A] text-white"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <Filter className="h-4 w-4" />
            Filters
          </button>
        </div>
      </div>

      {/* Search bar */}
      <div className="mb-4 flex items-center gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search name, email, phone, address..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-500 focus:border-[#1B2A4A] focus:outline-none focus:ring-1 focus:ring-[#1B2A4A]"
          />
        </div>
      </div>

      {/* Filters panel */}
      {showFilters && (
        <div className="mb-4 grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white p-4 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Temperature</label>
            <select
              value={filters.lead_temperature ?? ""}
              onChange={(e) => {
                setFilters((f) => e.target.value ? { ...f, lead_temperature: e.target.value } : (({ lead_temperature: _, ...rest }) => rest)(f));
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            >
              <option value="">All</option>
              {TEMPERATURES.map((t) => (
                <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Source</label>
            <select
              value={filters.original_source ?? ""}
              onChange={(e) => {
                setFilters((f) => e.target.value ? { ...f, original_source: e.target.value } : (({ original_source: _, ...rest }) => rest)(f));
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            >
              <option value="">All Sources</option>
              {SOURCES.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Stage</label>
            <select
              value={filters.lead_stage ?? ""}
              onChange={(e) => {
                setFilters((f) => e.target.value ? { ...f, lead_stage: e.target.value } : (({ lead_stage: _, ...rest }) => rest)(f));
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            >
              <option value="">All Stages</option>
              {STAGES.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Community</label>
            <input
              type="text"
              placeholder="e.g. Palmetto Bluff"
              value={filters.community ?? ""}
              onChange={(e) => {
                setFilters((f) => e.target.value ? { ...f, community: e.target.value } : (({ community: _, ...rest }) => rest)(f));
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            />
          </div>
        </div>
      )}

      {/* Bulk action bar */}
      {selected.size > 0 && (
        <div className="mb-4 flex items-center gap-3 rounded-lg border border-[#1B2A4A] bg-blue-50 px-4 py-2">
          <span className="text-sm font-medium text-[#1B2A4A]">
            {selected.size} selected
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => setShowStageModal(true)}
              className="flex items-center gap-1 rounded bg-white px-2 py-1 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50"
            >
              <ArrowUpDown className="h-3 w-3" /> Stage
            </button>
            <button
              onClick={() => { setTagInput(""); setShowTagModal(true); }}
              className="flex items-center gap-1 rounded bg-white px-2 py-1 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50"
            >
              <Tag className="h-3 w-3" /> Tag
            </button>
            <button
              onClick={() => setShowAssignModal(true)}
              className="flex items-center gap-1 rounded bg-white px-2 py-1 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50"
            >
              <UserPlus className="h-3 w-3" /> Assign
            </button>
            {isAdmin && (
              <button
                onClick={() => {
                  exportSelectedCsv();
                  toast(`Exporting ${selected.size} contact(s)…`, "success");
                }}
                className="flex items-center gap-1 rounded bg-white px-2 py-1 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50"
              >
                <Download className="h-3 w-3" /> Export
              </button>
            )}
            {isAdmin && (
              <button
                onClick={() => setShowDeleteConfirm(true)}
                className="flex items-center gap-1 rounded bg-red-600 px-2 py-1 text-xs font-medium text-white shadow-sm hover:bg-red-700"
              >
                <Trash2 className="h-3 w-3" /> Delete
              </button>
            )}
          </div>
        </div>
      )}

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr>
                <th className="px-4 py-3">
                  <input
                    type="checkbox"
                    checked={contacts.length > 0 && selected.size === contacts.length}
                    onChange={selectAll}
                    className="rounded"
                  />
                </th>
                <th
                  className="cursor-pointer px-4 py-3 font-medium text-slate-600 hover:text-slate-900"
                  onClick={() => toggleSort("last_name")}
                >
                  Name {sortBy === "last_name" && (sortOrder === "asc" ? "↑" : "↓")}
                </th>
                <th className="px-4 py-3 font-medium text-slate-600">Contact</th>
                <th className="px-4 py-3 font-medium text-slate-600">Community</th>
                <th
                  className="cursor-pointer px-4 py-3 font-medium text-slate-600 hover:text-slate-900"
                  onClick={() => toggleSort("lead_temperature")}
                >
                  Temp
                </th>
                <th
                  className="cursor-pointer px-4 py-3 font-medium text-slate-600 hover:text-slate-900"
                  onClick={() => toggleSort("ncc_composite_score")}
                >
                  Score {sortBy === "ncc_composite_score" && (sortOrder === "asc" ? "↑" : "↓")}
                </th>
                <th className="px-4 py-3 font-medium text-slate-600">Agent</th>
                <th className="px-4 py-3 font-medium text-slate-600">Source</th>
                <th className="px-4 py-3 font-medium text-slate-600">Stage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && contacts.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-slate-400">
                    Loading contacts...
                  </td>
                </tr>
              ) : contacts.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center">
                    <Users className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                    <p className="text-sm text-slate-500">No contacts found</p>
                    <p className="text-xs text-slate-400">
                      Import a CSV to get started
                    </p>
                  </td>
                </tr>
              ) : (
                contacts.map((contact) => (
                  <tr
                    key={contact.id}
                    className={`hover:bg-slate-50 ${
                      selected.has(contact.id) ? "bg-blue-50" : ""
                    }`}
                  >
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={selected.has(contact.id)}
                        onChange={() => toggleSelect(contact.id)}
                        className="rounded"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/dashboard/contacts/${contact.id}`}
                        className="block font-medium text-[#1B2A4A] hover:underline"
                      >
                        {contact.first_name} {contact.last_name}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-xs text-slate-600">
                        {contact.email && <p>{contact.email}</p>}
                        {contact.phone && <p>{contact.phone}</p>}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {contact.community ?? "—"}
                    </td>
                    <td className="px-4 py-3">
                      <TemperatureBadge temperature={contact.lead_temperature} />
                    </td>
                    <td className="px-4 py-3">
                      <ScoreDisplay score={contact.ncc_composite_score} />
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {contact.agent
                        ? `${contact.agent.first_name} ${contact.agent.last_name}`
                        : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                        {contact.original_source}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {contact.lead_stage}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {result && (
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3">
            <div className="flex items-center gap-3">
              <p className="text-sm text-slate-600">
                {result.total_pages > 1
                  ? `Page ${result.page} of ${result.total_pages}`
                  : `${result.total} contacts`}
              </p>
              <div className="flex items-center gap-1.5">
                <label htmlFor="page-size" className="text-xs text-slate-500">Show</label>
                <select
                  id="page-size"
                  value={perPage}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    setPerPage(val);
                    setPage(1);
                  }}
                  className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-700"
                >
                  {PAGE_SIZE_OPTIONS.map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                  {result.total <= 1000 && (
                    <option value={1000}>All</option>
                  )}
                </select>
              </div>
            </div>
            {result.total_pages > 1 && (
              <div className="flex gap-2">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  className="rounded border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  onClick={() => setPage((p) => Math.min(result.total_pages, p + 1))}
                  disabled={page >= result.total_pages}
                  className="rounded border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Stage Modal */}
      {showStageModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#1B2A4A]">Change Stage</h3>
              <button onClick={() => setShowStageModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mb-3 text-sm text-slate-500">
              Update {selected.size} contact(s) to a new stage:
            </p>
            <div className="space-y-1">
              {STAGES.map((s) => (
                <button
                  key={s.value}
                  disabled={bulkLoading}
                  onClick={async () => {
                    setBulkLoading(true);
                    await handleBulkAction("change_stage", s.value);
                    setBulkLoading(false);
                    setShowStageModal(false);
                  }}
                  className="w-full rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tag Modal */}
      {showTagModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#1B2A4A]">Add Tag</h3>
              <button onClick={() => setShowTagModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mb-3 text-sm text-slate-500">
              Add a tag to {selected.size} contact(s):
            </p>
            <input
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && tagInput.trim()) {
                  setBulkLoading(true);
                  handleBulkAction("add_tag", tagInput.trim()).then(() => {
                    setBulkLoading(false);
                    setShowTagModal(false);
                  });
                }
              }}
              placeholder="Enter tag name..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus:border-[#1B2A4A] focus:outline-none focus:ring-1 focus:ring-[#1B2A4A]"
              autoFocus
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setShowTagModal(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                disabled={!tagInput.trim() || bulkLoading}
                onClick={async () => {
                  setBulkLoading(true);
                  await handleBulkAction("add_tag", tagInput.trim());
                  setBulkLoading(false);
                  setShowTagModal(false);
                }}
                className="rounded-lg bg-[#1B2A4A] px-4 py-2 text-sm font-medium text-white hover:bg-[#2a3d63] disabled:opacity-50"
              >
                {bulkLoading ? "Adding..." : "Add Tag"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Assign Modal */}
      {showAssignModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#1B2A4A]">Assign Agent</h3>
              <button onClick={() => setShowAssignModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mb-3 text-sm text-slate-500">
              Assign {selected.size} contact(s) to an agent:
            </p>
            {agents.length === 0 ? (
              <p className="py-4 text-center text-sm text-slate-400">Loading agents...</p>
            ) : (
              <div className="space-y-1">
                {agents.map((a) => (
                  <button
                    key={a.id}
                    disabled={bulkLoading}
                    onClick={async () => {
                      setBulkLoading(true);
                      await handleBulkAction("assign_agent", a.id);
                      setBulkLoading(false);
                      setShowAssignModal(false);
                    }}
                    className="w-full rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {a.first_name} {a.last_name}
                    <span className="ml-2 text-xs text-slate-400">{a.email}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-red-600">Delete Contacts</h3>
              <button onClick={() => setShowDeleteConfirm(false)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mb-4 text-sm text-slate-600">
              Are you sure you want to delete{" "}
              <span className="font-semibold">{selected.size} contact(s)</span>?
              This cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                disabled={bulkLoading}
                onClick={async () => {
                  setBulkLoading(true);
                  await handleBulkAction("delete");
                  setBulkLoading(false);
                  setShowDeleteConfirm(false);
                }}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {bulkLoading ? "Deleting..." : "Delete Permanently"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
