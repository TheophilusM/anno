/*
 * Module: notify
 * Purpose: tell you about today, on the device, without pretending to be push.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * Worth being straight about what this is, because the obvious expectation is
 * the one a web app cannot meet. Real push - a notification that arrives when
 * the app is closed and the phone is in a pocket - needs a server holding a
 * subscription and sending to Google's push service. Anno has no server, which
 * is the whole point of it, so it has no push.
 *
 * What it has instead is two things that between them cover the actual need:
 *
 * 1. Google Calendar reminders. An item pushed to the calendar carries its own
 *    reminder, and Google alerts the phone through an app that is already
 *    installed, already signed in and already allowed to interrupt. That is the
 *    away-from-the-screen story and it is better than anything this app could
 *    build, because it is not this app doing it.
 *
 * 2. What is below: a notification raised while Anno is open or running as an
 *    installed app, for what is due today and what is close. Useful on a laptop
 *    left open all day, honest about its limits everywhere else.
 */

import { format, isSameDay, parseISO, subDays, subMinutes } from "date-fns";
import { leadMinutes } from "./reminders";
import type { Alert } from "./agenda";
import type { Item } from "./types";

const SEEN_KEY = "anno.told";
const ON_KEY = "anno.notify";

export function notifyAvailable(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function notifyState(): "off" | "on" | "blocked" | "unavailable" {
  if (!notifyAvailable()) return "unavailable";
  if (Notification.permission === "denied") return "blocked";
  if (Notification.permission === "granted" && localStorage.getItem(ON_KEY) === "1") return "on";
  return "off";
}

export async function turnOn(): Promise<boolean> {
  if (!notifyAvailable()) return false;
  const result =
    Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (result !== "granted") return false;
  localStorage.setItem(ON_KEY, "1");
  return true;
}

export function turnOff(): void {
  localStorage.removeItem(ON_KEY);
}

export function dueNow(items: Item[], now = new Date()): Item[] {
  return items.filter((i) => {
    if (i.completedAt) return false;
    const lead = leadMinutes(i.remind);
    if (lead === null) return false;
    const timed = i.time && !i.end;
    const start = parseISO(timed ? `${i.date}T${i.time}` : i.date);
    const trigger = !timed && lead % 1440 === 0
      ? subDays(start, lead / 1440)
      : subMinutes(start, lead);
    if (timed && now.getTime() >= start.getTime() + (i.minutes ?? 60) * 60000) return false;
    return isSameDay(trigger, now) && now >= trigger;
  });
}

/*
 * One notification per item per day. Without this, every tab reload through a
 * working day would raise the same reminder again, which is how a person turns
 * notifications off and never turns them back on.
 */
export async function tell(items: Item[], extras: Alert[] = [], scope = ""): Promise<number> {
  if (notifyState() !== "on") return 0;
  const now = new Date();
  const today = format(now, "yyyy-MM-dd");
  const storageKey = scope ? SEEN_KEY + "." + scope : SEEN_KEY;
  const raw = localStorage.getItem(storageKey);
  const told = raw ? (JSON.parse(raw) as Record<string, string>) : {};
  const key = (i: Item) => `${i.id}|${i.date}|${i.time ?? ""}|${i.remind}`;
  const due = dueNow(items, now).map((i) => {
    const date = i.date === today ? "Today" : format(parseISO(i.date), "d MMM");
    const detail = date + (i.time ? ` at ${i.time}` : "") + (i.where ? `, ${i.where}` : "");
    return { id: key(i), title: i.title, detail };
  }).concat(extras.filter((a) => a.date === today && now.getHours() >= 9))
    .filter((i) => told[i.id] !== today);
  if (!due.length) return 0;
  for (const [k, v] of Object.entries(told)) if (v !== today) delete told[k];

  // Some mobile browsers can only display a notification through a service worker.
  const registration = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
  const first = due[0];
  const title = due.length > 1 ? `${due.length} reminders` : first.title;
  const body = due.map((i) => (due.length > 1 ? i.title + " - " : "") + i.detail).join("\n");
  const options = { body, icon: "/icons/icon-192.png", tag: first.id };
  if (registration?.active) await registration.showNotification(title, options);
  else new Notification(title, options);
  for (const i of due) told[i.id] = today;
  localStorage.setItem(storageKey, JSON.stringify(told));
  return due.length;
}
