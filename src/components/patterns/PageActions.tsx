"use client";

/*
 * Module: PageActions
 * Purpose: the one bar that holds a page's search, filters and actions.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * Search takes the left slot and grows into the space left over; everything
 * else bundles hard right with the primary action last. The row wraps among
 * itself rather than becoming a column, until there is genuinely no room to
 * share a line, at which point each control takes its own full-width row.
 *
 * Full width is the point of that last part. A control stacked into its own
 * row at 176px, with the rest of the row empty beside it, looks broken - so
 * the fixed widths the call sites set are all sm: and up.
 *
 * On a phone the filters fold away behind a toggle. Three of them stacked is
 * three full rows of chrome before the first actual plan, and most of the
 * time a person is arriving to read the list rather than to narrow it. The
 * actions do not fold: a primary action you have to go looking for is not a
 * primary action. The toggle counts what is currently narrowing the list, so
 * a filter left on is never invisible.
 */

import { Children, isValidElement, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";

export function PageActions({
  filterLabel = "Filters",
  initiallyOpen = false,
  search,
  children,
  className,
}: {
  filterLabel?: string;
  initiallyOpen?: boolean;
  search?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(initiallyOpen);

  const kids = Children.toArray(children);
  const filters = kids.filter((c) => isValidElement(c) && c.type === Filter);
  const actions = kids.filter((c) => !(isValidElement(c) && c.type === Filter));

  const on = filters.filter(
    (c) => isValidElement<FilterProps>(c) && c.props.active,
  ).length;

  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-xl border border-primary/20 bg-card/50 p-3 backdrop-blur sm:flex-row sm:flex-wrap sm:items-end",
        className,
      )}
    >
      {search && (
        <div className="w-full min-w-[160px] sm:w-auto sm:max-w-[360px] sm:flex-1">{search}</div>
      )}

      {filters.length > 0 && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-border bg-background text-[13px] font-semibold text-foreground sm:hidden"
        >
          <SlidersHorizontal size={15} />
          {open ? "Hide " + filterLabel.toLowerCase() : filterLabel}
          {on > 0 && (
            <span className="rounded-full bg-primary px-1.5 text-[11px] font-bold text-white">
              {on}
            </span>
          )}
        </button>
      )}

      <div
        className={cn(
          "flex-col gap-3 sm:ml-auto sm:flex sm:flex-row sm:flex-wrap sm:items-end sm:justify-end",
          open ? "flex" : "hidden",
        )}
      >
        {filters}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-end">
        {actions}
      </div>
    </div>
  );
}

type FilterProps = {
  label: string;
  htmlFor?: string;
  /** True when this filter is currently narrowing the list, for the phone count. */
  active?: boolean;
  children: React.ReactNode;
};

/** A labelled control inside the bar. The label sits over it, as in the portals. */
export function Filter({ label, htmlFor, children }: FilterProps) {
  return (
    <div className="w-full space-y-1.5 sm:w-auto">
      <label
        htmlFor={htmlFor}
        className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
      >
        {label}
      </label>
      {children}
    </div>
  );
}
