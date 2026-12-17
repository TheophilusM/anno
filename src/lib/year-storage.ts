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
export type YearFile = Snapshot & { home: Home; dirty: boolean };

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

export async function openFile(home: Home, y: number, ignoreDraft = false) {
  const years = storedYears(home);
  const draft = !ignoreDraft && readDraft(home, y);
  const read = (year: number) =>
    home.mode === "drive" ? drive.readYear(home.owner, year) : readLocal(home, year);
  const { plan, version } = draft || await read(y);
  const others: YearPlan[] = [];
  let incomplete = false;
  if (home.mode === "drive") {
    try {
      years.push(...await drive.listYears(home.owner));
    } catch (error) {
      if (!draft) throw error;
      incomplete = true;
    }
  }
  // A future deadline can be due before its plan's year. Keep these reads
  // outside the file so saving, repeating and exporting cannot copy a plan.
  for (const other of new Set(years)) {
    if (other === y) continue;
    try {
      const snapshot = readDraft(home, other) ?? await read(other);
      if (snapshot.plan?.year === other) others.push(hydrate(snapshot.plan));
      else incomplete = true;
    } catch (error) {
      // Earlier years are required to reconcile repeats. Draft recovery must
      // still work offline and a missing future year must not block an edit.
      if (!draft && other < y) throw error;
      incomplete = true;
    }
  }
  if (draft) {
    const file: YearFile = { ...draft, home, dirty: true };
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
    home, version, dirty,
    plan: dirty ? { ...base, items, updatedAt: new Date().toISOString() } : base,
  };
  return { file, years, others, incomplete };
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
