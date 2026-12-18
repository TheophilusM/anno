/*
 * Module: offline
 * Purpose: keep a sealed local copy of each Drive year so the app opens without a network.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-18
 */

import { cryptoAvailable, open, seal, type Sealed } from "./crypto";
import type { YearPlan } from "./types";

/*
 * A draft is work that has not been saved. This is the opposite: the last
 * copy that Drive definitely has. Keeping one means a year can be opened with
 * no network at all, which a draft cannot do for a year nobody has edited.
 *
 * Sealed with the device key rather than written plainly, because unlike a
 * draft this sticks around for a week and holds every year, not the one being
 * edited. The key is non-extractable and lives in IndexedDB, so a copy of
 * localStorage on its own is not a copy of anybody's plans.
 */

/** How long a copy is worth opening. Past this it is more likely to mislead than help. */
export const CACHE_DAYS = 7;

type Cached = { plan: YearPlan; version: string | null; savedAt: number };

function key(prefix: string, year: number) {
  return `${prefix}.${year}.cache`;
}

export function cachedYears(prefix: string): number[] {
  const start = `${prefix}.`;
  const years: number[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const found = localStorage.key(i);
    if (!found?.startsWith(start)) continue;
    const match = /^(\d{4})\.cache$/.exec(found.slice(start.length));
    if (match) years.push(Number(match[1]));
  }
  return [...new Set(years)].sort((a, b) => a - b);
}

// A slower seal must not replace a newer revision or recreate a signed-out cache.
const pending = new Map<string, symbol>();

export async function cacheYear(prefix: string, plan: YearPlan, version: string | null): Promise<void> {
  if (!cryptoAvailable()) return;
  const slot = key(prefix, plan.year);
  const token = Symbol();
  pending.set(slot, token);
  try {
    const body: Cached = { plan, version, savedAt: Date.now() };
    const sealed = await seal(JSON.stringify(body));
    if (pending.get(slot) === token) localStorage.setItem(slot, JSON.stringify(sealed));
  } catch {
    /* A full or refused localStorage simply means no offline copy of this year. */
  } finally {
    if (pending.get(slot) === token) pending.delete(slot);
  }
}

/** The saved state of a year, if one was put aside recently enough to trust. */
export async function cachedYear(prefix: string, year: number): Promise<{ plan: YearPlan; version: string | null } | null> {
  if (!cryptoAvailable()) return null;
  try {
    const raw = localStorage.getItem(key(prefix, year));
    if (!raw) return null;
    const body = JSON.parse(await open(JSON.parse(raw) as Sealed)) as Cached;
    if (Date.now() - body.savedAt > CACHE_DAYS * 86_400_000) {
      localStorage.removeItem(key(prefix, year));
      return null;
    }
    return { plan: body.plan, version: body.version };
  } catch {
    /*
     * A copy that will not open is a copy that cannot be trusted - a changed
     * device key, a half-written entry, a tampered payload. Drop it and let
     * the year come from Drive.
     */
    try {
      localStorage.removeItem(key(prefix, year));
    } catch {
      /* Nothing more to do if storage refuses the removal too. */
    }
    return null;
  }
}

export function forgetCache(prefix: string): void {
  for (const slot of pending.keys()) {
    if (slot.startsWith(prefix + ".")) pending.delete(slot);
  }
  for (const year of cachedYears(prefix)) {
    try {
      localStorage.removeItem(key(prefix, year));
    } catch {
      /* Leaving one behind is better than throwing out of a sign-out. */
    }
  }
}

/*
 * navigator.onLine only knows whether there is a network, not whether Google
 * is reachable over it, so it is trusted when it says no and not when it says
 * yes. Everything else here treats a failed request as the real answer.
 */
export function offline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}
