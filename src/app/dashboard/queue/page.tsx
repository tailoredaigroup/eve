"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Mail,
  Phone,
  MessageSquare,
  Send,
  Copy,
  SkipForward,
  CheckCircle,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Calendar,
  Flame,
  ThermometerSun,
  Snowflake,
} from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { QueueOnboarding } from "@/components/queue/onboarding";

interface Contact {
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  community: string | null;
  ncc_composite_score: number | null;
  lead_temperature: string | null;
}

interface DailyAction {
  id: string;
  action_type: string;
  priority: string;
  trigger_reason: string;
  context_summary: string;
  message_subject: string | null;
  message_body: string;
  message_tone: string;
  status: string;
  skip_reason: string | null;
  error_message: string | null;
  sent_at: string | null;
  batch_date: string;
  contact: Contact;
}

interface QueueStats {
  total: number;
  urgent: number;
  pending: number;
  completed: number;
  skipped: number;
}

const SKIP_REASONS = [
  "Not relevant",
  "Bad timing",
  "Already contacted",
  "Remove from queue",
];

const tempIcon: Record<string, typeof Flame> = {
  hot: Flame, warm: ThermometerSun, cool: Snowflake, cold: Snowflake,
};
const tempColor: Record<string, string> = {
  hot: "text-red-500", warm: "text-orange-500", cool: "text-blue-400", cold: "text-blue-600",
};
const actionIcon: Record<string, typeof Mail> = {
  email: Mail, call: Phone, text: MessageSquare,
};

