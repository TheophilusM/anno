import { useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import { agenda, topics, type Topic } from "./agenda";
import { ensureCalendar } from "./calendar";
import { calendarConnected, storedAccount } from "./google-auth";
import { syncReminders } from "./reminder-sync";
import { verifyReminderYears, type YearFile } from "./year-storage";
import type { YearPlan } from "./types";

export function preferences(scope: string) {
  return (Object.keys(topics) as Topic[]).filter((key) => localStorage.getItem(scope + "." + key) === "1");
}

export function useReminderSync(
  owner: string | undefined, plan: YearPlan, otherYears: YearPlan[], blocked: boolean, currentFile: () => YearFile | null,
) {
  const scope = "anno.alerts." + owner;
  const key = scope + ".calendar";
  const lastKey = key + ".last";
  const [request, refresh] = useState(0);
  const [connecting, setConnecting] = useState(false);
  const [message, setMessage] = useState("");
  const [warning, setWarning] = useState(false);
  const queue = useRef(Promise.resolve());
  const target = owner ? localStorage.getItem(key) : null;
  const last = owner ? localStorage.getItem(lastKey)?.split("|")[0] : null;
  const lastSuccess = last && Number.isFinite(Date.parse(last)) ? format(new Date(last), "d MMM yyyy, HH:mm") : "";

  useEffect(() => {
    setMessage("");
    setWarning(false);
  }, [owner]);

  useEffect(() => {
    if (!owner) return;
    function reload(e: StorageEvent) {
      if (e.key === key || (e.key?.startsWith(scope + ".") && e.key.slice(scope.length + 1) in topics)) {
        refresh((n) => n + 1);
      }
    }
    const online = () => refresh((n) => n + 1);
    window.addEventListener("storage", reload);
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("storage", reload);
      window.removeEventListener("online", online);
    };
  }, [scope, owner, key]);

  useEffect(() => {
    if (!owner || !target || connecting) return;
    if (blocked) {
      setWarning(false);
      setMessage("Pending. Finish saving, load all years and review any deferred repeats.");
      return;
    }
    if (!calendarConnected()) {
      setWarning(true);
      setMessage("Reconnect Calendar to update reminders.");
      return;
    }
    let live = true;
    const current = () => live && localStorage.getItem(key) === target && currentFile()?.plan === plan && !currentFile()?.dirty;
    const account = owner;
    const calendar = target;
    setMessage("Updating reminders...");
    setWarning(false);
    const timer = setTimeout(() => {
      async function run() {
        if (!current()) return;
        try {
          const today = format(new Date(), "yyyy-MM-dd");
          const years = [plan, ...otherYears].sort((a, b) => a.year - b.year);
          const items = years.flatMap((p) => p.items);
          let end = today;
          for (const item of items) {
            for (const date of [item.date, item.paymentDue, ...item.checklist.map((c) => c.due)]) {
              if (date && date > end) end = date;
            }
          }
          const enabled = preferences(scope);
          const alerts = agenda(items, enabled, today, end);
          // Another device may have selected extra topics. Only remove a live topic
          // when this browser has switched it off since its last successful sync.
          const previous = localStorage.getItem(lastKey)?.split("|").slice(1) ?? [];
          const untouched = (Object.keys(topics) as Topic[]).filter((t) => !enabled.includes(t) && !previous.includes(t));
          const preserve = new Set(agenda(items, untouched, today, end).map((a) => a.id));
          const verify = async () => {
            const file = currentFile();
            if (!file || !current()) throw new Error("Reminder sync interrupted. Refresh and try again.");
            await verifyReminderYears(file, plan, otherYears);
          };
          const { changed, missing } = await syncReminders(account, calendar, items, alerts, today, current, verify, preserve);
          if (!current()) return;
          if (!missing) localStorage.setItem(lastKey, [new Date().toISOString(), ...enabled].join("|"));
          setWarning(!!missing);
          setMessage(missing ? `Could not update ${missing} ${missing === 1 ? "event" : "events"}. Check Calendar.` :
            `Up to date. ${changed} calendar ${changed === 1 ? "change" : "changes"}.`);
        } catch (e) {
          if (!current()) return;
          setWarning(true);
          setMessage(e instanceof Error ? e.message : "Could not update Calendar. Try again.");
        }
      }
      queue.current = queue.current.then(async () => {
        if (navigator.locks) await navigator.locks.request(key, run);
        else await run();
      }).catch(() => {
        if (!current()) return;
        setWarning(true);
        setMessage("Could not start reminder sync. Try again in Settings.");
      });
    }, 900);
    return () => { live = false; clearTimeout(timer); };
  }, [owner, plan, otherYears, target, key, scope, blocked, request, connecting, currentFile, lastKey]);

  async function connect() {
    if (!owner || connecting || blocked || storedAccount()?.sub !== owner) return;
    setConnecting(true);
    try {
      const id = await ensureCalendar();
      if (storedAccount()?.sub !== owner) return;
      localStorage.setItem(key, id);
      refresh((n) => n + 1);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not connect to Calendar.");
      setWarning(true);
    } finally {
      setConnecting(false);
    }
  }

  function pause() {
    localStorage.removeItem(key);
    setMessage("Sync paused. Existing calendar events stay in place.");
    setWarning(false);
    refresh((n) => n + 1);
  }

  return { enabled: !!target, message, lastSuccess, warning, blocked, connecting, connect, pause, refresh: () => refresh((n) => n + 1) };
}
