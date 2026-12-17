"use client";

/*
 * Module: NotifyCard
 * Purpose: turn on device reminders, and say what they can and cannot reach.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 */

import { useEffect, useState } from "react";
import { Bell, BellOff, BellRing, CalendarClock } from "lucide-react";
import { format } from "date-fns";
import { agenda, topics, type Topic } from "@/lib/agenda";
import { downloadAlerts } from "@/lib/calendar";
import { usePlan } from "@/lib/plan-store";
import { dueNow, notifyState, tell, turnOff, turnOn } from "@/lib/notify";
import { Button, Card, CardHead } from "@/components/ui/primitives";
import { preferences } from "@/lib/use-reminder-sync";

/** Raises today's reminders while the app is open. Renders nothing. */
export function Reminders() {
  const { plan, status, otherYears, account, mode } = usePlan();
  const scope = "anno.alerts." + (account?.sub ?? mode);

  useEffect(() => {
    if (status !== "ready") return;
    // A suspended tab may have missed the scheduled minute.
    const items = [plan, ...otherYears].flatMap((p) => p.items);
    const run = () => {
      if (notifyState() !== "on") return;
      const today = format(new Date(), "yyyy-MM-dd");
      void tell(items, agenda(items, preferences(scope), today, today), scope).catch(() => undefined);
    };
    run();
    const timer = setInterval(run, 60_000);
    window.addEventListener("focus", run);
    window.addEventListener("anno-reminders", run);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", run);
      window.removeEventListener("anno-reminders", run);
    };
  }, [plan, otherYears, scope, status]);

  return null;
}

