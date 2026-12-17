"use client";

/*
 * Module: YearDialog
 * Purpose: open a year that is not in the list yet.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-17
 *
 * The year picker shows the years somebody has. That leaves a gap: a year
 * with nothing in it cannot be reached, and a year has to be reachable before
 * anything can be put in it. The old answer was to pad the list with the next
 * two years, which got you to 2028 and then stopped for no reason anybody
 * could explain.
 *
 * Asking is better than guessing. One field, any year, and the picker goes
 * back to being a list of years that exist.
 */

import { useEffect, useRef, useState } from "react";
import { CalendarPlus, X } from "lucide-react";
import { Button, Input, Label } from "@/components/ui/primitives";

const FIRST = 1900;
const LAST = 2200;

export function YearDialog({
  open,
  suggested,
  known,
  onClose,
  onOpenYear,
}: {
  open: boolean;
  /** What to put in the field: the year after the latest one they have. */
  suggested: number;
  known: number[];
  onClose: () => void;
  onOpenYear: (year: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState(String(suggested));

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) {
      setValue(String(suggested));
      el.showModal();
    }
    if (!open && el.open) el.close();
  }, [open, suggested]);

  const year = Number(value);
  const valid = Number.isInteger(year) && year >= FIRST && year <= LAST;
  const existing = valid && known.includes(year);

  return (
    <dialog
      ref={dialog}
      data-modal-open={open || undefined}
      aria-labelledby="year-dialog-title"
      className="fixed inset-0 mx-auto mt-auto mb-0 w-full max-w-[420px] rounded-t-2xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm sm:my-auto sm:rounded-2xl"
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
          if (valid) onOpenYear(year);
        }}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <h2 id="year-dialog-title" className="text-base font-bold tracking-tight">
            Plan another year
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
            <Label htmlFor="y-year">Which year</Label>
            <Input
              id="y-year"
              type="number"
              inputMode="numeric"
              min={FIRST}
              max={LAST}
              value={value}
              autoFocus
              onChange={(e) => setValue(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              {existing
                ? `You already have ${year}. This will just open it.`
                : valid
                  ? `${year} opens empty and joins the list once something is in it.`
                  : `Pick a year between ${FIRST} and ${LAST}.`}
            </p>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={!valid}>
            <CalendarPlus size={15} /> Open {valid ? year : "year"}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
