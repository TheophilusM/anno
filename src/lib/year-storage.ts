/*
 * Module: year-storage
 * Purpose: keep personal, example and Drive years apart, including unsaved edits.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 */

import * as drive from "./drive";
import { costFields, destinationCosts, type AskAmounts } from "./currency";
import { mergePlans, type ResolveConflict } from "./merge";
import { cacheYear, cachedYear, cachedYears } from "./offline";
import { expandMonthly, latest, missingIn, reconcileSeries, seriesOf } from "./repeat";
import { seedYear } from "./seed";
import { emptyYear, hydrate, type Item, type YearPlan } from "./types";

export type Home =
  | { mode: "device" | "local"; owner?: never }
  | { mode: "drive"; owner: string };

type Snapshot = { base?: YearPlan; plan: YearPlan; version: string | null };
export type YearFile = Snapshot & { home: Home; dirty: boolean; snapshots?: Map<number, Snapshot> };

export const thisYear = new Date().getFullYear();
export const defaultYear = thisYear + 1;

export function prefix(home: Home) {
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
  localStorage.setItem(draftKey(home, plan.year), JSON.stringify({ plan, version, base: file.base }));
}

export function clearDraft(file: YearFile) {
  const { home, plan } = file;
  const draft = readDraft(home, plan.year);
  if (draft?.plan.updatedAt === plan.updatedAt) localStorage.removeItem(draftKey(home, plan.year));
}

/*
 * The year as this device last saw it, in the shape openFile returns, so it
 * can go on screen while the real one is still being fetched. Marked
 * incomplete, because it is: no repeat reconciliation has run over it and
 * Drive has not confirmed it, and every panel that reports on incomplete
 * data already knows what to do with that.
 */
export async function openCached(home: Home, y: number, offline = false) {
  if (home.mode !== "drive") return null;
  const p = prefix(home);
  const draft = readDraft(home, y);
  // Opening a saved copy over a draft would let the first edit replace unsaved work.
  if (draft && !offline) return null;
  const copy = draft ?? await cachedYear(p, y);
  if (copy?.plan.year !== y) return null;
  const years = [...new Set([...cachedYears(p), ...storedYears(home), y])].sort((a, b) => a - b);
  const others: YearPlan[] = [];
  for (const other of years) {
    if (other === y) continue;
    const found = readDraft(home, other) ?? await cachedYear(p, other);
    if (found?.plan.year === other) others.push(hydrate(found.plan));
  }
  const plan = hydrate(copy.plan);
  /*
   * Seed repeats here as well. Without it the fast paint shows a year with
   * its recurring plans missing and they appear a second later when Drive
   * answers, which reads as the year having been wrong. Shown only: adding
   * them does not make the copy dirty, since openFile decides that.
   */
  const priorYears = others.filter((p) => p.year < y);
  const earlier = priorYears.flatMap((p) => p.items);
  const owed = missingIn(y, plan.items, earlier, plan.skipped);
  // Nothing here can prompt, so an amount needing a currency decision waits.
  const { safe, deferred } = withoutCurrencyDecisions(owed, earlier, priorYears, plan.currency ?? "USD");
  const shown = safe.length
    ? { ...plan, items: expandMonthly([...plan.items, ...safe], plan.skipped) }
    : plan;
  const file: YearFile = { home, plan: shown, base: draft ? draft.base : plan, version: copy.version, dirty: !!draft, snapshots: new Map() };
  return { file, years, others, incomplete: true, deferred };
}

