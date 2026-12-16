/*
 * Module: calendar
 * Purpose: push the year into a calendar of its own in the user's Google account.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * A separate calendar named Anno rather than writing into the primary one, so
 * the whole lot can be hidden, shared or deleted in one move and nothing the
 * app does can touch an existing appointment.
 *
 * Events are all-day. A plan item is a day or a window, never a 2pm meeting,
 * and giving it a time would be inventing detail the user never entered.
 */

import { addDays, format, parseISO } from "date-fns";
import { accessToken } from "./google-auth";
import type { Item } from "./types";

const API = "https://www.googleapis.com/calendar/v3";
const CALENDAR_NAME = "Anno";
const CAL_KEY = "anno.calendarId";

async function call(url: string, init: RequestInit = {}, retry = true): Promise<Response> {
  const token = await accessToken();
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
      Authorization: `Bearer ${token}`,
    },
  });
  if (res.status === 401 && retry) {
    sessionStorage.removeItem("anno.token");
    return call(url, init, false);
  }
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Calendar said ${res.status}: ${body.slice(0, 180)}`);
  }
  return res;
}

export async function ensureCalendar(): Promise<string> {
  const cached = localStorage.getItem(CAL_KEY);
  if (cached) {
    try {
      await call(`${API}/calendars/${encodeURIComponent(cached)}`);
      return cached;
    } catch {
      localStorage.removeItem(CAL_KEY);
    }
  }

  const list = await call(`${API}/users/me/calendarList?minAccessRole=owner`);
  const body = await list.json();
  const found = (body.items ?? []).find(
    (c: { summary?: string; id: string }) => c.summary === CALENDAR_NAME,
  );
  if (found) {
    localStorage.setItem(CAL_KEY, found.id);
    return found.id;
  }

  const made = await call(`${API}/calendars`, {
    method: "POST",
    body: JSON.stringify({
      summary: CALENDAR_NAME,
      description: "Your year, written here by Anno. Safe to hide or delete.",
    }),
  });
  const id = (await made.json()).id as string;
  localStorage.setItem(CAL_KEY, id);
  return id;
}

/** How many minutes before the event Google should nudge, from the item's own wording. */
function leadMinutes(remind: string): number | null {
  const m = remind.toLowerCase();
  if (m === "none") return null;
  if (m.startsWith("on the day")) return 9 * 60;
  const weeks = /(\d+)\s*week/.exec(m);
  if (weeks) return Number(weeks[1]) * 7 * 24 * 60;
  const months = /(\d+)\s*month/.exec(m);
  if (months) return Number(months[1]) * 30 * 24 * 60;
  const days = /(\d+)\s*day/.exec(m);
  if (days) return Number(days[1]) * 24 * 60;
  return 24 * 60;
}

function body(item: Item) {
  const start = parseISO(item.date);
  const end = addDays(item.end ? parseISO(item.end) : start, 1);
  const lead = leadMinutes(item.remind);
  const open = item.checklist.filter((c) => !c.done);

  const description = [
    item.note,
    open.length ? "\nStill to do:\n" + open.map((c) => `- ${c.text}`).join("\n") : "",
    item.budget ? `\nBudget: $${item.budget.toLocaleString()}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  return {
    summary: item.title,
    location: item.where ?? undefined,
    description,
    start: { date: format(start, "yyyy-MM-dd") },
    end: { date: format(end, "yyyy-MM-dd") },
    transparency: "transparent",
    reminders:
      lead === null
        ? { useDefault: false, overrides: [] }
        // Google refuses a reminder beyond 40320 minutes, four weeks.
        : { useDefault: false, overrides: [{ method: "popup", minutes: Math.min(lead, 40320) }] },
  };
}

/** Create or update this item's event. Returns the id to store on the item. */
export async function pushItem(item: Item): Promise<string> {
  const calendarId = encodeURIComponent(await ensureCalendar());
  const payload = JSON.stringify(body(item));

  if (item.calendarEventId) {
    try {
      const res = await call(`${API}/calendars/${calendarId}/events/${item.calendarEventId}`, {
        method: "PATCH",
        body: payload,
      });
      return (await res.json()).id as string;
    } catch {
      // The event was deleted in Google. Fall through and make a new one.
    }
  }

  const res = await call(`${API}/calendars/${calendarId}/events`, {
    method: "POST",
    body: payload,
  });
  return (await res.json()).id as string;
}

export async function removeItem(item: Item): Promise<void> {
  if (!item.calendarEventId) return;
  const calendarId = encodeURIComponent(await ensureCalendar());
  try {
    await call(`${API}/calendars/${calendarId}/events/${item.calendarEventId}`, {
      method: "DELETE",
    });
  } catch {
    // Already gone is the outcome we wanted.
  }
}

export type PushResult = { id: string; eventId: string }[];

/** The whole year in one go. Sequential on purpose - Google rate limits bursts. */
export async function pushYear(
  items: Item[],
  onProgress?: (done: number, total: number) => void,
): Promise<PushResult> {
  const out: PushResult = [];
  for (let i = 0; i < items.length; i++) {
    const eventId = await pushItem(items[i]!);
    out.push({ id: items[i]!.id, eventId });
    onProgress?.(i + 1, items.length);
  }
  return out;
}

export function calendarUrl(): string {
  const id = localStorage.getItem(CAL_KEY);
  return id
    ? `https://calendar.google.com/calendar/u/0/r?cid=${encodeURIComponent(id)}`
    : "https://calendar.google.com";
}
