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
import { calendarToken } from "./google-auth";
import type { Item } from "./types";

export const API = "https://www.googleapis.com/calendar/v3";
const CALENDAR_NAME = "Anno";

/** The calendar sharing writes to. Kept here so the pull can refuse to read it. */
export const SHARE_NAME = "Anno shared";
const CAL_KEY = "anno.calendarId";

export async function call(url: string, init: RequestInit = {}, retry = true): Promise<Response> {
  const token = await calendarToken();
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
  const lead = leadMinutes(item.remind);
  const reminders = lead === null
    ? { useDefault: false }
    : { useDefault: false, overrides: [{ method: "popup" as const, minutes: lead }] };

  const shared = {
    summary: item.title,
    description: item.note || undefined,
    location: item.where || undefined,
    reminders,
  };

  /*
   * An item with a clock time becomes a timed event, which is the only kind a
   * phone will alert you about minutes beforehand. Everything else stays an
   * all-day event, because a birthday at 00:00 is a lie the calendar then
   * repeats on your lock screen.
   */
  if (item.time && !item.end) {
    const start = new Date(`${item.date}T${item.time}:00`);
    const finish = new Date(start.getTime() + (item.minutes ?? 60) * 60000);
    return {
      ...shared,
      start: { dateTime: start.toISOString() },
      end: { dateTime: finish.toISOString() },
    };
  }

  const end = item.end ?? item.date;
  const endPlus = new Date(`${end}T00:00:00Z`);
  endPlus.setUTCDate(endPlus.getUTCDate() + 1);
  return {
    ...shared,
    start: { date: item.date },
    end: { date: endPlus.toISOString().slice(0, 10) },
  };
}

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

/* ------------------------------------------------------------------ *
 * Pulling the other way: events that already exist in Google, brought
 * in as plan items.
 * ------------------------------------------------------------------ */

export type RemoteCalendar = {
  id: string;
  name: string;
  primary: boolean;
  colour: string | null;
};

export async function listCalendars(): Promise<RemoteCalendar[]> {
  const res = await call(`${API}/users/me/calendarList`);
  const body = await res.json();
  const mine = await ensureCalendar();
  return (body.items ?? [])
    // Never offer the calendar this app writes to. Pulling our own output back
    // in is how a planner starts arguing with itself.
    // A shared calendar holds items someone has already decided to share with
    // you. Pulling it in as well would make a second, unlinked copy of every
    // one of them.
    .filter(
      (c: { id: string; summary?: string }) =>
        c.id !== mine && c.summary !== CALENDAR_NAME && c.summary !== SHARE_NAME,
    )
    .map((c: { id: string; summary?: string; primary?: boolean; backgroundColor?: string }) => ({
      id: c.id,
      name: c.summary ?? c.id,
      primary: Boolean(c.primary),
      colour: c.backgroundColor ?? null,
    }));
}

export type Candidate = {
  eventId: string;
  calendarId: string;
  calendarName: string;
  title: string;
  date: string;
  end: string | null;
  where: string | null;
  note: string;
  kind: Item["kind"];
  allDay: boolean;
};

/**
 * A guess at what sort of thing an event is, from the words people actually
 * put in calendar entries. It is only a starting point - the kind is one tap
 * to change once the item exists, and guessing wrong costs nothing.
 */
function guessKind(title: string, description: string): Item["kind"] {
  const t = `${title} ${description}`.toLowerCase();
  if (/\b(birthday|bday|anniversary|wedding|graduation|party|christening|funeral|memorial)\b/.test(t))
    return "celebration";
  if (/\b(flight|fly|trip|holiday|vacation|travel|depart|arriv|hotel|check in|check-in|safari|tour)\b/.test(t))
    return "trip";
  if (/\b(fees?|rent|premium|invoice|payment|due|renewal|subscription|insurance|tax|salary|bill)\b/.test(t))
    return "money";
  if (/\b(exam|interview|deadline|launch|graduat|licence|license|certification|results?|viva|defence)\b/.test(t))
    return "milestone";
  if (/\b(weekly|daily|every|recurring|standup|stand-up|class|lesson|training|gym)\b/.test(t))
    return "routine";
  if (/\b(build|renovat|project|install|migrat|rollout|roll-out|refurb)\b/.test(t)) return "project";
  return "milestone";
}

