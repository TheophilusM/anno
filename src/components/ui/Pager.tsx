"use client";

/*
 * Module: Pager
 * Purpose: the footer on any list that runs past a page.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * Hidden while everything fits on one page, per the house rule. Ten rows.
 */

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "./primitives";

export const PAGE_SIZE = 10;

export function Pager({
  page,
  total,
  onPage,
  noun,
}: {
  page: number;
  total: number;
  onPage: (p: number) => void;
  noun: string;
}) {
  const pages = Math.ceil(total / PAGE_SIZE);
  if (pages <= 1) return null;

  const from = page * PAGE_SIZE + 1;
  const to = Math.min(total, (page + 1) * PAGE_SIZE);

  return (
    <div className="flex items-center justify-between gap-3 border-t border-primary/5 px-4 py-3 sm:px-5">
      <span className="text-[12px] tabular-nums text-muted-foreground">
        {from} to {to} of {total} {noun}
      </span>
      <div className="flex items-center gap-2">
        <Button size="sm" disabled={page === 0} onClick={() => onPage(page - 1)} aria-label="Previous">
          <ChevronLeft size={15} />
        </Button>
        <span className="text-[12px] font-semibold tabular-nums text-muted-foreground">
          {page + 1} / {pages}
        </span>
        <Button
          size="sm"
          disabled={page >= pages - 1}
          onClick={() => onPage(page + 1)}
          aria-label="Next"
        >
          <ChevronRight size={15} />
        </Button>
      </div>
    </div>
  );
}
