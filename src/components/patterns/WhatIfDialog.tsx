"use client";

/*
 * Module: WhatIfDialog
 * Purpose: try a date or a cost on a plan and see what it does, before it does it.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-17
 *
 * Nothing in here writes anything until Apply. That is the entire point: the
 * way to answer "what if I push this to June" used to be to push it to June
 * and look, then put it back when the answer was no.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { Check, TriangleAlert, X } from "lucide-react";
import type { Item, YearPlan } from "@/lib/types";
import { whatIf, type MonthView } from "@/lib/whatif";
import { day, money, MONTHS_LONG } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button, Input, Label } from "@/components/ui/primitives";

function Shift({ label, before, after }: { label: string; before: MonthView; after: MonthView }) {
  const countMoved = before.count !== after.count;
  const planMoved = before.planned !== after.planned;
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-[13px]">
      <span className="min-w-0 truncate text-muted-foreground">{label}</span>
      <span className="shrink-0 tabular-nums">
        <span className={cn(countMoved && "text-muted-foreground line-through")}>
          {before.count} {before.count === 1 ? "plan" : "plans"}
        </span>
        {countMoved && <span className="font-semibold text-foreground"> {after.count}</span>}
        {(planMoved || !!before.planned) && (
          <>
            <span className="text-muted-foreground"> / </span>
            <span className={cn(planMoved && "text-muted-foreground line-through")}>{money(before.planned, true)}</span>
            {planMoved && <span className="font-semibold text-foreground"> {money(after.planned, true)}</span>}
          </>
        )}
      </span>
    </div>
  );
}

export function WhatIfDialog({
  open,
  plan,
  item,
  onClose,
  onApply,
}: {
  open: boolean;
  plan: YearPlan;
  item: Item;
  onClose: () => void;
  onApply: (date: string, budget: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [date, setDate] = useState(item.date);
  const [budget, setBudget] = useState(String(item.budget || ""));

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) {
      setDate(item.date);
      setBudget(String(item.budget || ""));
      el.showModal();
    }
    if (!open && el.open) el.close();
  }, [open, item]);

  const first = `${plan.year}-01-01`;
  const last = `${plan.year}-12-31`;
  const inYear = date >= first && date <= last;
  const amount = Number(budget) || 0;

  const result = useMemo(
    () => (inYear ? whatIf(plan, item, date, amount) : null),
    [plan, item, date, amount, inYear],
  );

  const changed = !!result && (result.moved || result.costChanged);

  return (
    <dialog
      ref={dialog}
      data-modal-open
      aria-labelledby="whatif-title"
      className="fixed inset-0 mx-auto mt-auto mb-0 w-full max-w-[560px] rounded-t-2xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm sm:my-auto sm:rounded-2xl"
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <form
        className="yp-rise flex max-h-[85dvh] flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          if (changed) onApply(date, amount);
        }}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <div className="min-w-0">
            <h2 id="whatif-title" className="text-base font-bold tracking-tight">What if</h2>
            <p className="truncate text-[12px] text-muted-foreground">{item.title}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close"
            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
            <X size={17} />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="wi-date">Move it to</Label>
              <Input id="wi-date" type="date" min={first} max={last} className="px-2"
                value={date} onChange={(e) => setDate(e.target.value)} autoFocus />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wi-budget">Budget</Label>
              <Input id="wi-budget" type="number" min={0} step="0.01" inputMode="decimal"
                value={budget} placeholder="0" onChange={(e) => setBudget(e.target.value)} />
            </div>
          </div>

          {!inYear ? (
            <p className="text-[13px] text-muted-foreground">
              Pick a day inside {plan.year}. Moving a plan to another year is a real move,
              not a what-if, so it stays on Edit.
            </p>
          ) : !changed ? (
            <p className="text-[13px] text-muted-foreground">
              Change the date or the budget and the effect on the year shows here. Nothing is
              saved until you apply it.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-primary/15 bg-muted/40 px-4 py-2.5">
                {result.from && (
                  <Shift label={`${MONTHS_LONG[result.from.before.month]} loses it`}
                    before={result.from.before} after={result.from.after} />
                )}
                <Shift label={result.from ? `${MONTHS_LONG[result.to.before.month]} takes it` : MONTHS_LONG[result.to.before.month]!}
                  before={result.to.before} after={result.to.after} />
                {result.yearPlanned.before !== result.yearPlanned.after && (
                  <div className="flex items-baseline justify-between gap-3 border-t border-primary/10 py-1.5 text-[13px]">
                    <span className="text-muted-foreground">Planned across {plan.year}</span>
                    <span className="shrink-0 tabular-nums">
                      <span className="text-muted-foreground line-through">{money(result.yearPlanned.before, true)}</span>
                      <span className="font-semibold"> {money(result.yearPlanned.after, true)}</span>
                    </span>
                  </div>
                )}
              </div>

              {result.end && result.moved && (
                <p className="text-[12.5px] text-muted-foreground">
                  It runs to {format(day(result.end), "d MMM")}, keeping the same length.
                </p>
              )}

              {!!result.clashes.length && (
                <Note tone="warn">
                  {format(day(date), "d MMMM")} already has {list(result.clashes.map((i) => i.title))}.
                </Note>
              )}

              {!!result.majors.length && (
                <Note>
                  {MONTHS_LONG[result.to.before.month]} already carries {list(result.majors.map((i) => i.title))}, which
                  you marked major.
                </Note>
              )}

              {result.budgets.map((b) => (
                <Note key={b.id} tone={b.strandedIn || b.headroomAfter < 0 ? "warn" : "plain"}>
                  {b.plannedBefore !== b.plannedAfter && (
                    <>The {b.name} budget goes from {money(b.plannedBefore, true)} to {money(b.plannedAfter, true)} planned
                      {b.headroomAfter < 0 && <>, {money(Math.abs(b.headroomAfter), true)} more than the income on it</>}. </>
                  )}
                  {b.strandedIn && (
                    <>This plan is a line on the {b.name} budget, and that line stays
                      in {MONTHS_LONG[b.strandedIn - 1]} even though the plan moves.</>
                  )}
                </Note>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
          <Button type="button" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!changed}>
            <Check size={15} /> Apply
          </Button>
        </div>
      </form>
    </dialog>
  );
}

function Note({ children, tone = "plain" }: { children: React.ReactNode; tone?: "plain" | "warn" }) {
  return (
    <p className={cn(
      "flex gap-2 rounded-lg border px-3 py-2 text-[12.5px] leading-snug",
      tone === "warn"
        ? "border-[var(--warning)]/30 bg-[var(--warning)]/10 text-foreground"
        : "border-primary/15 text-muted-foreground",
    )}>
      {tone === "warn" && <TriangleAlert size={14} className="mt-0.5 shrink-0 text-[var(--warning)]" />}
      <span>{children}</span>
    </p>
  );
}

/** "the trip", "the trip and the exam", "the trip, the exam and one more". */
function list(titles: string[]): string {
  if (titles.length === 1) return titles[0]!;
  if (titles.length === 2) return `${titles[0]} and ${titles[1]}`;
  return `${titles[0]}, ${titles[1]} and ${titles.length - 2} more`;
}