function dayOf(edge: { date?: string; dateTime?: string } | undefined): string | null {
  if (!edge) return null;
  if (edge.date) return edge.date;
  if (edge.dateTime) return edge.dateTime.slice(0, 10);
  return null;
}

type GoogleEvent = {
  id: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
};

/** Everything in the chosen calendars that falls inside the year. */
export async function readYearEvents(
  calendars: RemoteCalendar[],
  year: number,
): Promise<Candidate[]> {
  const timeMin = `${year}-01-01T00:00:00Z`;
  const timeMax = `${year + 1}-01-01T00:00:00Z`;
  const out: Candidate[] = [];

  for (const cal of calendars) {
    let pageToken: string | undefined;
    do {
      const qs = new URLSearchParams({
        timeMin,
        timeMax,
        singleEvents: "true",
        orderBy: "startTime",
        maxResults: "250",
        ...(pageToken ? { pageToken } : {}),
      });
      const res = await call(`${API}/calendars/${encodeURIComponent(cal.id)}/events?${qs}`);
      const body = await res.json();

      for (const e of (body.items ?? []) as GoogleEvent[]) {
        if (e.status === "cancelled") continue;
        const start = dayOf(e.start);
        if (!start || !start.startsWith(String(year))) continue;
        const title = (e.summary ?? "").trim();
        if (!title) continue;

        const allDay = Boolean(e.start?.date);
        // Google's all-day end is exclusive, so a one-day event ends the next
        // morning. Pull it back a day, and drop it entirely when that leaves
        // the same day we started on.
        let end = dayOf(e.end);
        if (allDay && end) {
          const d = new Date(`${end}T00:00:00Z`);
          d.setUTCDate(d.getUTCDate() - 1);
          end = d.toISOString().slice(0, 10);
        }
        if (end === start) end = null;

        out.push({
          eventId: e.id,
          calendarId: cal.id,
          calendarName: cal.name,
          title,
          date: start,
          end,
          where: e.location?.trim() || null,
          note: (e.description ?? "").trim(),
          kind: guessKind(title, e.description ?? ""),
          allDay,
        });
      }
      pageToken = body.nextPageToken;
    } while (pageToken);
  }

  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export type PullReview = { fresh: Candidate[]; already: Candidate[] };

/**
 * Split what Google returned into what is new and what is already here.
 *
 * Two tests, because one is not enough. The event id catches anything pulled or
 * pushed before and survives a rename. Title plus start date catches the case
 * the id cannot: an item typed into Anno by hand that happens to be the same
 * occasion, which is exactly what a second pull of someone's birthday looks
 * like. Both are scoped to the year on screen, so the same birthday next year
 * is correctly seen as new.
 */
export function reviewPull(candidates: Candidate[], existing: Item[]): PullReview {
  const seenIds = new Set(existing.map((i) => i.calendarEventId).filter(Boolean) as string[]);
  const seenTitles = new Set(
    existing.map((i) => `${i.title.trim().toLowerCase()}|${i.date}`),
  );

  const fresh: Candidate[] = [];
  const already: Candidate[] = [];
  const withinThisPull = new Set<string>();

  for (const c of candidates) {
    const key = `${c.title.trim().toLowerCase()}|${c.date}`;
    const known = seenIds.has(c.eventId) || seenTitles.has(key) || withinThisPull.has(key);
    if (known) {
      already.push(c);
    } else {
      fresh.push(c);
      withinThisPull.add(key);
    }
  }

  return { fresh, already };
}
