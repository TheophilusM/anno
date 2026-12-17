/*
 * Module: year-storage
 * Purpose: keep personal, example and Drive years apart, including unsaved edits.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 */

import * as drive from "./drive";
import { expandMonthly, missingIn, reconcileSeries } from "./repeat";
import { seedYear } from "./seed";
import { emptyYear, hydrate, type YearPlan } from "./types";

export type Home =
  | { mode: "device" | "local"; owner?: never }
  | { mode: "drive"; owner: string };

type Snapshot = { plan: YearPlan; version: string | null };
export type YearFile = Snapshot & { home: Home; dirty: boolean; snapshots?: Map<number, Snapshot> };

export const thisYear = new Date().getFullYear();
export const defaultYear = thisYear + 1;

function prefix(home: Home) {
  if (home.mode === "drive") return `anno.drive.${home.owner}`;
  return home.mode === "device" ? "anno.device" : "anno.demo";
}

export function lastYear(home: Home): number {
  const saved = localStorage.getItem(`${prefix(home)}.year`);
  return saved && /^\d{4}$/.test(saved) ? Number(saved) : home.mode === "local" ? defaultYear : thisYear;
}

export function rememberYear(home: Home, year: number) {
  localStorage.setItem(`${prefix(home)}.year`, String(year));
}

function storedYears(home: Home) {
  const start = prefix(home) + ".";
  const years: number[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(start)) continue;
    const match = /^(\d{4})(?:\.draft)?$/.exec(key.slice(start.length));
    if (match) years.push(Number(match[1]));
  }
  return years;
}

export function deviceYears() {
  return [...new Set(storedYears({ mode: "device" }))].sort((a, b) => a - b);
}

export function deviceSource(year: number) {
  if (readDraft({ mode: "device" }, year)) {
    throw new Error("Resolve the unsaved changes in the device planner before copying this year.");
  }
  const raw = localStorage.getItem(`anno.device.${year}`);
  if (!raw) throw new Error("This device no longer has a copy of that year.");
  return raw;
}

function readLocal(home: Home, y: number) {
  const raw = localStorage.getItem(`${prefix(home)}.${y}`);
  return { plan: raw ? JSON.parse(raw) as YearPlan : null, version: raw };
}

function draftKey(home: Home, year: number) {
  return `${prefix(home)}.${year}.draft`;
}

function readDraft(home: Home, year: number): Snapshot | null {
  const raw = localStorage.getItem(draftKey(home, year));
  return raw ? JSON.parse(raw) as Snapshot : null;
}

export function keepDraft(file: YearFile) {
  const { home, plan, version } = file;
  localStorage.setItem(draftKey(home, plan.year), JSON.stringify({ plan, version }));
}

export function clearDraft(file: YearFile) {
  const { home, plan } = file;
  const draft = readDraft(home, plan.year);
  if (draft?.plan.updatedAt === plan.updatedAt) localStorage.removeItem(draftKey(home, plan.year));
}

