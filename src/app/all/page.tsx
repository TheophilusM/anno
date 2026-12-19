"use client";

/*
 * Module: Everything page
 * Purpose: one list of the year, cut whichever way you want it.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * The figures and the toolbar follow the active tab but stay above the tab bar,
 * which is the house layout order. Ten rows a page; the pager hides itself when
 * everything fits.
 */

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Braces,
  CalendarDays,
  Download,
  Ellipsis,
  ListChecks,
  ListTree,
  Plane,
  Plus,
  Search,
  Users,
  Wallet,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { useViewState } from "@/components/layout/PlanNavigation";
import { usePlan } from "@/lib/plan-store";
import { monthEntries, planCosts, type MonthEntry } from "@/lib/year-view";
import {
  CATEGORIES,
  CATEGORY_KEYS,
  KINDS,
  KIND_KEYS,
  WEIGHTS,
  WEIGHT_KEYS,
  type Item,
} from "@/lib/types";
import { MONTHS_LONG, money, nights, progress } from "@/lib/format";
import { Button, Card, Input } from "@/components/ui/primitives";
import { Select } from "@/components/ui/Select";
import { PageBanner } from "@/components/patterns/PageBanner";
import { KPICard, KPIRow } from "@/components/patterns/KPICard";
import { Filter, PageActions } from "@/components/patterns/PageActions";
import { EmptyState, ItemRow, ItemTable } from "@/components/patterns/ItemRow";
import { ItemDialog } from "@/components/patterns/ItemDialog";
import { JsonDialog } from "@/components/patterns/JsonDialog";
import { TabNavigation, type Tab } from "@/components/ui/TabNavigation";
import { PAGE_SIZE, Pager } from "@/components/ui/Pager";

const TAB_FILTER: Record<string, (i: Item) => boolean> = {
  all: () => true,
  money: (i) => i.budget > 0 || i.spent > 0,
  travel: (i) => i.kind === "trip",
  people: (i) => i.people.length > 0,
  open: (i) => !i.completedAt && i.checklist.some((c) => !c.done),
};

function toCsv(items: Item[], entries?: Map<Item, MonthEntry>): string {
  const head = ["Date", "Ends", "Kind", "Category", "Size", "Title", "Where", "Budget", "Spent", "People", "Done", "Total", "Notes"];
  if (entries) head.push("Source year", "Currency", "Activity", "Tasks due", "Payment due");
  const rows = items.map((i) => {
    const p = progress(i);
    const entry = entries?.get(i);
    return [
      i.date, i.end ?? "", KINDS[i.kind].label, CATEGORIES[i.category].label,
      WEIGHTS[i.weight].label, i.title, i.where ?? "",
      String(i.budget), String(i.spent), i.people.join("; "),
      String(p?.done ?? 0), String(p?.total ?? 0), i.note.replace(/\s+/g, " "),
      ...(entry ? [String(entry.source), entry.currency, entry.activity ?? "",
        entry.tasks.map(t => t.due + " " + t.text).join("; "), entry.payment ?? ""] : []),
    ];
  });
  return [head, ...rows]
    .map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(","))
    .join("\r\n");
}

export default function EverythingPageOuter() {
  return (
    <Suspense fallback={<div className="py-20 text-center text-[13px] text-muted-foreground/75">Opening</div>}>
      <EverythingPage />
    </Suspense>
  );
}

