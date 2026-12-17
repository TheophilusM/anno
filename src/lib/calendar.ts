/*
 * Module: calendar
 * Purpose: push the year into a calendar of its own in the user's Google account.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * A separate calendar named Anno rather than writing into the primary one, so
 * the whole lot can be hidden, shared or deleted in one move and nothing the
 * app does can touch an existing appointment.
 */

import { addDays, format, parseISO } from "date-fns";
import { calendarToken, forgetCalendarToken } from "./google-auth";
import type { Alert } from "./agenda";
import { leadMinutes } from "./reminders";
import type { Item } from "./types";
export { calendarReminderLabel } from "./reminders";

export const API = "https://www.googleapis.com/calendar/v3";
const CALENDAR_NAME = "Anno";

/** The calendar sharing writes to. Kept here so the pull can refuse to read it. */
export const SHARE_NAME = "Anno shared";
const CAL_KEY = "anno.calendarId";

class CalendarError extends Error {
  constructor(readonly status: number) {
    super(`Calendar could not complete the request (${status}). Try again.`);
  }
}

export function missingEvent(error: unknown): boolean {
  return error instanceof CalendarError && (error.status === 404 || error.status === 410);
}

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
  if (res.status === 401) {
    forgetCalendarToken();
    if (retry) return call(url, init, false);
    throw new Error("Reconnect Calendar and try again.");
  }
  if (!res.ok) throw new CalendarError(res.status);
  return res;
}

