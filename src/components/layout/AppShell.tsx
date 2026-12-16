"use client";

/*
 * Module: AppShell
 * Purpose: the sidebar, the top bar and the mobile tab bar.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * Pinned to the viewport with h-screen overflow-hidden so the document never
 * scrolls and main is the only scrollable region - same reason as the portals,
 * which is that a wide table should scroll itself and not the page. The mobile
 * tab bar replaces the sidebar outright rather than collapsing it, because this
 * one gets installed to a home screen and a sheet is one tap too many.
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CloudOff,
  Grid2x2,
  HardDriveDownload,
  LayoutDashboard,
  ListTree,
  Users,
  Wallet,
  LogOut,
  RefreshCw,
} from "lucide-react";
import { usePlan } from "@/lib/plan-store";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/primitives";
import { AnnoMark } from "@/components/AnnoMark";
import { Assistant } from "@/components/Assistant";
import { Reminders } from "@/components/patterns/NotifyCard";
import { InstallPrompt } from "@/components/patterns/InstallPrompt";

const NAV = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/year", label: "The year", icon: Grid2x2 },
  { href: "/all", label: "Everything", icon: ListTree },
  { href: "/money", label: "Money", icon: Wallet },
  { href: "/shared", label: "Sharing", icon: Users },
  { href: "/storage", label: "Storage", icon: HardDriveDownload },
];

function SyncBadge() {
  const { sync, lastSaved, mode } = usePlan();
  const word =
    sync === "saving"
      ? "Saving"
      : sync === "error"
        ? "Not saved"
        : lastSaved
          ? "Saved"
          : mode === "drive"
            ? "Drive"
            : "On this device";

  const hex = sync === "error" ? "#E11D48" : sync === "saving" ? "#E39E09" : "#10B981";

  return (
    <span className="flex items-center gap-2 text-[12px] font-medium text-white/70">
      {mode === "drive" ? (
        <span
          className={cn("h-1.5 w-1.5 rounded-full", sync === "saving" && "yp-pulse")}
          style={{ backgroundColor: hex }}
        />
      ) : (
        <CloudOff size={13} className="text-white/50" />
      )}
      {word}
    </span>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { account, year, years, openYear, signOut, refresh, sync, mode } = usePlan();

  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      {/* sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col bg-[#1A2E5A] lg:flex">
        <div className="flex h-16 items-center gap-2.5 px-5">
          <span className="text-white"><AnnoMark size={28} plate={false} /></span>
          <span className="text-[15px] font-bold tracking-tight text-white">Anno</span>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-3">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-semibold transition-colors",
                active(href)
                  ? "bg-white/12 text-white"
                  : "text-white/60 hover:bg-white/8 hover:text-white",
              )}
            >
              <Icon size={17} />
              {label}
            </Link>
          ))}
        </nav>

        <div className="border-t border-white/10 p-3">
          {account ? (
            <div className="flex items-center gap-2.5 px-2 py-1.5">
              <div className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full bg-white/15 text-[11px] font-bold text-white">
                {account.picture ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={account.picture} alt="" className="h-full w-full object-cover" />
                ) : (
                  initials(account.name)
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12px] font-semibold text-white">{account.name}</div>
                <div className="truncate text-[11px] text-white/50">{account.email}</div>
              </div>
              <button
                type="button"
                onClick={signOut}
                aria-label="Sign out"
                className="rounded-lg p-1.5 text-white/50 transition-colors hover:bg-white/10 hover:text-white"
              >
                <LogOut size={15} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={signOut}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-[12px] font-semibold text-white/60 hover:bg-white/8 hover:text-white"
            >
              <LogOut size={15} /> Leave the demo
            </button>
          )}
        </div>
      </aside>

      {/* content column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center gap-3 bg-[#1A2E5A] px-4 lg:bg-white lg:px-6 lg:shadow-sm">
          <div className="flex items-center gap-2.5 lg:hidden">
            <span className="text-white"><AnnoMark size={26} plate={false} /></span>
            <span className="text-[15px] font-bold tracking-tight text-white">Anno</span>
          </div>

          <div className="ml-auto flex items-center gap-3">
            <div className="lg:hidden">
              <SyncBadge />
            </div>
            <div className="hidden items-center gap-3 lg:flex">
              <span className="flex items-center gap-2 text-[12px] font-medium text-slate-500">
                <span
                  className={cn("h-1.5 w-1.5 rounded-full", sync === "saving" && "yp-pulse")}
                  style={{
                    backgroundColor:
                      sync === "error" ? "#E11D48" : sync === "saving" ? "#E39E09" : "#10B981",
                  }}
                />
                {mode === "drive" ? "Google Drive" : "This device"}
              </span>
              <button
                type="button"
                onClick={() => void refresh()}
                aria-label="Refresh"
                className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-[#1A2E5A]"
              >
                <RefreshCw size={15} className={cn(sync === "saving" && "animate-spin")} />
              </button>
            </div>

            <Select
              aria-label="Year"
              value={year}
              onChange={(e) => void openYear(Number(e.target.value))}
              className="h-9 w-24 border-white/20 bg-white/10 text-white lg:border-primary/20 lg:bg-white lg:text-slate-700"
            >
              {years.map((y) => (
                <option key={y} value={y} className="text-slate-800">
                  {y}
                </option>
              ))}
            </Select>
          </div>
        </header>

        <main className="min-w-0 flex-1 overflow-y-auto pb-20 lg:pb-0">
          <div className="mx-auto max-w-[1180px] space-y-5 p-4 sm:p-6">
            <InstallPrompt />
            {children}
          </div>
        </main>
      </div>

      <Assistant />
      <Reminders />

      {/* mobile tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        <div className="flex">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex flex-1 flex-col items-center gap-1 py-2.5 text-[10px] font-semibold",
                active(href) ? "text-[#1A2E5A]" : "text-slate-400",
              )}
            >
              <Icon size={19} />
              {label}
            </Link>
          ))}
        </div>
      </nav>
    </div>
  );
}
