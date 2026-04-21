"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Mail,
  Phone,
  MapPin,
  Home,
  DollarSign,
  Calendar,
  Edit3,
  X,
  Check,
  Download,
  PhoneCall,
  Sparkles,
  Loader2,
  Copy,
  Clock,
  MessageSquare,
  AlertTriangle,
  Trash2,
  ExternalLink,
  ChevronDown,
} from "lucide-react";
import { TemperatureBadge } from "@/components/contacts/temperature-badge";
import { ScoreDisplay, ScoreBar } from "@/components/contacts/score-display";
import { useToast } from "@/components/ui/toast";
import type { ContactWithAgent, ContactEvent, ContextNote, LeadStage } from "@/types";

const STAGES: LeadStage[] = [
  "new", "contacted", "engaged", "qualified",
  "appointment_set", "listing_signed", "under_contract",
  "closed", "lost", "nurture",
];

function googleMapsUrl(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

export default function ContactDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { toast } = useToast();
  const [contact, setContact] = useState<ContactWithAgent | null>(null);
  const [loading, setLoading] = useState(true);
  const [editingTags, setEditingTags] = useState(false);
  const [newTag, setNewTag] = useState("");
  const [callScript, setCallScript] = useState<{ opening: string; discovery: string; valueProposition: string; close: string; fullScript: string } | null>(null);
  const [scriptLoading, setScriptLoading] = useState(false);
  const [showLogModal, setShowLogModal] = useState(false);
  const [logNote, setLogNote] = useState("");
  const [logLoading, setLogLoading] = useState(false);
  const [events, setEvents] = useState<ContactEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [contextNotes, setContextNotes] = useState<ContextNote[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [showNoteModal, setShowNoteModal] = useState(false);
  const [newContextNote, setNewContextNote] = useState("");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [expandedMonths, setExpandedMonths] = useState<Set<string>>(new Set());

  const fetchContact = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/contacts/${params.id}`);
      if (res.ok) {
        setContact(await res.json());
      } else if (res.status === 404) {
        router.push("/dashboard/contacts");
      }
    } finally {
      setLoading(false);
    }
  }, [params.id, router]);

  const fetchEvents = useCallback(async () => {
    setEventsLoading(true);
    try {
      const res = await fetch(`/api/contacts/${params.id}/events?limit=20`);
      if (res.ok) {
        const data = await res.json();
        setEvents(data.events ?? []);
      }
    } finally {
      setEventsLoading(false);
    }
  }, [params.id]);

  const fetchContextNotes = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/context-notes?entity_type=contact&entity_id=${params.id}&include_inactive=true`
      );
      if (res.ok) {
        setContextNotes(await res.json());
        setIsAdmin(true);
      } else if (res.status === 403) {
        setIsAdmin(false);
      }
    } catch {
      // Silently fail for non-admins
    }
  }, [params.id]);

  useEffect(() => {
    fetchContact();
    fetchEvents();
    fetchContextNotes();
    fetch("/api/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => { if (data?.role === "admin") setIsAdmin(true); })
      .catch(() => {});
  }, [fetchContact, fetchEvents, fetchContextNotes]);

  const updateContact = async (data: Record<string, unknown>) => {
    setContact((prev) => prev ? { ...prev, ...data } as ContactWithAgent : prev);
    const res = await fetch(`/api/contacts/${params.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (res.ok) {
      const updated = await res.json();
      setContact((prev) => prev ? { ...prev, ...updated } : updated);
    } else {
      fetchContact();
    }
  };

  const addTag = async () => {
    if (!newTag.trim() || !contact) return;
    const tag = newTag.trim().toLowerCase();
    if (!contact.tags.includes(tag)) {
      await updateContact({ tags: [...contact.tags, tag] });
    }
    setNewTag("");
  };

  const removeTag = async (tag: string) => {
    if (!contact) return;
    await updateContact({ tags: contact.tags.filter((t) => t !== tag) });
  };

  const generateScript = async () => {
    if (scriptLoading || !contact) return;
    setScriptLoading(true);
    try {
      const agentName = contact.agent
        ? `${contact.agent.first_name} ${contact.agent.last_name}`
        : "NCC Agent";
      const res = await fetch("/api/ai/call-script", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contactId: contact.id, agentName }),
      });
      const data = await res.json();
      if (data.opening || data.fullScript) setCallScript(data);
    } finally {
      setScriptLoading(false);
    }
  };

  const logAgentContact = async () => {
    setLogLoading(true);
    try {
      const res = await fetch(`/api/contacts/${params.id}/log-contact`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: logNote.trim() || undefined }),
      });
      if (res.ok) {
        toast("Contact logged.", "success");
        setShowLogModal(false);
        setLogNote("");
        fetchContact();
        fetchEvents();
      } else {
        toast("Failed to log contact.", "error");
      }
    } finally {
      setLogLoading(false);
    }
  };

  const addContextNote = async () => {
    if (!newContextNote.trim()) return;
    try {
      const res = await fetch("/api/context-notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entity_type: "contact",
          entity_id: params.id,
          note: newContextNote.trim(),
        }),
      });
      if (res.ok) {
        toast("Note saved.", "success");
        setNewContextNote("");
        setShowNoteModal(false);
        fetchContextNotes();
        fetchEvents();
      }
    } catch {
      toast("Failed to add note.", "error");
    }
  };

  const toggleContextNote = async (noteId: string, currentActive: boolean) => {
    try {
      await fetch(`/api/context-notes/${noteId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: !currentActive }),
      });
      fetchContextNotes();
    } catch {
      toast("Failed to update note.", "error");
    }
  };

  const confirmDeleteContact = async () => {
    setDeleteLoading(true);
    try {
      const res = await fetch(`/api/contacts/${params.id}`, { method: "DELETE" });
      if (res.ok) {
        toast("Contact deleted.", "success");
        router.push("/dashboard/contacts");
      } else {
        const data = await res.json().catch(() => ({}));
        toast(data.error ?? "Failed to delete contact.", "error");
      }
    } finally {
      setDeleteLoading(false);
      setShowDeleteConfirm(false);
    }
  };

  const exportToEmailList = () => {
    if (!contact) return;
    if (!contact.email) {
      toast("No email address on file.", "error");
      return;
    }
    const csv = "First Name,Last Name,Email\n" +
      `"${contact.first_name}","${contact.last_name}","${contact.email}"`;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${contact.first_name}_${contact.last_name}_email.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast("Added to email export", "success");
  };

  const exportToPostcardList = () => {
    if (!contact) return;
    const address = [contact.street_address, contact.city, contact.state, contact.zip]
      .filter(Boolean)
      .join(", ");
    if (!address) {
      toast("No mailing address on file.", "error");
      return;
    }
    const csv = "First Name,Last Name,Street Address,City,State,Zip\n" +
      `"${contact.first_name}","${contact.last_name}","${contact.street_address ?? ""}","${contact.city ?? ""}","${contact.state ?? ""}","${contact.zip ?? ""}"`;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${contact.first_name}_${contact.last_name}_postcard.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast("Added to postcard export", "success");
  };

  if (loading || !contact) {
    return (
      <div className="flex h-96 items-center justify-center text-slate-400">
        Loading contact...
      </div>
    );
  }

  const fullAddress = [
    contact.street_address,
    contact.city,
    contact.state,
    contact.zip,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <div>
      {/* Back link */}
      <Link
        href="/dashboard/contacts"
        className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Contacts
      </Link>

      {/* TOP BAR: Name + temp badge + lead stage + NCC score + data quality */}
      <div className="mb-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          {/* Left: avatar + name + temp badge */}
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#1B2A4A] text-lg font-bold text-white">
              {contact.first_name[0]}
              {contact.last_name[0]}
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[#1B2A4A]">
                {contact.first_name} {contact.last_name}
              </h1>
              <div className="mt-1 flex items-center gap-3">
                <TemperatureBadge
                  temperature={contact.lead_temperature}
                  size="lg"
                />
                <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                  {contact.original_source}
                </span>
              </div>
            </div>
          </div>

          {/* Right: lead stage + NCC score + data quality */}
          <div className="flex flex-wrap items-center gap-4 sm:gap-6">
            {/* Lead Stage inline dropdown */}
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-500">Stage</span>
              <select
                value={contact.lead_stage}
                onChange={(e) => updateContact({ lead_stage: e.target.value })}
                className="rounded-lg border border-slate-300 px-2 py-1 text-sm font-medium text-slate-800"
              >
                {STAGES.map((s) => (
                  <option key={s} value={s}>
                    {s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
                  </option>
                ))}
              </select>
            </div>

            {/* NCC Score */}
            <ScoreDisplay
              score={contact.ncc_composite_score}
              label="NCC Score"
              size="sm"
            />

            {/* Data Quality Score - inline compact version */}
            <div className="text-center">
              <p className="mb-1 text-xs text-slate-500">Data Quality</p>
              <p className={`text-sm font-bold ${
                (contact.data_quality_score ?? 0) >= 80
                  ? "text-green-600"
                  : (contact.data_quality_score ?? 0) >= 50
                  ? "text-yellow-600"
                  : "text-red-600"
              }`}>
                {contact.data_quality_score ?? "--"}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* ACTION ROW: Note to Nat + Generate Call Script + Log Agent Contact */}
      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:gap-3">
        <button
          onClick={() => setShowNoteModal(true)}
          className="flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-md transition-all hover:-translate-y-px hover:shadow-lg"
        >
          <MessageSquare className="h-4 w-4 text-amber-400" />
          Note to Nat
        </button>
        <button
          onClick={generateScript}
          disabled={scriptLoading}
          className="flex items-center justify-center gap-2 rounded-lg bg-[#1B2A4A] px-4 py-2.5 text-sm font-medium text-white shadow-md transition-all hover:-translate-y-px hover:shadow-lg disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:shadow-md"
        >
          {scriptLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          Generate Call Script
        </button>
        <button
          onClick={() => setShowLogModal(true)}
          className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-md transition-all hover:-translate-y-px hover:shadow-lg"
        >
          <PhoneCall className="h-4 w-4" />
          Log Agent Contact
        </button>
      </div>

      {/* MAIN GRID: content + sidebar */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Main content area */}
        <div className="space-y-6 lg:col-span-2">
          {/* 1. Engagement Card */}
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="mb-4 text-lg font-semibold text-slate-900">Engagement</h2>
            <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
              <EngagementRow label="Last Email Open" value={contact.last_email_open} />
              <EngagementRow label="Last Email Click" value={contact.last_email_click} />
              <EngagementRow label="Last Website Visit" value={contact.last_website_visit} />
              <EngagementRow label="Last Agent Contact" value={contact.last_agent_contact} />
              <EngagementRow label="Last Dashboard View" value={contact.last_dashboard_view} />
              <EngagementRow label="Last Form Submission" value={contact.last_form_submission} />
            </div>
            <div className="mt-3 border-t border-slate-100 pt-3">
              <span className="text-sm font-medium text-slate-700">
                Total Interactions: {contact.total_interactions}
              </span>
            </div>
          </div>

          {/* 2. Contact Information */}
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="mb-4 text-lg font-semibold text-slate-900">
              Contact Information
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex items-center gap-3">
                <Mail className="h-5 w-5 text-slate-400" />
                <div>
                  <p className="text-xs text-slate-500">Email</p>
                  <p className="text-sm font-medium text-slate-900">
                    {contact.email ? (
                      <a
                        href={`mailto:${contact.email}`}
                        className="text-[#1B2A4A] underline-offset-2 hover:text-[#C9A84C] hover:underline"
                      >
                        {contact.email}
                      </a>
                    ) : (
                      "—"
                    )}
                  </p>
                  {contact.email_status && (
                    <span
                      className={`text-xs ${
                        contact.email_status === "valid"
                          ? "text-green-600"
                          : "text-red-600"
                      }`}
                    >
                      {contact.email_status}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Phone className="h-5 w-5 text-slate-400" />
                <div>
                  <p className="text-xs text-slate-500">Phone</p>
                  <p className="text-sm font-medium text-slate-900">
                    {contact.phone ? (
                      <a
                        href={`tel:${contact.phone}`}
                        className="text-[#1B2A4A] underline-offset-2 hover:text-[#C9A84C] hover:underline"
                      >
                        {contact.phone}
                      </a>
                    ) : (
                      "—"
                    )}
                  </p>
                </div>
              </div>
              {fullAddress && (
                <div className="flex items-start gap-3 sm:col-span-2">
                  <MapPin className="mt-0.5 h-5 w-5 text-slate-400" />
                  <div>
                    <p className="text-xs text-slate-500">Address</p>
                    <p className="text-sm font-medium text-slate-900">
                      <a
                        href={googleMapsUrl(fullAddress)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#1B2A4A] underline decoration-slate-300 underline-offset-2 hover:text-[#C9A84C] hover:decoration-[#C9A84C]"
                      >
                        {fullAddress}
                        <ExternalLink className="h-3 w-3 text-slate-400" />
                      </a>
                    </p>
                    {contact.community && (
                      <p className="text-xs text-slate-500">
                        Community: {contact.community}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 3. Property Intelligence */}
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="mb-4 text-lg font-semibold text-slate-900">
              Property Intelligence
            </h2>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <Stat
                icon={DollarSign}
                label="Property Value"
                value={
                  contact.property_value
                    ? `$${contact.property_value.toLocaleString()}`
                    : "—"
                }
              />
              <Stat
                icon={Home}
                label="Equity"
                value={
                  contact.equity_amount
                    ? `$${contact.equity_amount.toLocaleString()}`
                    : "—"
                }
                sub={
                  contact.equity_percentage
                    ? `${contact.equity_percentage}%`
                    : undefined
                }
              />
              <Stat
                icon={DollarSign}
                label="Mortgage"
                value={
                  contact.mortgage_balance
                    ? `$${contact.mortgage_balance.toLocaleString()}`
                    : "—"
                }
                sub={
                  contact.ltv_ratio ? `${contact.ltv_ratio}% LTV` : undefined
                }
              />
              <Stat
                icon={Calendar}
                label="Years Owned"
                value={
                  contact.years_owned ? `${contact.years_owned} years` : "—"
                }
              />
              <Stat
                icon={Calendar}
                label="Last Sold"
                value={contact.last_sold_date ?? "—"}
                sub={
                  contact.last_sold_price
                    ? `$${contact.last_sold_price.toLocaleString()}`
                    : undefined
                }
              />
            </div>
          </div>

          {/* 4. Scoring Breakdown */}
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="mb-4 text-lg font-semibold text-slate-900">
              Scoring Breakdown
            </h2>
            <div className="space-y-3">
              <ScoreBar
                score={contact.fello_lead_score}
                label="Fello Lead Score"
              />
              <ScoreBar
                score={
                  contact.fello_propensity_score === "high"
                    ? 100
                    : contact.fello_propensity_score === "medium"
                    ? 60
                    : contact.fello_propensity_score === "low"
                    ? 25
                    : null
                }
                label="Fello Propensity"
              />
              <ScoreBar
                score={contact.ncc_composite_score}
                label="NCC Composite Score"
              />
              <ScoreBar
                score={contact.data_quality_score}
                label="Data Quality"
              />
            </div>
          </div>

          {/* 5. Tags */}
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">Tags</h2>
              <button
                onClick={() => setEditingTags(!editingTags)}
                className="text-sm text-[#1B2A4A] hover:underline"
              >
                {editingTags ? "Done" : "Edit"}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {contact.tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 rounded-full bg-[#1B2A4A]/10 px-3 py-1 text-sm text-[#1B2A4A]"
                >
                  {tag}
                  {editingTags && (
                    <button
                      onClick={() => removeTag(tag)}
                      className="ml-1 text-red-500 hover:text-red-700"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </span>
              ))}
              {contact.tags.length === 0 && !editingTags && (
                <span className="text-sm text-slate-400">No tags</span>
              )}
              {editingTags && (
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={newTag}
                    onChange={(e) => setNewTag(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && addTag()}
                    placeholder="Add tag..."
                    className="rounded-lg border border-slate-300 px-2 py-1 text-sm"
                  />
                  <button
                    onClick={addTag}
                    className="rounded bg-[#1B2A4A] p-1 text-white"
                  >
                    <Check className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* AI Call Script (shown when generated) */}
          {callScript && (
            <div className="rounded-xl border border-[#C9A84C]/30 bg-[#C9A84C]/5 p-6">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-lg font-semibold text-[#1B2A4A]">
                  <Sparkles className="h-5 w-5 text-[#C9A84C]" />
                  Call Script
                </h2>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-slate-400">AI-generated</span>
                  <button
                    onClick={() => navigator.clipboard.writeText(callScript.fullScript)}
                    className="rounded p-1 text-slate-400 hover:bg-white hover:text-slate-600"
                    title="Copy to clipboard"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div className="space-y-4 text-sm">
                {callScript.opening && (
                  <ScriptSection label="Opening" content={callScript.opening} />
                )}
                {callScript.discovery && (
                  <ScriptSection label="Discovery Questions" content={callScript.discovery} />
                )}
                {callScript.valueProposition && (
                  <ScriptSection label="Value Proposition" content={callScript.valueProposition} />
                )}
                {callScript.close && (
                  <ScriptSection label="Close" content={callScript.close} />
                )}
              </div>
            </div>
          )}
        </div>

        {/* SIDEBAR */}
        <div className="space-y-4">
          {/* Assigned Agent */}
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <p className="mb-2 text-sm font-medium text-slate-700">
              Assigned Agent
            </p>
            <p className="text-sm text-slate-900">
              {contact.agent
                ? `${contact.agent.first_name} ${contact.agent.last_name}`
                : "Unassigned"}
            </p>
          </div>

          {/* Export / Admin actions */}
          <div className="space-y-2">
            {isAdmin && (
              <button
                onClick={exportToEmailList}
                className="flex w-full items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-4 w-4" />
                Export to Email List
              </button>
            )}
            {isAdmin && (
              <button
                onClick={exportToPostcardList}
                className="flex w-full items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
              >
                <Edit3 className="h-4 w-4" />
                Export to Postcard List
              </button>
            )}
            {isAdmin && (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setShowDeleteConfirm(true);
                }}
                className="flex w-full items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-100"
              >
                <Trash2 className="h-4 w-4" />
                Delete Contact
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 7. Activity Timeline — collapsible, grouped by month */}
      <ActivityTimeline
        events={events}
        contextNotes={contextNotes}
        eventsLoading={eventsLoading}
        isAdmin={isAdmin}
        timelineOpen={timelineOpen}
        setTimelineOpen={setTimelineOpen}
        expandedMonths={expandedMonths}
        setExpandedMonths={setExpandedMonths}
        toggleContextNote={toggleContextNote}
      />

      {/* FULL SCREEN "Note to Nat" Modal */}
      {showNoteModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4">
          <div className="flex h-full w-full max-w-2xl flex-col rounded-xl bg-white shadow-2xl sm:h-auto sm:max-h-[80vh]">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-lg font-semibold text-[#1B2A4A]">Note to Nat</h3>
              <button
                onClick={() => { setShowNoteModal(false); setNewContextNote(""); }}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 p-6">
              <textarea
                value={newContextNote}
                onChange={(e) => setNewContextNote(e.target.value)}
                placeholder="Tell Nat what you learned about this contact..."
                rows={8}
                className="h-full min-h-[200px] w-full resize-y rounded-lg border border-slate-300 px-4 py-3 text-base focus:border-[#1B2A4A] focus:outline-none"
                autoFocus
              />
            </div>
            <div className="flex justify-end gap-3 border-t border-slate-200 px-6 py-4">
              <button
                onClick={() => { setShowNoteModal(false); setNewContextNote(""); }}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={addContextNote}
                disabled={!newContextNote.trim()}
                className="rounded-lg bg-[#1B2A4A] px-4 py-2 text-sm font-medium text-white hover:bg-[#1B2A4A]/90 disabled:opacity-50"
              >
                Save Note
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && contact && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50"
          onClick={() => setShowDeleteConfirm(false)}
        >
          <div
            className="w-full max-w-sm rounded-xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-red-600">Delete Contact</h3>
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mb-4 text-sm text-slate-600">
              Are you sure you want to delete{" "}
              <span className="font-semibold">
                {contact.first_name} {contact.last_name}
              </span>
              ? This action will be logged and other admins will be notified.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteContact}
                disabled={deleteLoading}
                className="flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deleteLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Log Agent Contact Modal */}
      {showLogModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">
                Log Agent Contact
              </h3>
              <button
                onClick={() => { setShowLogModal(false); setLogNote(""); }}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mb-3 text-sm text-slate-600">
              Record a contact with {contact.first_name} {contact.last_name}.
              Add an optional note about the interaction.
            </p>
            <textarea
              value={logNote}
              onChange={(e) => setLogNote(e.target.value)}
              placeholder="Optional: what was discussed? (e.g., Not selling, renovating kitchen)"
              rows={4}
              className="mb-4 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1B2A4A] focus:outline-none"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => { setShowLogModal(false); setLogNote(""); }}
                className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                onClick={logAgentContact}
                disabled={logLoading}
                className="flex items-center gap-2 rounded-lg bg-[#1B2A4A] px-4 py-2 text-sm text-white hover:bg-[#1B2A4A]/90 disabled:opacity-50"
              >
                {logLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                Log Contact
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

type TimelineItem = {
  type: "event";
  date: Date;
  event: ContactEvent;
} | {
  type: "note";
  date: Date;
  note: ContextNote;
};

function groupByMonth(items: TimelineItem[]): { key: string; label: string; items: TimelineItem[] }[] {
  const groups = new Map<string, { label: string; items: TimelineItem[] }>();
  for (const item of items) {
    const key = `${item.date.getFullYear()}-${String(item.date.getMonth()).padStart(2, "0")}`;
    const label = item.date.toLocaleDateString("en-US", { month: "long", year: "numeric" });
    if (!groups.has(key)) {
      groups.set(key, { label, items: [] });
    }
    groups.get(key)!.items.push(item);
  }
  // Sort groups by key descending (most recent first)
  return Array.from(groups.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([key, val]) => ({ key, ...val }));
}

function ActivityTimeline({
  events,
  contextNotes,
  eventsLoading,
  isAdmin,
  timelineOpen,
  setTimelineOpen,
  expandedMonths,
  setExpandedMonths,
  toggleContextNote,
}: {
  events: ContactEvent[];
  contextNotes: ContextNote[];
  eventsLoading: boolean;
  isAdmin: boolean;
  timelineOpen: boolean;
  setTimelineOpen: (open: boolean) => void;
  expandedMonths: Set<string>;
  setExpandedMonths: (s: Set<string>) => void;
  toggleContextNote: (noteId: string, currentActive: boolean) => void;
}) {
  // Merge events and active context notes into a unified sorted list
  const allItems: TimelineItem[] = [
    ...contextNotes
      .filter((n) => n.is_active)
      .map((note): TimelineItem => ({
        type: "note",
        date: new Date(note.created_at),
        note,
      })),
    ...events.map((event): TimelineItem => ({
      type: "event",
      date: new Date(event.created_at),
      event,
    })),
  ].sort((a, b) => b.date.getTime() - a.date.getTime());

  const totalCount = allItems.length;
  const monthGroups = groupByMonth(allItems);

  const toggleMonth = (key: string) => {
    const next = new Set(expandedMonths);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
    }
    setExpandedMonths(next);
  };

  const handleOpenTimeline = () => {
    if (!timelineOpen && monthGroups.length > 0) {
      // Auto-expand the most recent month
      setExpandedMonths(new Set([monthGroups[0].key]));
    }
    setTimelineOpen(!timelineOpen);
  };

  return (
    <div className="mt-6 rounded-xl border border-slate-200 bg-white">
      {/* Collapsible header */}
      <button
        onClick={handleOpenTimeline}
        className="flex w-full items-center justify-between px-6 py-4"
      >
        <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
          <Clock className="h-5 w-5 text-slate-400" />
          Activity Timeline
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-normal text-slate-500">
            {eventsLoading ? "..." : totalCount}
          </span>
        </h2>
        <ChevronDown
          className={`h-5 w-5 text-slate-400 transition-transform ${timelineOpen ? "rotate-180" : ""}`}
        />
      </button>

      {/* Expanded content */}
      {timelineOpen && (
        <div className="border-t border-slate-100 px-6 pb-6">
          {eventsLoading ? (
            <p className="pt-4 text-sm text-slate-400">Loading activity...</p>
          ) : totalCount === 0 ? (
            <p className="pt-4 text-sm text-slate-400">No activity recorded yet.</p>
          ) : (
            <div className="space-y-2 pt-2">
              {monthGroups.map((group, idx) => {
                const isExpanded = expandedMonths.has(group.key);
                return (
                  <div key={group.key}>
                    <button
                      onClick={() => toggleMonth(group.key)}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-slate-50"
                    >
                      <ChevronDown
                        className={`h-4 w-4 text-slate-400 transition-transform ${isExpanded ? "rotate-180" : ""}`}
                      />
                      <span className="text-sm font-medium text-slate-700">
                        {group.label}
                      </span>
                      <span className="text-xs text-slate-400">
                        ({group.items.length})
                      </span>
                    </button>
                    {isExpanded && (
                      <div className="ml-3 space-y-3 pb-2 pl-3">
                        {group.items.map((item) =>
                          item.type === "note" ? (
                            <NoteToNatEvent
                              key={`note-${item.note.id}`}
                              note={item.note}
                              isAdmin={isAdmin}
                              toggleContextNote={toggleContextNote}
                            />
                          ) : (
                            <TimelineEvent key={item.event.id} event={item.event} />
                          )
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function NoteToNatEvent({
  note,
  isAdmin,
  toggleContextNote,
}: {
  note: ContextNote;
  isAdmin: boolean;
  toggleContextNote: (noteId: string, currentActive: boolean) => void;
}) {
  return (
    <div className="flex gap-3 rounded-lg border border-amber-200 bg-amber-50/50 p-3">
      <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-200">
        <MessageSquare className="h-3.5 w-3.5 text-amber-700" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-amber-900">{note.note}</p>
        <div className="mt-1 flex items-center gap-2">
          <p className="text-xs text-amber-600">
            {new Date(note.created_at).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
            })}
            {" "}· Note to Nat
          </p>
          {isAdmin && (
            <button
              onClick={() => toggleContextNote(note.id, note.is_active)}
              className="text-xs text-amber-500 hover:text-amber-700"
            >
              Deactivate
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
  sub,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="flex items-start gap-2">
      <Icon className="mt-0.5 h-4 w-4 text-slate-400" />
      <div>
        <p className="text-xs text-slate-500">{label}</p>
        <p className="text-sm font-medium text-slate-900">{value}</p>
        {sub && <p className="text-xs text-slate-500">{sub}</p>}
      </div>
    </div>
  );
}

function renderSimpleMarkdown(text: string): React.ReactNode[] {
  return text.split("\n").map((line, i) => {
    const h3 = line.match(/^###\s+(.+)/);
    if (h3) return <h4 key={i} className="mt-2 font-semibold text-slate-800">{h3[1]}</h4>;
    const h2 = line.match(/^##\s+(.+)/);
    if (h2) return <h3 key={i} className="mt-2 text-base font-semibold text-slate-900">{h2[1]}</h3>;
    const h1 = line.match(/^#\s+(.+)/);
    if (h1) return <h2 key={i} className="mt-2 text-lg font-bold text-slate-900">{h1[1]}</h2>;
    const bullet = line.match(/^[-*]\s+(.+)/);
    if (bullet) return <li key={i} className="ml-4 list-disc">{applyInline(bullet[1])}</li>;
    const numbered = line.match(/^\d+\.\s+(.+)/);
    if (numbered) return <li key={i} className="ml-4 list-decimal">{applyInline(numbered[1])}</li>;
    if (line.trim() === "") return <br key={i} />;
    return <p key={i}>{applyInline(line)}</p>;
  });
}

function applyInline(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  if (parts.length === 1) return text;
  return parts.map((part, i) => {
    const bold = part.match(/^\*\*(.+)\*\*$/);
    if (bold) return <strong key={i}>{bold[1]}</strong>;
    return part;
  });
}

function ScriptSection({ label, content }: { label: string; content: string }) {
  return (
    <div>
      <p className="mb-1 text-xs font-bold uppercase tracking-wider text-[#1B2A4A]">{label}</p>
      <div className="space-y-1 text-slate-700">{renderSimpleMarkdown(content)}</div>
    </div>
  );
}

function formatEventLabel(event: ContactEvent): string {
  switch (event.event_type) {
    case "stage_change":
      return `Stage changed from ${formatValue(event.old_value)} to ${formatValue(event.new_value)}`;
    case "temperature_change":
      return `Temperature changed from ${formatValue(event.old_value)} to ${formatValue(event.new_value)}`;
    case "score_change":
      return `Score changed from ${formatValue(event.old_value)} to ${formatValue(event.new_value)}`;
    case "assignment_change":
      return event.old_value
        ? `Reassigned agent`
        : `Agent assigned`;
    case "tag_change":
      return `Tags updated`;
    case "agent_contact":
      return "Agent contact logged";
    case "field_change":
      return `${(event.field_name ?? "field").replace(/_/g, " ")} updated`;
    default:
      return String(event.event_type).replace(/_/g, " ");
  }
}

function formatValue(val: unknown): string {
  if (val === null || val === undefined) return "none";
  const s = typeof val === "string" ? val : JSON.stringify(val);
  return s.replace(/^"|"$/g, "");
}

function eventIcon(type: string) {
  switch (type) {
    case "agent_contact":
      return <PhoneCall className="h-3.5 w-3.5 text-green-600" />;
    case "stage_change":
      return <ArrowLeft className="h-3.5 w-3.5 rotate-180 text-blue-600" />;
    case "temperature_change":
      return <Sparkles className="h-3.5 w-3.5 text-orange-500" />;
    default:
      return <Edit3 className="h-3.5 w-3.5 text-slate-400" />;
  }
}

function TimelineEvent({ event }: { event: ContactEvent }) {
  const note = (event.metadata as Record<string, unknown>)?.note as string | undefined;
  return (
    <div className="flex gap-3 border-l-2 border-slate-200 pl-4">
      <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100">
        {eventIcon(event.event_type)}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm text-slate-800">{formatEventLabel(event)}</p>
        {note && (
          <p className="mt-0.5 flex items-start gap-1 text-sm text-slate-600">
            <MessageSquare className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" />
            {note}
          </p>
        )}
        <p className="mt-0.5 text-xs text-slate-400">
          {new Date(event.created_at).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit",
          })}
          {event.actor_type === "agent" && event.actor_id && event.actor_id !== "system" && (
            <span> · by agent</span>
          )}
        </p>
      </div>
    </div>
  );
}

function EngagementRow({
  label,
  value,
}: {
  label: string;
  value: string | null;
}) {
  return (
    <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
      <span className="text-slate-600">{label}</span>
      <span className={value ? "font-medium text-slate-900" : "text-slate-400"}>
        {value
          ? new Date(value).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
            })
          : "—"}
      </span>
    </div>
  );
}