export async function openFile(home: Home, y: number, ignoreDraft = false, previous?: YearFile, ask?: AskAmounts) {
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
      /*
       * No Drive. Unsaved work still opens from its draft, and a year nobody
       * has touched opens from the copy Drive last confirmed, which is the
       * only thing that lets the installed app start on a train.
       */
      // Discarding a draft requires a fresh Drive read. Never clear it against a cache.
      if (ignoreDraft) throw error;
      const saved = await openCached(home, y, true);
      if (!saved) throw error;
      return saved;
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
    if (result.plan) void cacheYear(prefix(home), result.plan, result.version);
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
  const priorYears = others.filter((p) => p.year < y).sort((a, b) => b.year - a.year);
  const earlier = priorYears.flatMap((p) => p.items);
  if (draft) {
    /*
     * A draft holds unsaved edits, and it used to return straight out of
     * here - which meant a year that had one never ran the repeat seeding at
     * all, so a plan marked monthly in one year never reached the next and
     * the year just looked empty. Unsaved edits are a reason to keep what is
     * here, not a reason to skip what is owed from an earlier year.
     *
     * Only the missing occurrences are added. Anything already present, or
     * skipped on purpose, is matched on its own date and left alone.
     */
    const planned = hydrate(draft.plan);
    const owed = missingIn(y, planned.items, earlier, planned.skipped);
    const { safe, deferred } = withoutCurrencyDecisions(owed, earlier, priorYears, planned.currency ?? "USD");
    const items = expandMonthly([...planned.items, ...safe], planned.skipped);
    const grown = items.length !== planned.items.length;
    const file: YearFile = {
      ...draft, home, snapshots, dirty: true,
      plan: grown ? { ...planned, items, updatedAt: new Date().toISOString() } : planned,
    };
    return { file, years, others, incomplete, deferred };
  }
  const seed = !plan && home.mode === "local" && y === defaultYear;
  const base = plan ? hydrate(plan) : seed ? seedYear(y) : emptyYear(y);
  if (base.year !== y) throw new Error(`Check the year in anno-${y}.json before opening it.`);

  if (!plan && !seed) base.currency = (previous?.plan ?? priorYears[0])?.currency ?? "USD";

  const linked = new Set((base.budgets ?? []).flatMap((b) => b.lines.map((l) => l.itemId ?? "")));
  for (const id of base.items.flatMap((i) => i.related ?? [])) linked.add(id);
  const kept = reconcileSeries(base.items, earlier, linked);
  const fresh = missingIn(y, kept, earlier, base.skipped);
  const originals = new Map(base.items.map((i) => [i.id, i]));
  const proposed = [...kept, ...fresh];
  const updates = new Map<string, Item[]>();
  for (const item of proposed) {
    if (originals.get(item.id) === item || item.repeat === "none") continue;
    const id = seriesOf(item);
    const group = updates.get(id) ?? [];
    group.push(item);
    updates.set(id, group);
  }

  // Series edits can also replace a budget in a year that was opened before.
  const sources = latest(earlier);
  const accepted = new Map<Item, Item | null>();
  let deferred = false;
  for (const [id, group] of updates) {
    const source = sources.get(id);
    if (!source) continue;
    const from = priorYears.find((p) => p.items.includes(source))?.currency ?? "USD";
    const to = base.currency ?? "USD";
    if (from === to) continue;
    const first = group[0]!;
    const revision = originals.has(first.id);
    // reviseCopy changes only the budget. Spending and estimates already belong to this year.
    const template = revision ? { ...first, estimates: [], expenses: [], spent: 0, setAside: 0 } : first;
    const costs = await destinationCosts(template, from, to, y, ask, group.length);
    if (!costs) deferred = true;
    for (const item of group) {
      accepted.set(item, costs
        ? { ...item, budget: costs.budget, estimates: revision ? item.estimates : costs.estimates }
        : originals.get(item.id) ?? null);
    }
  }
  const approved = proposed.flatMap((i) => accepted.has(i) ? accepted.get(i) ?? [] : i);
  const items = expandMonthly(approved, base.skipped);
  const dirty = seed || items.length !== base.items.length || items.some((i, index) => i !== base.items[index]);
  const file: YearFile = {
    home, version, dirty, snapshots, base: home.mode === "drive" ? base : undefined,
    plan: dirty ? { ...base, items, updatedAt: new Date().toISOString() } : base,
  };
  return { file, years, others, incomplete, deferred };
}