export async function ensureCalendar(): Promise<string> {
  const cached = localStorage.getItem(CAL_KEY);
  if (cached) {
    try {
      const calendar = await (await call(`${API}/users/me/calendarList/${encodeURIComponent(cached)}`)).json();
      if (!calendar.primary && calendar.accessRole === "owner") return cached;
      localStorage.removeItem(CAL_KEY);
    } catch (error) {
      if (!missingEvent(error)) throw error;
      localStorage.removeItem(CAL_KEY);
    }
  }

  const list = await call(`${API}/users/me/calendarList?minAccessRole=owner`);
  const body = await list.json();
  const found = (body.items ?? []).find(
    (c: { summary?: string; primary?: boolean }) => c.summary === CALENDAR_NAME && !c.primary,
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

export function eventDates(item: Item) {
  if (item.time && !item.end) {
    const start = new Date(`${item.date}T${item.time}:00`);
    const finish = new Date(start.getTime() + (item.minutes ?? 60) * 60000);
    return {
      start: { dateTime: start.toISOString() },
      end: { dateTime: finish.toISOString() },
    };
  }

  return {
    start: { date: item.date },
    end: { date: format(addDays(parseISO(item.end ?? item.date), 1), "yyyy-MM-dd") },
  };
}

const stamp = (utc: string) => utc.replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
const text = (s: string) => s.replace(/[\\,;]/g, "\\$&").replace(/\r\n?|\n/g, "\\n");

export function downloadAlerts(alerts: Alert[], year: number) {
  const now = stamp(new Date().toISOString());
  const events = alerts.flatMap(({ id, date, title, detail }) => [
    "BEGIN:VEVENT", "UID:" + text(id) + "-" + stamp(date) + "@anno",
    "DTSTAMP:" + now, "DTSTART:" + stamp(date) + "T090000", "DTEND:" + stamp(date) + "T091500",
    "TRANSP:TRANSPARENT", "CLASS:PRIVATE", "SUMMARY:" + text(title), "DESCRIPTION:" + text(detail),
    "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + text(title + "\n" + detail),
    "TRIGGER:PT0M", "END:VALARM", "END:VEVENT",
  ]);
  saveCalendar(["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Anno//EN", ...events, "END:VCALENDAR"], "anno-reminders-" + year);
}

export function downloadIcs(item: Item) {
  const dates = eventDates(item);
  const edge = (value: typeof dates.start) =>
    value.dateTime !== undefined ? ":" + stamp(value.dateTime) : ";VALUE=DATE:" + stamp(value.date);
  const lead = leadMinutes(item.remind);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Anno//EN",
    "BEGIN:VEVENT",
    `UID:${text(item.id)}@anno`,
    `DTSTAMP:${stamp(new Date().toISOString())}`,
    "DTSTART" + edge(dates.start),
    "DTEND" + edge(dates.end),
    `SUMMARY:${text(item.title)}`,
    item.where ? `LOCATION:${text(item.where)}` : "",
    `DESCRIPTION:${text(item.note)}`,
    ...(lead === null ? [] : [
      "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${text(item.title)}`,
      `TRIGGER:-PT${lead}M`, "END:VALARM",
    ]),
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter(Boolean);
  saveCalendar(lines, item.title.replace(/[^\w]+/g, "-").toLowerCase());
}

function saveCalendar(lines: string[], name: string) {
  // Fold by UTF-8 octets without splitting a character in a long weekly summary.
  const encoder = new TextEncoder();
  const folded = lines.map((line) => {
    let bytes = 0;
    let out = "";
    for (const c of line) {
      const size = encoder.encode(c).length;
      if (bytes + size > 75) {
        out += "\r\n ";
        bytes = 1;
      }
      out += c;
      bytes += size;
    }
    return out;
  });
  const file = new Blob([folded.join("\r\n") + "\r\n"], { type: "text/calendar;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = name + ".ics";
  a.click();
  URL.revokeObjectURL(a.href);
}

export async function pushItem(item: Item): Promise<string> {
  return writeEvent(item, await ensureCalendar());
}

/*
 * Which plan an event came from, written onto the event itself.
 *
 * The event id used to live only in the year file, so anything that lost the
 * file's newest copy - a save that did not finish, a conflict resolved in
 * favour of Drive, an older backup restored - left the event orphaned, and the
 * next push created a second one beside it. Google will hand the event back if
 * we stamp it, so the link survives the file.
 */
const STAMP = "annoItemId";

async function findStamped(item: Item, calendarId: string): Promise<string | null> {
  const query = `privateExtendedProperty=${encodeURIComponent(`${STAMP}=${item.id}`)}`;
  const res = await call(`${API}/calendars/${calendarId}/events?${query}&showDeleted=false&maxResults=1&fields=items(id)`);
  const found = (await res.json()).items as { id: string }[] | undefined;
  return found?.[0]?.id ?? null;
}

/* The whole year's stamps in one listing, so a sync is not a lookup per plan. */
async function stampedIndex(calendarId: string): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  let page: string | undefined;
  do {
    const paged = page ? `&pageToken=${encodeURIComponent(page)}` : "";
    const res = await call(`${API}/calendars/${calendarId}/events?showDeleted=false&maxResults=250&fields=nextPageToken,items(id,extendedProperties/private)${paged}`);
    const body = await res.json() as {
      nextPageToken?: string;
      items?: { id: string; extendedProperties?: { private?: Record<string, string> } }[];
    };
    for (const event of body.items ?? []) {
      const stamped = event.extendedProperties?.private?.[STAMP];
      if (stamped) found.set(stamped, event.id);
    }
    page = body.nextPageToken;
  } while (page);
  return found;
}

/*
 * `resolved` is the answer the caller already has: an id to update, or null
 * for "looked and there is nothing". Left out, this does the lookup itself.
 */
async function writeEvent(item: Item, target: string, resolved?: string | null): Promise<string> {
  if (item.sourceCalendarId === target) throw new Error("Choose a different source calendar.");
  const calendarId = encodeURIComponent(target);
  const lead = item.completedAt ? null : leadMinutes(item.remind);
  const payload = JSON.stringify({
    summary: item.title,
    description: item.note,
    location: item.where ?? "",
    reminders: { useDefault: false, overrides: lead === null ? [] : [{ method: "popup", minutes: lead }] },
    // Sent on updates too, so events written before this existed pick it up.
    extendedProperties: { private: { [STAMP]: item.id } },
    ...eventDates(item),
  });

  const known = item.calendarEventId ?? (resolved === undefined ? await findStamped(item, calendarId) : resolved);
  if (known) {
    try {
      const res = await call(`${API}/calendars/${calendarId}/events/${encodeURIComponent(known)}`, {
        method: "PATCH",
        body: payload,
      });
      return (await res.json()).id as string;
    } catch (error) {
      if (!missingEvent(error)) throw error;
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
  // Older plans used calendarEventId for both imports and exports. Any deletion
  // must stay on the dedicated Anno calendar, never the original calendar.
  const target = await ensureCalendar();
  if (target === item.sourceCalendarId) return;
  const calendarId = encodeURIComponent(target);
  try {
    await call(`${API}/calendars/${calendarId}/events/${encodeURIComponent(item.calendarEventId)}`, {
      method: "DELETE",
    });
  } catch (error) {
    if (!missingEvent(error)) throw error;
  }
}

export type PushResult = { id: string; eventId: string }[];

export function canSync(item: Item): boolean {
  // Nothing to put in a calendar without a day to put it on.
  if (!item.date) return false;
  return !item.sourceEventId || Boolean(item.calendarEventId);
}

/** The whole year in one go. Sequential on purpose - Google rate limits bursts. */
export async function pushYear(
  items: Item[],
  onProgress?: (done: number, total: number, written: PushResult[number]) => void,
): Promise<PushResult> {
  const out: PushResult = [];
  const selected = items.filter(canSync);
  if (!selected.length) return out;
  const target = await ensureCalendar();
  // Only worth a listing when something actually lost its event id.
  const orphans = selected.some((i) => !i.calendarEventId);
  const index = orphans ? await stampedIndex(encodeURIComponent(target)) : null;
  for (const item of selected) {
    const resolved = index ? index.get(item.id) ?? null : null;
    const written = { id: item.id, eventId: await writeEvent(item, target, resolved) };
    out.push(written);
    onProgress?.(out.length, selected.length, written);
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
  const mine = localStorage.getItem(CAL_KEY);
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
  time: string | null;
  minutes: number | null;
  where: string | null;
  note: string;
  kind: Item["kind"];
  allDay: boolean;
  possibleDuplicate?: boolean;
};

export function candidateKey(c: Candidate): string {
  return `${c.calendarId}|${c.eventId}`;
}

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
  const timeMin = new Date(year, 0, 1).toISOString();
  const timeMax = new Date(year + 1, 0, 1).toISOString();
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
        const instant = e.start?.dateTime ? parseISO(e.start.dateTime) : null;
        const start = instant ? format(instant, "yyyy-MM-dd") : e.start?.date;
        if (!start || !start.startsWith(String(year))) continue;
        const title = (e.summary ?? "").trim();
        if (!title) continue;

        // A timed appointment can cross midnight. Keep its duration so writing
        // it back never turns it into two complete days.
        const minutes = instant && e.end?.dateTime
          ? Math.max(1, Math.round((Date.parse(e.end.dateTime) - instant.getTime()) / 60000))
          : null;
        const end = e.end?.date ? format(addDays(parseISO(e.end.date), -1), "yyyy-MM-dd") : null;

        out.push({
          eventId: e.id,
          calendarId: cal.id,
          calendarName: cal.name,
          title,
          date: start,
          end: end === start ? null : end,
          time: instant ? format(instant, "HH:mm") : null,
          minutes,
          where: e.location?.trim() || null,
          note: (e.description ?? "").trim(),
          kind: guessKind(title, e.description ?? ""),
          allDay: !instant,
        });
      }
      pageToken = body.nextPageToken;
    } while (pageToken);
  }

  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? ""));
}

export type PullReview = { fresh: Candidate[]; already: Candidate[] };

export function reviewPull(candidates: Candidate[], existing: Item[]): PullReview {
  const seenIds = new Set(existing.filter((i) => i.sourceEventId).map((i) => `${i.sourceCalendarId}|${i.sourceEventId}`));
  const legacyIds = new Set(existing.filter((i) => !i.sourceEventId).map((i) => i.calendarEventId));
  const slot = (i: Item | Candidate) => `${i.title.trim().toLowerCase()}|${i.date}|${i.time ?? ""}`;
  const slots = new Set(existing.map(slot));
  const fresh: Candidate[] = [];
  const already: Candidate[] = [];

  for (const c of candidates) {
    const key = candidateKey(c);
    if (seenIds.has(key)) {
      already.push(c);
    } else {
      // The same title and time on two calendars can be two different events.
      const possibleDuplicate = slots.has(slot(c)) || legacyIds.has(c.eventId);
      fresh.push(possibleDuplicate ? { ...c, possibleDuplicate } : c);
      seenIds.add(key);
      slots.add(slot(c));
    }
  }

  return { fresh, already };
}
