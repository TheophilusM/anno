"use client";

/*
 * Module: Storage page
 * Purpose: what Anno is connected to, and where the data actually sits.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * This page exists because the ownership claim on the sign-in screen is only
 * worth something if the user can check it. Every statement here comes with the
 * link that proves it.
 */

import { Suspense, useContext, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import { applyTheme, storedTheme, type Theme } from "@/lib/theme";
import { hush, speechOutAvailable } from "@/lib/speech";
import { Voice } from "@/components/Assistant";
import { usePaySchedule } from "@/components/patterns/Forecast";
import { parseBackup } from "@/lib/backup";
import type { YearPlan } from "@/lib/types";
import { calendarConnected } from "@/lib/google-auth";
import {
  CalendarCheck,
  CalendarSync,
  SlidersHorizontal,
  Sparkles,
  Monitor,
  Download,
  ExternalLink,
  FolderOpen,
  HardDriveDownload,
  LogOut,
  Upload,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { usePlan } from "@/lib/plan-store";
import { folderUrl } from "@/lib/drive";
import { canSync, calendarUrl } from "@/lib/calendar";
import { currencyList, initials } from "@/lib/format";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { Select } from "@/components/ui/Select";
import { Button, Card, CardHead } from "@/components/ui/primitives";
import { PageBanner } from "@/components/patterns/PageBanner";
import { PageActions } from "@/components/patterns/PageActions";
import { GeminiCard } from "@/components/patterns/GeminiCard";
import { NotifyCard } from "@/components/patterns/NotifyCard";
import { InstallCard } from "@/components/patterns/InstallPrompt";
import { ConnectDriveCard, DeviceCopyCard } from "@/components/patterns/ConnectDrivePrompt";
import { DriveHistory } from "@/components/patterns/DriveHistory";
import { CalendarPullDialog } from "@/components/patterns/CalendarPullDialog";

const sections = [
  { id: "planner", label: "My planner", icon: SlidersHorizontal },
  { id: "storage", label: "Storage and recovery", icon: HardDriveDownload },
  { id: "calendar", label: "Calendar and reminders", icon: CalendarCheck },
  { id: "assistant", label: "Assistant", icon: Sparkles },
  { id: "app", label: "Application", icon: Monitor },
  { id: "account", label: "Privacy and account", icon: ShieldCheck },
];

export default function StoragePage() {
  return <Suspense fallback={null}><Settings /></Suspense>;
}

function Settings() {
  const requested = useSearchParams().get("section");
  const section = sections.find((s) => s.id === requested)?.id ?? "planner";
  const { aloud, setAloud } = useContext(Voice);
  const [theme, setTheme] = useState(storedTheme);
  useEffect(() => {
    const update = () => setTheme(storedTheme());
    window.addEventListener("anno-theme", update);
    return () => window.removeEventListener("anno-theme", update);
  }, []);
  const {
    plan, year, years, mode, account, lastSaved, sync, reminderSync,
    replacePlan, saveNow, shareBusy, signOut, syncYearToCalendar, calendarBusy, calendarNote, setCurrencyCode,
  } = usePlan();
  const confirm = useConfirm();
  const input = useRef<HTMLInputElement>(null);
  const [restore, setRestore] = useState<{ before: YearPlan; after: YearPlan; date?: string } | null>(null);
  const [notice, setNotice] = useState("");
  const preview = restore?.before === plan ? restore.after : null;
  const busy = shareBusy || calendarBusy || sync === "saving" || sync === "error" || sync === "conflict";
  const eligible = plan.items.filter(canSync).length;
  const [pulling, setPulling] = useState(false);

  const onCalendar = useMemo(
    () => plan.items.filter((i) => i.calendarEventId).length,
    [plan.items],
  );

  const live = mode === "drive";
  const drive = live ? folderUrl() : null;
  const demo = mode === "local";
  const location = live ? "Google Drive" : demo ? "Sample year" : "This browser";

  async function review(file: File) {
    setRestore(null);
    setNotice("");
    try {
      setRestore({ before: plan, after: parseBackup(await file.text(), plan) });
    } catch (e) {
      setNotice(e instanceof SyntaxError ? "Choose a valid JSON backup." : e instanceof Error ? e.message : "Could not read this file.");
    }
  }

  async function applyBackup() {
    if (!preview || busy) return;
    try {
      exportJson();
      replacePlan(preview);
      setRestore(null);
      setNotice(await saveNow() ? `Restored ${year} in ${location}.` : "Restore pending. Check the save status before leaving.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not restore this year.");
    }
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify(plan, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `anno-${year}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <PageBanner
        title="Settings"
        description={live ? "This year is saved in your own Google Drive." : demo
          ? "You are exploring a sample year. Changes stay in this browser, separate from your personal plans."
          : "Your plans are saved in this browser. Export a backup before clearing site data or changing devices."}
        icon={ShieldCheck}
      />

      <div className="grid items-start gap-4 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-6">
        <nav aria-label="Settings sections" className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-card p-1.5 sm:grid-cols-3 lg:sticky lg:top-4 lg:grid-cols-1">
          {sections.map(({ id, label, icon: Icon }) => (
            <Link key={id} replace href={"/storage?section=" + id}
              aria-current={section === id ? "page" : undefined}
              className={cn("flex min-h-12 items-center gap-2 rounded-lg px-2 py-2 text-xs font-semibold sm:px-3 sm:text-[13px]",
                section === id ? "bg-primary-soft text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
              <Icon size={16} className="shrink-0" />
              <span>{label}
                {id === "calendar" && reminderSync.enabled && reminderSync.warning && (
                  <span className="block text-xs text-destructive">Sync needs attention</span>
                )}
              </span>
            </Link>
          ))}
        </nav>

        <div className="min-w-0 space-y-4">
          {section === "planner" && <>
            <Card>
              <CardHead
                title="Currency"
                subtitle={`Applies to all amounts in ${year}.`}
              />
              <div className="px-5 py-5">
                <Select
                  aria-label="Currency"
                  value={plan.currency ?? "USD"}
                  onChange={async (code) => {
                    const old = plan.currency ?? "USD";
                    if (old === code) return;
                    if ((plan.items.length || plan.budgets?.length) && !await confirm({
                      title: `Change ${year} from ${old} to ${code}?`,
                      body: `Every amount in this year will keep its number. For example, 100 ${old} will read as 100 ${code}. This affects budgets, spending and savings. Anno does not convert currencies.`,
                      action: `Use ${code}`,
                    })) return;
                    setCurrencyCode(code);
                  }}
                  className="w-full sm:w-72"
                  options={currencyList().map(({ code: c, label, symbol }) => ({
                    value: c,
                    label: `${label} (${symbol.trim()})`,
                    hint: c,
                  }))}
                />
                <p className="mt-3 text-[12.5px] leading-relaxed text-muted-foreground">
                  Changing currency keeps the same numbers. Anno does not convert amounts.
                </p>
              </div>
            </Card>
            <Schedule key={year} />
          </>}

          {section === "storage" && <>
            <Card>
              <CardHead title={location} subtitle={`${plan.items.length} plans in ${year}. Available years include ${years.join(", ")}.`} />
              <div className="px-4 py-4">
                <PageActions>
                  <Button onClick={exportJson}>
                    <Download size={15} /> Export this year
                  </Button>
                  <input ref={input} hidden type="file" accept="application/json,.json" aria-label="Choose backup"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) void review(file);
                    }} />
                  <Button disabled={busy} onClick={() => input.current?.click()}><Upload size={15} /> Restore backup</Button>
                  <Link href="/faq" className="inline-flex h-10 items-center justify-center rounded-lg px-3 text-sm font-semibold text-primary hover:underline">Questions</Link>
                </PageActions>
              </div>
            </Card>
            <ConnectDriveCard />
            {live && account && !preview && (
              <DriveHistory key={account.sub + year + plan.updatedAt} busy={busy} review={(text, date) => {
                setNotice("");
                setRestore({ before: plan, after: parseBackup(text, plan), date });
              }} />
            )}

            {live && account && <DeviceCopyCard key={account.sub + year} busy={busy || !!preview} />}

            {preview && (
              <Card>
                <CardHead title={`Replace ${year} in ${location}?`} subtitle={restore?.date ? "Drive version from " + restore.date : "Check the file before replacing this year."} />
                <div data-modal-open className="space-y-3 px-5 py-4 text-sm">
                  <p>Current year has {plan.items.length} plans and {plan.budgets?.length ?? 0} budgets ({plan.currency ?? "USD"}).</p>
                  <p>{restore?.date ? "Earlier version" : "Backup"} has {preview.items.length} plans and {preview.budgets?.length ?? 0} budgets ({preview.currency}).</p>
                  {restore?.date && (
                    <details>
                      <summary className="cursor-pointer font-medium">Plans in this version</summary>
                      <ul className="mt-2 max-h-48 overflow-auto">
                        {preview.items.map((item) => <li key={item.id}>{item.date || "Someday"} - {item.title}</li>)}
                      </ul>
                    </details>
                  )}
                  <p className="text-muted-foreground">Anno will download the current year first. Existing Calendar links for matching plans stay in place. Restoring does not publish anything or reconnect calendars from the file.</p>
                  <div className="flex flex-wrap gap-2">
                    <Button onClick={() => setRestore(null)}>Cancel</Button>
                    <Button disabled={busy} variant="danger" onClick={applyBackup}>Back up and replace {year}</Button>
                  </div>
                </div>
              </Card>
            )}
            {notice && <p className="rounded-lg border border-border bg-card p-4 text-sm" role="status">{notice}</p>}
          </>}

          {section === "calendar" && <>
            {calendarNote && (
              <p className="rounded-lg border border-primary/15 bg-card px-4 py-2.5 text-[12.5px] text-muted-foreground">
                {calendarNote}
              </p>
            )}
            {live && (
              <Card>
                <CardHead title="Google Calendar" subtitle={calendarConnected() ? "Connected" : "Access is requested when you use Calendar."} />
                <div className="space-y-3 px-5 py-4 text-sm">
                  <p className="text-muted-foreground">{onCalendar} plans linked. Sync publishes dated plans to your Anno calendar. Imported events stay on their own calendar unless you publish a copy.</p>
                  <div className="flex flex-wrap gap-2">
                    <Button disabled={calendarBusy} onClick={() => setPulling(true)}><CalendarSync size={15} /> Pull from Calendar</Button>
                    <Button variant="primary" onClick={() => void syncYearToCalendar()} disabled={calendarBusy || !eligible}>
                      <RefreshCw size={15} className={calendarBusy ? "animate-spin" : undefined} /> Sync {eligible} to Calendar
                    </Button>
                  </div>
                  <a href={calendarUrl()} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-primary">
                    <CalendarCheck size={15} /> Open Google Calendar
                  </a>
                </div>
              </Card>
            )}
            <NotifyCard />
          </>}

          {section === "assistant" && <>
            <GeminiCard />
            <Card>
              <CardHead title="Voice" subtitle="Use the microphone in Ask Anno to dictate a request." />
              <div className="px-5 py-4 text-sm">
                {speechOutAvailable() ? (
                  <label className="flex min-h-11 items-center gap-2">
                    <input className="size-4 accent-primary" type="checkbox" checked={aloud}
                      onChange={(e) => { setAloud(e.target.checked); hush(); }} />
                    Read answers aloud for this session
                  </label>
                ) : "This browser cannot read answers aloud."}
              </div>
            </Card>
          </>}

          {section === "app" && <>
            <Card>
              <CardHead title="Appearance" subtitle="Choose how Anno looks on this device." />
              <div className="px-5 py-4">
                <Select aria-label="Appearance" value={theme} className="w-full sm:w-72"
                  onChange={(v) => applyTheme(v as Theme)} options={[
                    { value: "system", label: "Follow this device" },
                    { value: "light", label: "Light" },
                    { value: "dark", label: "Dark" },
                  ]} />
              </div>
            </Card>
            <InstallCard />
            <Card>
              <CardHead title="Updates" />
              <p className="px-5 py-4 text-sm text-muted-foreground">Anno checks for updates every ten minutes and when you return to the app. It waits for open dialogs to close and changes to save before reloading.</p>
            </Card>
          </>}

          {section === "account" && <>
            <Card>
              <CardHead title={account ? "Signed in as" : location} />
              <div className="px-5 py-5">
                {account ? (
                  <div className="flex items-center gap-3">
                    <div className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full bg-primary text-[13px] font-bold text-white">
                      {account.picture ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={account.picture} alt="" className="h-full w-full object-cover" />
                      ) : (
                        initials(account.name)
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-[14px] font-semibold text-foreground">
                        {account.name}
                      </div>
                      <div className="truncate text-[12.5px] text-muted-foreground">{account.email}</div>
                    </div>
                  </div>
                ) : (
                  <p className="text-[13px] leading-relaxed text-muted-foreground">
                    {demo ? "Leave the demo to open your own year." : "Close the planner to switch accounts. You can reopen this device planner from the welcome screen."}
                  </p>
                )}

                <div className="mt-5 border-t border-primary/5 pt-4">
                  <dl className="grid grid-cols-[92px_1fr] gap-x-4 gap-y-2.5 text-[13px]">
                    <dt className="text-muted-foreground">Storing in</dt>
                    <dd className="text-foreground">{live ? "Google Drive" : "This browser"}</dd>
                    <dt className="text-muted-foreground">Last saved</dt>
                    <dd className="text-foreground tabular-nums">
                      {sync === "error"
                        ? "failed"
                        : lastSaved
                          ? lastSaved.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                          : "nothing changed yet"}
                    </dd>
                    {drive && <>
                      <dt className="text-muted-foreground">Folder</dt>
                      <dd><a className="inline-flex items-center gap-1 text-primary" href={drive} target="_blank" rel="noreferrer"><FolderOpen size={15} /> Open in Drive</a></dd>
                    </>}
                  </dl>
                </div>

                <Button variant="ghost" className="mt-5 w-full justify-start px-0" onClick={signOut}>
                  <LogOut size={15} /> {account ? "Sign out" : demo ? "Leave the demo" : "Close planner"}
                </Button>
              </div>
            </Card>

            {live && <Card>
              <CardHead title="What Anno can see" />
              <div className="space-y-3 px-5 py-5 text-[13px] leading-[1.7] text-muted-foreground">
                <p>
                  The Drive permission is the narrow one: it only ever shows this app files it
                  created itself. The rest of your Drive is invisible to it, and always was.
                </p>
                <p>
                  Calendar access is optional. Anno reads the calendars you select for import and writes plans to its own calendars.
                </p>
                <a
                  href="https://myaccount.google.com/permissions"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold text-[var(--info)] hover:underline"
                >
                  Review what you have granted
                  <ExternalLink size={13} />
                </a>
              </div>
            </Card>}
            <Link href="/privacy" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline">Privacy policy</Link>
          </>}
        </div>
      </div>
      <CalendarPullDialog open={pulling} onClose={() => setPulling(false)} />
    </>
  );
}

function Schedule() {
  const { fields, valid, confirmation, confirmed } = usePaySchedule();
  return (
    <Card>
      <CardHead title="Pay schedule" subtitle="Forecast and What if share this schedule in this browser." />
      <div className="flex flex-wrap items-end gap-3 px-5 py-4">{fields}{confirmation}</div>
      <p role="status" className="px-5 pb-3 text-sm">{confirmed ? "Schedule saved in this browser." : "Check the date and frequency and confirm to save your schedule."}</p>
      {!valid && <p role="alert" className="px-5 pb-3 text-sm text-destructive">Choose today or a future payday.</p>}
      <Link href="/money?view=forecast" className="inline-flex min-h-11 items-center px-5 pb-3 text-sm font-semibold text-primary hover:underline">View forecast</Link>
    </Card>
  );
}