export function NotifyCard() {
  const { plan, year, otherYears, account, mode, incomplete, reminderSync } = usePlan();
  const scope = "anno.alerts." + (account?.sub ?? mode);
  const [enabled, setEnabled] = useState(() => preferences(scope));
  const items = [plan, ...otherYears].flatMap((p) => p.items);
  const today = format(new Date(), "yyyy-MM-dd");
  const alerts = agenda(items, enabled, today > year + "-01-01" ? today : year + "-01-01", year + "-12-31");
  const [state, setState] = useState<ReturnType<typeof notifyState>>("off");
  const [message, setMessage] = useState("");

  useEffect(() => {
    setState(notifyState());
    const reload = () => setEnabled(preferences(scope));
    reload();
    window.addEventListener("storage", reload);
    return () => window.removeEventListener("storage", reload);
  }, [scope]);

  async function check() {
    try {
      const extra = agenda(items, enabled, today, today);
      await tell(items, extra, scope);
      const due = [...dueNow(items), ...extra.filter(() => new Date().getHours() >= 9)];
      setMessage(due.length ? due.map((i) => i.title).join(", ") : "No reminders due right now.");
    } catch {
      setMessage("This browser could not show a notification. Check your notification settings.");
    }
  }

  return (
    <Card>
      <CardHead
        title="Reminders"
        subtitle="On this device, and on your phone"
        right={
          state === "on" ? (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-success/30 bg-success/10 px-2 py-0.5 text-[11px] font-semibold text-success">
              <BellRing size={12} /> On
            </span>
          ) : undefined
        }
      />
      <div className="px-5 py-5">
        <div className="flex items-start gap-3">
          <CalendarClock size={16} className="mt-0.5 shrink-0 text-primary" />
          <p className="text-[13px] leading-[1.7] text-muted-foreground">
            For alerts when Anno is closed, enable notifications in your calendar.
            {mode === "drive" ? " Use reminder sync below to keep them up to date." : " Replace imported files after changes."}
          </p>
        </div>

        <div className="mt-4 flex items-start gap-3">
          <Bell size={16} className="mt-0.5 shrink-0 text-primary" />
          <p className="text-[13px] leading-[1.7] text-muted-foreground">
            While Anno is open it checks reminders across all loaded years. If your tab was
            asleep, you can still get the alert later that day. Completed plans stay quiet.
          </p>
        </div>

        <div className="mt-5 space-y-2 rounded-xl border border-border p-4 text-[13px]">
          <h3 className="font-semibold">Extra reminders</h3>
          <p className="leading-relaxed text-muted-foreground">At 9am the day before a task or payment is due. Payments use the plan date unless you set a separate deadline. Monday summaries include the next seven days. These use all saved years in this planner.</p>
          {(Object.keys(topics) as Topic[]).map((key) => (
            <label key={key} className="flex min-h-8 cursor-pointer items-center gap-2">
              <input type="checkbox" className="size-4 accent-primary" checked={enabled.includes(key)}
                onChange={(e) => {
                  localStorage.setItem(scope + "." + key, e.target.checked ? "1" : "0");
                  setEnabled(preferences(scope));
                  reminderSync.refresh();
                  window.dispatchEvent(new Event("anno-reminders"));
                  setMessage("");
                }} />
              {topics[key]}
            </label>
          ))}
          {!!enabled.length && <>
            {incomplete && <p role="status">Some years could not be read. Refresh to include them.</p>}
            <p className="text-muted-foreground">Turn on device reminders below, or import this file into a private calendar for alerts when Anno is closed. It includes plan and task titles. Calendar apps control alerts. Replace the imported calendar after changes to avoid stale reminders.</p>
            {alerts.length > 0 ? <>
              <details>
                <summary className="cursor-pointer font-medium">Preview {alerts.length} reminders for {year}</summary>
                <ul className="max-h-48 divide-y divide-border overflow-auto">
                  {alerts.map((a) => <li key={a.id} className="py-2">{a.date} / {a.title}
                    <span className="block whitespace-pre-line break-words text-xs text-muted-foreground">{a.detail}</span>
                  </li>)}
                </ul>
              </details>
              <Button size="sm" onClick={() => downloadAlerts(alerts, year)}>Download reminders (.ics)</Button>
            </> : <p>No upcoming alerts in {year} for these choices.</p>}
          </>}
        </div>

        {mode === "drive" && (
          <div className="mt-4 space-y-3 rounded-xl border border-border p-4 text-[13px]">
            <h3 className="font-semibold">Google Calendar reminder sync</h3>
            <p>Keep dates, titles and alerts up to date for plans already published to your personal Anno calendar. Completed plans lose their popup. Shared and imported events stay untouched.</p>
            <p>Selected extras above use all years. Anno adds private events with plan and task titles, updates them after saves and removes upcoming extras that no longer apply. Anyone with edit access to this calendar may see them. Anno checks Drive for newer plans before changing Calendar. If a year has changed elsewhere, refresh this planner first.</p>
            <p className="text-muted-foreground">Updates run while Anno is open and connected. Remove any previously imported reminder files from your calendar to avoid duplicates.</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={reminderSync.connecting || reminderSync.blocked} onClick={() => void reminderSync.connect()}>
                {reminderSync.connecting ? "Connecting..." : reminderSync.enabled ? "Sync now" : "Enable reminder sync"}
              </Button>
              {reminderSync.enabled && <Button size="sm" disabled={reminderSync.connecting} onClick={reminderSync.pause}>Pause sync</Button>}
            </div>
            {reminderSync.blocked && !reminderSync.enabled && <p role="status">Finish saving and open any years with pending edits before enabling sync.</p>}
            {reminderSync.message && <p role="status" className={reminderSync.warning ? "text-destructive" : "text-muted-foreground"}>{reminderSync.message}</p>}
            {(reminderSync.enabled || reminderSync.lastSuccess) && (
              <p className="text-xs text-muted-foreground">Last successful sync on this device: {reminderSync.lastSuccess || "Never"}</p>
            )}
          </div>
        )}

        {state === "blocked" ? (
          <p className="mt-5 rounded-lg bg-accent/10 px-3 py-2.5 text-[12.5px] leading-relaxed text-accent">
            This browser is blocking notifications for the site. Turn them back on in the
            browser&apos;s own site settings; a page cannot ask twice once it has been refused.
          </p>
        ) : state === "unavailable" ? (
          <p className="mt-5 text-[12.5px] leading-relaxed text-muted-foreground">
            This browser has no notification support. The calendar reminders above still work.
          </p>
        ) : state === "on" ? (
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <Button
              onClick={() => {
                turnOff();
                setState(notifyState());
              }}
            >
              <BellOff size={15} /> Turn them off
            </Button>
            <Button
              variant="outline"
              onClick={() => void check()}
            >
              Check reminders
            </Button>
            {message && <p role="status" className="text-[12.5px] text-muted-foreground">{message}</p>}
          </div>
        ) : (
          <Button
            variant="primary"
            className="mt-5"
            onClick={async () => {
              if (await turnOn()) await check();
              setState(notifyState());
            }}
          >
            <Bell size={15} /> Turn on device reminders
          </Button>
        )}
      </div>
    </Card>
  );
}
