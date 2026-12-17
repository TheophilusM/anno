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

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { parseBackup } from "@/lib/backup";
import type { YearPlan } from "@/lib/types";
import { calendarConnected } from "@/lib/google-auth";
import {
  CalendarCheck,
  CalendarSync,
  CheckCircle2,
  Clock,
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
import { CURRENCIES, CURRENCY_KEYS, initials, money } from "@/lib/format";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { Select } from "@/components/ui/Select";
import { Button, Card, CardHead } from "@/components/ui/primitives";
import { PageBanner } from "@/components/patterns/PageBanner";
import { KPICard, KPIRow } from "@/components/patterns/KPICard";
import { PageActions } from "@/components/patterns/PageActions";
import { GeminiCard } from "@/components/patterns/GeminiCard";
import { NotifyCard } from "@/components/patterns/NotifyCard";
import { InstallCard } from "@/components/patterns/InstallPrompt";
import { ConnectDriveCard, DeviceCopyCard } from "@/components/patterns/ConnectDrivePrompt";
import { DriveHistory } from "@/components/patterns/DriveHistory";
import { CalendarPullDialog } from "@/components/patterns/CalendarPullDialog";

export default function StoragePage() {
  const {
    plan, year, years, mode, account, lastSaved, sync,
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
  const committed = useMemo(
    () => plan.items.reduce((s, i) => s + i.budget, 0),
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

      <KPIRow>
        <KPICard index={0} title="Items held" value={plan.items.length} subtitle={`in ${year}`} icon={HardDriveDownload} />
        <KPICard index={1} title="Years open" value={years.length} subtitle={years.join(", ")} icon={Clock} />
        <KPICard index={2} title="Storage" value={location} subtitle={live ? `${onCalendar} published to Calendar` : "Local only"} icon={HardDriveDownload} />
        <KPICard index={3} title="Committed" value={money(committed)} subtitle="across this year" icon={CheckCircle2} />
      </KPIRow>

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

      {calendarNote && (
        <p className="rounded-lg border border-primary/15 bg-card px-4 py-2.5 text-[12.5px] text-muted-foreground">
          {calendarNote}
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-5">
          <GeminiCard />
          <NotifyCard />
          <ConnectDriveCard />
          <InstallCard />
          {live && (
            <Card>
              <CardHead title="Google Calendar" subtitle={calendarConnected() ? "Connected" : "Access is requested when you use Calendar."} />
              <div className="space-y-3 px-5 py-4 text-sm">
                <p className="text-muted-foreground">Sync publishes dated plans to your Anno calendar. Imported events stay on their own calendar unless you publish a copy.</p>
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
        </div>

        <div className="space-y-5">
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
                options={CURRENCY_KEYS.map((c) => ({
                  value: c,
                  label: `${CURRENCIES[c].label} (${CURRENCIES[c].symbol.trim()})`,
                  hint: c,
                }))}
              />
              <p className="mt-3 text-[12.5px] leading-relaxed text-muted-foreground">
                This only changes how amounts are written. Anno does not convert
                anything, because it has no rate to convert at and inventing one
                would be worse than leaving the number alone.
              </p>
            </div>
          </Card>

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
        </div>
      </div>
      <CalendarPullDialog open={pulling} onClose={() => setPulling(false)} />
    </>
  );
}
