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

import { accessToken } from "./google-auth";
import type { YearPlan } from "./types";

const FOLDER_NAME = "Anno";
const FOLDER_MIME = "application/vnd.google-apps.folder";
const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";

export type DriveFile = { id: string; name: string; modifiedTime: string };

async function call(url: string, init: RequestInit = {}, retry = true): Promise<Response> {
  const token = await accessToken();
  const res = await fetch(url, {
    ...init,
    headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` },
  });
  if (res.status === 401 && retry) {
    sessionStorage.removeItem("anno.token");
    return call(url, init, false);
  }
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Drive said ${res.status}: ${body.slice(0, 180)}`);
  }
  return res;
}

let folderId: string | null = null;

/** The Anno folder, made on the first save if it is not there yet. */
export async function ensureFolder(): Promise<string> {
  if (folderId) return folderId;

  const cached = localStorage.getItem("anno.folderId");
  if (cached) {
    try {
      await call(`${API}/files/${cached}?fields=id,trashed`);
      folderId = cached;
      return cached;
    } catch {
      localStorage.removeItem("anno.folderId");
    }
  }

  const q = encodeURIComponent(
    `name='${FOLDER_NAME}' and mimeType='${FOLDER_MIME}' and trashed=false`,
  );
  const found = await call(`${API}/files?q=${q}&fields=files(id,name)`);
  const body = await found.json();
  if (body.files?.length) {
    folderId = body.files[0].id;
  } else {
    const made = await call(`${API}/files?fields=id`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: FOLDER_NAME, mimeType: FOLDER_MIME }),
    });
    folderId = (await made.json()).id;
  }
  localStorage.setItem("anno.folderId", folderId!);
  return folderId!;
}

function fileName(year: number) {
  return `anno-${year}.json`;
}

async function findFile(year: number): Promise<DriveFile | null> {
  const parent = await ensureFolder();
  const q = encodeURIComponent(
    `name='${fileName(year)}' and '${parent}' in parents and trashed=false`,
  );
  const res = await call(`${API}/files?q=${q}&fields=files(id,name,modifiedTime)`);
  const body = await res.json();
  return body.files?.[0] ?? null;
}

/** Every year the user has a file for, newest first. */
export async function listYears(): Promise<number[]> {
  const parent = await ensureFolder();
  const q = encodeURIComponent(`'${parent}' in parents and trashed=false`);
  const res = await call(`${API}/files?q=${q}&fields=files(id,name)&orderBy=name desc`);
  const body = await res.json();
  return (body.files ?? [])
    .map((f: DriveFile) => Number(/anno-(\d{4})\.json/.exec(f.name)?.[1]))
    .filter((n: number) => Number.isFinite(n))
    .sort((a: number, b: number) => b - a);
}

export async function readYear(year: number): Promise<YearPlan | null> {
  const file = await findFile(year);
  if (!file) return null;
  const res = await call(`${API}/files/${file.id}?alt=media`);
  return (await res.json()) as YearPlan;
}

export async function writeYear(plan: YearPlan): Promise<void> {
  const payload = JSON.stringify({ ...plan, updatedAt: new Date().toISOString() }, null, 2);
  const existing = await findFile(plan.year);

  if (existing) {
    await call(`${UPLOAD}/files/${existing.id}?uploadType=media`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: payload,
    });
    return;
  }

  const parent = await ensureFolder();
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

  await call(`${UPLOAD}/files?uploadType=multipart&fields=id`, {
    method: "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body,
  });
}

/** A link the user can open to see the folder in Drive for themselves. */
export function folderUrl(): string | null {
  const id = folderId ?? localStorage.getItem("anno.folderId");
  return id ? `https://drive.google.com/drive/folders/${id}` : null;
}
