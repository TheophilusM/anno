import { useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import { agenda, topics, type Topic } from "./agenda";
import { ensureCalendar } from "./calendar";
import { calendarConnected, storedAccount } from "./google-auth";
import { syncReminders } from "./reminder-sync";
import type { YearPlan } from "./types";

export function preferences(scope: string) {
  return (Object.keys(topics) as Topic[]).filter((key) => localStorage.getItem(scope + "." + key) === "1");
}

export function useReminderSync(owner: string | undefined, plan: YearPlan, otherYears: YearPlan[], blocked: boolean) {
  const scope = "anno.alerts." + owner;
  const key = scope + ".calendar";
  const [request, refresh] = useState(0);
  const [connecting, setConnecting] = useState(false);
  const [message, setMessage] = useState("");
  const [warning, setWarning] = useState(false);
  const queue = useRef(Promise.resolve());
  const target = owner ? localStorage.getItem(key) : null;

  useEffect(() => {
    setMessage("");
    setWarning(false);
  }, [owner]);

  useEffect(() => {
    if (!owner) return;
    function reload(e: StorageEvent) {
      if (e.key?.startsWith(scope + ".")) refresh((n) => n + 1);
    }
    const online = () => refresh((n) => n + 1);
    window.addEventListener("storage", reload);
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("storage", reload);
      window.removeEventListener("online", online);
    };
  }, [scope, owner]);

  useEffect(() => {
    if (!owner || !target || connecting) return;
    if (blocked) {
      setMessage("Waiting for all years to load and changes to save.");
      return;
    }
    if (!calendarConnected()) {
      setWarning(true);
      setMessage("Reconnect Calendar to update reminders.");
      return;
    }
    let live = true;
    const current = () => live && localStorage.getItem(key) === target;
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
          const alerts = agenda(items, preferences(scope), today, end);
          const { changed, missing } = await syncReminders(account, calendar, items, alerts, today, current);
          if (!current()) return;
          setWarning(!!missing);
          setMessage(missing ? `Could not update ${missing} ${missing === 1 ? "event" : "events"}. Check Calendar.` :
            `Up to date at ${format(new Date(), "HH:mm")}. ${changed} calendar ${changed === 1 ? "change" : "changes"}.`);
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
  }, [owner, plan, otherYears, target, key, scope, blocked, request, connecting]);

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

  return { enabled: !!target, message, warning, blocked, connecting, connect, pause, refresh: () => refresh((n) => n + 1) };
}
