/*
 * Module: drive
 * Purpose: read and write the plan files in the user's own Google Drive.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * A visible folder called Anno holding one JSON file per year. Visible is
 * the point: the appDataFolder would be tidier but the user cannot see it, and
 * being able to open the file yourself is most of the reason to build this
 * instead of signing up for something.
 *
 * The drive.file scope only ever shows this app the files it created itself, so
 * a search here can never see the rest of someone's Drive.
 */

import { accessToken, forgetToken, storedAccount } from "./google-auth";
import type { YearPlan } from "./types";

const FOLDER_NAME = "Anno";
const FOLDER_MIME = "application/vnd.google-apps.folder";
const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";

type DriveFile = { id: string; version: string };

/*
 * Named the cause rather than the symptom. "Another copy has changed" was
 * read as an offer to download a backup, which is the one thing it is not:
 * it means this tab is now writing over a newer file, and the usual reason
 * is Anno sitting open in a second tab or the installed app. Saying so is
 * what lets somebody close the other one instead of guessing.
 */
export class YearConflict extends Error {
  constructor() {
    super(
      "This year was saved somewhere else, so this copy is behind. Anno is probably open in another tab, window or device. Download the edits you made here, then open the latest version.",
    );
  }
}

async function call(
  owner: string,
  url: string,
  init: RequestInit = {},
  retry = true,
  allow404 = false,
  background = false,
): Promise<Response> {
  const token = await accessToken(!background);
  if (storedAccount()?.sub !== owner) throw new Error("Sign in again to save this year.");
  const res = await fetch(url, {
    cache: "no-store",
    ...init,
    headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` },
  });
  if (res.status === 401 && background) {
    forgetToken();
    throw new Error("Refresh your year to reconnect Drive before syncing reminders.");
  }
  if (res.status === 401 && retry) {
    forgetToken();
    return call(owner, url, init, false, allow404);
  }
  if (res.status === 412 || res.status === 409) throw new YearConflict();
  if (res.status === 404 && allow404) return res;
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Drive said ${res.status}: ${body.slice(0, 180)}`);
  }
  return res;
}

let folder: { owner: string; id: string } | null = null;

/** The Anno folder, made on the first save if it is not there yet. */
async function ensureFolder(owner: string): Promise<string> {
  if (folder?.owner === owner) return folder.id;

  const q = encodeURIComponent(
    `name='${FOLDER_NAME}' and mimeType='${FOLDER_MIME}' and trashed=false`,
  );
  const found = await call(owner, `${API}/files?q=${q}&fields=files(id,name)`);
  const body = await found.json();
  if (body.files?.length) {
    folder = { owner, id: body.files[0].id };
  } else {
    const made = await call(owner, `${API}/files?fields=id`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: FOLDER_NAME, mimeType: FOLDER_MIME }),
    });
    folder = { owner, id: (await made.json()).id };
  }
  return folder.id;
}

function fileName(year: number) {
  return `anno-${year}.json`;
}

async function findFile(owner: string, year: number): Promise<DriveFile | null> {
  const parent = await ensureFolder(owner);
  const q = encodeURIComponent(
    `name='${fileName(year)}' and '${parent}' in parents and trashed=false`,
  );
  const res = await call(owner, `${API}/files?q=${q}&fields=files(id,version)`);
  const body = await res.json();
  if (body.files?.length > 1) {
    throw new Error(`There are several copies of ${fileName(year)} in Drive. Keep one under that name and retry.`);
  }
  return body.files?.[0] ?? null;
}

export type YearIndex = Map<number, DriveFile[]>;

export async function listYears(owner: string, background = false): Promise<YearIndex> {
  if (background && folder?.owner !== owner) throw new Error("Refresh your year before syncing reminders.");
  const parent = await ensureFolder(owner);
  const q = encodeURIComponent(`'${parent}' in parents and trashed=false`);
  const index: YearIndex = new Map();
  let token = "";
  do {
    const page = token ? "&pageToken=" + encodeURIComponent(token) : "";
    const res = await call(owner, `${API}/files?q=${q}&fields=nextPageToken,files(id,name,version)&orderBy=name%20desc${page}`, {}, !background, false, background);
    const body = await res.json();
    for (const file of body.files ?? []) {
      const match = /^anno-(\d{4})\.json$/.exec(file.name);
      if (!match) continue;
      const year = Number(match[1]);
      const entries = index.get(year) ?? [];
      if (!entries.some((f) => f.id === file.id)) entries.push(file);
      index.set(year, entries);
    }
    token = body.nextPageToken;
  } while (token);
  return index;
}

export function revision(file: DriveFile): string {
  if (!file.id || !file.version) throw new Error("Drive did not return a file version.");
  return `${file.id}:${file.version}`;
}

export async function readYear(
  owner: string, year: number, index: YearIndex, cached?: { plan: YearPlan; version: string | null },
) {
  const files = index.get(year);
  if (!files?.length) return { plan: null, version: null };
  if (files.length > 1) {
    throw new Error(`There are several copies of ${fileName(year)} in Drive. Keep one under that name and retry.`);
  }
  const file = files[0]!;
  const version = revision(file);
  if (cached?.version === version && cached.plan.year === year) return { plan: cached.plan, version };
  const res = await call(owner, `${API}/files/${file.id}?alt=media`);
  const plan = await res.json() as YearPlan;
  if (plan.year !== year) throw new Error(`Check the year in ${fileName(year)} before opening it.`);
  return { plan, version };
}

