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
import * as share from "./share";
import * as budgetLib from "./budget";
import { missingIn } from "./repeat";
import { seedYear } from "./seed";
import { applyImport as foldIn, type ItemExport } from "./item-json";
import {
  emptyYear,
  hydrate,
  type Budget,
  type BudgetLine,
  type IncomeLine,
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

  people: share.Person[];
  sharedWithMe: share.SharedIn[];
  shareBusy: boolean;
  shareNote: string | null;

  signIn: () => Promise<void>;
  startDemo: () => void;
  signOut: () => void;
  openYear: (year: number) => Promise<void>;
  refresh: () => Promise<void>;
  saveNow: () => Promise<void>;

  addItem: (draft: Omit<Item, "id" | "createdAt" | "updatedAt">) => Item;
  addItemForDate: (draft: Omit<Item, "id" | "createdAt" | "updatedAt">) => Promise<Item>;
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

  budgets: Budget[];
  addBudget: (month: number | null) => Budget;
  patchBudget: (id: string, patch: Partial<Budget>) => void;
  removeBudget: (id: string) => void;
  addLine: (budgetId: string, line: BudgetLine) => void;
  patchLine: (budgetId: string, lineId: string, patch: Partial<BudgetLine>) => void;
  removeLine: (budgetId: string, lineId: string) => void;
  addIncome: (budgetId: string, line: IncomeLine) => void;
  patchIncome: (budgetId: string, lineId: string, patch: Partial<IncomeLine>) => void;
  removeIncome: (budgetId: string, lineId: string) => void;
  relate: (a: string, b: string) => void;
  unrelate: (a: string, b: string) => void;

  loadSharing: () => Promise<void>;
  addPerson: (email: string) => Promise<void>;
  removePerson: (ruleId: string) => Promise<void>;
  setShared: (ids: string[], shared: boolean) => Promise<void>;
  copyShared: (shared: share.SharedIn) => void;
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
  const [people, setPeople] = useState<share.Person[]>([]);
  const [sharedWithMe, setSharedWithMe] = useState<share.SharedIn[]>([]);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);

  /*
   * Always offer the next two years, whether or not a file exists for them.
   * A year planner you cannot point at next year is not much of one, and a
   * year with no file is simply a year with nothing in it yet.
   */
  const offer = useCallback(
    (known: number[], y: number) =>
      [...new Set([...known, y, thisYear, thisYear + 1, thisYear + 2])].sort((a, b) => b - a),
    [],
  );

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /* Whatever the debounced save is holding, so it can be forced out early. */
  const waiting = useRef<YearPlan | null>(null);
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
      waiting.current = null;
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
      waiting.current = next;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(next), 900);
    },
    [flush],
  );

  const mutateBudgets = useCallback(
    (fn: (budgets: Budget[]) => Budget[]) => {
      setPlan((current) => {
        const next: YearPlan = {
          ...current,
          budgets: fn(current.budgets ?? []),
          updatedAt: new Date().toISOString(),
        };
        waiting.current = next;
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => void flush(next), 900);
        return next;
      });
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
        waiting.current = next;
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => void flush(next), 900);
        return next;
      });
    },
    [flush],
  );

  /**
   * Push out whatever the debounce is still holding. Called before the app
   * reloads itself onto a new build, so the last nine hundred milliseconds of
   * typing do not go with it.
   */
  const saveNow = useCallback(async () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const held = waiting.current;
    if (held) await flush(held);
  }, [flush]);

  /* ---- loading ---- */

  /*
   * The job a server would run on New Year's Eve, done when the year is
   * opened instead. Every earlier year that exists is read for things that
   * repeat, and whatever this year is missing gets written into it. Matched
   * on series and date, so opening the year again adds nothing.
   */
  const carryForward = useCallback(
    async (y: number, current: YearPlan, earlierYears: number[]): Promise<YearPlan> => {
      const before = earlierYears.filter((e) => e < y).sort((a, b) => b - a);
      if (!before.length) return current;

      const earlier: Item[] = [];
      for (const e of before) {
        try {
          if (modeRef.current === "drive") {
            const found = await drive.readYear(e);
            if (found) earlier.push(...hydrate(found).items);
          } else {
            const raw = localStorage.getItem(`${DEMO_KEY}.${e}`);
            if (raw) earlier.push(...hydrate(JSON.parse(raw) as YearPlan).items);
          }
        } catch {
          // A year that will not read is a year with nothing to carry. Losing
          // a repeat is bad; refusing to open the year at all is worse.
        }
      }

      const fresh = missingIn(y, current.items, earlier);
      if (!fresh.length) return current;

      const next: YearPlan = {
        ...current,
        items: [...current.items, ...fresh],
        updatedAt: new Date().toISOString(),
      };
      void flush(next);
      return next;
    },
    [flush],
  );

  const loadFromDrive = useCallback(
    async (y: number) => {
      const found = await drive.readYear(y);
      const base = found ? hydrate(found) : emptyYear(y);
      setPlan(base);
      setYear(y);
      const list = await drive.listYears();
      setYears(offer(list, y));
      setPlan(await carryForward(y, base, offer(list, y)));
    },
    [carryForward, offer],
  );

  const loadFromLocal = useCallback((y: number) => {
    try {
      const raw = localStorage.getItem(`${DEMO_KEY}.${y}`);
      /*
       * The seeded year is the demo's starting point, not a template. A later
       * year starts empty so carrying forward has something real to prove.
       */
      const base = raw
        ? hydrate(JSON.parse(raw) as YearPlan)
        : y === defaultYear
          ? seedYear(y)
          : emptyYear(y);
      // Write it now. Held only in memory, the seeded year has nothing for a
      // later year to carry forward from.
      if (!raw) localStorage.setItem(`${DEMO_KEY}.${y}`, JSON.stringify(base));
      setPlan(base);
      void carryForward(y, base, offer([], y)).then(setPlan);
    } catch {
      setPlan(seedYear(y));
    }
    setYear(y);
    setYears(offer([defaultYear], y));
  }, [carryForward, offer]);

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

  /*
   * An item belongs to the year its date is in, not to whichever year happens
   * to be open. Put a 2028 date on something while looking at 2027 and it is
   * written to the 2028 file and that year is opened, so the thing you just
   * made is in front of you rather than filed somewhere you did not choose.
   */
  const addItemForDate = useCallback(
    async (draft: Omit<Item, "id" | "createdAt" | "updatedAt">): Promise<Item> => {
      const target = Number(draft.date.slice(0, 4));
      if (!target || target === year) return addItem(draft);

      const now = new Date().toISOString();
      const made: Item = { ...draft, id: newId(), createdAt: now, updatedAt: now };

      if (mode === "drive") {
        const found = await drive.readYear(target);
        const base = found ? hydrate(found) : emptyYear(target);
        await drive.writeYear({ ...base, items: [...base.items, made], updatedAt: now });
      } else {
        const key = `${DEMO_KEY}.${target}`;
        const raw = localStorage.getItem(key);
        const base = raw ? hydrate(JSON.parse(raw) as YearPlan) : emptyYear(target);
        localStorage.setItem(
          key,
          JSON.stringify({ ...base, items: [...base.items, made], updatedAt: now }),
        );
      }

      await openYear(target);
      return made;
    },
    [addItem, year, mode, openYear],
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

  /* ---- budgets ---- */

  const touch = (b: Budget): Budget => ({ ...b, updatedAt: new Date().toISOString() });

  const addBudget = useCallback(
    (month: number | null) => {
      const made = budgetLib.newBudget(month, year);
      mutateBudgets((bs) => [...bs, made]);
      return made;
    },
    [mutateBudgets, year],
  );

  const patchBudget = useCallback(
    (id: string, patch: Partial<Budget>) =>
      mutateBudgets((bs) => bs.map((b) => (b.id === id ? touch({ ...b, ...patch }) : b))),
    [mutateBudgets],
  );

  const removeBudget = useCallback(
    (id: string) => mutateBudgets((bs) => bs.filter((b) => b.id !== id)),
    [mutateBudgets],
  );

  const addLine = useCallback(
    (budgetId: string, line: BudgetLine) =>
      mutateBudgets((bs) =>
        bs.map((b) => (b.id === budgetId ? touch({ ...b, lines: [...b.lines, line] }) : b)),
      ),
    [mutateBudgets],
  );

  const patchLine = useCallback(
    (budgetId: string, lineId: string, patch: Partial<BudgetLine>) =>
      mutateBudgets((bs) =>
        bs.map((b) =>
          b.id === budgetId
            ? touch({
                ...b,
                lines: b.lines.map((l) => (l.id === lineId ? { ...l, ...patch } : l)),
              })
            : b,
        ),
      ),
    [mutateBudgets],
  );

  const removeLine = useCallback(
    (budgetId: string, lineId: string) =>
      mutateBudgets((bs) =>
        bs.map((b) =>
          b.id === budgetId ? touch({ ...b, lines: b.lines.filter((l) => l.id !== lineId) }) : b,
        ),
      ),
    [mutateBudgets],
  );

  const addIncome = useCallback(
    (budgetId: string, line: IncomeLine) =>
      mutateBudgets((bs) =>
        bs.map((b) => (b.id === budgetId ? touch({ ...b, income: [...b.income, line] }) : b)),
      ),
    [mutateBudgets],
  );

  const patchIncome = useCallback(
    (budgetId: string, lineId: string, patch: Partial<IncomeLine>) =>
      mutateBudgets((bs) =>
        bs.map((b) =>
          b.id === budgetId
            ? touch({
                ...b,
                income: b.income.map((l) => (l.id === lineId ? { ...l, ...patch } : l)),
              })
            : b,
        ),
      ),
    [mutateBudgets],
  );

  const removeIncome = useCallback(
    (budgetId: string, lineId: string) =>
      mutateBudgets((bs) =>
        bs.map((b) =>
          b.id === budgetId ? touch({ ...b, income: b.income.filter((l) => l.id !== lineId) }) : b,
        ),
      ),
    [mutateBudgets],
  );

  /*
   * Written on one side only. Reading both directions is a filter and costs
   * nothing; keeping two lists in step costs a bug the first time a delete
   * misses one of them.
   */
  const relate = useCallback(
    (a: string, b: string) =>
      mutate((items) =>
        items.map((i) =>
          i.id === a && !(i.related ?? []).includes(b)
            ? { ...i, related: [...(i.related ?? []), b], updatedAt: new Date().toISOString() }
            : i,
        ),
      ),
    [mutate],
  );

  const unrelate = useCallback(
    (a: string, b: string) =>
      mutate((items) =>
        items.map((i) =>
          i.id === a || i.id === b
            ? {
                ...i,
                related: (i.related ?? []).filter((x) => x !== (i.id === a ? b : a)),
                updatedAt: new Date().toISOString(),
              }
            : i,
        ),
      ),
    [mutate],
  );

  /* ---- sharing ---- */

  const loadSharing = useCallback(async () => {
    if (mode !== "drive") return;
    setShareBusy(true);
    setShareNote(null);
    try {
      const [who, theirs] = await Promise.all([
        share.listPeople(),
        share.readSharedWithMe(year),
      ]);
      setPeople(who);
      setSharedWithMe(share.hydrateShared(theirs, year));
    } catch (e) {
      setShareNote(e instanceof Error ? e.message : "Could not reach Calendar.");
    } finally {
      setShareBusy(false);
    }
  }, [mode, year]);

  const addPerson = useCallback(async (email: string) => {
    setShareBusy(true);
    setShareNote(null);
    try {
      const made = await share.addPerson(email);
      setPeople((p) => [...p.filter((x) => x.email !== made.email), made]);
      setShareNote(`${made.email} can now see what you share. Google has told them.`);
    } catch (e) {
      setShareNote(e instanceof Error ? e.message : "Could not add them.");
    } finally {
      setShareBusy(false);
    }
  }, []);

  const removePerson = useCallback(async (ruleId: string) => {
    setShareBusy(true);
    setShareNote(null);
    try {
      await share.removePerson(ruleId);
      setPeople((p) => p.filter((x) => x.ruleId !== ruleId));
      setShareNote("Access removed. They keep nothing.");
    } catch (e) {
      setShareNote(e instanceof Error ? e.message : "Could not remove them.");
    } finally {
      setShareBusy(false);
    }
  }, []);

  const setShared = useCallback(
    async (ids: string[], shared: boolean) => {
      setShareBusy(true);
      setShareNote(null);
      try {
        const picked = plan.items.filter((i) => ids.includes(i.id));
        if (shared) {
          const written = new Map<string, string>();
          for (const item of picked) {
            written.set(item.id, await share.shareItem(item, year));
          }
          mutate((items) =>
            items.map((i) =>
              written.has(i.id) ? { ...i, sharedEventId: written.get(i.id)! } : i,
            ),
          );
          setShareNote(
            `${picked.length} item${picked.length === 1 ? "" : "s"} shared.` +
              (people.length === 0 ? " Nobody can see them until you add someone." : ""),
          );
        } else {
          for (const item of picked) await share.unshareItem(item);
          mutate((items) =>
            items.map((i) => {
              if (!ids.includes(i.id)) return i;
              const { sharedEventId, ...rest } = i;
              void sharedEventId;
              return rest;
            }),
          );
          setShareNote(
            `${picked.length} item${picked.length === 1 ? "" : "s"} taken back. Nobody can see them now.`,
          );
        }
      } catch (e) {
        setShareNote(e instanceof Error ? e.message : "Could not reach Calendar.");
      } finally {
        setShareBusy(false);
      }
    },
    [mutate, plan.items, year, people.length],
  );

  const copyShared = useCallback(
    (incoming: share.SharedIn) => {
      addItem(share.asMyOwn(incoming));
      setShareNote(`${incoming.item.title} is now yours as well, and theirs is untouched.`);
    },
    [addItem],
  );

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
      people,
      sharedWithMe,
      shareBusy,
      shareNote,
      signIn,
      startDemo,
      signOut,
      openYear,
      refresh,
      saveNow,
      addItem,
      addItemForDate,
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
      budgets: plan.budgets ?? [],
      addBudget,
      patchBudget,
      removeBudget,
      addLine,
      patchLine,
      removeLine,
      addIncome,
      patchIncome,
      removeIncome,
      relate,
      unrelate,
      loadSharing,
      addPerson,
      removePerson,
      setShared,
      copyShared,
    }),
    [
      status, mode, account, year, years, plan, sync, lastSaved, error,
      calendarBusy, calendarNote, people, sharedWithMe, shareBusy, shareNote,
      signIn, startDemo, signOut, openYear, refresh, saveNow,
      addItem, addItemForDate, patchItem, removeItem, toggleCheck, addCheck, removeCheck, loadExamples, importItems, adoptFromCalendar,
      pushToCalendar, syncYearToCalendar,
      plan.budgets, addBudget, patchBudget, removeBudget, addLine, patchLine, removeLine,
      addIncome, patchIncome, removeIncome, relate, unrelate,
      loadSharing, addPerson, removePerson, setShared, copyShared,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePlan(): Store {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("usePlan used outside PlanProvider");
  return ctx;
}
