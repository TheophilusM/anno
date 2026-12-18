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
 * event. One "Anno shared" calendar per owner means everyone invited to it
 * sees the same items, including anything shared in an earlier year.
 *
 * What this deliberately is not is two-way editing. The owner writes, everyone
 * else reads and can copy an item into their own year. Reconciling simultaneous
 * edits from two people with no server to arbitrate is a different and much
 * larger piece of work, and pretending otherwise would lose somebody's changes.
 */

import { API, SHARE_NAME, call, eventDates, missingEvent } from "./calendar";
import { hydrate, newId, type Item, type YearPlan } from "./types";
import { parseImport } from "./item-json";

const SHARE_KEY = "anno.shareCalendarId";

/*
 * A Calendar extended property value tops out at 1024 characters, and an item
 * with a real note and a checklist goes past that. Rather than truncate - which
 * would lose data quietly, on the owner's side, where nobody would notice - the
 * payload is cut into numbered parts and put back together on the way out.
 */
const CHUNK = 900;

/*
 * Enough for an item many times longer than anything the app writes. The part
 * count comes off somebody else's calendar event, so it is bounded on the way
 * in. This is hygiene rather than a fix: the loop below already stops at the
 * first part that is not there, so a silly count was never going to spin.
 */
const MAX_PARTS = 40;

/*
 * Whatever the owner held back never leaves this function. Stripping it here,
 * at the point the payload is built, rather than hiding it in the recipient's
 * copy of the app, is the difference between a privacy setting and a polite
 * request: a held-back figure is not on the calendar at all, so there is
 * nothing for anyone to read back out of it.
 */
function sharedFields(item: Item) {
  const { kind, category, weight, title, date, end, time, minutes, where, budget, spent,
    people, note, checklist, links, remind, repeat, repeatUntil } = item;
  const hides = item.shareHides ?? [];
  return {
    kind, category, weight, title, date, end, time, minutes, where,
    budget: hides.includes("money") ? 0 : budget,
    spent: hides.includes("money") ? 0 : spent,
    people,
    note: hides.includes("note") ? "" : note,
    checklist, links, remind, repeat, repeatUntil,
  };
}

function pack(item: Item, year: number, currency: string): Record<string, string> {
  const showCurrency = !item.shareHides?.includes("money") && (item.budget || item.spent);
  const json = JSON.stringify({ id: item.id, ...sharedFields(item), currency: showCurrency ? currency : undefined });
  const out: Record<string, string> = { annoYear: String(year), annoId: item.id };
  for (let i = 0; i * CHUNK < json.length; i++) {
    out[`anno${i}`] = json.slice(i * CHUNK, (i + 1) * CHUNK);
  }
  out.annoParts = String(Math.ceil(json.length / CHUNK));
  return out;
}

function unpack(props: Record<string, string> | undefined): Pick<SharedIn, "item" | "currency"> | null {
  if (!props?.annoParts) return null;
  const parts = Number(props.annoParts);
  if (!Number.isInteger(parts) || parts < 1 || parts > MAX_PARTS) return null;

  let json = "";
  for (let i = 0; i < parts; i++) {
    const piece = props[`anno${i}`];
    if (piece === undefined) return null;
    json += piece;
  }

  /*
   * This was JSON.parse followed by a cast to Item, which trusted whoever
   * owns the shared calendar to have written well-formed fields. They are not
   * the attacker in the normal case, but they are not the app either, and a
   * copied plan goes straight into the reader's own year and from there into
   * their Drive file. A checklist that arrived as a string crashed the page
   * that rendered it; numbers that arrived as text quietly spoiled their
   * totals. It gets the same check as a pasted import file now.
   */
  const read = parseImport(json);
  if (!read.ok || !read.items[0]?.date) return null;

  const checked = read.items[0];
  const now = new Date().toISOString();
  return {
    currency: read.sources[0].currency,
    item: { ...checked, id: checked.id ?? newId(), createdAt: now, updatedAt: now },
  };
}

// Reviewing a group must never clear a restriction on one of its plans.
export function heldBack(items: Item[]) {
  return [...new Set(items.flatMap((item) => item.shareHides ?? []))];
}