/**
 * The file as it stands now, by id rather than by listing the folder. Used to
 * replay a save that lost the race: files.list is eventually consistent and
 * could hand back the very revision we are trying to get past.
 */
export async function readCurrent(owner: string, base: string) {
  const id = base.slice(0, base.indexOf(":"));
  const head = await call(owner, `${API}/files/${id}?fields=id,version,trashed`, {}, true, true);
  if (head.status === 404) throw new YearConflict();
  const file = await head.json();
  if (file.trashed) throw new YearConflict();
  const res = await call(owner, `${API}/files/${id}?alt=media`);
  return { plan: (await res.json()) as YearPlan, version: revision(file) };
}

export type DriveRevision = { id: string; modifiedTime: string; keepForever?: boolean };

async function currentHead(owner: string, base: string) {
  const id = base.split(":")[0];
  const res = await call(owner, `${API}/files/${id}?fields=id,version,trashed,headRevisionId`, {}, true, true);
  if (res.status === 404) throw new YearConflict();
  const file = await res.json();
  if (file.trashed || file.id !== id || !file.headRevisionId) throw new YearConflict();
  return { path: `${API}/files/${id}/revisions`, head: file.headRevisionId, version: revision(file) };
}

export async function listRevisions(owner: string, base: string) {
  const { head, version, path } = await currentHead(owner, base);
  if (version !== base) throw new YearConflict();
  const rows: DriveRevision[] = [];
  let token = "";
  do {
    const page = token ? "&pageToken=" + encodeURIComponent(token) : "";
    const res = await call(owner, path + "?fields=nextPageToken,revisions(id,modifiedTime,keepForever)" + page);
    const data = await res.json();
    rows.push(...(data.revisions ?? []));
    token = data.nextPageToken;
  } while (token);
  return rows.filter((r) => r.id !== head).sort((a, b) => Date.parse(b.modifiedTime) - Date.parse(a.modifiedTime));
}

export async function readRevision(owner: string, base: string, selected: DriveRevision) {
  const before = await currentHead(owner, base);
  if (before.version !== base || before.head === selected.id) throw new YearConflict();
  const url = before.path + "/" + encodeURIComponent(selected.id);
  let version = base;
  if (!selected.keepForever) {
    // Drive only permits downloading retained revisions. The user opts in before this call.
    const kept = await call(owner, url + "?fields=keepForever", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ keepForever: true }),
    });
    if (!(await kept.json()).keepForever) throw new Error("Drive could not keep this version.");
    const after = await currentHead(owner, base);
    if (before.head !== after.head) throw new YearConflict();
    version = after.version;
  }
  const res = await call(owner, url + "?alt=media");
  return { version, text: await res.text() };
}

export async function checkVersion(owner: string, base: string) {
  const id = base.slice(0, base.indexOf(":"));
  const current = await call(owner, `${API}/files/${id}?fields=id,version,trashed`, {}, true, true);
  if (current.status === 404) throw new YearConflict();
  const file = await current.json();
  if (file.trashed || revision(file) !== base) throw new YearConflict();
  return { id, etag: current.headers.get("ETag") };
}

export async function writeYear(owner: string, plan: YearPlan, base: string | null): Promise<string> {
  const payload = JSON.stringify(plan, null, 2);

  if (base) {
    /*
     * The revision carries the file id, so every save after the first goes
     * straight to the file. This used to find it by listing the folder and
     * compare that revision against the base, which is wrong: files.list is
     * eventually consistent and can still be handing back the revision from
     * before our own previous save. Two quick edits in one tab were enough to
     * raise a conflict with nobody else involved. The file itself is the
     * authority, and its validator goes up with the write where Drive
     * exposes one to the browser.
     */
    const { id, etag } = await checkVersion(owner, base);
    const saved = await call(owner, `${UPLOAD}/files/${id}?uploadType=media&fields=id,version`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...(etag ? { "If-Match": etag } : {}) },
      body: payload,
    });
    return revision(await saved.json());
  }

  // Nothing has been saved yet, so there should be no file to collide with.
  if (await findFile(owner, plan.year)) throw new YearConflict();

  const parent = await ensureFolder(owner);
  const boundary = "anno" + Math.random().toString(36).slice(2);
  const metadata = JSON.stringify({
    name: fileName(plan.year),
    parents: [parent],
    mimeType: "application/json",
  });
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${payload}\r\n` +
    `--${boundary}--`;

  const saved = await call(owner, `${UPLOAD}/files?uploadType=multipart&fields=id,version`, {
    method: "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body,
  });
  return revision(await saved.json());
}

/** A link the user can open to see the folder in Drive for themselves. */
export function folderUrl(): string | null {
  return folder && folder.owner === storedAccount()?.sub
    ? `https://drive.google.com/drive/folders/${folder.id}`
    : null;
}
