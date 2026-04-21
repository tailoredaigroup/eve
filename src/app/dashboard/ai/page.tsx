"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { Sparkles, Send, User, Loader2 } from "lucide-react";
import { TemperatureBadge } from "@/components/contacts/temperature-badge";
import { NccLogo } from "@/components/ui/ncc-logo";
import type { LeadTemperature } from "@/types";

interface Message {
  role: "user" | "assistant";
  content: string;
  contacts?: Array<{
    id: string;
    first_name: string;
    last_name: string;
    email: string | null;
    phone: string | null;
    community: string | null;
    ncc_composite_score: number | null;
    lead_temperature: LeadTemperature | null;
  }>;
  totalCount?: number;
  followUp?: string | null;
  aiGenerated?: boolean;
  evalResult?: { pass: boolean; reason: string | null; gate: string | null };
  toolsUsed?: string[];
}

export default function AskNccPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const sendMessage = useCallback(async () => {
    if (!input.trim() || loading) return;
    const question = input.trim();
    setInput("");

    const userMsg: Message = { role: "user", content: question };
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    try {
      const history = messages.map((m) => ({
        role: m.role as "user" | "assistant",
        content: m.content,
      }));

      const res = await fetch("/api/ai/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, history }),
      });

      const data = await res.json();

      if (data.error) {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: data.error, aiGenerated: false },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: data.answer,
            contacts: data.contacts,
            totalCount: data.totalCount,
            followUp: data.followUp,
            aiGenerated: data.aiGenerated,
            evalResult: data.evalResult,
            toolsUsed: data.toolsUsed,
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: "Something went wrong. Please try again." },
      ]);
    } finally {
      setLoading(false);
    }
  }, [input, loading, messages]);

  return (
    <div className="flex h-[calc(100vh-6rem)] flex-col">
      {/* Header */}
      <div className="mb-4">
        <h1 className="flex items-center gap-2 text-2xl font-bold text-[#1B2A4A]">
          <Sparkles className="h-6 w-6 text-[#C9A84C]" />
          Ask Nat
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Your AI assistant for NCC Clearinghouse
        </p>
      </div>

      {/* Chat area */}
      <div className="flex-1 overflow-y-auto rounded-xl border border-slate-200 bg-white p-4">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <div className="mb-4">
              <NccLogo size={160} />
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {[
                "Who should I call first today?",
                "Show me my hottest leads",
                "Anyone with high equity in Bluffton?",
              ].map((q) => (
                <button
                  key={q}
                  onClick={() => { setInput(q); }}
                  className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 shadow-sm transition-colors hover:border-[#1B2A4A] hover:bg-slate-50"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {messages.map((msg, i) => (
              <div
                key={i}
                className={`flex gap-3 ${msg.role === "user" ? "justify-end" : ""}`}
              >
                {msg.role === "assistant" && (
                  <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center">
                    <NccLogo size={32} />
                  </div>
                )}
                <div
                  className={`max-w-[80%] rounded-xl px-4 py-3 ${
                    msg.role === "user"
                      ? "bg-[#1B2A4A] text-white"
                      : "bg-slate-50 text-slate-700"
                  }`}
                >
                  <p className="whitespace-pre-wrap text-sm">{msg.content
                    .replace(/\*{1,3}([^*]+)\*{1,3}/g, '$1')
                    .replace(/^#{1,6}\s+/gm, '')
                    .replace(/^[-*+]\s+/gm, '- ')
                    .replace(/`([^`]+)`/g, '$1')
                    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
                  }</p>

                  {/* Contact results table */}
                  {msg.contacts && msg.contacts.length > 0 && (
                    <div className="mt-3 overflow-hidden rounded-lg border border-slate-200 bg-white">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50">
                          <tr>
                            <th className="px-3 py-1.5 text-left font-medium text-slate-600">Name</th>
                            <th className="px-3 py-1.5 text-left font-medium text-slate-600">Community</th>
                            <th className="px-3 py-1.5 text-center font-medium text-slate-600">Score</th>
                            <th className="px-3 py-1.5 text-center font-medium text-slate-600">Temp</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {msg.contacts.map((c) => (
                            <tr key={c.id} className="hover:bg-slate-50">
                              <td className="px-3 py-1.5">
                                <Link
                                  href={`/dashboard/contacts/${c.id}`}
                                  className="font-medium text-[#1B2A4A] hover:underline"
                                >
                                  {c.first_name} {c.last_name}
                                </Link>
                              </td>
                              <td className="px-3 py-1.5 text-slate-500">{c.community ?? "—"}</td>
                              <td className="px-3 py-1.5 text-center font-medium">{c.ncc_composite_score ?? "—"}</td>
                              <td className="px-3 py-1.5 text-center">
                                <TemperatureBadge temperature={c.lead_temperature} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {msg.totalCount && msg.totalCount > msg.contacts.length && (
                        <p className="border-t border-slate-100 px-3 py-1.5 text-xs text-slate-400">
                          Showing {msg.contacts.length} of {msg.totalCount} results
                        </p>
                      )}
                    </div>
                  )}

                  {/* Follow-up suggestion */}
                  {msg.followUp && (
                    <button
                      onClick={() => setInput(msg.followUp!)}
                      className="mt-2 rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs text-slate-600 hover:bg-slate-50"
                    >
                      {msg.followUp}
                    </button>
                  )}

                  {/* AI badge + eval gate info */}
                  {msg.aiGenerated && (
                    <div className="mt-1 flex items-center gap-2">
                      <p className="text-[10px] text-slate-400">AI-generated</p>
                      {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                        <p className="text-[10px] text-slate-400">
                          via {msg.toolsUsed.join(", ")}
                        </p>
                      )}
                      {msg.evalResult && !msg.evalResult.pass && (
                        <p className="text-[10px] text-amber-500">
                          Accuracy note: {msg.evalResult.reason}
                        </p>
                      )}
                    </div>
                  )}
                </div>
                {msg.role === "user" && (
                  <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-slate-200">
                    <User className="h-4 w-4 text-slate-600" />
                  </div>
                )}
              </div>
            ))}
            {loading && (
              <div className="flex gap-3">
                <div className="flex h-8 w-8 items-center justify-center">
                  <NccLogo size={32} />
                </div>
                <div className="rounded-xl bg-slate-50 px-4 py-3">
                  <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Input */}
      <div className="mt-3 flex gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && sendMessage()}
          placeholder="Ask Nat anything about your contacts..."
          className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 placeholder:text-slate-500 focus:border-[#1B2A4A] focus:outline-none focus:ring-1 focus:ring-[#1B2A4A]"
          disabled={loading}
        />
        <button
          onClick={sendMessage}
          disabled={!input.trim() || loading}
          className="rounded-xl bg-[#1B2A4A] px-4 py-3 text-white hover:bg-[#2a3d63] disabled:opacity-50"
        >
          <Send className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}
