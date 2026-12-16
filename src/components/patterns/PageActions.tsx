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
 */

import { cn } from "@/lib/utils";

export function PageActions({
  search,
  children,
  className,
}: {
  search?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-xl border border-primary/20 bg-card/50 p-3 backdrop-blur sm:flex-row sm:flex-wrap sm:items-end",
        className,
      )}
    >
      {search && <div className="w-full min-w-[160px] sm:w-auto sm:max-w-[360px] sm:flex-1">{search}</div>}
      <div className="flex flex-col gap-3 sm:ml-auto sm:flex-row sm:flex-wrap sm:items-end sm:justify-end">
        {children}
      </div>
    </div>
  );
}

/** A labelled control inside the bar. The label sits over it, as in the portals. */
export function Filter({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor?: string;
  children: React.ReactNode;
}) {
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