export async function ensureShareCalendar(): Promise<string> {
  const cached = localStorage.getItem(SHARE_KEY);
  if (cached) {
    try {
      const calendar = await (await call(`${API}/users/me/calendarList/${encodeURIComponent(cached)}`)).json();
      if (!calendar.primary && calendar.accessRole === "owner") return cached;
      localStorage.removeItem(SHARE_KEY);
    } catch (error) {
      if (!missingEvent(error)) throw error;
      localStorage.removeItem(SHARE_KEY);
    }
  }

  const list = await (await call(`${API}/users/me/calendarList`)).json();
  const found = (list.items ?? []).find(
    (c: { summary?: string; accessRole?: string; primary?: boolean }) =>
      c.summary === SHARE_NAME && c.accessRole === "owner" && !c.primary,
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
  const people: Person[] = [];
  const url = new URL(`${API}/calendars/${encodeURIComponent(cal)}/acl`);
  let pageToken: string | undefined;
  do {
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const body = await (await call(url.toString())).json();
    for (const rule of body.items ?? []) {
      if (["none", "owner", "freeBusyReader"].includes(rule.role)) continue;
      // A grant made directly in Google can cover a whole group or domain.
      const { type, value } = rule.scope;
      const email = type === "default" ? "Anyone (public)" : type === "user" ? value : `${type} ${value}`;
      people.push({ ruleId: rule.id, email, role: rule.role });
    }
    pageToken = body.nextPageToken;
  } while (pageToken);
  return people;
}

type PublishedEvent = RemoteEvent & {
  summary?: string;
  description?: string;
  start?: { date?: string; dateTime?: string };
  htmlLink?: string;
  etag: string;
};

function invitationEntry(event: PublishedEvent) {
  const props = event.extendedProperties?.shared;
  const copy = unpack(props)?.item;
  const date = event.start?.date ?? event.start?.dateTime?.slice(0, 10) ?? copy?.date;
  const year = date?.slice(0, 4);
  return {
    id: event.id, etag: event.etag,
    title: event.summary || copy?.title || "Untitled event",
    date, year: year && /^\d{4}$/.test(year) ? year : "Unknown year",
    money: copy ? !!(copy.budget || copy.spent) : null,
    notes: !!(event.description || copy?.note),
    link: event.htmlLink && /^https:\/\/(calendar|www)\.google\.com\//.test(event.htmlLink)
      ? event.htmlLink : "https://calendar.google.com/",
  };
}

export type Invitation = { calendar: string; entries: ReturnType<typeof invitationEntry>[] };

// An invitation covers the calendar itself, including copies missing from Drive.
export async function readInvitation(): Promise<Invitation> {
  const calendar = await ensureShareCalendar();
  const url = new URL(`${API}/calendars/${encodeURIComponent(calendar)}/events`);
  url.searchParams.set("showDeleted", "false");
  url.searchParams.set("maxResults", "250");
  url.searchParams.set("fields", "nextPageToken,items(id,etag,summary,description,start,htmlLink,extendedProperties/shared)");
  const entries: Invitation["entries"] = [];
  let page: string | undefined;
  do {
    if (page) url.searchParams.set("pageToken", page);
    const body = await (await call(url.toString(), { cache: "no-store" })).json();
    if (!Array.isArray(body.items)) throw new Error("Could not verify the shared calendar.");
    for (const event of body.items as PublishedEvent[]) {
      if (!event.id || !event.etag) throw new Error("Could not verify a shared event.");
      entries.push(invitationEntry(event));
    }
    page = body.nextPageToken;
  } while (page);
  entries.sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || a.id.localeCompare(b.id));
  return { calendar, entries };
}

