"use client";

/*
 * Module: plan-store
 * Purpose: who is signed in, which year is open, and getting it saved.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * Local changes go to disk at once. Only the Drive request waits, so closing
 * the tab before the timer fires leaves a draft to pick up on the next visit.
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
import { useConflictDialog } from "@/components/patterns/ConflictDialog";
import { useCurrencyDialog } from "@/components/patterns/CurrencyDialog";
import { destinationCosts } from "./currency";
import { setCurrency } from "./format";
import * as calendar from "./calendar";
import { useReminderSync } from "./use-reminder-sync";
import * as share from "./share";
import { stamp } from "./merge";
import { rememberChange, remainingChanges, restoreChange, type Change } from "./undo";
import * as budgetLib from "./budget";
import {
  updateOccurrence, updateSeries, endSeries as stopRepeating, skipOccurrence, skipKey, expandMonthly,
} from "./repeat";
import {
  clearDraft, defaultYear, keepDraft, lastYear, openCached, openFile, prefix, rememberYear, restoreMove,
  saveFile, thisYear, writeLocal, type Home, type YearFile,
} from "./year-storage";
import { cachedYears, forgetCache, offline } from "./offline";
import { seedYear } from "./seed";
import { applyImport as foldIn, confirmImport, type ParsedItems } from "./item-json";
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
import { afterFailure, afterSuccess, mayLeave, type Sync } from "./sync-state";

type Store = {
  status: Status;
  mode: StorageMode;
  account: Account | null;
  year: number;
  years: number[];
  otherYears: YearPlan[];
  incomplete: boolean;
  deferred: boolean;
  visitYear: (year: number) => Promise<boolean>;
  plan: YearPlan;
  undoLabel: string | null;
  undoChange: () => Promise<void>;
  undoBusy: boolean;
  dismissUndo: () => void;
  sync: Sync;
  lastSaved: Date | null;
  error: string | null;
  googleConfigured: boolean;
  reminderSync: ReturnType<typeof useReminderSync>;
  calendarBusy: boolean;
  calendarNote: string | null;

  people: share.Person[];
  sharedWithMe: share.SharedIn[];
  shareBusy: boolean;
  shareNote: string | null;

  /*
   * Who was signed in last time. A reload has no token, and asking Google for
   * one needs a click behind it, so the gate offers this account by name
   * rather than starting from the account chooser.
   */
  knownAccount: auth.Profile | null;
  signIn: () => Promise<void>;
  resume: () => Promise<void>;
  startDemo: () => void;
  startLocal: () => void;
  replacePlan: (next: YearPlan) => void;
  listVersions: () => Promise<drive.DriveRevision[]>;
  readVersion: (selected: drive.DriveRevision) => Promise<string>;
  recoverDrive: () => Promise<boolean>;
  signOut: () => Promise<void>;
  openYear: (year: number) => Promise<void>;
  refresh: () => Promise<void>;
  setCurrencyCode: (code: string) => void;
  saveNow: () => Promise<boolean>;

  addItem: (draft: Omit<Item, "id" | "createdAt" | "updatedAt">) => Item;
  addItemForDate: (draft: Omit<Item, "id" | "createdAt" | "updatedAt">) => Promise<Item>;
  patchItem: (id: string, patch: Partial<Item>) => Promise<void>;
  patchSeries: (id: string, patch: Partial<Item>) => Promise<void>;
  endSeries: (id: string) => void;
  removeItem: (id: string) => Promise<void>;
  setTaskDue: (itemId: string, entryId: string, due: string | null) => void;
  toggleCheck: (itemId: string, entryId: string) => void;
  addCheck: (itemId: string, text: string) => void;
  renameCheck: (itemId: string, entryId: string, text: string) => void;
  removeCheck: (itemId: string, entryId: string) => void;
  loadExamples: () => void;
  importItems: (incoming: ParsedItems) => Promise<boolean>;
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

  loadSharing: () => Promise<boolean>;
  addPerson: (email: string, reviewed: share.Invitation) => Promise<boolean>;
  removePerson: (ruleId: string) => Promise<void>;
  setShared: (ids: string[], shared: boolean, hides?: ("money" | "note")[]) => Promise<void>;
  copyShared: (shared: share.SharedIn) => Promise<void>;
};

const Ctx = createContext<Store | null>(null);

const LOCAL_MODE = "anno.demo.on";

