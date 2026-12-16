"use client";

/*
 * Module: Overview page
 * Purpose: the whole year in one screen, and what it wants from you next.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 */

import { useMemo, useState } from "react";
import {
  CalendarRange,
  CircleCheck,
  ListChecks,
  Plane,
  Plus,
  Search,
  Wallet,
} from "lucide-react";
import { usePlan } from "@/lib/plan-store";
import { KINDS, KIND_KEYS, type Item } from "@/lib/types";
import { KIND_COLOR } from "@/lib/colors";
import { day, money, nights, progress } from "@/lib/format";
import { Button, Card, CardHead, Input } from "@/components/ui/primitives";
import { Select } from "@/components/ui/Select";
import { PageBanner } from "@/components/patterns/PageBanner";
import { KPICard, KPIRow } from "@/components/patterns/KPICard";
import { Filter, PageActions } from "@/components/patterns/PageActions";
import { EmptyState, ItemRow } from "@/components/patterns/ItemRow";
import { ItemDialog } from "@/components/patterns/ItemDialog";

export default function OverviewPage() {
  const { plan, year, sync, refresh, loadExamples } = usePlan();
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("all");
  const [adding, setAdding] = useState(false);

  const items = useMemo(
    () => [...plan.items].sort((a, b) => a.date.localeCompare(b.date)),
    [plan.items],
  );

  const shown = useMemo(
    () =>
      items.filter((i) => {
        if (kind !== "all" && i.kind !== kind) return false;
        if (!query) return true;
        const hay = `${i.title} ${i.where ?? ""} ${i.note} ${i.people.join(" ")}`;
        return hay.toLowerCase().includes(query.toLowerCase());
      }),
    [items, kind, query],
  );

  const totals = useMemo(() => {
    const budget = items.reduce((s, i) => s + i.budget, 0);
    const spent = items.reduce((s, i) => s + i.spent, 0);
    const open = items.reduce((s, i) => s + i.checklist.filter((c) => !c.done).length, 0);
    const away = items.filter((i) => i.kind === "trip").reduce((s, i) => s + nights(i), 0);
    const months = new Set(items.map((i) => i.date.slice(5, 7))).size;
    return { budget, spent, open, away, months };
  }, [items]);

  const next = shown.slice(0, 6);
  const needs = useMemo(
    () =>
      shown
        .filter((i) => i.checklist.some((c) => !c.done))
        .slice(0, 6)
        .map((i) => ({ item: i, first: i.checklist.find((c) => !c.done)! })),
    [shown],
  );

  const filtersOn = (kind !== "all" ? 1 : 0) + (query ? 1 : 0);

  return (
    <>
      <PageBanner
        title={`${year}, at a glance`}
        description="Everything you have decided about the year in one place. Not a to-do list for today - the shape of the year, and what each thing still needs."
        icon={CalendarRange}
        onRefresh={() => void refresh()}
        isSyncing={sync === "saving"}
      />

      <KPIRow>
        <KPICard
          index={0}
          title="Planned"
          value={items.length}
          subtitle={`across ${totals.months} month${totals.months === 1 ? "" : "s"}`}
          icon={CalendarRange}
        />
        <KPICard
          index={1}
          title="Committed"
          value={money(totals.budget)}
          subtitle={`${money(totals.spent)} spent so far`}
          icon={Wallet}
        />
        <KPICard
          index={2}
          title="Open tasks"
          value={totals.open}
          subtitle="things still to do"
          icon={ListChecks}
        />
        <KPICard
          index={3}
          title="Nights away"
          value={totals.away}
          subtitle={`${items.filter((i) => i.kind === "trip").length} trips booked`}
          icon={Plane}
        />
      </KPIRow>

      <PageActions
        search={
          <div className="space-y-1.5">
            <label
              htmlFor="ov-search"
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
                id="ov-search"
                className="pl-9"
                placeholder="Search the year"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>
        }
      >
        <Filter label="Kind" htmlFor="ov-kind">
          <Select
            id="ov-kind"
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

      <div className="grid gap-5 lg:grid-cols-[1.45fr_1fr]">
        <Card>
          <CardHead
            title="Coming up"
            subtitle={shown.length ? `Next ${Math.min(6, shown.length)} of ${shown.length}` : undefined}
          />
          {next.length ? (
            next.map((item) => <ItemRow key={item.id} item={item} />)
          ) : items.length ? (
            <EmptyState title="Nothing matches that" body="Clear the filters to see the rest of the year." />
          ) : (
            <EmptyState
              title={`${year} is empty`}
              body="Add the first thing you already know is happening - a birthday, a trip, the fees that land in January. Or drop in a worked year and edit it down."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="primary" onClick={() => setAdding(true)}>
                    <Plus size={15} /> Add the first thing
                  </Button>
                  <Button onClick={loadExamples}>Start from examples</Button>
                </div>
              }
            />
          )}
        </Card>

        <Card>
          <CardHead title="Needs something from you" subtitle="The next open task on each" />
          {needs.length ? (
            <div className="px-5 py-1">
              {needs.map(({ item, first }) => (
                <NeedRow key={item.id} item={item} text={first.text} />
              ))}
            </div>
          ) : (
            <EmptyState
              title="Nothing outstanding"
              body="Every checklist in the year is clear. That either means you are on top of it or you have not written the tasks down yet."
            />
          )}
        </Card>
      </div>

      <ItemDialog open={adding} editing={null} onClose={() => setAdding(false)} />
    </>
  );
}

function NeedRow({ item, text }: { item: Item; text: string }) {
  const p = progress(item)!;
  const hex = KIND_COLOR[item.kind]!;
  return (
    <a
      href={`/item?id=${item.id}`}
      className="block border-b border-primary/5 py-3 last:border-b-0"
    >
      <div className="flex items-start gap-2.5">
        <CircleCheck size={15} className="mt-0.5 shrink-0 text-muted-foreground/50" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold text-foreground">{text}</div>
          <div className="mt-0.5 flex items-center gap-2 text-[11.5px] text-muted-foreground">
            <span className="truncate">{item.title}</span>
            <span className="shrink-0 tabular-nums">
              {p.done}/{p.total}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full transition-all"
              style={{ width: `${p.pct}%`, backgroundColor: hex }}
            />
          </div>
        </div>
        <span className="shrink-0 text-[11px] font-semibold tabular-nums text-muted-foreground/75">
          {day(item.date).getDate()} {["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][day(item.date).getMonth()]}
        </span>
      </div>
    </a>
  );
}