export async function openFile(home: Home, y: number, ignoreDraft = false, previous?: YearFile) {
  const years = storedYears(home);
  const draft = !ignoreDraft && readDraft(home, y);
  const snapshots = new Map<number, Snapshot>();
  let index: drive.YearIndex = new Map();
  let incomplete = false;
  if (home.mode === "drive") {
    try {
      index = await drive.listYears(home.owner);
      years.push(...index.keys());
    } catch (error) {
      if (!draft) throw error;
      incomplete = true;
    }
  }

  // The active file is always fresh. Only reuse read-only context during a
  // year switch, never on refresh, recovery or an account change.
  const reuse = home.mode === "drive" && previous?.home.owner === home.owner &&
    previous.plan.year !== y && !ignoreDraft ? previous : undefined;
  async function read(year: number) {
    if (home.mode !== "drive") return readLocal(home, year);
    const cached = reuse?.plan.year === year && !reuse.dirty ? reuse : reuse?.snapshots?.get(year);
    const result = await drive.readYear(home.owner, year, index, year === y ? undefined : cached);
    if (year !== y && result.plan) snapshots.set(year, { plan: result.plan, version: result.version });
    return result;
  }

  const pending = [...new Set(years)].filter((year) => year !== y);
  const loaded = new Map<number, YearPlan>();
  async function loadOthers() {
    for (let i = 0; i < pending.length; i += 4) {
      await Promise.all(pending.slice(i, i + 4).map(async (other) => {
        try {
          const draftYear = readDraft(home, other);
          if (draftYear && home.mode === "drive") incomplete = true;
          const snapshot = draftYear ?? await read(other);
          if (snapshot.plan?.year === other) loaded.set(other, hydrate(snapshot.plan));
          else incomplete = true;
        } catch (error) {
          // Earlier years are required for repeats. A missing future year must
          // not block edits, and a local draft still needs to open offline.
          if (!draft && other < y) throw error;
          incomplete = true;
        }
      }));
    }
  }
  const [{ plan, version }] = await Promise.all([draft || read(y), loadOthers()]);
  const others = pending.flatMap((year) => loaded.get(year) ?? []);
  if (draft) {
    const file: YearFile = { ...draft, home, snapshots, dirty: true };
    return { file, years, others, incomplete };
  }
  const seed = !plan && home.mode === "local" && y === defaultYear;
  const base = plan ? hydrate(plan) : seed ? seedYear(y) : emptyYear(y);
  if (base.year !== y) throw new Error(`Check the year in anno-${y}.json before opening it.`);

  const earlier = others.filter((p) => p.year < y).flatMap((p) => p.items);

  const linked = new Set((base.budgets ?? []).flatMap((b) => b.lines.map((l) => l.itemId ?? "")));
  for (const id of base.items.flatMap((i) => i.related ?? [])) linked.add(id);
  const kept = reconcileSeries(base.items, earlier, linked);
  const fresh = missingIn(y, kept, earlier, base.skipped);
  const items = expandMonthly([...kept, ...fresh], base.skipped);
  const dirty = seed || kept !== base.items || items.length !== kept.length;
  const file: YearFile = {
    home, version, dirty, snapshots,
    plan: dirty ? { ...base, items, updatedAt: new Date().toISOString() } : base,
  };
  return { file, years, others, incomplete };
}

export async function restoreMove(file: YearFile, original: YearPlan, version: string | null, before: YearPlan, check: () => void) {
  const { home } = file;
  const target = await openFile(home, original.year);
  if (target.file.version !== version || target.file.dirty || file.dirty || readDraft(home, before.year)) {
    throw new drive.YearConflict();
  }
  if (home.mode === "drive" && file.version) await drive.checkVersion(home.owner, file.version);
  else if (readLocal(home, before.year).version !== file.version) throw new drive.YearConflict();
  check();
  // Put the plan back before removing the moved copy. Never lose both on a failed write.
  target.file.plan = { ...original, updatedAt: new Date().toISOString() };
  target.file.dirty = true;
  await saveFile(target.file);
  try {
    check();
    await saveFile({ home, version: file.version, plan: before, dirty: true });
  } catch {
    throw new Error(`Restored ${original.year}. Refresh and check ${before.year} for a second copy.`);
  }
  target.others = target.others.map((p) => p.year === before.year ? before : p);
  target.file.snapshots?.delete(before.year);
  return target;
}

export function writeLocal(file: YearFile) {
  const key = `${prefix(file.home)}.${file.plan.year}`;
  if (localStorage.getItem(key) !== file.version) throw new drive.YearConflict();
  const raw = JSON.stringify(file.plan);
  localStorage.setItem(key, raw);
  file.version = raw;
  file.dirty = false;
}

export async function saveFile(file: YearFile) {
  if (file.home.mode !== "drive") {
    writeLocal(file);
    clearDraft(file);
    return;
  }
  // Only one write runs per open year. Edits made during that request get
  // the returned revision, and the next request writes the latest edits.
  while (file.dirty) {
    const next = file.plan;
    file.version = await drive.writeYear(file.home.owner, next, file.version);
    if (file.plan === next) {
      file.dirty = false;
      clearDraft(file);
    } else {
      keepDraft(file);
    }
  }
}