export function PlanProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<Status>("booting");
  const [mode, setMode] = useState<StorageMode>("local");
  const [account, setAccount] = useState<Account | null>(null);
  const [year, setYear] = useState(defaultYear);
  const [years, setYears] = useState<number[]>([defaultYear]);
  const [otherYears, setOtherYears] = useState<YearPlan[]>([]);
  const { resolveConflict, conflictDialog } = useConflictDialog();
  const { askAmounts, currencyDialog } = useCurrencyDialog();
  const [deferred, setDeferred] = useState(false);
  const [incomplete, setIncomplete] = useState(false);
  const [plan, setPlan] = useState<YearPlan>(() => emptyYear(defaultYear));

  /*
   * Before anything below renders, so no row ever draws a dollar sign for a
   * year kept in rand. Idempotent, which is what makes it safe during render.
   */
  setCurrency(plan.currency);
  const [history, setHistory] = useState<Change[]>([]);
  const [undoBusy, setUndoBusy] = useState(false);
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
   * The years somebody actually has, plus the one they are in. This used to
   * pad the list with the next two years so that a future year could be
   * reached at all, which worked until you wanted 2030: the padding solved
   * the problem twice and then stopped. Plan another year asks instead, so
   * the list stays a statement about their data rather than a guess, and
   * Storage can count it honestly.
   *
   * Newest first, unlike the months and plans inside a year, which read
   * downwards. The list only grows at the recent end: ten years in, ascending
   * order would bury next year at the bottom behind a decade nobody is
   * planning any more. What you want is always near the top this way.
   */
  const offer = useCallback(
    (known: number[], y: number) => [...new Set([...known, y, thisYear])].sort((a, b) => b - a),
    [],
  );

  const active = useRef<YearFile | null>(null);
  const opening = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const writing = useRef<Promise<boolean> | null>(null);
  const busy = useRef(false);
  busy.current = calendarBusy || shareBusy;

  // A calendar or assistant callback may finish after the user left its year.
  const currentFile = useCallback(() => {
    const file = active.current;
    if (file?.home.mode !== mode || file.home.owner !== account?.sub || file.plan.year !== year) return null;
    return file;
  }, [mode, account?.sub, year]);

  /*
   * Which kind of failure it was, readable straight after the await that
   * caused it. The sync state is a render away and callers need it now.
   */
  const stale = useRef(false);

  const failed = useCallback((e: unknown) => {
    const next = afterFailure(e);
    stale.current = next.stale;
    setSync(next.sync);
    setError(next.error);
  }, []);

  const saved = useCallback(() => {
    const next = afterSuccess();
    stale.current = next.stale;
    setSync(next.sync);
    setLastSaved(new Date());
    setError(next.error);
  }, []);

  const saveNow = useCallback((): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    if (writing.current) return writing.current;
    const file = active.current;
    if (!file?.dirty) return Promise.resolve(true);

    setSync("saving");
    writing.current = saveFile(file, (merged) => {
      if (active.current !== file) return;
      setPlan(merged);
      // An older undo snapshot would remove the other device's edits.
      setHistory([]);
    }, resolveConflict)
      .then(() => {
        if (active.current !== file || file.dirty) return false;
        saved();
        return true;
      })
      .catch((e) => {
        if (active.current === file) failed(e);
        return false;
      })
      .finally(() => {
        if (active.current === file) writing.current = null;
      });
    return writing.current;
  }, [failed, saved, resolveConflict]);

  const commit = useCallback((next: YearPlan, label?: string, group?: string) => {
    const file = active.current;
    if (!file || file.plan.year !== next.year) return;
    const before = file.plan;
    /*
     * Stamp here rather than at the forty places that build a new plan. Every
     * edit funnels through commit, so this is the one spot that can see what
     * actually changed - and a merge is only as good as those stamps.
     */
    const marked = stamp(before, next, new Date().toISOString());
    setHistory((past) => label ? rememberChange(past, { before, after: marked, label, group }) : []);
    file.plan = marked;
    file.dirty = true;
    setPlan(marked);
    if (file.home.mode !== "drive") {
      try {
        writeLocal(file);
        saved();
      } catch (e) {
        failed(e);
        if (e instanceof drive.YearConflict) keepDraft(file);
      }
      return;
    }

    try {
      keepDraft(file);
    } catch {
      // A full browser store means we cannot wait for the debounce.
      void saveNow();
      return;
    }
    setSync("saving");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void saveNow(), 900);
  }, [failed, saveNow, saved]);

  const replacePlan = useCallback((next: YearPlan) => {
    const file = currentFile();
    if (!file || file.plan !== plan || file.dirty || busy.current || writing.current) {
      throw new Error("The year changed. Review it again before continuing.");
    }
    opening.current++;
    if (next.year !== year) throw new Error(`Open ${next.year} before restoring its backup.`);
    const base = hydrate(next);
    commit({
      ...base,
      items: expandMonthly(base.items, base.skipped),
      updatedAt: new Date().toISOString(),
    });
  }, [year, plan, commit, currentFile]);

  const mutateBudgets = useCallback((fn: (budgets: Budget[]) => Budget[], label?: string, group?: string) => {
    const current = currentFile()?.plan;
    if (!current) return;
    commit({ ...current, budgets: fn(current.budgets ?? []), updatedAt: new Date().toISOString() }, label, group);
  }, [commit, currentFile]);

  const mutate = useCallback((
    fn: (items: Item[]) => Item[],
    budgets?: (current: Budget[]) => Budget[],
    skip?: string,
    label?: string,
    group?: string,
  ) => {
    const current = currentFile()?.plan;
    if (!current) return;
    const skipped = skip ? [...(current.skipped ?? []), skip] : current.skipped;
    commit({
      ...current,
      skipped,
      items: expandMonthly(fn(current.items), skipped),
      budgets: budgets ? budgets(current.budgets ?? []) : current.budgets,
      updatedAt: new Date().toISOString(),
    }, label, group);
  }, [commit, currentFile]);

  useEffect(() => {
    const retry = () => {
      if (active.current?.home.mode === "drive") void saveNow();
    };
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [saveNow]);

  const show = useCallback(({ file, years, others, incomplete, deferred }: Awaited<ReturnType<typeof openFile>>) => {
    const y = file.plan.year;
    rememberYear(file.home, y);
    active.current = file;
    setHistory([]);
    setPlan(file.plan);
    setOtherYears(others);
    setIncomplete(incomplete);
    setDeferred(deferred);
    setYear(y);
    setYears(offer(years, y));
    setError(null);
    setSync("idle");
    setLastSaved(null);
    if (file.dirty) commit(file.plan);
  }, [commit, offer]);

  const undoChange = useCallback(async () => {
    const file = currentFile();
    const change = history.at(-1);
    if (!file || !change || busy.current || undoBusy) return;
    const previous = restoreChange(change, file.plan);
    if (!previous) return;
    const request = ++opening.current;
    if (!change.move) {
      commit(previous);
      // commit stamps a new object. The next undo must match that exact version.
      setHistory(remainingChanges(history, file.plan));
      return;
    }
    const check = () => {
      if (request !== opening.current || file.plan !== change.after || busy.current) throw new drive.YearConflict();
    };
    setUndoBusy(true);
    try {
      const target = await restoreMove(file, change.move.original, change.move.version, previous, check);
      check();
      show(target);
    } catch (e) {
      setError(e instanceof drive.YearConflict ? "One of the years changed. Refresh and check both years before moving this plan." :
        e instanceof Error ? e.message : "Could not undo this move.");
    } finally {
      setUndoBusy(false);
    }
  }, [commit, currentFile, history, show, undoBusy]);

  const switchYear = useCallback(async (y: number, append?: Item) => {
    const source = currentFile();
    if (busy.current) {
      setError("Wait for Calendar to finish before opening another year.");
      return false;
    }
    const request = ++opening.current;
    if (!source) return false;
    const leaving = mayLeave(await saveNow(), stale.current);
    if (!leaving.ok) {
      setError(leaving.error);
      return false;
    }
    if (request !== opening.current) return false;
    const original = source.plan;
    try {
      const target = await openFile(source.home, y, false, source, askAmounts);
      if (request !== opening.current || source.plan !== original || busy.current) return false;
      if (append) {
        const base = target.file.plan;
        const approved = await destinationCosts(append, original.currency ?? "USD", base.currency ?? "USD", y, askAmounts);
        if (!approved) throw new Error("Plan not added. Confirm the destination amounts to continue.");
        if (request !== opening.current || source.plan !== original || busy.current) return false;
        Object.assign(append, approved);
        target.file.plan = {
          ...base,
          items: expandMonthly([...base.items, append], base.skipped),
          updatedAt: new Date().toISOString(),
        };
        target.file.dirty = true;
      }
      show(target);
      return true;
    } catch (e) {
      if (append) throw e;
      if (request === opening.current) {
        setError(e instanceof Error ? e.message : `Could not open ${y}.`);
      }
      return false;
    }
  }, [saveNow, show, currentFile, askAmounts]);

  const openYear = useCallback(async (y: number) => {
    await switchYear(y);
  }, [switchYear]);
  const refresh = useCallback(() => openYear(year), [openYear, year]);

  /*
   * Back on a network after opening from the cache. Unsaved work goes up
   * first, where a year that moved on meanwhile merges exactly as a second
   * tab's would; with nothing pending, take the real copy instead.
   */
  useEffect(() => {
    if (!incomplete || mode !== "drive") return;
    const back = () => void (active.current?.dirty ? saveNow() : refresh());
    window.addEventListener("online", back);
    return () => window.removeEventListener("online", back);
  }, [incomplete, mode, refresh, saveNow]);

  const transferItem = useCallback(async (moved: Item, items: Item[], budgets: Budget[]) => {
    const source = currentFile();
    const request = ++opening.current;
    if (!source || !(await saveNow())) throw new Error("Save this year before moving the plan.");
    const check = () => {
      if (request !== opening.current || source.plan !== plan || busy.current) {
        throw new Error("This year changed while moving the plan. Check both years before retrying.");
      }
    };
    check();
    const y = Number(moved.date.slice(0, 4));
    const target = await openFile(source.home, y, false, source, askAmounts);
    check();
    const base = target.file.plan;
    if (base.items.some((i) => i.id === moved.id)) {
      throw new Error(`A copy is already in ${y}. Check both years before moving it again.`);
    }
    const approved = await destinationCosts(moved, plan.currency ?? "USD", base.currency ?? "USD", y, askAmounts);
    if (!approved) throw new Error("Plan stayed in " + plan.year + ". Confirm the destination amounts to move it.");
    check();
    target.file.plan = {
      ...base, items: expandMonthly([...base.items, approved], base.skipped),
      updatedAt: new Date().toISOString(),
    };
    target.file.dirty = true;
    // Two year files cannot be saved atomically. A failed move must leave
    // at least one copy of the plan.
    await saveFile(target.file);
    check();
    commit({ ...plan, items, budgets, updatedAt: new Date().toISOString() });
    if (!(await saveNow())) throw new Error(`Copied to ${y}. Retry saving this year to finish the move.`);
    if (request === opening.current) {
      target.others = target.others.map((p) => p.year === plan.year ? source.plan : p);
      target.file.snapshots?.set(plan.year, { plan: source.plan, version: source.version });
      show(target);
      setHistory([{ before: base, after: target.file.plan, label: `Moved from ${plan.year} to ${y}`,
        move: { original: plan, version: source.version } }]);
    }
  }, [commit, plan, saveNow, show, currentFile, askAmounts]);

  const savedDriveFile = useCallback(() => {
    const file = currentFile();
    if (file?.home.mode !== "drive" || file.plan !== plan || file.dirty || writing.current || busy.current) {
      throw new Error("The year changed. Check the save status and open version history again.");
    }
    if (!file.version) throw new Error("Save this year to Drive before checking its history.");
    return { file, owner: file.home.owner, base: file.version };
  }, [currentFile, plan]);

  const listVersions = useCallback(async () => {
    const { owner, base } = savedDriveFile();
    return drive.listRevisions(owner, base);
  }, [savedDriveFile]);

  const readVersion = useCallback(async (selected: drive.DriveRevision) => {
    const { file, owner, base } = savedDriveFile();
    const result = await drive.readRevision(owner, base, selected);
    if (savedDriveFile().file !== file || file.version !== base) throw new drive.YearConflict();
    // Retention can advance Drive metadata without changing the current year's contents.
    file.version = result.version;
    return result.text;
  }, [savedDriveFile]);

  const recoverDrive = useCallback(async () => {
    const file = currentFile();
    if (!file?.dirty || writing.current || busy.current) return false;
    const request = ++opening.current;
    const draft = file.plan;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(draft, null, 2)], { type: "application/json" }));
    a.download = `anno-${draft.year}-unsaved.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    try {
      const latest = await openFile(file.home, draft.year, true, undefined, askAmounts);
      if (request !== opening.current || file.plan !== draft || writing.current || busy.current) return false;
      clearDraft(file);
      show(latest);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open the latest version.");
      return false;
    }
  }, [show, currentFile, askAmounts]);

  const enter = useCallback(async (home: Home, profile: Account | null = null, selected = lastYear(home), fast = false) => {
    const request = ++opening.current;
    /*
     * Put the device copy up while Drive is still answering, so a year that
     * is already on this machine does not wait on a round trip to appear.
     * It goes up as incomplete, which is what it is, and the real copy
     * replaces it below.
     */
    if (fast) {
      const quick = await openCached(home, selected).catch(() => null);
      if (quick && request === opening.current) {
        show(quick);
        setAccount(profile);
        setMode(home.mode);
        setStatus("ready");
      }
    }
    const target = await openFile(home, selected, false, undefined, askAmounts);
    if (request !== opening.current) return;
    /*
     * Someone can type into the copy while Drive is still answering. Their
     * edit is the newer thing, so it stays, and the save that follows
     * reconciles it the same way a second tab's would.
     */
    if (fast && active.current?.dirty) return;
    if (home.mode === "drive") localStorage.removeItem(LOCAL_MODE);
    else localStorage.setItem(LOCAL_MODE, home.mode === "local" ? "1" : "device");
    show(target);
    setAccount(profile);
    setMode(home.mode);
    setStatus("ready");
  }, [show, askAmounts]);

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      const local = localStorage.getItem(LOCAL_MODE);
      if (local === "1" || local === "device") {
        if (local === "device") auth.preload();
        await enter({ mode: local === "1" ? "local" : "device" });
        return;
      }
      /*
       * Restoring asks Google for a token, and that opens a popup. On a cold
       * load there is no click behind it, so the browser blocks it and the
       * reload looked like a sign-out. The account is remembered here and the
       * token is fetched when the person clicks Continue instead.
       */
      if (cancelled) return;
      // Ready before the click that needs it.
      auth.preload();
      /*
       * The one case where a reload does not need the click: the person asked
       * for the session to be kept, so there is a live token in this tab
       * already and no popup has to open to get one.
       */
      const kept = await auth.resumeKept();
      if (cancelled) return;
      if (kept) {
        await enter({ mode: "drive", owner: kept.sub }, kept, undefined, true);
        return;
      }
      /*
       * No network, but an account we know and years already put aside. Open
       * those rather than a sign-in nobody can complete without Google.
       */
      const known = auth.storedAccount();
      if (known && offline() && cachedYears(prefix({ mode: "drive", owner: known.sub })).length) {
        await enter({ mode: "drive", owner: known.sub }, known);
        return;
      }
      setStatus("signed-out");
    }
    void boot().catch((e) => {
      if (cancelled) return;
      setError(e instanceof Error ? e.message : "Could not open your year.");
      setStatus("signed-out");
    });
    return () => {
      cancelled = true;
      // Invalidate the latest request, including one started after boot.
      // oxlint-disable-next-line react-hooks/exhaustive-deps
      opening.current++;
    };
  }, [enter]);

  const signIn = useCallback(async () => {
    setError(null);
    const request = ++opening.current;
    const device = active.current?.home.mode === "device" ? active.current : null;
    if (device?.dirty) throw new Error("Save this device year before connecting.");
    const profile = await auth.signIn();
    if (request !== opening.current) return;
    await enter({ mode: "drive", owner: profile.sub }, profile, device?.plan.year, !device);
  }, [enter]);

  const resume = useCallback(async () => {
    setError(null);
    const request = ++opening.current;
    const profile = await auth.restore();
    if (request !== opening.current) return;
    // The grant can be gone from the Google side; the full sign-in still works.
    if (!profile) throw new Error("Could not pick that session back up. Use Continue with Google.");
    await enter({ mode: "drive", owner: profile.sub }, profile, undefined, true);
  }, [enter]);

  const startDemo = useCallback(() => {
    void enter({ mode: "local" }).catch(failed);
  }, [enter, failed]);

  const startLocal = useCallback(() => {
    void enter({ mode: "device" }).catch(failed);
  }, [enter, failed]);

  const signOut = useCallback(async () => {
    const file = currentFile();
    const request = ++opening.current;
    if (!file || (file.dirty && !(await saveNow())) || request !== opening.current) return;
    if (busy.current) {
      setError("Wait for Calendar to finish before signing out.");
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    active.current = null;
    writing.current = null;
    if (file.home.mode === "drive") {
      auth.signOut();
      // Signing out takes the offline copies with it, or the next person here keeps them.
      forgetCache(prefix(file.home));
    }
    localStorage.removeItem(LOCAL_MODE);
    setAccount(null);
    setHistory([]);
    setPlan(emptyYear(defaultYear));
    setOtherYears([]);
    setDeferred(false);
    setPeople([]);
    setSharedWithMe([]);
    setCalendarNote(null);
    setShareNote(null);
    setError(null);
    setStatus("signed-out");
  }, [currentFile, saveNow]);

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

      if (!(await switchYear(target, made))) throw new Error("Could not open that year. Check your connection and try again.");
      return made;
    },
    [addItem, year, switchYear],
  );

  const patchItem = useCallback(
    async (id: string, patch: Partial<Item>) => {
      const item = plan.items.find((i) => i.id === id);
      if (!item) throw new Error("Open the year this plan belongs to first.");
      if (patch.date && Number(patch.date.slice(0, 4)) !== year) {
        if (item.seriesId || (item.repeat && item.repeat !== "none")) {
          throw new Error("Recurring plans can only move within their year.");
        }
        if (item.sharedEventId || item.calendarEventId) {
          throw new Error("Remove this plan from its connected calendars before moving it to another year.");
        }
        await transferItem(
          { ...item, ...patch, related: [], updatedAt: new Date().toISOString() },
          plan.items.filter((i) => i.id !== id).map((i) => ({
            ...i, related: i.related?.filter((other) => other !== id),
          })),
          (plan.budgets ?? []).map((b) => budgetLib.detachItem(b, item)),
        );
        return;
      }
      const removed = patch.expenses && patch.expenses.length < (item.expenses?.length ?? 0);
      mutate((items) => items.map((i) => i.id === id ? updateOccurrence(i, patch) : i),
        undefined, undefined, removed ? "Expense removed" :
          patch.date !== undefined && patch.date !== item.date ? "Plan date changed" :
          patch.paymentDue !== undefined ? "Payment date changed" : "Plan updated");
    },
    [mutate, plan, year, transferItem],
  );

  const linked = useMemo(() => {
    const ids = new Set<string>();
    for (const b of plan.budgets ?? []) {
      for (const line of b.lines) if (line.itemId) ids.add(line.itemId);
    }
    for (const item of plan.items) {
      for (const id of item.related ?? []) ids.add(id);
    }
    return ids;
  }, [plan]);

  const patchSeries = useCallback(
    async (id: string, patch: Partial<Item>) => {
      if (patch.date && Number(patch.date.slice(0, 4)) !== year) {
        throw new Error("Recurring plans can only move within their year.");
      }
      mutate((items) => updateSeries(items, id, patch, linked), undefined, undefined, "Repeat updated");
    },
    [mutate, linked, year],
  );

  const endSeries = useCallback(
    (id: string) => mutate((items) => stopRepeating(items, id, linked), undefined, undefined, "Repeat ended"),
    [mutate, linked],
  );

  const removeItem = useCallback(
    async (id: string) => {
      const item = plan.items.find((i) => i.id === id);
      if (!item) return;
      if (busy.current) throw new Error("Wait for Calendar or sharing to finish before deleting.");
      if (mode === "drive") {
        if (item.sharedEventId) await share.unshareItem(item);
        if (item.calendarEventId) await calendar.removeItem(item);
      }
      mutate(
        (items) => skipOccurrence(items, id).map((other) => other.related?.includes(id)
          ? { ...other, related: other.related.filter((i) => i !== id) } : other),
        (budgets) => budgets.map((b) => budgetLib.detachItem(b, item)),
        item.seriesId || (item.repeat && item.repeat !== "none") ? skipKey(item) : undefined,
        item.sharedEventId || item.calendarEventId ? "Plan removed. Undo restores a private plan only." : "Plan removed",
      );
    },
    [mutate, plan.items, mode],
  );

  const setTaskDue = useCallback(
    (itemId: string, entryId: string, due: string | null) =>
      mutate((items) => items.map((i) => i.id !== itemId ? i : {
        ...i,
        updatedAt: new Date().toISOString(),
        checklist: i.checklist.map((c) => c.id === entryId ? { ...c, due } : c),
      }), undefined, undefined, "Task deadline changed"),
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
      undefined, undefined, "Task status changed"),
    [mutate],
  );

  const addCheck = useCallback(
    (itemId: string, text: string) =>
      mutate((items) =>
        items.map((i) =>
          i.id !== itemId
            ? i
            : { ...i, updatedAt: new Date().toISOString(), checklist: [...i.checklist, { id: newId("c"), text, done: false }] },
        ),
      undefined, undefined, "Task added"),
    [mutate],
  );

  const renameCheck = useCallback(
    (itemId: string, entryId: string, text: string) =>
      mutate((items) => items.map((i) => i.id !== itemId ? i : {
        ...i,
        updatedAt: new Date().toISOString(),
        checklist: i.checklist.map((c) => c.id === entryId ? { ...c, text } : c),
      }), undefined, undefined, "Task renamed"),
    [mutate],
  );

  const removeCheck = useCallback(
    (itemId: string, entryId: string) =>
      mutate((items) =>
        items.map((i) =>
          i.id !== itemId ? i : { ...i, updatedAt: new Date().toISOString(), checklist: i.checklist.filter((c) => c.id !== entryId) },
        ), undefined, undefined, "Task removed",
      ),
    [mutate],
  );

  const importItems = useCallback(
    async (incoming: ParsedItems) => {
      const approved = await confirmImport(incoming, plan, askAmounts);
      if (!approved) return false;
      if (currentFile()?.plan !== plan) throw new Error("The year changed. Check the preview and try again.");
      mutate((items) => foldIn(approved, items));
      return true;
    },
    [mutate, plan, currentFile, askAmounts],
  );

  // The source belongs to the user's calendar. A published copy has its own id.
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
          time: c.time,
          minutes: c.minutes,
          category: c.time ? "appointment" as const : KIND_CATEGORY[c.kind],
          weight: "normal" as const,
          budget: 0,
          spent: 0,
          people: [],
          note: c.note,
          checklist: [],
          links: [],
          remind: "none",
          sourceCalendarId: c.calendarId,
          sourceEventId: c.eventId,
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
      if (!item.date) {
        setCalendarNote("Give this plan a date before putting it on a calendar.");
        return;
      }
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
      const written = await calendar.pushYear(plan.items.filter(calendar.canSync), (done, total, saved) => {
        setCalendarNote(`Writing ${done} of ${total}`);
        mutate((items) => items.map((i) =>
          i.id === saved.id ? { ...i, calendarEventId: saved.eventId } : i,
        ));
      });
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
      mutateBudgets((bs) => bs.map((b) => (b.id === id ? touch({ ...b, ...patch }) : b)), "Budget updated", `budget:${id}:${Object.keys(patch)}`),
    [mutateBudgets],
  );

  const removeBudget = useCallback(
    (id: string) => mutateBudgets((bs) => bs.filter((b) => b.id !== id), "Budget removed"),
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
      "Budget line updated", `line:${lineId}:${Object.keys(patch)}`),
    [mutateBudgets],
  );

  const removeLine = useCallback(
    (budgetId: string, lineId: string) =>
      mutateBudgets((bs) =>
        bs.map((b) =>
          b.id === budgetId ? touch({ ...b, lines: b.lines.filter((l) => l.id !== lineId) }) : b,
        ), "Budget line removed",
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
      "Income updated", `income:${lineId}:${Object.keys(patch)}`),
    [mutateBudgets],
  );

  const removeIncome = useCallback(
    (budgetId: string, lineId: string) =>
      mutateBudgets((bs) =>
        bs.map((b) =>
          b.id === budgetId ? touch({ ...b, income: b.income.filter((l) => l.id !== lineId) }) : b,
        ), "Income line removed",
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
    if (mode !== "drive") return false;
    setShareBusy(true);
    setShareNote(null);
    try {
      const [who, theirs] = await Promise.all([
        share.listPeople(),
        share.readSharedWithMe(year),
      ]);
      setPeople(who);
      setSharedWithMe(share.hydrateShared(theirs, year));
      return true;
    } catch (e) {
      setShareNote(e instanceof Error ? e.message : "Could not reach Calendar.");
      return false;
    } finally {
      setShareBusy(false);
    }
  }, [mode, year]);

  const addPerson = useCallback(async (email: string, reviewed: share.Invitation) => {
    setShareBusy(true);
    setShareNote(null);
    try {
      const made = await share.addPerson(email, reviewed);
      setPeople((p) => [...p.filter((x) => x.email !== made.email), made]);
      setShareNote(`${made.email} can now see the shared calendar.`);
      return true;
    } catch (e) {
      setShareNote(e instanceof Error ? e.message : "Could not add them.");
      return false;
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
      setShareNote("Access removed. Copies already made stay with them.");
    } catch (e) {
      setShareNote(e instanceof Error ? e.message : "Could not remove them.");
    } finally {
      setShareBusy(false);
    }
  }, []);

  const setShared = useCallback(
    async (ids: string[], shared: boolean, hides: ("money" | "note")[] = []) => {
      // Sharing rides on a calendar, and a calendar needs a day.
      if (shared && plan.items.some((i) => ids.includes(i.id) && !i.date)) {
        setShareNote("A plan with no date cannot be shared, because sharing works through a calendar. Give it a date first.");
        return;
      }
      setShareBusy(true);
      setShareNote(null);
      try {
        const picked = plan.items.filter((i) => ids.includes(i.id));
        // Only worth a listing when something actually lost its event id.
        const orphans = shared && picked.some((i) => !i.sharedEventId);
        const index = orphans ? await share.sharedIndex() : null;
        for (const raw of picked) {
          if (shared) {
            const resolved = index ? index.get(raw.id) ?? null : null;
            const eventId = await share.shareItem({ ...raw, shareHides: hides }, year, resolved, plan.currency);
            mutate((items) => items.map((i) =>
              i.id === raw.id ? { ...i, sharedEventId: eventId, shareHides: hides } : i,
            ));
          } else {
            await share.unshareItem(raw);
            mutate((items) => items.map((i) =>
              i.id === raw.id ? { ...i, sharedEventId: undefined } : i,
            ));
          }
        }
        const count = `${picked.length} item${picked.length === 1 ? "" : "s"}`;
        setShareNote(shared
          ? count + " shared." + (people.length ? "" : " Add someone to give them access.")
          : count + " removed from the shared calendar. Existing copies are unaffected.");
      } catch (e) {
        setShareNote(e instanceof Error ? e.message : "Could not reach Calendar.");
      } finally {
        setShareBusy(false);
      }
    },
    [mutate, plan.items, year, people.length, plan.currency],
  );

  const copyShared = useCallback(
    async (incoming: share.SharedIn) => {
      setShareNote(null);
      try {
        const copy = await destinationCosts(share.asMyOwn(incoming), incoming.currency ?? "", plan.currency ?? "USD", year, askAmounts);
        if (!copy) return;
        if (currentFile()?.plan !== plan) throw new Error("The year changed. Check it before copying this plan.");
        addItem(copy);
        setShareNote(`${incoming.item.title} is now yours as well, and theirs is untouched.`);
      } catch (e) {
        setShareNote(e instanceof Error ? e.message : "Could not copy this plan.");
      }
    },
    [addItem, askAmounts, currentFile, plan, year],
  );

  const loadExamples = useCallback(() => {
    const next = seedYear(year);
    commit(next);
  }, [commit, year]);

  const setCurrencyCode = useCallback(
    (code: string) => {
      setCurrency(code);
      commit({ ...plan, currency: code, updatedAt: new Date().toISOString() }, "Currency changed");
    },
    [commit, plan],
  );

  const reminderSync = useReminderSync(
    mode === "drive" && status === "ready" ? account?.sub : undefined, plan, otherYears,
    incomplete || deferred || calendarBusy || shareBusy || undoBusy || (sync !== "idle" && sync !== "saved"), currentFile,
  );

  const value = useMemo<Store>(
    () => ({
      status,
      mode,
      account,
      year,
      years,
      otherYears,
      incomplete,
      deferred,
      visitYear: switchYear,
      undoLabel: history.at(-1)?.after === plan ? history.at(-1)!.label : null,
      undoChange,
      undoBusy,
      dismissUndo: () => setHistory([]),
      plan,
      sync,
      lastSaved,
      error,
      googleConfigured: auth.googleConfigured,
      reminderSync,
      calendarBusy,
      calendarNote,
      people,
      sharedWithMe,
      shareBusy,
      shareNote,
      knownAccount: auth.googleConfigured ? auth.storedAccount() : null,
      signIn,
      resume,
      startDemo,
      startLocal,
      replacePlan,
      listVersions,
      readVersion,
      recoverDrive,
      signOut,
      openYear,
      refresh,
      saveNow,
      setCurrencyCode,
      addItem,
      addItemForDate,
      patchItem,
      patchSeries,
      endSeries,
      setTaskDue,
      removeItem,
      toggleCheck,
      addCheck,
      renameCheck,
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
      status, mode, account, year, years, otherYears, incomplete, deferred, switchYear, history, undoChange, undoBusy, plan, sync, lastSaved, error,
      reminderSync, calendarBusy, calendarNote, people, sharedWithMe, shareBusy, shareNote,
      signIn, resume, startDemo, startLocal, replacePlan, listVersions, readVersion, recoverDrive, signOut, openYear, refresh, saveNow, setCurrencyCode,
      patchSeries, endSeries, setTaskDue,
      addItem, addItemForDate, patchItem, removeItem, toggleCheck, addCheck, renameCheck, removeCheck, loadExamples, importItems, adoptFromCalendar,
      pushToCalendar, syncYearToCalendar,
      addBudget, patchBudget, removeBudget, addLine, patchLine, removeLine,
      addIncome, patchIncome, removeIncome, relate, unrelate,
      loadSharing, addPerson, removePerson, setShared, copyShared,
    ],
  );

  return <Ctx.Provider value={value}>{children}{currencyDialog}{conflictDialog}</Ctx.Provider>;
}

export function usePlan(): Store {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("usePlan used outside PlanProvider");
  return ctx;
}
