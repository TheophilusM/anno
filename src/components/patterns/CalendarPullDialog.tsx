"use client";

/*
 * Module: CalendarPullDialog
 * Purpose: bring events that already exist in Google into the year.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * Two screens: pick the calendars, then review what came back. The review is
 * not a formality - it shows what is already here as well as what is new, so a
 * second pull visibly does nothing rather than quietly doubling the year. That
 * reassurance is the feature; the fetching is the easy part.
 */

import { useEffect, useState } from "react";
import {
  CalendarSync,
  CheckCircle2,
  ChevronLeft,
  Loader2,
  TriangleAlert,
  X,
} from "lucide-react";
import { usePlan } from "@/lib/plan-store";
import { calendarConnected } from "@/lib/google-auth";
import { KINDS, type Kind } from "@/lib/types";
import { KIND_COLOR } from "@/lib/colors";
import {
  candidateKey,
  listCalendars,
  readYearEvents,
  reviewPull,
  type Candidate,
  type RemoteCalendar,
} from "@/lib/calendar";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/primitives";
import { Select } from "@/components/ui/Select";

type Stage = "pick" | "loading" | "review" | "done";

export function CalendarPullDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { plan, year, adoptFromCalendar } = usePlan();
  const [stage, setStage] = useState<Stage>("pick");
  const [calendars, setCalendars] = useState<RemoteCalendar[] | null>(null);
  const [finding, setFinding] = useState(false);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [fresh, setFresh] = useState<Candidate[]>([]);
  const [already, setAlready] = useState<Candidate[]>([]);
  const [take, setTake] = useState<Set<string>>(new Set());
  const [kinds, setKinds] = useState<Record<string, Kind>>({});
  const [adopted, setAdopted] = useState(0);
  const [error, setError] = useState<string | null>(null);

  async function findCalendars() {
    setFinding(true);
    setError(null);
    try {
      const list = await listCalendars();
      setCalendars(list);
      setChosen(new Set(list.filter((c) => c.primary).map((c) => c.id)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not list your calendars.");
    } finally {
      setFinding(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    setStage("pick");
    setFresh([]);
    setAlready([]);
    setAdopted(0);
    setError(null);
    setCalendars(null);
    setChosen(new Set());
    if (calendarConnected()) void findCalendars();
  }, [open, year]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  async function pull() {
    if (!calendars) return;
    setStage("loading");
    setError(null);
    try {
      const picked = calendars.filter((c) => chosen.has(c.id));
      const events = await readYearEvents(picked, year);
      const split = reviewPull(events, plan.items);
      setFresh(split.fresh);
      setAlready(split.already);
      setTake(new Set(split.fresh.filter((c) => !c.possibleDuplicate).map(candidateKey)));
      setKinds({});
      setStage("review");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read your calendar.");
      setStage("pick");
    }
  }

  function adopt() {
    const picked = fresh
      .filter((c) => take.has(candidateKey(c)))
      .map((c) => ({ ...c, kind: kinds[candidateKey(c)] ?? c.kind }));
    setAdopted(adoptFromCalendar(picked));
    setStage("done");
  }

  const toggle = (set: Set<string>, id: string, apply: (s: Set<string>) => void) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    apply(next);
  };

  return (
    <div
      data-modal-open
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0b0e14]/60 p-0 backdrop-blur-sm sm:items-center sm:p-5"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="yp-rise flex max-h-[92vh] w-full max-w-[640px] flex-col overflow-hidden rounded-t-[16px] border border-primary/20 bg-card shadow-2xl sm:rounded-[14px]">
        <div className="flex items-center justify-between border-b border-primary/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            {stage === "review" && (
              <button
                type="button"
                onClick={() => setStage("pick")}
                aria-label="Back"
                className="rounded-lg p-1 text-muted-foreground/75 hover:bg-muted hover:text-foreground/85"
              >
                <ChevronLeft size={17} />
              </button>
            )}
            <div className="rounded-lg bg-[var(--success)]/10 p-1.5 text-[var(--success)]">
              <CalendarSync size={16} />
            </div>
            <div>
              <h2 className="text-[15px] font-bold tracking-tight text-foreground">
                Pull from Google Calendar
              </h2>
              <p className="text-[11.5px] text-muted-foreground">
                {stage === "review"
                  ? `${fresh.length} to review, ${already.length} already here`
                  : `Events that fall in ${year}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-muted-foreground/75 hover:bg-muted hover:text-foreground/85"
          >
            <X size={17} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {error && (
            <div className="mb-3 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-[12.5px] leading-relaxed text-destructive">
              <TriangleAlert size={14} className="mt-0.5 shrink-0" />
              {error}
            </div>
          )}

          {stage === "pick" && (
            <>
              <p className="mb-3 text-[12.5px] leading-relaxed text-muted-foreground">
                Choose calendars to read. Anno copies the selected events into {year} and
                leaves the originals untouched. Times are shown in your local time zone.
              </p>
              {finding ? (
                <div className="flex items-center gap-2 py-8 text-[13px] text-muted-foreground/75">
                  <Loader2 size={15} className="animate-spin" /> Finding your calendars
                </div>
              ) : !calendars ? (
                <Button variant="primary" onClick={() => void findCalendars()}>
                  {error ? "Try again" : "Connect Google Calendar"}
                </Button>
              ) : !calendars.length ? (
                <p className="text-[13px] text-muted-foreground">No other calendars found.</p>
              ) : (
                <div className="space-y-1.5">
                  {calendars.map((c) => (
                    <label
                      key={c.id}
                      className="flex cursor-pointer items-center gap-3 rounded-lg border border-primary/15 px-3.5 py-2.5 hover:bg-muted"
                    >
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-[var(--primary)]"
                        checked={chosen.has(c.id)}
                        onChange={() => toggle(chosen, c.id, setChosen)}
                      />
                      {c.colour && (
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: c.colour }}
                        />
                      )}
                      <span className="truncate text-[13px] font-medium text-foreground/85">
                        {c.name}
                      </span>
                      {c.primary && (
                        <span className="ml-auto shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10.5px] font-semibold text-muted-foreground">
                          main
                        </span>
                      )}
                    </label>
                  ))}
                </div>
              )}
            </>
          )}

          {stage === "loading" && (
            <div className="flex items-center gap-2 py-16 text-[13px] text-muted-foreground/75">
              <Loader2 size={15} className="animate-spin" /> Reading {year}
            </div>
          )}

          {stage === "review" && (
            <>
              {fresh.length === 0 ? (
                <div className="py-12 text-center">
                  <CheckCircle2 size={32} className="mx-auto text-[var(--success)]" />
                  <div className="mt-3 text-[14px] font-semibold text-foreground">
                    Nothing new to bring in
                  </div>
                  <p className="mx-auto mt-1.5 max-w-[42ch] text-[13px] leading-relaxed text-muted-foreground">
                    All {already.length} event{already.length === 1 ? "" : "s"} in {year} are
                    already here. Pulling again will keep saying this, which is the point.
                  </p>
                </div>
              ) : (
                <>
                  <div className="mb-3 flex items-center justify-between">
                    <p className="text-[12.5px] text-muted-foreground">
                      Untick anything you do not want. Possible duplicates start unticked.
                    </p>
                    <button
                      type="button"
                      className="text-[12px] font-semibold text-[var(--info)] hover:underline"
                      onClick={() =>
                        setTake(
                          take.size === fresh.length
                            ? new Set()
                            : new Set(fresh.map(candidateKey)),
                        )
                      }
                    >
                      {take.size === fresh.length ? "None" : "All"}
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    {fresh.map((c) => {
                      const key = candidateKey(c);
                      const on = take.has(key);
                      const kind = kinds[key] ?? c.kind;
                      return (
                        <div
                          key={key}
                          className={cn(
                            "flex items-center gap-3 rounded-lg border px-3.5 py-2.5",
                            on ? "border-primary/20 bg-card" : "border-border bg-muted/60 opacity-60",
                          )}
                        >
                          <input
                            type="checkbox"
                            aria-label={`Import ${c.title} on ${c.date} ${c.time ?? ""}`}
                            className="h-4 w-4 shrink-0 accent-[var(--primary)]"
                            checked={on}
                            onChange={() => toggle(take, key, setTake)}
                          />
                          <span
                            className="h-7 w-[3px] shrink-0 rounded-full"
                            style={{ backgroundColor: KIND_COLOR[kind] }}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[13px] font-semibold text-foreground">
                              {c.title}
                            </div>
                            <div className="text-[11.5px] text-muted-foreground">
                              {c.date}
                              {c.time && ` at ${c.time}`}
                              {c.minutes && ` (${c.minutes} min)`}
                              {c.end ? ` to ${c.end}` : ""} &middot; {c.calendarName}
                              {c.where ? ` &middot; ${c.where}` : ""}
                            </div>
                            {c.possibleDuplicate && (
                              <p className="text-xs font-semibold text-[var(--warning)]">Possible duplicate</p>
                            )}
                          </div>
                          <Select
                            aria-label="Kind"
                            className="w-full sm:w-32 sm:shrink-0"
                            value={kind}
                            onChange={(v) => setKinds({ ...kinds, [key]: v as Kind })}
                            options={Object.entries(KINDS).map(([k, v]) => ({
                              value: k,
                              label: v.label,
                            }))}
                          />
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              {already.length > 0 && (
                <details className="mt-4">
                  <summary className="cursor-pointer text-[12.5px] font-semibold text-muted-foreground hover:text-foreground/85">
                    {already.length} already in {year}, skipped
                  </summary>
                  <ul className="mt-2 space-y-1">
                    {already.slice(0, 40).map((c) => (
                      <li key={candidateKey(c)} className="truncate text-[12px] text-muted-foreground/75">
                        {c.date} {c.time} &middot; {c.title}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          )}

          {stage === "done" && (
            <div className="py-12 text-center">
              <CheckCircle2 size={34} className="mx-auto text-[var(--success)]" />
              <div className="mt-3 text-[14px] font-semibold text-foreground">
                {adopted} brought into {year}
              </div>
              <p className="mx-auto mt-1.5 max-w-[42ch] text-[13px] leading-relaxed text-muted-foreground">
                Each one remembers the event it came from, so pulling again will skip it.
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-primary/10 px-5 py-4">
          {stage === "pick" && (
            <>
              <Button variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              {calendars && (
                <Button variant="primary" onClick={() => void pull()} disabled={chosen.size === 0}>
                  <CalendarSync size={15} /> Read {chosen.size || ""} calendar
                  {chosen.size === 1 ? "" : "s"}
                </Button>
              )}
            </>
          )}
          {stage === "review" && (
            <>
              <Button variant="ghost" onClick={onClose}>
                Close
              </Button>
              <Button variant="primary" onClick={adopt} disabled={take.size === 0}>
                Bring in {take.size}
              </Button>
            </>
          )}
          {stage === "done" && (
            <Button variant="primary" onClick={onClose}>
              Done
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
