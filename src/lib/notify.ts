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

import { day } from "./format";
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

/** Items happening today, or inside the next week and not yet mentioned. */
export function dueNow(items: Item[], now = new Date()): Item[] {
  const todayKey = now.toISOString().slice(0, 10);
  return items.filter((i) => {
    const start = day(i.date);
    const days = Math.round((start.getTime() - now.getTime()) / 86400000);
    if (i.date === todayKey) return true;
    return days > 0 && days <= 7;
  });
}

/*
 * One notification per item per day. Without this, every tab reload through a
 * working day would raise the same reminder again, which is how a person turns
 * notifications off and never turns them back on.
 */
function alreadyTold(key: string): boolean {
  const raw = localStorage.getItem(SEEN_KEY);
  const told = raw ? (JSON.parse(raw) as Record<string, string>) : {};
  const today = new Date().toISOString().slice(0, 10);
  if (told[key] === today) return true;
  told[key] = today;
  // Yesterday's record is of no use to anybody.
  for (const [k, v] of Object.entries(told)) if (v !== today) delete told[k];
  localStorage.setItem(SEEN_KEY, JSON.stringify(told));
  return false;
}

export function tell(items: Item[]): number {
  if (notifyState() !== "on") return 0;
  const due = dueNow(items);
  if (due.length === 0) return 0;

  const todayKey = new Date().toISOString().slice(0, 10);
  const today = due.filter((i) => i.date === todayKey);
  const soon = due.filter((i) => i.date !== todayKey);

  let raised = 0;

  for (const i of today) {
    if (alreadyTold(i.id)) continue;
    new Notification(i.title, {
      body: i.time ? `Today at ${i.time}${i.where ? `, ${i.where}` : ""}` : "Today",
      icon: "/icons/icon-192.png",
      tag: i.id,
    });
    raised++;
  }

  /*
   * The week ahead goes out as one notification rather than six. Six is not
   * information, it is an interruption with a list in it.
   */
  if (soon.length > 0 && !alreadyTold("week-ahead")) {
    new Notification(`${soon.length} coming up this week`, {
      body: soon
        .slice(0, 4)
        .map((i) => i.title)
        .join(", "),
      icon: "/icons/icon-192.png",
      tag: "anno-week",
    });
    raised++;
  }

  return raised;
}
