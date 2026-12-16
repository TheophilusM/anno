/*
 * Module: share
 * Purpose: let someone else see the parts of your year you choose to show them.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * Sharing rides on a Google calendar rather than on the Drive file, and the
 * reason is the Drive scope. Anno asks for drive.file, which shows an app only
 * the files it created itself - a plan file your wife's browser did not create
 * is invisible to her copy of Anno, however thoroughly you share it. Widening
 * that to a scope that can read her whole Drive to deliver one file is not a
 * trade worth making.
 *
 * A calendar has none of that problem. Google already has a mature permission
 * model for calendars, the grant is a single ACL rule, and an item survives the
 * trip whole because a Calendar event carries arbitrary key-value data in
 * extendedProperties.shared, which is visible to everybody who can see the
 * event. So: one "Anno shared" calendar per person, granted once, and each
 * shared item is an event on it carrying its own JSON.
 *
 * What this deliberately is not is two-way editing. The owner writes, everyone
 * else reads and can copy an item into their own year. Reconciling simultaneous
 * edits from two people with no server to arbitrate is a different and much
 * larger piece of work, and pretending otherwise would lose somebody's changes.
 */

import { API, SHARE_NAME, call } from "./calendar";
import { hydrate, newId, type Item, type YearPlan } from "./types";

const SHARE_KEY = "anno.shareCalendarId";

/*
 * A Calendar extended property value tops out at 1024 characters, and an item
 * with a real note and a checklist goes past that. Rather than truncate - which
 * would lose data quietly, on the owner's side, where nobody would notice - the
 * payload is cut into numbered parts and put back together on the way out.
 */
const CHUNK = 900;

function pack(item: Item, year: number): Record<string, string> {
  const json = JSON.stringify(item);
  const out: Record<string, string> = { annoYear: String(year), annoId: item.id };
  for (let i = 0; i * CHUNK < json.length; i++) {
    out[`anno${i}`] = json.slice(i * CHUNK, (i + 1) * CHUNK);
  }
  out.annoParts = String(Math.ceil(json.length / CHUNK));
  return out;
}

function unpack(props: Record<string, string> | undefined): Item | null {
  if (!props?.annoParts) return null;
  const parts = Number(props.annoParts);
  let json = "";
  for (let i = 0; i < parts; i++) {
    const piece = props[`anno${i}`];
    if (piece === undefined) return null;
    json += piece;
  }
  try {
    return JSON.parse(json) as Item;
  } catch {
    return null;
  }
}

export async function ensureShareCalendar(): Promise<string> {
  const cached = localStorage.getItem(SHARE_KEY);
  if (cached) {
    const res = await call(`${API}/calendars/${encodeURIComponent(cached)}`).catch(() => null);
    if (res) return cached;
    localStorage.removeItem(SHARE_KEY);
  }

  const list = await (await call(`${API}/users/me/calendarList`)).json();
  const found = (list.items ?? []).find(
    (c: { summary?: string; accessRole?: string }) =>
      c.summary === SHARE_NAME && c.accessRole === "owner",
  );
  if (found) {
    localStorage.setItem(SHARE_KEY, found.id);
    return found.id;
  }

  const made = await (
    await call(`${API}/calendars`, {
      method: "POST",
      body: JSON.stringify({
        summary: SHARE_NAME,
        description:
          "Items from Anno that you have chosen to share. Hide it or delete it and nothing else in Anno changes.",
      }),
    })
  ).json();
  localStorage.setItem(SHARE_KEY, made.id);
  return made.id;
}

/* ---------- who you share with ---------- */

export type Person = { ruleId: string; email: string; role: string };

export async function listPeople(): Promise<Person[]> {
  const cal = await ensureShareCalendar();
  const body = await (await call(`${API}/calendars/${encodeURIComponent(cal)}/acl`)).json();
  return (body.items ?? [])
    .filter((r: { scope?: { type?: string; value?: string } }) => r.scope?.type === "user")
    .map((r: { id: string; role: string; scope: { value: string } }) => ({
      ruleId: r.id,
      email: r.scope.value,
      role: r.role,
    }))
    // The owner's own rule is always there and removing it is not a thing
    // anyone means to do.
    .filter((p: Person) => p.role !== "owner");
}

export async function addPerson(email: string): Promise<Person> {
  const cal = await ensureShareCalendar();
  const made = await (
    await call(`${API}/calendars/${encodeURIComponent(cal)}/acl?sendNotifications=true`, {
      method: "POST",
      body: JSON.stringify({ role: "reader", scope: { type: "user", value: email.trim() } }),
    })
  ).json();
  return { ruleId: made.id, email: email.trim(), role: made.role };
}

export async function removePerson(ruleId: string): Promise<void> {
  const cal = await ensureShareCalendar();
  await call(`${API}/calendars/${encodeURIComponent(cal)}/acl/${encodeURIComponent(ruleId)}`, {
    method: "DELETE",
  });
}

