"use client";

/*
 * Module: BudgetDialog
 * Purpose: set a budget up in one place instead of across the toolbar.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-17
 *
 * Creating a budget used to be a checkbox, a period picker and a button
 * sitting among the filters, and the period picker was doing two jobs at
 * once: deciding what the Plans tab showed, and deciding what the new budget
 * would cover. Reasonable enough to build, confusing to use - changing what
 * you were looking at silently changed what you were about to create.
 *
 * Setting one up is a decision with a few parts and an outcome, so it gets a
 * dialog. The toolbar's period picker goes back to being only a filter.
 */

import { useEffect, useRef, useState } from "react";
import { Wallet, X } from "lucide-react";
import { Button, Label } from "@/components/ui/primitives";
import { Select } from "@/components/ui/Select";
import { MONTHS_LONG } from "@/lib/format";
import { money } from "@/lib/format";
import type { Item } from "@/lib/types";

export function BudgetDialog({
  open,
  year,
  plansFor,
  onClose,
  onCreate,
}: {
  open: boolean;
  year: number;
  /** The plans that already carry a cost in a given period, for the preview. */
  plansFor: (month: number | null) => Item[];
  onClose: () => void;
  onCreate: (month: number | null, seed: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [period, setPeriod] = useState("year");
  const [seed, setSeed] = useState(true);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) {
      setPeriod("year");
      setSeed(true);
      el.showModal();
    }
    if (!open && el.open) el.close();
  }, [open]);

  const month = period === "year" ? null : Number(period);
  const plans = plansFor(month);
  const planned = plans.reduce((sum, i) => sum + Math.round(i.budget * 100), 0) / 100;

  return (
    <dialog
      ref={dialog}
      data-modal-open={open || undefined}
      aria-labelledby="budget-dialog-title"
      className="fixed inset-0 mx-auto mt-auto mb-0 w-full max-w-[460px] rounded-t-2xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm sm:my-auto sm:rounded-2xl"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <form
        className="yp-rise flex flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          onCreate(month, seed);
        }}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <h2 id="budget-dialog-title" className="text-base font-bold tracking-tight">
            Start a budget
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X size={17} />
          </button>
        </div>

        <div className="space-y-4 px-5 py-4">
          <div className="space-y-1.5">
            <Label htmlFor="b-period">What it covers</Label>
            <Select
              id="b-period"
              value={period}
              onChange={setPeriod}
              options={[
                { value: "year", label: `All of ${year}`, hint: "The shape of the whole year." },
                ...MONTHS_LONG.map((m, i) => ({
                  value: String(i + 1),
                  label: `${m} ${year}`,
                  hint: "Rent, subscriptions, the things that repeat.",
                })),
              ]}
            />
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-muted/40 p-3">
            <input
              type="checkbox"
              checked={seed}
              onChange={(e) => setSeed(e.target.checked)}
              disabled={plans.length === 0}
              className="mt-0.5 h-4 w-4 accent-primary"
            />
            <span className="min-w-0 text-[13px] leading-relaxed">
              <span className="font-semibold text-foreground">
                Start from the plans already in this period
              </span>
              <span className="mt-0.5 block text-muted-foreground">
                {plans.length === 0
                  ? "Nothing in this period carries a cost yet, so it will start empty."
                  : `${plans.length} ${plans.length === 1 ? "plan" : "plans"}, ${money(planned)} planned. Each line keeps reporting its plan's own figures rather than a second copy of them.`}
              </span>
            </span>
          </label>
        </div>

        <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary">
            <Wallet size={15} /> Create budget
          </Button>
        </div>
      </form>
    </dialog>
  );
}