function EverythingPage() {
  const { plan, year, otherYears, incomplete } = usePlan();
  const params = useSearchParams();
  const [tab, setTab] = useViewState("tab", "all");
  /*
   * A month arrives in the URL because the year grid links here rather than
   * previewing in a side panel. It is only a starting value: changing the
   * filter afterwards should not fight with the address bar.
   */
  const [month, setMonthState] = useViewState("month", () => {
    const asked = params.get("month");
    return asked && /^(1[01]|[0-9])$/.test(asked) ? asked : "all";
  });
  /*
   * Once the filter has been touched the address has had its say, so the
   * month comes out of it. Leaving it there meant a reload went back to
   * whichever month the year grid had linked to, including after Clear.
   */
  const setMonth = useCallback((next: string) => {
    setMonthState(next);
    const url = new URL(window.location.href);
    if (url.searchParams.has("month")) {
      url.searchParams.delete("month");
      window.history.replaceState(window.history.state, "", url.pathname + url.search);
    }
  }, [setMonthState]);
  const [query, setQuery] = useViewState("query", "");
  const [kind, setKind] = useViewState("kind", "all");
  const [category, setCategory] = useViewState("category", "all");
  const [weight, setWeight] = useViewState("weight", "all");
  const [page, setPage] = useViewState("page", 0);
  const [adding, setAdding] = useState(false);
  const [json, setJson] = useState(false);
  const options = useRef<HTMLDialogElement>(null);

  const selected = useMemo(() => month === "all" ? null : monthEntries(plan, otherYears, Number(month)),
    [plan, otherYears, month]);
  const monthKey = selected?.key;
  const items = useMemo(() => selected?.items ?? [...plan.items]
    .sort((a, b) => Number(!a.date) - Number(!b.date) || a.date.localeCompare(b.date)), [selected, plan.items]);
  const shown = useMemo(
    () =>
      items.filter((i) => {
        if (!TAB_FILTER[tab]!(i)) return false;
        if (kind !== "all" && i.kind !== kind) return false;
        if (category !== "all" && i.category !== category) return false;
        if (weight !== "all" && i.weight !== weight) return false;
        if (!query) return true;
        const hay = `${i.title} ${i.where ?? ""} ${i.note} ${i.people.join(" ")} ${i.checklist.map((c) => c.text).join(" ")}`;
        return hay.toLowerCase().includes(query.toLowerCase());
      }),
    [items, tab, kind, category, weight, query],
  );

  const filter = JSON.stringify([tab, query, month, kind, category, weight]);
  const previous = useRef(filter);
  useEffect(() => {
    if (previous.current !== filter) setPage(0);
    previous.current = filter;
  }, [filter, setPage]);

  const totals = useMemo(() => {
    const local = selected ? shown.filter(i => selected.entries.get(i)!.source === year) : shown;
    const { budget, spent } = planCosts(local, monthKey);
    const open = selected ? shown.reduce((n, i) => n + selected.entries.get(i)!.tasks.length, 0)
      : shown.filter((i) => !i.completedAt).reduce((s, i) => s + i.checklist.filter((c) => !c.done).length, 0);
    const payments = shown.filter(i => selected?.entries.get(i)?.payment).length;
    const away = shown.filter((i) => i.kind === "trip").reduce((s, i) => s + nights(i), 0);
    const heads = new Set(shown.flatMap((i) => i.people)).size;
    return { budget, spent, open, payments, away, heads };
  }, [shown, monthKey, selected, year]);

  const tabs: Tab[] = [
    { id: "all", label: "Everything", icon: ListTree, count: items.length },
    { id: "money", label: "Money", icon: Wallet, count: items.filter(TAB_FILTER.money!).length },
    { id: "travel", label: "Travel", icon: Plane, count: items.filter(TAB_FILTER.travel!).length },
    { id: "people", label: "With people", icon: Users, count: items.filter(TAB_FILTER.people!).length },
    { id: "open", label: "Outstanding", icon: ListChecks, count: items.filter(TAB_FILTER.open!).length },
  ];

  const filtersOn =
    (month !== "all" ? 1 : 0) +
    (kind !== "all" ? 1 : 0) +
    (category !== "all" ? 1 : 0) +
    (weight !== "all" ? 1 : 0) +
    (query ? 1 : 0);
  const offset = Math.min(page, Math.max(0, Math.ceil(shown.length / PAGE_SIZE) - 1));
  const paged = shown.slice(offset * PAGE_SIZE, (offset + 1) * PAGE_SIZE);

  function download() {
    const blob = new Blob([toCsv(shown, selected?.entries)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `anno-${year}-${tab}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <PageBanner
        title={monthKey ? MONTHS_LONG[Number(month)] + " " + year : "Everything"}
        icon={ListTree}
      />

      <KPIRow mobileSummary={[`${shown.length} ${shown.length === 1 ? "plan" : "plans"}`, `${money(totals.budget, true)} planned`]}>
        <KPICard index={0} title="Items" value={shown.length} subtitle={`of ${items.length} in ${selected ? MONTHS_LONG[Number(month)] : year}`} icon={CalendarDays} />
        <KPICard index={1} title="Planned" value={money(totals.budget, true)} subtitle={filtersOn > 0 ? `${money(totals.spent, true)} spent, these items only` : `${money(totals.spent, true)} spent`} icon={Wallet} />
        <KPICard index={2} title={selected ? "Tasks due" : "Open tasks"} value={totals.open} subtitle={selected ? "with deadlines this month" : "across these items"} icon={ListChecks} />
        {selected ? <KPICard index={3} title="Payments due" value={totals.payments} subtitle="unpaid this month" icon={Wallet} /> : <KPICard
          index={3}
          title={tab === "travel" ? "Nights away" : "People"}
          value={tab === "travel" ? totals.away : totals.heads}
          subtitle={tab === "travel" ? "booked in these trips" : "named across these items"}
          icon={tab === "travel" ? Plane : Users}
        />}
      </KPIRow>

      <PageActions
        className="max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-2 max-sm:p-2 max-sm:[&>button]:px-3 max-sm:[&>div:first-child]:min-w-0 max-sm:[&>div:nth-child(n+3)]:col-span-full max-sm:[&>div:last-child]:flex-row max-sm:[&>div:last-child]:gap-2"
        search={
          <div className="space-y-1.5">
            <label
              htmlFor="all-search"
              className="sr-only sm:not-sr-only sm:block sm:text-[11px] sm:font-semibold sm:uppercase sm:tracking-wider sm:text-muted-foreground"
            >
              Search
            </label>
            <div className="relative">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/75"
              />
              <Input
                id="all-search"
                className="pl-9"
                placeholder="Search plans and tasks"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>
        }
      >
        <Filter label="Category" htmlFor="all-category" active={category !== "all"}>
          <Select
            id="all-category"
            value={category}
            onChange={setCategory}
            className="w-full sm:w-44"
            options={[
              { value: "all", label: "Any category" },
              ...CATEGORY_KEYS.map((c) => ({ value: c, label: CATEGORIES[c].label })),
            ]}
          />
        </Filter>
        <Filter label="How big" htmlFor="all-weight" active={weight !== "all"}>
          <Select
            id="all-weight"
            value={weight}
            onChange={setWeight}
            className="w-full sm:w-36"
            options={[
              { value: "all", label: "Any size" },
              ...WEIGHT_KEYS.map((w) => ({ value: w, label: WEIGHTS[w].label })),
            ]}
          />
        </Filter>
        <Filter label="Month" htmlFor="all-month" active={month !== "all"}>
          {/* Stepping to the next month meant going back to the year grid. */}
          <div className="flex w-full items-center gap-1 sm:w-auto">
            {month !== "all" && (
              <Button
                variant="ghost"
                className="h-10 shrink-0 px-2"
                aria-label={`Show ${MONTHS_LONG[(Number(month) + 11) % 12]}`}
                onClick={() => setMonth(String((Number(month) + 11) % 12))}
              >
                <ChevronLeft size={16} />
              </Button>
            )}
            <Select
              id="all-month"
              value={month}
              onChange={setMonth}
              className="w-full sm:w-36"
              options={[
                { value: "all", label: "Any month" },
                ...MONTHS_LONG.map((m, i) => ({ value: String(i), label: m })),
              ]}
            />
            {month !== "all" && (
              <Button
                variant="ghost"
                className="h-10 shrink-0 px-2"
                aria-label={`Show ${MONTHS_LONG[(Number(month) + 1) % 12]}`}
                onClick={() => setMonth(String((Number(month) + 1) % 12))}
              >
                <ChevronRight size={16} />
              </Button>
            )}
          </div>
        </Filter>
        <Filter label="Kind" htmlFor="all-kind" active={kind !== "all"}>
          <Select
            id="all-kind"
            value={kind}
            onChange={setKind}
            className="w-full sm:w-44"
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
              setMonth("all");
              setKind("all");
              setCategory("all");
              setWeight("all");
            }}
          >
            Clear {filtersOn}
          </Button>
        )}
        <div className="flex gap-2 max-sm:flex-1">
          <Button className="max-sm:hidden" onClick={download} disabled={shown.length === 0}>
            <Download size={15} /> CSV
          </Button>
          <Button className="max-sm:hidden" onClick={() => setJson(true)}>
            <Braces size={15} /> JSON
          </Button>
          <Button className="max-sm:flex-1 max-sm:px-2" variant="primary" onClick={() => setAdding(true)}>
            <Plus size={15} /> Add plan
          </Button>
          <Button className="w-11 sm:hidden" aria-label="More options" aria-haspopup="dialog" onClick={() => {
            options.current?.setAttribute("data-modal-open", "");
            options.current?.showModal();
          }}>
            <Ellipsis size={18} />
          </Button>
        </div>
      </PageActions>

      <dialog ref={options} aria-labelledby="plan-options" onClose={e => e.currentTarget.removeAttribute("data-modal-open")}
        className="m-auto w-[min(340px,92vw)] rounded-2xl border border-border bg-card p-4 text-foreground backdrop:bg-black/50">
        <div className="grid gap-2">
          <h2 id="plan-options" className="mb-1 font-semibold">Plan options</h2>
          <Button disabled={!shown.length} onClick={() => { options.current?.close(); download(); }}>
            <Download size={16} /> Export CSV
          </Button>
          <Button onClick={() => { options.current?.close(); setJson(true); }}>
            <Braces size={16} /> Import or export JSON
          </Button>
          <Button variant="ghost" onClick={() => options.current?.close()}>Cancel</Button>
        </div>
      </dialog>

      <TabNavigation tabs={tabs} activeTab={tab} onTabChange={setTab} />

      {selected && incomplete && <p role="alert" className="text-sm">Some years could not be loaded. This month may be missing plans or deadlines.</p>}
      {monthKey && (
        <p className="text-[13px] text-muted-foreground">
          Costs count once, when a plan starts. Each row shows its full budget.
        </p>
      )}
      <Card>
        {paged.length ? (
          <>
            <div className="lg:hidden">
              {paged.map((item) => <ItemRow key={(selected?.entries.get(item)?.source ?? year) + ":" + item.id} item={item} entry={selected?.entries.get(item)} />)}
            </div>
            <div className="hidden lg:block">
              <ItemTable items={paged} entries={selected?.entries} />
            </div>
          </>
        ) : (
          <EmptyState
            title="Nothing in this view"
            body={
              items.length
                ? "Clear the filters, or try another tab."
                : "Add the first thing you already know is happening."
            }
            action={
              items.length ? undefined : (
                <Button variant="primary" onClick={() => setAdding(true)}>
                  <Plus size={15} /> Add the first thing
                </Button>
              )
            }
          />
        )}
        <Pager page={offset} total={shown.length} onPage={setPage} noun="items" />
      </Card>

      <ItemDialog open={adding} editing={null} initialDate={monthKey && monthKey + "-01"} onClose={() => setAdding(false)} />
      <JsonDialog open={json} subjects={shown} sources={selected?.entries} startOn="export" onClose={() => setJson(false)} />
    </>
  );
}