/* ---------- what you share ---------- */

function eventBody(item: Item, year: number) {
  const end = item.end ?? item.date;
  const endPlus = new Date(`${end}T00:00:00Z`);
  endPlus.setUTCDate(endPlus.getUTCDate() + 1);
  return {
    summary: item.title,
    description: item.note || undefined,
    location: item.where || undefined,
    start: { date: item.date },
    end: { date: endPlus.toISOString().slice(0, 10) },
    transparency: "transparent",
    extendedProperties: { shared: pack(item, year) },
  };
}

/** Returns the event id to store on the item, so the next write patches it. */
export async function shareItem(item: Item, year: number): Promise<string> {
  const cal = await ensureShareCalendar();
  const base = `${API}/calendars/${encodeURIComponent(cal)}/events`;

  if (item.sharedEventId) {
    const res = await call(`${base}/${encodeURIComponent(item.sharedEventId)}`, {
      method: "PATCH",
      body: JSON.stringify(eventBody(item, year)),
    }).catch(() => null);
    // Gone because the owner deleted it in Google Calendar directly. Make a
    // new one rather than leaving the item looking shared when it is not.
    if (res) return item.sharedEventId;
  }

  const made = await (
    await call(base, { method: "POST", body: JSON.stringify(eventBody(item, year)) })
  ).json();
  return made.id as string;
}

export async function unshareItem(item: Item): Promise<void> {
  if (!item.sharedEventId) return;
  const cal = await ensureShareCalendar();
  await call(
    `${API}/calendars/${encodeURIComponent(cal)}/events/${encodeURIComponent(item.sharedEventId)}`,
    { method: "DELETE" },
  ).catch(() => {
    // Already gone is the state we wanted.
  });
}

/* ---------- what others share with you ---------- */

export type SharedIn = {
  item: Item;
  owner: string;
  calendarId: string;
  calendarName: string;
};

type RemoteEvent = {
  id: string;
  organizer?: { email?: string; displayName?: string };
  creator?: { email?: string };
  extendedProperties?: { shared?: Record<string, string> };
};

/**
 * Every "Anno shared" calendar someone else has granted you, read for one year.
 * Calendars you own are skipped - your own shares are already your own items,
 * and showing them back to you as someone else's would be absurd.
 */
export async function readSharedWithMe(year: number): Promise<SharedIn[]> {
  const list = await (await call(`${API}/users/me/calendarList`)).json();
  const theirs = (list.items ?? []).filter(
    (c: { summary?: string; accessRole?: string }) =>
      c.summary === SHARE_NAME && c.accessRole !== "owner",
  );

  const out: SharedIn[] = [];
  for (const cal of theirs as { id: string; summary: string }[]) {
    let pageToken: string | undefined;
    do {
      const url = new URL(`${API}/calendars/${encodeURIComponent(cal.id)}/events`);
      url.searchParams.set("singleEvents", "true");
      url.searchParams.set("maxResults", "250");
      url.searchParams.set("timeMin", `${year}-01-01T00:00:00Z`);
      url.searchParams.set("timeMax", `${year + 1}-01-01T00:00:00Z`);
      url.searchParams.set("sharedExtendedProperty", `annoYear=${year}`);
      if (pageToken) url.searchParams.set("pageToken", pageToken);

      const body = await (await call(url.toString())).json();
      for (const ev of (body.items ?? []) as RemoteEvent[]) {
        const item = unpack(ev.extendedProperties?.shared);
        if (!item) continue;
        out.push({
          item,
          owner: ev.organizer?.email ?? ev.creator?.email ?? cal.summary,
          calendarId: cal.id,
          calendarName: cal.summary,
        });
      }
      pageToken = body.nextPageToken;
    } while (pageToken);
  }

  return out.sort((a, b) => a.item.date.localeCompare(b.item.date));
}

/**
 * Somebody else's item, made yours. A new id and nothing of the original's
 * plumbing, so copying it twice gives two items rather than one that fights
 * with itself over which calendar event it owns.
 */
export function asMyOwn(shared: SharedIn): Omit<Item, "id" | "createdAt" | "updatedAt"> {
  const { id, createdAt, updatedAt, calendarEventId, sharedEventId, ...rest } = shared.item;
  void id;
  void createdAt;
  void updatedAt;
  void calendarEventId;
  void sharedEventId;
  return {
    ...rest,
    checklist: rest.checklist.map((c) => ({ ...c, id: newId("c") })),
    note: rest.note
      ? `${rest.note}\n\nCopied from ${shared.owner}.`
      : `Copied from ${shared.owner}.`,
  };
}

/** Used only to normalise an item that came off a calendar written months ago. */
export function hydrateShared(items: SharedIn[], year: number): SharedIn[] {
  return items.map((s) => ({
    ...s,
    item: hydrate({ year, items: [s.item] } as YearPlan).items[0]!,
  }));
}
