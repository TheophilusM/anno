"use client";

/*
 * Module: plan-store
 * Purpose: who is signed in, which year is open, and getting it saved.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * There is no server, so this is the whole application state. Writes are
 * debounced because every checkbox tick would otherwise be a Drive round trip,
 * and the save is fire-and-forget with a visible status rather than a spinner
 * that blocks the page.
 *
 * Demo mode keeps the same shape against localStorage. It exists so the app is
 * worth looking at before anyone signs in, and so it still works when Google is
 * unreachable.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import * as auth from "./google-auth";
import * as drive from "./drive";
import * as calendar from "./calendar";
import { seedYear } from "./seed";
import { applyImport as foldIn, type ItemExport } from "./item-json";
import {
  emptyYear,
  hydrate,
  KIND_CATEGORY,
  newId,
  type Account,
  type Item,
  type StorageMode,
  type YearPlan,
} from "./types";

type Status = "booting" | "signed-out" | "ready";
type Sync = "idle" | "saving" | "saved" | "error";

type Store = {
  status: Status;
  mode: StorageMode;
  account: Account | null;
  year: number;
  years: number[];
  plan: YearPlan;
  sync: Sync;
  lastSaved: Date | null;
  error: string | null;
  googleConfigured: boolean;
  calendarBusy: boolean;
  calendarNote: string | null;

  signIn: () => Promise<void>;
  startDemo: () => void;
  signOut: () => void;
  openYear: (year: number) => Promise<void>;
  refresh: () => Promise<void>;

  addItem: (draft: Omit<Item, "id" | "createdAt" | "updatedAt">) => Item;
  patchItem: (id: string, patch: Partial<Item>) => void;
  removeItem: (id: string) => void;
  toggleCheck: (itemId: string, entryId: string) => void;
  addCheck: (itemId: string, text: string) => void;
  removeCheck: (itemId: string, entryId: string) => void;
  loadExamples: () => void;
  importItems: (incoming: ItemExport[]) => void;
  adoptFromCalendar: (picked: calendar.Candidate[]) => number;
  pushToCalendar: (itemId: string) => Promise<void>;
  syncYearToCalendar: () => Promise<void>;
};

const Ctx = createContext<Store | null>(null);

const DEMO_KEY = "anno.demo";
const thisYear = new Date().getFullYear();
const defaultYear = thisYear + 1;

export function PlanProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<Status>("booting");
  const [mode, setMode] = useState<StorageMode>("local");
  const [account, setAccount] = useState<Account | null>(null);
  const [year, setYear] = useState(defaultYear);
  const [years, setYears] = useState<number[]>([defaultYear]);
  const [plan, setPlan] = useState<YearPlan>(() => emptyYear(defaultYear));
  const [sync, setSync] = useState<Sync>("idle");
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [calendarBusy, setCalendarBusy] = useState(false);
  const [calendarNote, setCalendarNote] = useState<string | null>(null);

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const modeRef = useRef<StorageMode>("local");
  modeRef.current = mode;

  /* ---- persistence ---- */

  const flush = useCallback(async (next: YearPlan) => {
    setSync("saving");
    try {
      if (modeRef.current === "drive") {
        await drive.writeYear(next);
      } else {
        localStorage.setItem(`${DEMO_KEY}.${next.year}`, JSON.stringify(next));
      }
      setSync("saved");
      setLastSaved(new Date());
      setError(null);
    } catch (e) {
      setSync("error");
      setError(e instanceof Error ? e.message : "Could not save.");
    }
  }, []);

  const commit = useCallback(
    (next: YearPlan) => {
      setPlan(next);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(next), 900);
    },
    [flush],
  );

  const mutate = useCallback(
    (fn: (items: Item[]) => Item[]) => {
      setPlan((current) => {
        const next: YearPlan = {
          ...current,
          items: fn(current.items),
          updatedAt: new Date().toISOString(),
        };
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => void flush(next), 900);
        return next;
      });
    },
    [flush],
  );

  /* ---- loading ---- */

  const loadFromDrive = useCallback(async (y: number) => {
    const found = await drive.readYear(y);
    setPlan(found ? hydrate(found) : emptyYear(y));
    setYear(y);
    const list = await drive.listYears();
    setYears(list.includes(y) ? list : [y, ...list].sort((a, b) => b - a));
  }, []);

  const loadFromLocal = useCallback((y: number) => {
    try {
      const raw = localStorage.getItem(`${DEMO_KEY}.${y}`);
      setPlan(raw ? hydrate(JSON.parse(raw) as YearPlan) : seedYear(y));
    } catch {
      setPlan(seedYear(y));
    }
    setYear(y);
    setYears([thisYear, defaultYear].sort((a, b) => b - a));
  }, []);

  /* ---- boot ---- */

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (localStorage.getItem(DEMO_KEY + ".on") === "1") {
        setMode("local");
        modeRef.current = "local";
        loadFromLocal(defaultYear);
        if (!cancelled) setStatus("ready");
        return;
      }
      if (!auth.googleConfigured) {
        if (!cancelled) setStatus("signed-out");
        return;
      }
      try {
        const profile = await auth.restore();
        if (!profile) throw new Error("no session");
        setAccount(profile);
        setMode("drive");
        modeRef.current = "drive";
        await loadFromDrive(defaultYear);
        if (!cancelled) setStatus("ready");
      } catch {
        if (!cancelled) setStatus("signed-out");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadFromDrive, loadFromLocal]);

  /* ---- actions ---- */

  const signIn = useCallback(async () => {
    setError(null);
    const profile = await auth.signIn();
    setAccount(profile);
    setMode("drive");
    modeRef.current = "drive";
    localStorage.removeItem(DEMO_KEY + ".on");
    await drive.ensureFolder();
    await loadFromDrive(defaultYear);
    setStatus("ready");
  }, [loadFromDrive]);

  const startDemo = useCallback(() => {
    localStorage.setItem(DEMO_KEY + ".on", "1");
    setMode("local");
    modeRef.current = "local";
    setAccount(null);
    loadFromLocal(defaultYear);
    setStatus("ready");
  }, [loadFromLocal]);

  const signOut = useCallback(() => {
    auth.signOut();
    localStorage.removeItem(DEMO_KEY + ".on");
    setAccount(null);
    setPlan(emptyYear(defaultYear));
    setStatus("signed-out");
  }, []);

  const openYear = useCallback(
    async (y: number) => {
      if (modeRef.current === "drive") await loadFromDrive(y);
      else loadFromLocal(y);
    },
    [loadFromDrive, loadFromLocal],
  );

  const refresh = useCallback(() => openYear(year), [openYear, year]);

  const addItem = useCallback(
    (draft: Omit<Item, "id" | "createdAt" | "updatedAt">) => {
      const now = new Date().toISOString();
      const made: Item = { ...draft, id: newId(), createdAt: now, updatedAt: now };
      mutate((items) => [...items, made]);
      return made;
    },
    [mutate],
  );

  const patchItem = useCallback(
    (id: string, patch: Partial<Item>) =>
      mutate((items) =>
        items.map((i) =>
          i.id === id ? { ...i, ...patch, updatedAt: new Date().toISOString() } : i,
        ),
      ),
    [mutate],
  );

  const removeItem = useCallback(
    (id: string) => mutate((items) => items.filter((i) => i.id !== id)),
    [mutate],
  );

  const toggleCheck = useCallback(
    (itemId: string, entryId: string) =>
      mutate((items) =>
        items.map((i) =>
          i.id !== itemId
            ? i
            : {
                ...i,
                updatedAt: new Date().toISOString(),
                checklist: i.checklist.map((c) =>
                  c.id === entryId ? { ...c, done: !c.done } : c,
                ),
              },
        ),
      ),
    [mutate],
  );

  const addCheck = useCallback(
    (itemId: string, text: string) =>
      mutate((items) =>
        items.map((i) =>
          i.id !== itemId
            ? i
            : { ...i, checklist: [...i.checklist, { id: newId("c"), text, done: false }] },
        ),
      ),
    [mutate],
  );

  const removeCheck = useCallback(
    (itemId: string, entryId: string) =>
      mutate((items) =>
        items.map((i) =>
          i.id !== itemId ? i : { ...i, checklist: i.checklist.filter((c) => c.id !== entryId) },
        ),
      ),
    [mutate],
  );

  const importItems = useCallback(
    (incoming: ItemExport[]) => mutate((items) => foldIn(incoming, items)),
    [mutate],
  );

  /**
   * Bring chosen Google events in as items, each carrying the event id it came
   * from so a later pull recognises it and a later push updates rather than
   * duplicates.
   */
  const adoptFromCalendar = useCallback(
    (picked: calendar.Candidate[]) => {
      const now = new Date().toISOString();
      mutate((items) => [
        ...items,
        ...picked.map((c) => ({
          id: newId(),
          kind: c.kind,
          title: c.title,
          date: c.date,
          end: c.end,
          where: c.where,
          category: KIND_CATEGORY[c.kind] ?? "event",
          weight: "normal" as const,
          budget: 0,
          spent: 0,
          people: [],
          note: c.note,
          checklist: [],
          links: [],
          remind: "none",
          calendarEventId: c.eventId,
          createdAt: now,
          updatedAt: now,
        })),
      ]);
      return picked.length;
    },
    [mutate],
  );

  /* ---- calendar ---- */

  const pushToCalendar = useCallback(
    async (itemId: string) => {
      const item = plan.items.find((i) => i.id === itemId);
      if (!item) return;
      setCalendarBusy(true);
      setCalendarNote(null);
      try {
        const eventId = await calendar.pushItem(item);
        mutate((items) =>
          items.map((i) => (i.id === itemId ? { ...i, calendarEventId: eventId } : i)),
        );
        setCalendarNote(`${item.title} is in your Anno calendar.`);
      } catch (e) {
        setCalendarNote(e instanceof Error ? e.message : "Could not reach Calendar.");
      } finally {
        setCalendarBusy(false);
      }
    },
    [mutate, plan.items],
  );

  const syncYearToCalendar = useCallback(async () => {
    setCalendarBusy(true);
    setCalendarNote(null);
    try {
      const written = await calendar.pushYear(plan.items, (done, total) =>
        setCalendarNote(`Writing ${done} of ${total}`),
      );
      const byId = new Map(written.map((w) => [w.id, w.eventId]));
      mutate((items) =>
        items.map((i) =>
          byId.has(i.id) ? { ...i, calendarEventId: byId.get(i.id)! } : i,
        ),
      );
      setCalendarNote(
        `${written.length} item${written.length === 1 ? "" : "s"} written to your Anno calendar.`,
      );
    } catch (e) {
      setCalendarNote(e instanceof Error ? e.message : "Could not reach Calendar.");
    } finally {
      setCalendarBusy(false);
    }
  }, [mutate, plan.items]);

  const loadExamples = useCallback(() => {
    const next = seedYear(year);
    commit(next);
  }, [commit, year]);

  const value = useMemo<Store>(
    () => ({
      status,
      mode,
      account,
      year,
      years,
      plan,
      sync,
      lastSaved,
      error,
      googleConfigured: auth.googleConfigured,
      calendarBusy,
      calendarNote,
      signIn,
      startDemo,
      signOut,
      openYear,
      refresh,
      addItem,
      patchItem,
      removeItem,
      toggleCheck,
      addCheck,
      removeCheck,
      loadExamples,
      importItems,
      adoptFromCalendar,
      pushToCalendar,
      syncYearToCalendar,
    }),
    [
      status, mode, account, year, years, plan, sync, lastSaved, error,
      calendarBusy, calendarNote,
      signIn, startDemo, signOut, openYear, refresh,
      addItem, patchItem, removeItem, toggleCheck, addCheck, removeCheck, loadExamples, importItems, adoptFromCalendar,
      pushToCalendar, syncYearToCalendar,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePlan(): Store {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("usePlan used outside PlanProvider");
  return ctx;
}
