"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/db/supabase-browser";
import {
  LayoutDashboard,
  Users,
  Upload,
  Route,
  Settings,
  Sparkles,
  LogOut,
  ListChecks,
  Menu,
  X,
} from "lucide-react";
import { useState } from "react";
import { NccLogo } from "@/components/ui/ncc-logo";

const navigation = [
  { name: "Queue", href: "/dashboard/queue", icon: ListChecks },
  { name: "Contacts", href: "/dashboard/contacts", icon: Users },
  { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { name: "Import", href: "/dashboard/import", icon: Upload },
  { name: "Routing", href: "/dashboard/routing", icon: Route },
  { name: "Ask Nat", href: "/dashboard/ai", icon: Sparkles },
  { name: "Settings", href: "/dashboard/settings", icon: Settings },
];

// Bottom nav on mobile — only the 4 most important items
const mobileNav = [
  { name: "Queue", href: "/dashboard/queue", icon: ListChecks },
  { name: "Contacts", href: "/dashboard/contacts", icon: Users },
  { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { name: "More", href: "#menu", icon: Menu },
];

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  async function handleSignOut() {
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <>
      {/* Desktop sidebar — hidden on mobile */}
      <aside className="hidden h-full w-64 flex-col border-r border-slate-200 bg-white sm:flex">
        {/* Logo */}
        <div className="flex h-16 items-center gap-2 border-b border-slate-200 px-6">
          <NccLogo size={52} />
          <div>
            <p className="text-sm font-semibold text-[#1B2A4A]">NCC Clearinghouse</p>
            <p className="text-xs text-slate-500">Data Operations</p>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 space-y-1 px-3 py-4">
          {navigation.map((item) => {
            const isActive =
              item.href === "/dashboard"
                ? pathname === "/dashboard"
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.name}
                href={item.href}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-[#1B2A4A] text-white"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <item.icon className="h-5 w-5 flex-shrink-0" />
                {item.name}
              </Link>
            );
          })}
        </nav>

        {/* Sign out */}
        <div className="border-t border-slate-200 p-4">
          <button
            onClick={handleSignOut}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <LogOut className="h-5 w-5 flex-shrink-0" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile bottom nav */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 flex border-t border-slate-200 bg-white sm:hidden">
        {mobileNav.map((item) => {
          if (item.href === "#menu") {
            return (
              <button
                key="menu"
                onClick={() => setMobileMenuOpen(true)}
                className="flex flex-1 flex-col items-center gap-0.5 py-2 text-[10px] font-medium text-slate-500"
              >
                <item.icon className="h-5 w-5" />
                {item.name}
              </button>
            );
          }

          const isActive =
            item.href === "/dashboard"
              ? pathname === "/dashboard"
              : pathname.startsWith(item.href);

          return (
            <Link
              key={item.name}
              href={item.href}
              className={`flex flex-1 flex-col items-center gap-0.5 py-2 text-[10px] font-medium ${
                isActive ? "text-[#1B2A4A]" : "text-slate-500"
              }`}
            >
              <item.icon className={`h-5 w-5 ${isActive ? "text-[#C9A84C]" : ""}`} />
              {item.name}
            </Link>
          );
        })}
      </nav>

      {/* Mobile slide-out menu */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 sm:hidden">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          {/* Panel */}
          <div className="absolute bottom-0 left-0 right-0 rounded-t-2xl bg-white pb-8 pt-4 shadow-xl">
            <div className="mb-2 flex items-center justify-between px-5">
              <span className="text-sm font-semibold text-slate-900">Menu</span>
              <button onClick={() => setMobileMenuOpen(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <nav className="space-y-1 px-3">
              {navigation.map((item) => {
                const isActive = pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.name}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium ${
                      isActive
                        ? "bg-[#1B2A4A] text-white"
                        : "text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <item.icon className="h-5 w-5" />
                    {item.name}
                  </Link>
                );
              })}
              <button
                onClick={() => { setMobileMenuOpen(false); handleSignOut(); }}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium text-red-600 hover:bg-red-50"
              >
                <LogOut className="h-5 w-5" />
                Sign out
              </button>
            </nav>
          </div>
        </div>
      )}
    </>
  );
}
