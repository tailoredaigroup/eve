"use client";

import { useState, useEffect } from "react";
import { ListChecks, ArrowRight } from "lucide-react";

const ONBOARDING_KEY = "ncc-queue-onboarded";

export function QueueOnboarding({ hasActions }: { hasActions: boolean }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const dismissed = localStorage.getItem(ONBOARDING_KEY);
    if (!dismissed) setShow(true);
  }, []);

  function dismiss() {
    localStorage.setItem(ONBOARDING_KEY, "true");
    setShow(false);
  }

  if (!show) return null;

  return (
    <div className="rounded-xl border border-[#C9A84C]/30 bg-gradient-to-br from-[#1B2A4A] to-[#253a60] p-6 text-white sm:p-8">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#C9A84C]/20">
          <ListChecks className="h-5 w-5 text-[#C9A84C]" />
        </div>
        <h2 className="text-lg font-bold sm:text-xl">Welcome to the NCC Clearinghouse</h2>
      </div>

      <div className="mt-4 space-y-3 text-sm leading-relaxed text-slate-200 sm:text-base">
        <p className="flex items-start gap-2">
          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#C9A84C]/20 text-xs font-bold text-[#C9A84C]">1</span>
          Every morning, we analyze your contacts and build a prioritized action list.
        </p>
        <p className="flex items-start gap-2">
          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#C9A84C]/20 text-xs font-bold text-[#C9A84C]">2</span>
          Review each card — see who to contact, why, and the ready-made message.
        </p>
        <p className="flex items-start gap-2">
          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#C9A84C]/20 text-xs font-bold text-[#C9A84C]">3</span>
          Hit <strong>Send</strong>, <strong>Copy</strong>, or <strong>Skip</strong>. 15 minutes and you're done.
        </p>
      </div>

      {!hasActions && (
        <p className="mt-4 rounded-lg bg-white/10 px-4 py-2 text-sm text-slate-300">
          Your first morning briefing will appear tomorrow. In the meantime, explore your contacts and dashboard.
        </p>
      )}

      <button
        onClick={dismiss}
        className="mt-5 flex items-center gap-2 rounded-lg bg-[#C9A84C] px-5 py-2.5 text-sm font-semibold text-[#1B2A4A] transition-colors hover:bg-[#d4b35a]"
      >
        Got it
        <ArrowRight className="h-4 w-4" />
      </button>
    </div>
  );
}