/*
 * A recurring plan copied into a year with a different currency needs its
 * amount confirmed, and only a clean online open can ask. Cached and draft
 * opens seed what carries no money question and leave the rest, rather than
 * writing last year's number under this year's symbol - R400 is not $400.
 * The deferred flag tells the caller a decision is still owed.
 *
 * What counts as a money question is costFields, the same list the prompt
 * builds its fields from. Checking the budget alone let a plan through whose
 * only amount was an itemised estimate.
 */
function withoutCurrencyDecisions(fresh: Item[], earlier: Item[], priorYears: YearPlan[], to: string) {
  const sources = latest(earlier);
  const safe: Item[] = [];
  let deferred = false;
  for (const item of fresh) {
    const source = sources.get(seriesOf(item));
    const from = source ? priorYears.find((p) => p.items.includes(source))?.currency ?? "USD" : to;
    if (from === to || !costFields(item).length) safe.push(item);
    else deferred = true;
  }
  return { safe, deferred };
}

export async function verifyReminderYears(file: YearFile, plan: YearPlan, others: YearPlan[]) {
  const { home, snapshots } = file;
  const stale = new Error("Reminder sync paused. Refresh your year to load the latest plans from Drive.");
  if (home.mode !== "drive" || !snapshots || file.dirty || file.plan !== plan) throw stale;
  const index = await drive.listYears(home.owner, true);
  if (file.dirty || file.plan !== plan || index.size !== others.length + (file.version ? 1 : 0)) throw stale;
  for (const year of [plan, ...others]) {
    if (readDraft(home, year.year)) throw stale;
    const files = index.get(year.year);
    const version = year === plan ? file.version : snapshots.get(year.year)?.version;
    if (year === plan && !version && !files && !plan.items.length) continue;
    if (files?.length !== 1 || drive.revision(files[0]!) !== version) throw stale;
  }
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
  const restored = { home, version: file.version, plan: before, dirty: true };
  try {
    check();
    await saveFile(restored);
  } catch {
    throw new Error(`Restored ${original.year}. Refresh and check ${before.year} for a second copy.`);
  }
  target.others = target.others.map((p) => p.year === before.year ? before : p);
  target.file.snapshots?.set(before.year, { plan: before, version: restored.version });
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

export async function saveFile(file: YearFile, onMerged?: (plan: YearPlan) => void, resolve?: ResolveConflict) {
  if (file.home.mode !== "drive") {
    writeLocal(file);
    clearDraft(file);
    return;
  }
  // Only one write runs per open year. Edits made during that request get
  // the returned revision, and the next request writes the latest edits.
  while (file.dirty) {
    const next = file.plan;
    let written: YearPlan = next;
    try {
      file.version = await drive.writeYear(file.home.owner, next, file.version);
    } catch (e) {
      // A draft from before we saved the common version needs manual recovery.
      if (!(e instanceof drive.YearConflict) || !file.version || !file.base) throw e;
      const current = await drive.readCurrent(file.home.owner, file.version);
      const merged = await mergePlans(file.base, next, hydrate(current.plan), resolve);
      if (!merged) throw e;
      const version = await drive.writeYear(file.home.owner, merged, current.version);
      // A second edit can arrive during the write or while a conflict dialog is open.
      let pending = merged;
      while (file.plan !== next) {
        const newer = file.plan;
        const replay = await mergePlans(next, newer, merged, resolve);
        if (!replay) throw e;
        if (file.plan === newer) {
          pending = replay;
          break;
        }
      }
      written = merged;
      file.version = version;
      file.plan = pending;
      onMerged?.(pending);
    }
    file.base = written;
    // What Drive now holds, kept for the next start with no network.
    void cacheYear(prefix(file.home), written, file.version);
    if (file.plan === written) {
      file.dirty = false;
      // The draft belongs to the submitted edit, even if the remote timestamp won.
      clearDraft({ ...file, plan: next });
    } else {
      keepDraft(file);
    }
  }
}