export async function addPerson(email: string, reviewed: Invitation): Promise<Person> {
  const current = await readInvitation();
  if (current.calendar !== reviewed.calendar || current.entries.length !== reviewed.entries.length ||
      current.entries.some((e, i) => e.id !== reviewed.entries[i]!.id || e.etag !== reviewed.entries[i]!.etag)) {
    throw new Error("The shared calendar changed. Review it again before inviting anyone.");
  }
  const cal = current.calendar;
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

function eventBody(item: Item, year: number, currency: string) {
  return {
    summary: item.title,
    description: (item.shareHides ?? []).includes("note") ? "" : item.note,
    location: item.where ?? "",
    ...eventDates(item),
    transparency: "transparent",
    extendedProperties: { shared: pack(item, year, currency) },
  };
}

/*
 * The shared event carries annoId, so a plan that lost its sharedEventId can
 * be matched back to the event it already has. Without this a share that
 * wrote the event but never got its id onto disk - an interrupted save, a
 * conflict resolved in favour of Drive - put a second copy on the shared
 * calendar for everyone invited to see. Same fault as the Anno calendar had.
 */
async function findShared(id: string, cal: string): Promise<string | null> {
  const query = `sharedExtendedProperty=${encodeURIComponent(`annoId=${id}`)}`;
  const res = await call(
    `${API}/calendars/${encodeURIComponent(cal)}/events?${query}&showDeleted=false&maxResults=1&fields=items(id)`,
  );
  const found = (await res.json()).items as { id: string }[] | undefined;
  return found?.[0]?.id ?? null;
}

/* Every stamp on the shared calendar at once, for a share of several plans. */
export async function sharedIndex(): Promise<Map<string, string>> {
  const cal = await ensureShareCalendar();
  const found = new Map<string, string>();
  let page: string | undefined;
  do {
    const paged = page ? `&pageToken=${encodeURIComponent(page)}` : "";
    const res = await call(
      `${API}/calendars/${encodeURIComponent(cal)}/events?showDeleted=false&maxResults=250&fields=nextPageToken,items(id,extendedProperties/shared)${paged}`,
    );
    const body = await res.json() as {
      nextPageToken?: string;
      items?: { id: string; extendedProperties?: { shared?: Record<string, string> } }[];
    };
    for (const ev of body.items ?? []) {
      const stamped = ev.extendedProperties?.shared?.annoId;
      if (stamped) found.set(stamped, ev.id);
    }
    page = body.nextPageToken;
  } while (page);
  return found;
}

/* `resolved` is the caller's answer: an id to reuse, or null for "looked, nothing". */
export async function shareItem(item: Item, year: number, resolved?: string | null, currency = "USD"): Promise<string> {
  const cal = await ensureShareCalendar();
  const base = `${API}/calendars/${encodeURIComponent(cal)}/events`;
  const known = item.sharedEventId
    ?? (resolved === undefined ? await findShared(item.id, cal) : resolved);

  if (known) {
    try {
      // Replace the snapshot so shortening a note cannot leave old chunks behind.
      await call(`${base}/${encodeURIComponent(known)}`, {
        method: "PUT",
        body: JSON.stringify(eventBody(item, year, currency)),
      });
      return known;
    } catch (error) {
      if (!missingEvent(error)) throw error;
    }
  }

  const made = await (
    await call(base, { method: "POST", body: JSON.stringify(eventBody(item, year, currency)) })
  ).json();
  return made.id as string;
}

export async function unshareItem(item: Item): Promise<void> {
  if (!item.sharedEventId) return;
  const cal = await ensureShareCalendar();
  try {
    await call(
      `${API}/calendars/${encodeURIComponent(cal)}/events/${encodeURIComponent(item.sharedEventId)}`,
      { method: "DELETE" },
    );
  } catch (error) {
    if (!missingEvent(error)) throw error;
  }
}

/* ---------- what others share with you ---------- */

export type SharedIn = {
  currency?: string;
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
      url.searchParams.set("sharedExtendedProperty", `annoYear=${year}`);
      if (pageToken) url.searchParams.set("pageToken", pageToken);

      const body = await (await call(url.toString())).json();
      for (const ev of (body.items ?? []) as RemoteEvent[]) {
        const snapshot = unpack(ev.extendedProperties?.shared);
        if (!snapshot) continue;
        out.push({
          ...snapshot,
          owner: ev.creator?.email ?? ev.organizer?.email ?? cal.summary,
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
  const rest = sharedFields(shared.item);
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
