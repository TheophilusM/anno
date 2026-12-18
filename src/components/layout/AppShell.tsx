"use client";

/*
 * Module: AppShell
 * Purpose: the rail, a thin top bar and the mobile tab bar.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * Pinned to the viewport with h-screen overflow-hidden so the document never
 * scrolls and main is the only scrollable region - a wide table should scroll
 * itself, not the page.
 *
 * The top bar carries the year, the save state and a refresh, and nothing
 * else. Everything that acts on what is on screen belongs in the page's own
 * actions panel, so the bar can stay thin and every item in it sits on one
 * centre line. The mobile tab bar replaces the rail outright rather than
 * collapsing it, because this gets installed to a home screen and a sheet is
 * one tap too many.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  CloudOff,
  Grid2x2,
  HelpCircle,
  ListTree,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Settings,
  Sun,
  Users,
  Wallet,
} from "lucide-react";
import { usePlan } from "@/lib/plan-store";
import { YearDialog } from "@/components/patterns/YearDialog";
import { initials } from "@/lib/format";
import { applyTheme, storedTheme, systemIsDark, type Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/Select";
import { AnnoMark } from "@/components/AnnoMark";
import { Assistant, Voice } from "@/components/Assistant";
import { Reminders } from "@/components/patterns/NotifyCard";
import { InstallPrompt } from "@/components/patterns/InstallPrompt";
import { OfflineStrip } from "@/components/patterns/OfflineStrip";
import { ConnectDrivePrompt } from "@/components/patterns/ConnectDrivePrompt";
import { UpdateGate } from "@/components/patterns/UpdateGate";
import { PlanNavigation } from "./PlanNavigation";

const NAV = [
  { href: "/", label: "The year", icon: Grid2x2 },
  { href: "/all", label: "Everything", icon: ListTree },
  { href: "/money", label: "Money", icon: Wallet },
  { href: "/review", label: "Review", icon: BarChart3 },
  { href: "/shared", label: "Sharing", icon: Users },
  { href: "/storage", label: "Settings", icon: Settings },
];

const RAIL_KEY = "anno.rail";

function ThemeToggle({ tight }: { tight?: boolean }) {
  const [theme, setTheme] = useState<Theme>("system");
  const [dark, setDark] = useState(false);

  useEffect(() => {
    function refresh() {
      const t = storedTheme();
      setTheme(t);
      setDark(t === "dark" || (t === "system" && systemIsDark()));
    }
    refresh();
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    function followSystem() {
      if (storedTheme() === "system") applyTheme("system");
    }
    media.addEventListener("change", followSystem);
    window.addEventListener("anno-theme", refresh);
    return () => {
      media.removeEventListener("change", followSystem);
      window.removeEventListener("anno-theme", refresh);
    };
  }, []);

  function flip() {
    const next: Theme = dark ? "light" : "dark";
    applyTheme(next);
  }

  return (
    <button
      type="button"
      onClick={flip}
      aria-label={dark ? "Switch to light" : "Switch to dark"}
      title={theme === "system" ? "Following the system" : undefined}
      className={cn(
        "grid shrink-0 place-items-center rounded-lg transition-colors",
        tight
          ? "h-9 w-9 text-sidebar-muted hover:bg-white/8 hover:text-sidebar-foreground"
          : "h-9 w-9 text-muted-foreground hover:bg-muted hover:text-primary",
      )}
    >
      {dark ? <Sun size={16} /> : <Moon size={16} />}
    </button>
  );
}

function SaveDot() {
  const { sync, mode } = usePlan();
  const colour =
    sync === "error" || sync === "conflict" ? "var(--destructive)" : sync === "saving" ? "var(--warning)" : "var(--success)";

  return (
    <span className="flex items-center gap-2 text-[12px] font-medium text-muted-foreground">
      {mode === "drive" ? (
        <span
          className={cn("h-1.5 w-1.5 rounded-full", sync === "saving" && "yp-pulse")}
          style={{ backgroundColor: colour }}
        />
      ) : (
        <CloudOff size={13} />
      )}
      <span className="text-[11px] sm:text-xs">{mode === "drive" ? (sync === "saving" ? "Saving" : "Drive") : mode === "device" ? "Device" : "Demo"}</span>
    </span>
  );
}

/* Not a year, so it cannot collide with one. */
const ADD = "add";

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { account, year, years, openYear, signOut, refresh, deferred, sync, error, saveNow, recoverDrive, mode } = usePlan();
  const { undoLabel, undoChange, undoBusy, dismissUndo, calendarBusy, shareBusy, reminderSync } = usePlan();
  const [aloud, setAloud] = useState(false);
  const [wide, setWide] = useState(true);
  const [addYear, setAddYear] = useState(false);

  useEffect(() => setWide(localStorage.getItem(RAIL_KEY) !== "0"), []);

  function toggleRail() {
    setWide((w) => {
      localStorage.setItem(RAIL_KEY, w ? "0" : "1");
      return !w;
    });
  }

  const active = (href: string) => (href === "/" ? path === "/" || path === "/year" : path.startsWith(href));

  return (
    <Voice.Provider value={{ aloud, setAloud }}>
    <div inert={undoBusy} className="flex h-dvh overflow-hidden bg-background">
      <aside
        className={cn(
          "hidden shrink-0 flex-col bg-sidebar transition-[width] duration-200 lg:flex",
          wide ? "w-52" : "w-[68px]",
        )}
      >
        <Link href="/" aria-label="Anno home" className={cn("flex h-14 items-center gap-2.5", wide ? "px-5" : "justify-center px-0")}>
          <span className="text-sidebar-foreground">
            <AnnoMark size={26} plate={false} />
          </span>
          {wide && (
            <span className="text-[15px] font-bold tracking-tight text-sidebar-foreground">Anno</span>
          )}
        </Link>

        <nav className="flex-1 space-y-1 px-3 py-2">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={active(href) ? "page" : undefined}
              aria-label={label}
              title={wide ? undefined : label}
              className={cn(
                "flex items-center rounded-lg text-[13px] font-semibold transition-colors",
                wide ? "gap-3 px-3 py-2.5" : "justify-center px-0 py-2.5",
                active(href)
                  ? "bg-white/12 text-white"
                  : "text-sidebar-muted hover:bg-white/8 hover:text-sidebar-foreground",
              )}
            >
              <Icon size={17} className="shrink-0" />
              {wide && label}
            </Link>
          ))}
        </nav>

        <div className="space-y-1 border-t border-sidebar-border p-3">
          <Link href="/faq" aria-label="Questions" className={cn("flex items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] font-medium text-sidebar-muted hover:text-white", !wide && "justify-center", active("/faq") && "text-white")}>
            <HelpCircle size={16} /> {wide && "Questions"}
          </Link>
          {wide && (
            <Link href="/privacy" className={cn("block px-2.5 py-1 text-[11.5px] text-sidebar-muted hover:text-white", active("/privacy") && "text-white")}>
              Privacy
            </Link>
          )}
          <div className={cn("flex items-center", wide ? "gap-1" : "flex-col gap-1")}>
            <button
              type="button"
              onClick={toggleRail}
              aria-label={wide ? "Collapse the sidebar" : "Expand the sidebar"}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-sidebar-muted transition-colors hover:bg-white/8 hover:text-sidebar-foreground"
            >
              {wide ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
            </button>
            <ThemeToggle tight />
            {wide && account && (
              <button
                type="button"
                onClick={signOut}
                aria-label="Sign out"
                className="ml-auto grid h-9 w-9 place-items-center rounded-lg text-sidebar-muted transition-colors hover:bg-white/8 hover:text-sidebar-foreground"
              >
                <LogOut size={15} />
              </button>
            )}
          </div>

          {wide &&
            (account ? (
              <div className="flex items-center gap-2.5 px-2 pt-1">
                <div className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full bg-white/15 text-[11px] font-bold text-sidebar-foreground">
                  {account.picture ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={account.picture} alt="" className="h-full w-full object-cover" />
                  ) : (
                    initials(account.name)
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px] font-semibold text-sidebar-foreground">
                    {account.name}
                  </div>
                  <div className="truncate text-[11px] text-sidebar-muted">{account.email}</div>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={signOut}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-[12px] font-semibold text-sidebar-muted hover:bg-white/8 hover:text-sidebar-foreground"
              >
                <LogOut size={15} /> {mode === "device" ? "Close planner" : "Leave the demo"}
              </button>
            ))}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <OfflineStrip />
        <ConnectDrivePrompt />
        <InstallPrompt />
        <header className="flex h-14 shrink-0 items-center gap-1.5 border-b border-border bg-card px-3 sm:gap-3 sm:px-6">
          <Link href="/" aria-label="Anno home" className="flex items-center gap-1.5 lg:hidden">
            <span className="text-primary">
              <AnnoMark size={24} plate={false} />
            </span>
            <span className="hidden text-[15px] font-bold tracking-tight text-foreground min-[360px]:inline">Anno</span>
          </Link>

          <div className="ml-auto flex items-center gap-1 sm:gap-3">
            <SaveDot />
            <button
              type="button"
              onClick={() => void refresh()}
              aria-label="Refresh"
              className="grid h-9 w-9 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
            >
              <RefreshCw size={15} className={cn(sync === "saving" && "animate-spin")} />
            </button>
            <div className="lg:hidden">
              <ThemeToggle />
            </div>
            <Select
              aria-label="Year"
              value={String(year)}
              onChange={(v) => (v === ADD ? setAddYear(true) : void openYear(Number(v)))}
              options={[
                ...years.map((y) => ({ value: String(y), label: String(y) })),
                { value: ADD, label: "Plan another year" },
              ]}
              className="w-[92px]"
            />
          </div>
        </header>

        {error && (
          <div role="alert" className="flex flex-wrap items-center gap-2 border-b border-destructive/40 bg-card px-4 py-2 text-sm">
            <span className="min-w-0 flex-1 text-destructive">{error}</span>
            {sync === "error" && <button className="rounded-lg border border-border px-3 py-2" onClick={() => void saveNow()}>Retry save</button>}
            {sync === "conflict" && (
              <button className="rounded-lg border border-border px-3 py-2" onClick={() => void recoverDrive()}>
                Download edits and open latest
              </button>
            )}
            {sync === "error" && <Link href="/storage?section=storage" className="underline">Export a backup</Link>}
          </div>
        )}
        {reminderSync.enabled && reminderSync.warning && path !== "/storage" && (
          <Link href="/storage?section=calendar" className="border-b border-border bg-card px-4 py-2 text-sm text-primary underline">
            Reminder sync needs attention. Open Settings
          </Link>
        )}
        {deferred && (
          <div role="status" className="border-b border-border bg-card px-4 py-2 text-sm">
            Some repeating plans are waiting for amounts in {year}.{" "}
            <button className="text-primary underline" onClick={() => void refresh()}>Review amounts</button>
          </div>
        )}
        {undoLabel && (
          <div role="status" className="flex items-center gap-3 border-b border-border bg-primary-soft px-4 py-2 text-[13px]">
            <span className="min-w-0 flex-1">{undoBusy ? "Restoring both years..." : undoLabel}</span>
            <button disabled={calendarBusy || shareBusy || undoBusy || sync === "conflict"} onClick={() => void undoChange()}
              className="rounded-lg bg-primary px-4 py-2 font-semibold text-white disabled:opacity-50">Undo</button>
            <button onClick={dismissUndo} className="py-2 text-muted-foreground hover:text-foreground">Dismiss</button>
          </div>
        )}
        <PlanNavigation>
          {/*
            Room to scroll past the last card. The assistant button floats over
            this corner, and with nothing under the final row it sat on top of
            whatever was there - the pager's next arrow, usually, which is the
            one control somebody at the end of a list actually wants.
          */}
          <main className="min-w-0 flex-1 overflow-y-auto pb-[calc(10rem+env(safe-area-inset-bottom))] lg:pb-32">
            <div className="mx-auto max-w-[1550px] space-y-3 px-3 py-4 sm:space-y-5 sm:p-6 xl:p-8">{children}</div>
          </main>
        </PlanNavigation>
      </div>

      <Assistant />
      <Reminders />
      <UpdateGate />

      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        <div className="flex">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={active(href) ? "page" : undefined}
              aria-label={label}
              className={cn(
                "flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-semibold",
                active(href) ? "text-primary" : "text-muted-foreground",
              )}
            >
              <Icon size={19} />
              {label}
            </Link>
          ))}
        </div>
      </nav>

      <YearDialog
        open={addYear}
        known={years}
        suggested={Math.max(...years) + 1}
        onClose={() => setAddYear(false)}
        onOpenYear={(y) => {
          setAddYear(false);
          void openYear(y);
        }}
      />
    </div>
    </Voice.Provider>
  );
}
