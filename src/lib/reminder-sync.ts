import { format } from "date-fns";
import { API, call, eventDates, missingEvent } from "./calendar";
import { calendarConnected, storedAccount } from "./google-auth";
import { leadMinutes } from "./reminders";
import type { Alert } from "./agenda";
import type { Item } from "./types";

type Edge = { date?: string; dateTime?: string };
type Event = {
  id: string;
  etag: string;
  summary?: string;
  description?: string;
  start: Edge;
  end: Edge;
  reminders?: { useDefault?: boolean; overrides?: { method: string; minutes: number }[] };
  extendedProperties?: { private?: Record<string, string> };
  attendees?: unknown[];
  recurrence?: string[];
};

function sameTime(a: Edge, b: Edge) {
  return b.dateTime ? !!a.dateTime && Date.parse(a.dateTime) === Date.parse(b.dateTime) : a.date === b.date;
}

function alarm(minutes: number | null) {
  return { useDefault: false, overrides: minutes === null ? [] : [{ method: "popup", minutes }] };
}

function sameAlarm(event: Event, minutes: number | null) {
  const existing = event.reminders?.overrides ?? [];
  return event.reminders?.useDefault === false && (minutes === null ? !existing.length :
    existing.length === 1 && existing[0].method === "popup" && existing[0].minutes === minutes);
}

export async function syncReminders(
  owner: string, calendarId: string, items: Item[], alerts: Alert[], today: string, active: () => boolean,
  verifyYears: () => Promise<void>, preserve: Set<string> = new Set(),
) {
  async function request(path: string, init?: RequestInit) {
    if (!active() || storedAccount()?.sub !== owner || !calendarConnected()) {
      throw new Error("Reconnect Calendar in Settings to update reminders.");
    }
    // Never open a consent popup from the background, including after a 401.
    return call(API + path, init, false);
  }

  const id = encodeURIComponent(calendarId);
  const calendar = await (await request("/users/me/calendarList/" + id)).json();
  if (calendar.primary || calendar.accessRole !== "owner" || calendar.summary !== "Anno" ||
      calendarId === localStorage.getItem("anno.shareCalendarId")) {
    throw new Error("Check that you own the personal Anno calendar before syncing reminders.");
  }

  const path = "/calendars/" + id + "/events";
  const events: Event[] = [];
  let token = "";
  do {
    const page = token ? "&pageToken=" + encodeURIComponent(token) : "";
    const fields = "nextPageToken,items(id,etag,summary,description,start,end,reminders,extendedProperties/private,attendees/self,recurrence)";
    const res = await request(path + "?showDeleted=false&maxResults=250&fields=" + fields + page);
    const data = await res.json();
    events.push(...(data.items ?? []));
    token = data.nextPageToken;
  } while (token);

  // Check after reading Calendar so an old tab cannot overwrite a newer device's events.
  await verifyYears();
  const removals: Event[] = [];
  const pending = new Map(alerts.map((a) => [a.id, a]));
  const linked = new Map(items.filter((i) => i.calendarEventId && i.sourceCalendarId !== calendarId)
    .map((i) => [i.calendarEventId, i]));
  let changed = 0;
  let protectedAlerts = 0;
  async function write(event: Event | undefined, payload?: object) {
    const url = event ? path + "/" + encodeURIComponent(event.id) : path;
    try {
      await request(url, {
        method: !event ? "POST" : payload ? "PATCH" : "DELETE",
        headers: event ? { "If-Match": event.etag } : {},
        body: payload ? JSON.stringify(payload) : undefined,
      });
      changed++;
    } catch (e) {
      if (payload || !missingEvent(e)) throw e;
    }
  }

  async function putAlert(alert: Alert, event?: Event) {
    const start = { dateTime: new Date(alert.date + "T09:00:00").toISOString() };
    const end = { dateTime: new Date(alert.date + "T09:15:00").toISOString() };
    if (event && sameTime(event.start, start) && sameTime(event.end, end) &&
        event.summary === alert.title && event.description === alert.detail && sameAlarm(event, 0)) return;
    await write(event, {
      summary: alert.title, description: alert.detail, start, end, visibility: "private",
      transparency: "transparent", reminders: alarm(0),
      extendedProperties: { private: { annoAlert: alert.id } },
    });
  }

  for (const event of events) {
    const stamp = event.extendedProperties?.private;
    const item = linked.get(event.id);
    if (event.attendees?.length || event.recurrence?.length || !event.etag) {
      if (stamp?.annoAlert && pending.delete(stamp.annoAlert)) protectedAlerts++;
      continue;
    }
    if (item && stamp?.annoItemId === item.id && item.date) {
      linked.delete(event.id);
      const dates = eventDates(item);
      const minutes = item.completedAt ? null : leadMinutes(item.remind);
      if (event.summary !== item.title || !sameTime(event.start, dates.start) ||
          !sameTime(event.end, dates.end) || !sameAlarm(event, minutes)) {
        await write(event, { ...dates, summary: item.title, reminders: alarm(minutes) });
      }
      continue;
    }

    // Only reminder events created here can be removed. Never delete a plan or an imported event.
    const key = stamp?.annoAlert;
    if (!key || stamp.annoItemId || !event.start?.dateTime) continue;
    const alert = pending.get(key);
    if (alert) {
      await putAlert(alert, event);
      pending.delete(key);
    } else if (!preserve.has(key) && format(new Date(event.start.dateTime), "yyyy-MM-dd") >= today) {
      removals.push(event);
    }
  }
  for (const alert of pending.values()) await putAlert(alert);
  // A long run may span a save on another device. Keep deletions until last.
  if (changed && removals.length) await verifyYears();
  for (const event of removals) await write(event);
  if (changed) await verifyYears();
  return { changed, missing: linked.size + protectedAlerts };
}