export default function QueuePage() {
  const { toast } = useToast();
  const [actions, setActions] = useState<DailyAction[]>([]);
  const [stats, setStats] = useState<QueueStats | null>(null);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editedBodies, setEditedBodies] = useState<Record<string, string>>({});
  const [sending, setSending] = useState<string | null>(null);
  const [showSkipMenu, setShowSkipMenu] = useState<string | null>(null);

  const fetchQueue = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/queue?date=${date}`);
      if (!res.ok) throw new Error("Failed to load queue");
      const data = await res.json();
      setActions(data.actions ?? []);
      setStats(data.stats ?? null);
    } catch {
      setActions([]);
      setStats(null);
    }
    setLoading(false);
  }, [date]);

  useEffect(() => { fetchQueue(); }, [fetchQueue]);

  // Close skip menu on outside click
  useEffect(() => {
    function handleClick() { setShowSkipMenu(null); }
    if (showSkipMenu) {
      document.addEventListener("click", handleClick);
      return () => document.removeEventListener("click", handleClick);
    }
  }, [showSkipMenu]);

  async function handleSend(action: DailyAction) {
    setSending(action.id);
    try {
      const editedBody = editedBodies[action.id];
      if (editedBody) {
        await fetch(`/api/queue/${action.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message_body: editedBody }),
        });
      }
      const res = await fetch(`/api/queue/${action.id}/send`, { method: "POST" });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error ?? "Send failed");
      }
      toast("Email sent successfully", "success");
      await fetchQueue();
    } catch (err) {
      toast(`Failed to send — ${(err as Error).message}`, "error");
    }
    setSending(null);
  }

  async function handleCopy(action: DailyAction) {
    const text = editedBodies[action.id] ?? action.message_body;
    const plain = text.replace(/<[^>]*>/g, "").replace(/\n{3,}/g, "\n\n");
    await navigator.clipboard.writeText(plain);
    await fetch(`/api/queue/${action.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "approved" }),
    });
    toast("Copied to clipboard", "info");
    await fetchQueue();
  }

  async function handleSkip(action: DailyAction, reason: string) {
    await fetch(`/api/queue/${action.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "skipped", skip_reason: reason }),
    });
    setShowSkipMenu(null);
    toast("Action skipped", "warning");
    await fetchQueue();
  }

  async function handleMarkCalled(action: DailyAction) {
    await fetch(`/api/queue/${action.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "sent" }),
    });
    toast("Marked as called", "success");
    await fetchQueue();
  }

  return (
    <div className="mx-auto max-w-3xl">
      {/* Header */}
      <div className="mb-4 flex flex-col gap-3 sm:mb-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-[#1B2A4A] sm:text-2xl">Daily Queue</h1>
          {stats && (
            <p className="mt-0.5 text-sm text-slate-500">
              {stats.total} actions
              {stats.urgent > 0 && (
                <span className="font-semibold text-red-600"> &middot; {stats.urgent} urgent</span>
              )}
              {" "}&middot; {stats.completed} done &middot; {stats.pending} pending
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-slate-400" />
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-base text-slate-900"
          />
        </div>
      </div>

      {/* Onboarding */}
      {!loading && <QueueOnboarding hasActions={actions.length > 0} />}

      {/* Loading */}
      {loading && (
        <div className="py-20 text-center text-slate-400">Loading queue...</div>
      )}

      {/* Empty state */}
      {!loading && actions.length === 0 && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-8 text-center sm:p-12">
          <CheckCircle className="mx-auto h-12 w-12 text-green-400" />
          <p className="mt-4 text-lg font-medium text-slate-700">All caught up!</p>
          <p className="mt-1 text-sm text-slate-500">
            No actions for {date}. Check back tomorrow morning.
          </p>
          <a
            href="/dashboard"
            className="mt-4 inline-block text-sm font-medium text-[#C9A84C] hover:underline"
          >
            Open Dashboard &rarr;
          </a>
        </div>
      )}

      {/* Action cards */}
      {!loading && actions.length > 0 && (
        <div className="mt-4 space-y-3">
          {actions.map((action) => {
            const isExpanded = expandedId === action.id;
            const isDone = ["sent", "approved", "skipped"].includes(action.status);
            const isFailed = action.status === "failed";
            const TempIcon = tempIcon[action.contact.lead_temperature ?? ""] ?? Snowflake;
            const ActionIcon = actionIcon[action.action_type] ?? Mail;

            return (
              <div
                key={action.id}
                className={`rounded-xl border bg-white transition-shadow ${
                  isDone
                    ? "border-slate-100 opacity-60"
                    : isFailed
                    ? "border-red-200 shadow-sm"
                    : action.priority === "urgent"
                    ? "border-red-200 shadow-md"
                    : "border-slate-200 shadow-sm"
                }`}
              >
                {/* Card header */}
                <button
                  className="flex w-full items-start gap-2 p-3 text-left sm:gap-3 sm:p-4"
                  onClick={() => setExpandedId(isExpanded ? null : action.id)}
                >
                  {/* Action type icon */}
                  <div className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg sm:h-9 sm:w-9 ${
                    action.priority === "urgent" ? "bg-red-50" : "bg-slate-50"
                  }`}>
                    <ActionIcon className={`h-4 w-4 ${
                      action.priority === "urgent" ? "text-red-500" : "text-slate-500"
                    }`} />
                  </div>

                  {/* Content */}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                      {action.priority === "urgent" && (
                        <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-red-700">
                          Urgent
                        </span>
                      )}
                      <span className="font-semibold text-slate-900 text-sm sm:text-base">
                        {action.contact.first_name} {action.contact.last_name}
                      </span>
                      {action.contact.community && (
                        <span className="hidden text-xs text-slate-400 sm:inline">
                          {action.contact.community}
                        </span>
                      )}
                      <TempIcon className={`h-3.5 w-3.5 ${tempColor[action.contact.lead_temperature ?? ""]}`} />
                      {action.contact.ncc_composite_score !== null && (
                        <span className="text-xs font-medium text-slate-500">
                          {action.contact.ncc_composite_score}
                        </span>
                      )}
                      {isDone && (
                        <span className={`text-xs ${
                          action.status === "sent" || action.status === "approved"
                            ? "text-green-600" : "text-slate-400"
                        }`}>
                          {action.status === "sent" ? "Sent" : action.status === "approved" ? "Copied" : "Skipped"}
                        </span>
                      )}
                      {isFailed && <span className="text-xs text-red-600">Failed</span>}
                    </div>
                    <p className="mt-0.5 text-xs font-medium text-slate-700 sm:text-sm">
                      {action.trigger_reason}
                    </p>
                    {/* Community on mobile — below trigger reason */}
                    {action.contact.community && (
                      <span className="text-xs text-slate-400 sm:hidden">
                        {action.contact.community}
                      </span>
                    )}
                    <p className="mt-1 line-clamp-2 text-xs text-slate-500">
                      {action.context_summary}
                    </p>
                  </div>

                  {/* Expand arrow */}
                  {isExpanded ? (
                    <ChevronUp className="mt-1 h-4 w-4 shrink-0 text-slate-400" />
                  ) : (
                    <ChevronDown className="mt-1 h-4 w-4 shrink-0 text-slate-400" />
                  )}
                </button>

                {/* Expanded detail */}
                {isExpanded && (
                  <div className="border-t border-slate-100 px-3 pb-3 pt-3 sm:px-4 sm:pb-4">
                    {/* Subject */}
                    {action.message_subject && (
                      <p className="mb-2 text-sm font-medium text-slate-700">
                        Subject: {action.message_subject}
                      </p>
                    )}

                    {/* Editable message */}
                    <textarea
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700 focus:border-[#C9A84C] focus:outline-none focus:ring-1 focus:ring-[#C9A84C]"
                      rows={action.action_type === "text" ? 3 : 8}
                      value={editedBodies[action.id] ?? action.message_body}
                      onChange={(e) =>
                        setEditedBodies((prev) => ({ ...prev, [action.id]: e.target.value }))
                      }
                      disabled={isDone}
                    />

                    {/* Error */}
                    {isFailed && action.error_message && (
                      <div className="mt-2 flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        <span className="text-xs sm:text-sm">{action.error_message}</span>
                      </div>
                    )}

                    {/* Action buttons — stack on mobile, row on desktop */}
                    {!isDone && (
                      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                        {action.action_type === "email" && (
                          <button
                            onClick={() => handleSend(action)}
                            disabled={sending === action.id}
                            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-green-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-green-700 disabled:opacity-50 sm:min-h-0 sm:py-2"
                          >
                            <Send className="h-4 w-4" />
                            {sending === action.id ? "Sending..." : "Send Email"}
                          </button>
                        )}

                        {action.action_type === "call" && (
                          <button
                            onClick={() => handleMarkCalled(action)}
                            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-green-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-green-700 sm:min-h-0 sm:py-2"
                          >
                            <CheckCircle className="h-4 w-4" />
                            Mark Called
                          </button>
                        )}

                        <button
                          onClick={() => handleCopy(action)}
                          className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-[#1B2A4A] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#253a60] sm:min-h-0 sm:py-2"
                        >
                          <Copy className="h-4 w-4" />
                          Copy to Clipboard
                        </button>

                        {/* Skip — relative to this container for proper positioning */}
                        <div className="relative sm:ml-auto">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setShowSkipMenu(showSkipMenu === action.id ? null : action.id);
                            }}
                            className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2.5 text-sm text-slate-600 transition-colors hover:bg-slate-50 sm:min-h-0 sm:w-auto sm:py-2"
                          >
                            <SkipForward className="h-4 w-4" />
                            Skip
                          </button>
                          {showSkipMenu === action.id && (
                            <div className="absolute bottom-full right-0 z-10 mb-1 w-48 rounded-lg border border-slate-200 bg-white py-1 shadow-lg sm:bottom-auto sm:top-full sm:mt-1">
                              {SKIP_REASONS.map((reason) => (
                                <button
                                  key={reason}
                                  onClick={() => handleSkip(action, reason)}
                                  className="block w-full min-h-[44px] px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 sm:min-h-0"
                                >
                                  {reason}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Retry for failed */}
                    {isFailed && action.action_type === "email" && (
                      <div className="mt-3">
                        <button
                          onClick={() => handleSend(action)}
                          disabled={sending === action.id}
                          className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-red-700 disabled:opacity-50 sm:min-h-0 sm:py-2"
                        >
                          <Send className="h-4 w-4" />
                          {sending === action.id ? "Retrying..." : "Retry Send"}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Bottom stats bar */}
      {stats && stats.total > 0 && (
        <div className="sticky bottom-0 mt-4 flex items-center justify-center gap-3 rounded-lg bg-white/90 px-4 py-3 text-xs text-slate-500 shadow-sm backdrop-blur sm:gap-4 sm:py-2 sm:shadow-none sm:bg-transparent">
          <span>{stats.total} actions</span>
          <span>&middot;</span>
          <span className="text-green-600">{stats.completed} done</span>
          <span>&middot;</span>
          <span>{stats.pending} pending</span>
          <span>&middot;</span>
          <span>{stats.skipped} skipped</span>
        </div>
      )}
    </div>
  );
}
