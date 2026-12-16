"use client";

/*
 * Module: Year page
 * Purpose: twelve months and what sits in each.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * The month a thing falls in is the only grouping that matters at this zoom,
 * so an empty month is shown rather than skipped - the gaps are information.
 */

import { useMemo, useState } from "react";
import Link from "next/link";
import { Grid2x2, Plus, Search } from "lucide-react";
import { usePlan } from "@/lib/plan-store";
import { KINDS, KIND_KEYS } from "@/lib/types";
import { KIND_COLOR } from "@/lib/colors";
import { MONTHS_LONG, day, money } from "@/lib/format";
import { Button, Input } from "@/components/ui/primitives";
import { Select } from "@/components/ui/Select";
import { PageBanner } from "@/components/patterns/PageBanner";
import { Filter, PageActions } from "@/components/patterns/PageActions";
import { ItemDialog } from "@/components/patterns/ItemDialog";

export default function YearPage() {
  const { plan, year, sync, refresh } = usePlan();
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("all");
  const [adding, setAdding] = useState(false);

  const byMonth = useMemo(() => {
    const buckets: (typeof plan.items)[] = Array.from({ length: 12 }, () => []);
    plan.items
      .filter((i) => {
        if (kind !== "all" && i.kind !== kind) return false;
        if (!query) return true;
        return `${i.title} ${i.where ?? ""} ${i.note}`.toLowerCase().includes(query.toLowerCase());
      })
      .sort((a, b) => a.date.localeCompare(b.date))
      .forEach((i) => buckets[day(i.date).getMonth()]!.push(i));
    return buckets;
  }, [plan.items, kind, query]);

  const filtersOn = (kind !== "all" ? 1 : 0) + (query ? 1 : 0);
  const busiest = byMonth.reduce((best, arr, i) => (arr.length > byMonth[best]!.length ? i : best), 0);

  return (
    <>
      <PageBanner
        title="The year"
        description="Where everything falls. The empty months are worth as much as the full ones - they are where the next thing can go."
        icon={Grid2x2}
        onRefresh={() => void refresh()}
        isSyncing={sync === "saving"}
      />

      <PageActions
        search={
          <div className="space-y-1.5">
            <label
              htmlFor="yr-search"
              className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
            >
              Search
            </label>
            <div className="relative">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/75"
              />
              <Input
                id="yr-search"
                className="pl-9"
                placeholder={`Search ${year}`}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>
        }
      >
        <Filter label="Kind" htmlFor="yr-kind">
          <Select
            id="yr-kind"
            value={kind}
            onChange={setKind}
            className="w-44"
            options={[
              { value: "all", label: "All kinds" },
              ...KIND_KEYS.map((k) => ({ value: k, label: KINDS[k].label })),
            ]}
          />
        </Filter>
        {filtersOn > 0 && (
          <Button
            variant="ghost"
            onClick={() => {
              setQuery("");
              setKind("all");
            }}
          >
            Clear {filtersOn}
          </Button>
        )}
        <Button variant="primary" onClick={() => setAdding(true)}>
          <Plus size={15} /> Add to the year
        </Button>
      </PageActions>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {byMonth.map((arr, i) => {
          const spend = arr.reduce((s, it) => s + it.budget, 0);
          return (
            <div
              key={i}
              className="flex min-h-[132px] flex-col rounded-[12px] border border-primary/20 bg-card p-3.5 shadow-sm"
            >
              <div className="mb-2.5 flex items-baseline justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {MONTHS_LONG[i]}
                </span>
                {arr.length > 0 && (
                  <span className="text-[11px] font-semibold tabular-nums text-muted-foreground/75">
                    {money(spend)}
                  </span>
                )}
              </div>

              {arr.length ? (
                <div className="space-y-1.5">
                  {arr.map((item) => {
                    const hex = KIND_COLOR[item.kind]!;
                    return (
                      <Link
                        key={item.id}
                        href={`/item?id=${item.id}`}
                        className="flex items-center gap-2 rounded-lg border border-border bg-muted/60 px-2.5 py-1.5 transition-colors hover:border-border hover:bg-card"
                      >
                        <span
                          className="h-3.5 w-[3px] shrink-0 rounded-full"
                          style={{ backgroundColor: hex }}
                        />
                        <span className="truncate text-[12px] font-medium text-foreground/85">
                          {item.title}
                        </span>
                        <span className="ml-auto shrink-0 text-[11px] tabular-nums text-muted-foreground/75">
                          {day(item.date).getDate()}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-1 items-center text-[12px] text-muted-foreground/50">
                  nothing yet
                </div>
              )}
            </div>
          );
        })}
      </div>

      <ItemDialog open={adding} editing={null} onClose={() => setAdding(false)} />
    </>
  );
}
