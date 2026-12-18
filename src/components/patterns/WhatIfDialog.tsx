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
import { endOfMonth, format } from "date-fns";
import { Check, TriangleAlert, X } from "lucide-react";
import type { Item, YearPlan } from "@/lib/types";
import { usePlan } from "@/lib/plan-store";
import { acrossYears } from "@/lib/year-view";
import { forecastHorizons, forecastThrough, paySchedule } from "@/lib/forecast";
import { compareFunding, movedTasks, whatIf, type MonthView } from "@/lib/whatif";
import { currencySymbol, day, money, MONTHS_LONG } from "@/lib/format";
import { ConflictNotes } from "./ConflictNotes";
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
  onApply: (patch: Pick<Item, "date" | "end" | "budget" | "checklist">) => Promise<void>;
}) {
  const { otherYears: around } = usePlan();
  const dialog = useRef<HTMLDialogElement>(null);
  const [shift, setShift] = useState(false);
  const [error, setError] = useState("");
  const [date, setDate] = useState(item.date);
  const [budget, setBudget] = useState(String(item.budget || ""));

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) {
      setShift(false);
      setError("");
      setDate(item.date);
      setBudget(String(item.budget || ""));
      el.showModal();
    }
    if (!open && el.open) el.close();
  }, [open, item]);

  const monthly = item.repeat === "monthly";
  const first = monthly ? item.date.slice(0, 8) + "01" : `${plan.year}-01-01`;
  const last = monthly ? format(endOfMonth(day(item.date)), "yyyy-MM-dd") : `${plan.year}-12-31`;
  const inYear = date >= first && date <= last;
  const amount = Number(budget) || 0;

  // Plans from the years either side that run through this one, so the
  // month counts here match the year grid's.
  const visiting = useMemo(() => [...acrossYears(plan.year, around).keys()], [plan.year, around]);
  const result = useMemo(
    () => (inYear ? whatIf(plan, item, date, amount, visiting) : null),
    [plan, item, date, amount, inYear, visiting],
  );

  const changed = !!result && (result.moved || result.costChanged);
  const adjust = result?.moved && item.checklist.some((c) => !c.done && c.due);
  const checklist = adjust && shift ? movedTasks(item, date) : item.checklist;

  return (
    <dialog
      ref={dialog}
      data-modal-open={open || undefined}
      aria-labelledby="whatif-title"
      className="fixed inset-0 mx-auto mt-auto mb-0 w-full max-w-[560px] rounded-t-2xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm sm:my-auto sm:rounded-2xl"
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <form
        className="yp-rise flex max-h-[85dvh] flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          if (changed) {
            void onApply({ date, budget: amount, end: result.end, checklist }).then(onClose).catch((err) =>
              setError(err instanceof Error ? err.message : "Could not move the plan."),
            );
          }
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
              <Label htmlFor="wi-budget">Budget ({currencySymbol().trim()})</Label>
              <Input id="wi-budget" type="number" min={0} step="0.01" inputMode="decimal"
                value={budget} placeholder="0" onChange={(e) => setBudget(e.target.value)} />
            </div>
          </div>

          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {open && inYear && !changed && <ConflictNotes original={item} candidate={item} limit={last} suggest={setDate} />}
          {!inYear ? (
            <p className="text-[13px] text-muted-foreground">
              {monthly ? "Keep a monthly occurrence in its own month." : `Choose a date in ${plan.year}. Use Edit to move to another year.`}
            </p>
          ) : !changed ? (
            <p className="text-[13px] text-muted-foreground">
              Change the date or the budget and the effect on the year shows here. Nothing is
              saved until you apply it.
            </p>
          ) : (
            <div className="space-y-4">
              {open && !!(item.budget || amount || item.spent || item.setAside) && (
                <FundingPreview plan={plan} item={item} date={date} budget={amount} />
              )}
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

              {adjust && (
                <div className="space-y-2 text-[13px]">
                  <label className="flex items-center gap-2 font-medium">
                    <input type="checkbox" checked={shift} onChange={(e) => setShift(e.target.checked)} />
                    Move open task deadlines with this plan
                  </label>
                  {checklist.filter((c) => c.due && !c.done).map((c) => (
                    <div key={c.id} className="flex justify-between gap-2 text-muted-foreground">
                      <span className="truncate">{c.text}</span>
                      <span className="shrink-0">{format(day(c.due!), "d MMM yyyy")}</span>
                    </div>
                  ))}
                </div>
              )}

              <ConflictNotes original={item} candidate={{ ...item, date, end: result.end, budget: amount, checklist }}
                limit={last} suggest={setDate} />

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

function FundingPreview({ plan, item, date, budget }: { plan: YearPlan; item: Item; date: string; budget: number }) {
  const { otherYears, mode, account, incomplete, deferred } = usePlan();
  const today = format(new Date(), "yyyy-MM-dd");
  const scope = "anno.pay." + (account?.sub ?? mode);
  const schedule = paySchedule(scope, today);
  const through = forecastThrough(scope, plan.year, forecastHorizons([plan, ...otherYears], plan.year));
  const { before, after, change, immediateChange } = compareFunding(plan, otherYears, item, date, budget, today, schedule, through);
  const cash = (value: number) => money(value / 100, true);
  const label = (value: string) => format(day(value), "d MMM yyyy");
  const rows = [
    ["Payment due", label(before.due), label(after.due)],
    ["Still to fund", cash(before.needed), cash(after.needed)],
    ["Paydays left", before.count ?? "-", after.count ?? "-"],
    ["This plan next payday", cash(before.next), cash(after.next)],
    ["All plans next payday", cash(before.combined), cash(after.combined)],
    ["All plans due before payday", cash(before.now), cash(after.now)],
  ];
  return (
    <section aria-label="Savings comparison" className="space-y-2 text-[13px]" aria-live="polite">
      {!schedule.confirmed && <p>Estimate only. Confirm your pay schedule in Money under Forecast.</p>}
      <p className="font-semibold">Next payday on {label(schedule.first)} ({schedule.frequency})</p>
      <table className="w-full text-right text-xs tabular-nums sm:text-[13px]">
        <thead><tr><th className="text-left">Forecast</th><th>Current</th><th>Proposed</th></tr></thead>
        <tbody>{rows.map(([name, old, next]) => (
          <tr key={name} className="border-t border-border">
            <th className="py-1.5 text-left font-normal text-muted-foreground">{name}</th>
            <td className="pl-1">{old}</td><td className="pl-1 font-semibold">{next}</td>
          </tr>
        ))}</tbody>
      </table>
      <Note tone={immediateChange > 0 || change > 0 ? "warn" : "plain"}>
        {immediateChange !== 0 && `${cash(Math.abs(immediateChange))} ${immediateChange > 0 ? "more" : "less"} needed before payday. `}
        {change ? `Set aside ${cash(Math.abs(change))} ${change > 0 ? "more" : "less"} for this plan next payday.` : "No change to the next payday amount."}
      </Note>
      {item.paymentDue && <p>Payment stays due on {label(item.paymentDue)} even if the plan moves.</p>}
      {item.settled && <p>This plan is marked settled. No additional funding is included.</p>}
      <p className="text-xs text-muted-foreground">Totals include {plan.currency ?? "USD"} payments through {through}, after spending and savings.
        {after.outside && " This payment falls outside that period."}
        {!!after.excluded && " Other currencies are excluded."}
      </p>
      {(incomplete || deferred) && <Note tone="warn">Some plans are missing. Review pending amounts and refresh before relying on the totals.</Note>}
    </section>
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
