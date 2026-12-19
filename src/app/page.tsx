"use client";

/*
 * Module: The year
 * Purpose: see which months are full and act on the plans inside them.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 */

import Link from "next/link";
import { PlanLink, useOpenPlan, useViewState } from "@/components/layout/PlanNavigation";
import { useEffect, useState } from "react";
import { format } from "date-fns";
import { ArrowUpRight, ChevronDown, ChevronRight, Plus, Search, Wallet, X } from "lucide-react";
import { usePlan } from "@/lib/plan-store";
import { KINDS, KIND_KEYS, type Item } from "@/lib/types";
import { day, itemStatus, money, MONTHS_LONG, MONTHS_SHORT, whenLabel } from "@/lib/format";
import { KIND_COLOR } from "@/lib/colors";
import { funding, paymentDate, unpaid } from "@/lib/payment";
import { acrossYears, monthsOf, nextTasks, someday, upcoming } from "@/lib/year-view";
import { lookingAhead, WINDOWS, type Window } from "@/lib/ahead";
import { cn } from "@/lib/utils";
import { Button, Input } from "@/components/ui/primitives";
import { Select } from "@/components/ui/Select";
import { ItemDialog } from "@/components/patterns/ItemDialog";

type View = "month" | "upcoming" | "tasks" | "someday";

export default function YearPage() {
  const { year, mode, account } = usePlan();
  const scope = `anno.view.${account?.sub ?? mode}.${year}`;
  return <Year key={scope} scope={scope} />;
}

function Year({ scope }: { scope: string }) {
  const { plan, year, mode, toggleCheck, loadExamples, otherYears, incomplete } = usePlan();
  const openPlan = useOpenPlan();
  const sources = acrossYears(year, otherYears);
  function visit(item: Item) {
    void openPlan(itemHref(item), sources.get(item));
  }
  const [today, setToday] = useState(() => format(new Date(), "yyyy-MM-dd"));
  const [month, setMonth] = useState(() => {
    const last = sessionStorage.getItem(scope);
    if (last && /^(1[01]|[0-9])$/.test(last)) return Number(last);
    return year === Number(today.slice(0, 4)) ? Number(today.slice(5, 7)) - 1 : 0;
  });
  const [view, setView] = useViewState<View>("view", "month");
  const [pane, setPane] = useViewState<"plans" | "payments">("pane", "plans");
  const [adding, setAdding] = useState(false);
  const [addUndated, setAddUndated] = useState(false);
  const [search, setSearch] = useViewState("search", false);
  const [span, setSpan] = useViewState<Window>("span", 30);
  const [facet, setFacet] = useViewState("facet", "");
  const [query, setQuery] = useViewState("query", "");
  const [kind, setKind] = useViewState("kind", "all");

  useEffect(() => {
    const timer = setInterval(() => setToday(format(new Date(), "yyyy-MM-dd")), 60000);
    return () => clearInterval(timer);
  }, []);

  function select(index: number) {
    setMonth(index);
    setView("month");
    sessionStorage.setItem(scope, String(index));
  }

  function clear() {
    setQuery("");
    setKind("all");
    setSearch(false);
  }

  const term = query.trim().toLowerCase();
  const filtered = !!term || kind !== "all";
  const matches = (i: Item) =>
    (kind === "all" || i.kind === kind) &&
    (!term || [i.title, i.note, i.where, ...i.people, ...i.checklist.map((c) => c.text)]
      .join(" ").toLowerCase().includes(term));
  const items = plan.items.filter(matches);
  const linked = [...sources.keys()].filter(matches);
  const visible = [...items, ...linked];
  const planned = items.reduce((n, i) => n + i.budget, 0);
  const spent = items.reduce((n, i) => n + i.spent, 0);
  const months = monthsOf(year, visible);
  const selected = months[month]!;
  const tasks = nextTasks(visible).filter(({ item, due }) => !sources.has(item) || due.startsWith(year + "-"));
  const preparing = selected.preparation;
  const coming = upcoming(visible, today).filter((i) => i.date <= year + "-12-31");
  const later = someday(items);
  /*
   * The Someday tab only exists once something is in it. An empty tab on
   * every year would be a standing invitation to a backlog, and the way in is
   * the dialog itself, where the choice belongs.
   */
  const tabs: { key: View; label: string }[] = [
    { key: "month", label: MONTHS_LONG[month]! },
    { key: "upcoming", label: "Coming up" },
    { key: "tasks", label: `Tasks (${tasks.length})` },
    ...(later.length ? [{ key: "someday" as View, label: `Someday (${later.length})` }] : []),
  ];
  const shown: View = view === "someday" && !later.length ? "month" : view;
  /*
   * Payments and plans were stacked in the same scroll, so a bill showed up
   * twice: once as money owed and once as the plan it belongs to. They answer
   * different questions, so they get a switch rather than both at once.
   */
  const paying = selected.payments.length > 0 && pane === "payments";
  const list = shown === "month" ? selected.active : shown === "someday" ? later : coming;
  const overdue = tasks.filter((t) => !t.someday && t.due < today).length;
  const empty = !plan.items.length && !sources.size;
  const start = today.startsWith(selected.key) ? today : selected.key + "-01";

  function taskRow({ item, task, due, someday: undated }: (typeof tasks)[number], showPlan = false) {
    if (sources.has(item)) return (
      <button key={sources.get(item) + item.id + task.id} onClick={() => visit(item)}
        className="flex min-h-11 w-full items-center gap-2 py-2 text-left text-[13px] hover:text-primary">
        <span className="min-w-0 flex-1 break-words">{task.text}
          <span className="block truncate text-xs text-muted-foreground">{item.title} / {sources.get(item)}</span>
        </span>
        <span className={cn("text-xs", due < today && "text-destructive")}>{format(day(due), "d MMM")}</span>
        <ArrowUpRight size={15} />
      </button>
    );
    return (
      <div key={item.id + task.id} className="flex items-center gap-2.5">
        <label className="group flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-2.5 py-1.5 text-[13px]">
          <input type="checkbox" checked={task.done} onChange={() => toggleCheck(item.id, task.id)}
            className="size-4 shrink-0 cursor-pointer accent-primary" />
          <span className="min-w-0 break-words text-foreground/90 group-hover:text-primary">
            {task.text}
            {showPlan && <span className="block truncate text-xs text-muted-foreground">{item.title}</span>}
          </span>
          {undated ? (
            showPlan && <span className="ml-auto shrink-0 text-xs font-medium text-muted-foreground">Someday</span>
          ) : (showPlan || task.due || due < today) && (
            <span className={cn("ml-auto shrink-0 text-xs font-medium", due < today ? "text-destructive" : "text-muted-foreground")}>
              {due < today && "Late / "}{format(day(due), "d MMM")}
            </span>
          )}
        </label>
        {showPlan && <PlanLink href={itemHref(item)} aria-label={`Open ${item.title}`} className="rounded-lg p-2 hover:bg-muted"><ArrowUpRight size={15} /></PlanLink>}
      </div>
    );
  }

  function itemHref(i: Item) {
    return "/item?id=" + encodeURIComponent(i.id);
  }

  return (
    <div className="mx-auto max-w-[1480px] space-y-4 sm:space-y-6">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <h1 className="text-[30px] font-semibold leading-tight tracking-[-0.05em] sm:text-[38px]">
          <span className="sr-only">The year </span>{year}
        </h1>
        <div className="order-3 flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground sm:order-none sm:w-auto sm:gap-5 sm:text-sm">
          <span><b className="font-semibold text-foreground">{items.length}</b> {filtered ? "matching " : ""}{items.length === 1 ? "plan" : "plans"}{linked.length > 0 && " + " + linked.length + " linked"}</span>
          <Link href="/money" className="hover:underline"><b className="font-semibold text-foreground">{money(planned, true)}</b> planned</Link>
          <Link href="/money" className="hover:underline"><b className="font-semibold text-foreground">{money(spent, true)}</b> spent</Link>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {!empty && (
            <Button size="icon" aria-expanded={search} aria-label={search ? "Close search and clear filters" : "Search and filter the year"}
              onClick={() => search ? clear() : setSearch(true)}>
              {search ? <X size={17} /> : <Search size={17} />}
            </Button>
          )}
          <Button variant="primary" onClick={() => { setAddUndated(false); setAdding(true); }}><Plus size={17} /> Add plan</Button>
        </div>
      </div>

      {incomplete && <p role="status" className="text-sm text-muted-foreground">Some other years could not be read. Refresh to check linked plans.</p>}
      {search && (
        <div className="flex gap-2">
          <Input autoFocus type="search" aria-label="Search the year" placeholder="Search the year" value={query}
            onChange={(e) => setQuery(e.target.value)} className="min-w-0 max-w-md" />
          <Select aria-label="Kind" value={kind} onChange={setKind} className="w-full sm:w-36 sm:shrink-0"
            options={[{ value: "all", label: "All kinds" }, ...KIND_KEYS.map((k) => ({ value: k, label: KINDS[k].label }))]} />
        </div>
      )}

      <div className="grid items-start gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1.85fr)_minmax(320px,1fr)]">
        <div className="grid min-w-0 grid-cols-3 gap-2 sm:gap-3">
          {months.map(({ key, active, continuing, budget, preparation, payments }, index) => {
            const chosen = index === month && view === "month";
            const current = today.startsWith(key);
            const count = active.length;
            const due = preparation.length;
            const deadlineLabel = due === 1 ? "1 task due" : due + " tasks due";
            const paymentLabel = payments.length === 1 ? "1 payment due" : payments.length + " payments due";
            const hint = count === 0 ? (due ? deadlineLabel : payments.length ? paymentLabel : filtered ? "No match" : "Open")
              : continuing === count ? count + " ongoing" : count === 1 ? "1 plan" : count + " plans";
            return (
              <PlanLink key={key} href={`/all?month=${index}`} aria-current={current ? "date" : undefined}
                aria-label={`Open ${MONTHS_LONG[index]}, ${hint}${count && due ? ", " + deadlineLabel : ""}${payments.length && (count || due) ? ", " + paymentLabel : ""}${budget ? ", " + money(budget) + " planned" : ""}`}
                onClick={() => select(index)}
                className={cn(
                  "relative flex min-h-[76px] min-w-0 flex-col rounded-xl border p-2.5 text-left transition-colors sm:min-h-[132px] sm:p-3.5 lg:min-h-[clamp(116px,calc((100dvh-230px)/4),158px)] lg:p-3 xl:p-3.5",
                  chosen ? "border-primary bg-primary-soft ring-1 ring-primary"
                    : count || due || payments.length ? "border-border bg-card hover:border-primary/60"
                      : "border-dashed border-muted-foreground/35 hover:border-primary/60 hover:bg-card",
                )}>
                <span className="flex w-full items-center gap-1.5 text-sm font-semibold tracking-tight sm:text-base">
                  <span className="sm:hidden">{MONTHS_SHORT[index]}</span>
                  <span className="hidden sm:block">{MONTHS_LONG[index]}</span>
                  {due > 0 && count > 0 && <span title={deadlineLabel} className="shrink-0 whitespace-nowrap rounded bg-muted px-0.5 text-[10px] font-medium text-muted-foreground min-[380px]:px-1">{due} task{due === 1 ? "" : "s"}</span>}
                  {current && <span className="size-1.5 rounded-full bg-[#e39e09]" title="This month" />}
                  {count > 0 && <span className="ml-auto text-xs font-medium tabular-nums text-muted-foreground">{count}</span>}
                </span>
                {count > 0 && (
                  <span className="my-1 flex w-full gap-1 sm:flex-col">
                    {active.slice(0, 2).map((i) => (
                      <span key={(sources.get(i) ?? year) + i.id} className="flex min-w-0 items-center gap-1.5 text-xs">
                        <span title={`${KINDS[i.kind].label}: ${i.title}`} className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: KIND_COLOR[i.kind] }} />
                        <span className={cn("hidden truncate sm:block", i.completedAt ? "text-muted-foreground line-through" : "text-foreground/90")}>{i.title}</span>
                      </span>
                    ))}
                    {count > 2 && <span title={`${KINDS[active[2]!.kind].label}: ${active[2]!.title}`} className="size-1.5 rounded-full sm:hidden" style={{ backgroundColor: KIND_COLOR[active[2]!.kind] }} />}
                  </span>
                )}
                <span className={cn("mt-auto flex w-full items-center gap-1 text-xs tabular-nums", budget ? "font-semibold text-foreground" : "text-muted-foreground")}>
                  <span className="truncate">{budget ? money(budget) : hint}</span>
                  {!!payments.length && !!(count || due) && (
                    <span title={paymentLabel} className="ml-auto flex shrink-0 items-center gap-1 font-medium text-primary">
                      <Wallet size={13} />{payments.length}
                    </span>
                  )}
                  {!!continuing && continuing < count && <span className="hidden font-normal text-muted-foreground sm:inline"> / {continuing} ongoing</span>}
                </span>
              </PlanLink>
            );
          })}
        </div>
        {/*
          * The panel is bounded by the window and the list inside it takes
          * whatever is left, so Add to this month stays on screen however
          * many plans the month holds. It used to cap the list alone, which
          * counted neither the tabs above it nor the button below, and a
          * full month pushed both past the bottom of the page. The 12rem is
          * the heading above the panel plus a gap: generous on purpose,
          * since too short only shortens a list that scrolls anyway.
          */}
        <section
          aria-label="Plan details"
          className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card lg:sticky lg:top-4 lg:flex lg:max-h-[calc(100dvh-12rem)] lg:flex-col"
        >
          <div className="flex shrink-0 overflow-x-auto border-b border-border px-1 text-[12px] font-semibold sm:text-[13px]">
            {tabs.map(({ key, label }) => (
              <button key={key} onClick={() => setView(key)} aria-pressed={shown === key}
                className={cn("flex-1 whitespace-nowrap border-b-2 px-1 py-3.5", shown === key ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>
                {label}
              </button>
            ))}
          </div>
          {shown === "month" && selected.payments.length > 0 && (
            <div className="flex shrink-0 gap-1 border-b border-border p-2" role="group" aria-label="What to show for this month">
              {([["plans", `Plans (${selected.active.length})`], ["payments", `Payments (${selected.payments.length})`]] as const).map(([key, label]) => (
                <button key={key} onClick={() => setPane(key)} aria-pressed={pane === key}
                  className={cn("flex min-h-8 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-[12px] font-semibold",
                    pane === key ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground")}>
                  {key === "payments" && <Wallet size={13} />}{label}
                </button>
              ))}
            </div>
          )}
          <div data-plan-panel className="divide-y divide-border px-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
            {shown === "month" && paying && (
              <div className="py-1">
                {selected.payments.map((item) => {
                  const source = sources.get(item);
                  const currency = source ? otherYears.find((p) => p.year === source)?.currency ?? "USD" : plan.currency;
                  const due = paymentDate(item);
                  const { saved, needed } = funding(item);
                  return (
                    <button key={(source ?? year) + item.id} onClick={() => visit(item)}
                      className="flex min-h-11 w-full items-center gap-2 py-2 text-left text-[13px] hover:text-primary">
                      <span className="min-w-0 flex-1 break-words">{item.title}{source && " / " + source}
                        <span className={cn("block text-xs", due < today ? "text-destructive" : "text-muted-foreground")}>
                          {due < today ? "Overdue " : "Due "}{format(day(due), "d MMM")}
                          {saved > 0 && (needed ? " / " + money(needed / 100, true, currency) + " to fund" : " / Fully funded")}
                        </span>
                      </span>
                      <span className="font-semibold tabular-nums">{money(unpaid(item) / 100, true, currency)}</span>
                      {source ? <ArrowUpRight size={15} /> : <ChevronRight size={14} />}
                    </button>
                  );
                })}
              </div>
            )}
            {shown === "month" && !paying && preparing.length > 0 && (
              <div className="py-3">
                <h2 className="mb-1 text-xs font-semibold text-muted-foreground">Tasks due in {MONTHS_LONG[month]}</h2>
                {preparing.map((t) => taskRow(t, true))}
              </div>
            )}
            {shown === "upcoming" && (() => {
              /*
               * The question the rest of the year screen does not answer:
               * what is actually coming, and is any of it unfunded. Counted
               * from the plans themselves, so it needs no key and no network.
               */
              const ahead = lookingAhead(plan, otherYears, today, span);
              const nothing = !ahead.plans.length && !ahead.tasks.length && !ahead.owed.length;
              /*
               * A total invites "which ones", so each figure opens what it is
               * made of. The plans behind it may sit in a neighbouring year,
               * which is why each row carries the year it came from.
               */
              const facets = [
                {
                  key: "plans",
                  label: "Plans",
                  value: ahead.plans.length,
                  danger: false,
                  rows: ahead.plans.map((i) => ({ item: i, when: whenLabel(i), title: i.title, sub: "", amount: money(i.budget) })),
                },
                {
                  key: "tasks",
                  label: "Tasks",
                  value: ahead.tasks.length,
                  danger: false,
                  rows: ahead.tasks.map((t) => ({
                    item: t.item,
                    when: format(day(t.due), "d MMM"),
                    title: t.item.checklist.find((c) => c.due === t.due && !c.done)?.text ?? t.item.title,
                    sub: t.item.title,
                    amount: "",
                  })),
                },
                ...ahead.owed.flatMap((owed) => [
                  {
                    key: "due-" + owed.currency,
                    label: "Due" + (ahead.owed.length > 1 ? " " + owed.currency : ""),
                    value: money(owed.due, true, owed.currency),
                    danger: false,
                    rows: owed.items.map((i) => ({
                      item: i, when: format(day(paymentDate(i)), "d MMM"), title: i.title, sub: "",
                      amount: money(unpaid(i) / 100, true, owed.currency),
                    })),
                  },
                  {
                    key: "short-" + owed.currency,
                    label: owed.shortfall > 0 ? "To find" : "Set aside",
                    value: money(owed.shortfall > 0 ? owed.shortfall : owed.saved, true, owed.currency),
                    danger: owed.shortfall > 0,
                    rows: owed.items
                      .filter((i) => (owed.shortfall > 0 ? funding(i).needed > 0 : funding(i).saved > 0))
                      .map((i) => ({
                        item: i, when: format(day(paymentDate(i)), "d MMM"), title: i.title, sub: "",
                        amount: money((owed.shortfall > 0 ? funding(i).needed : funding(i).saved) / 100, true, owed.currency),
                      })),
                  },
                ]),
              ];
              const shownFacet = facets.find((f) => f.key === facet && f.rows.length);
              return (
                <div className="py-3">
                  <div className="mb-2 flex items-center gap-1">
                    <h2 className="mr-auto text-xs font-semibold text-muted-foreground">Your next {span} days</h2>
                    {WINDOWS.map((n) => (
                      <button
                        key={n}
                        onClick={() => setSpan(n)}
                        aria-pressed={span === n}
                        className={cn("min-h-8 rounded-lg px-2 text-xs font-semibold",
                          span === n ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground")}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                  {nothing ? (
                    <p className="text-sm text-muted-foreground">Nothing due in the next {span} days.</p>
                  ) : (
                    <>
                      <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[13px]">
                        {facets.map((f) => {
                          const open = facet === f.key;
                          const body = (
                            <>
                              <dt className="text-muted-foreground">{f.label}</dt>
                              <dd className={cn("font-semibold tabular-nums", f.danger && "text-destructive")}>{f.value}</dd>
                            </>
                          );
                          // Nothing behind a zero, so it stays plain text.
                          if (!f.rows.length) return <div key={f.key} className="flex gap-1.5">{body}</div>;
                          return (
                            <button
                              key={f.key}
                              type="button"
                              onClick={() => setFacet(open ? "" : f.key)}
                              aria-expanded={open}
                              aria-controls="ahead-detail"
                              /* Roomier to tap on a phone, unchanged on a desktop. */
                              className={cn("-mx-1 flex items-center gap-1.5 rounded-lg px-1 py-2 text-left hover:bg-muted/60 sm:py-0.5",
                                open && "bg-muted/60")}
                            >
                              {body}
                              <ChevronDown aria-hidden className={cn("size-3 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
                            </button>
                          );
                        })}
                      </dl>
                      {filtered && (
                        <p className="mt-1.5 text-xs text-muted-foreground">The whole of the next {span} days, not only what matches the filters.</p>
                      )}
                      <div id="ahead-detail">
                        {shownFacet && (
                          <ul className="mt-2 border-t border-border/60">
                            {shownFacet.rows.map((row, n) => (
                              <li key={row.item.id + n}>
                                <button
                                  type="button"
                                  onClick={() => void openPlan(itemHref(row.item), ahead.yearOf.get(row.item))}
                                  className="flex w-full items-center gap-2 py-2 text-left hover:text-primary"
                                >
                                  <span className="min-w-0 flex-1">
                                    <span className="block text-xs text-muted-foreground">{row.when}</span>
                                    <span className="block break-words">{row.title}</span>
                                    {row.sub && <span className="block truncate text-xs text-muted-foreground">{row.sub}</span>}
                                  </span>
                                  {row.amount && (
                                    <span className={cn("shrink-0 text-xs font-medium tabular-nums", shownFacet.danger && "text-destructive")}>
                                      {row.amount}
                                    </span>
                                  )}
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })()}
            {shown === "month" && paying ? null : shown === "tasks" ? (
              <>
                {overdue > 0 && <p className="py-3 text-xs font-semibold text-destructive">{overdue} overdue</p>}
                {tasks.length ? tasks.map((t) => <div className="py-2" key={(sources.get(t.item) ?? year) + t.item.id + t.task.id}>{taskRow(t, true)}</div>)
                  : <p className="py-6 text-sm text-muted-foreground">No open tasks{filtered ? " match these filters" : ""}.</p>}
              </>
            ) : list.length ? list.map((item) => {
              if (sources.has(item)) return (
                <button key={sources.get(item) + item.id} onClick={() => visit(item)}
                  className="flex w-full items-center gap-2 py-4 text-left hover:text-primary">
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs text-muted-foreground">{whenLabel(item)}</span>
                    <span className="my-1 block break-words text-[15px] font-semibold">{item.title}</span>
                    <span className="text-xs text-primary">Open original in {sources.get(item)}</span>
                  </span>
                  <ArrowUpRight size={16} />
                </button>
              );
              const next = tasks.find((t) => t.item === item && (shown !== "month" || !t.task.due));
              const status = itemStatus(item);
              return (
                <article key={item.id} className="py-3">
                  <PlanLink href={itemHref(item)} className="group block py-1">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span className="size-2 rounded-full" style={{ backgroundColor: KIND_COLOR[item.kind] }} />
                      {whenLabel(item)}
                      {shown === "month" && item.date.slice(0, 7) < selected.key && <span>Ongoing</span>}
                      {status !== "Planned" && status !== "Someday" && <span className={cn("ml-auto", status === "Overdue" && "text-destructive")}>{status}</span>}
                    </div>
                    <div className="mt-1.5 flex items-center gap-2 text-[15px] font-semibold leading-snug tracking-tight group-hover:text-primary">
                      <span className="min-w-0 flex-1 break-words">{item.title}</span>
                      {!!item.budget && <span className="text-sm tabular-nums">{money(item.budget)}</span>}
                      <ChevronRight size={14} className="shrink-0 text-muted-foreground" />
                    </div>
                  </PlanLink>
                  {next && taskRow(next)}
                </article>
              );
            }) : shown === "month" && (preparing.length || selected.payments.length) ? null : (
              <div className="py-6 text-sm">
                <p>{filtered ? "No matching plans." : shown === "upcoming" ? "No upcoming plans this year." : shown === "someday" ? "Nothing without a date." : `${MONTHS_LONG[month]} is open.`}</p>
                {empty && <p className="mt-1 text-muted-foreground">Start with a birthday, a bill or a trip. You can fill in the details later.</p>}
                {filtered && <button className="mt-3 font-semibold text-primary" onClick={clear}>Clear filters</button>}
                {empty && mode === "local" && <button className="mt-3 font-semibold text-primary" onClick={loadExamples}>Load sample plans</button>}
              </div>
            )}
          </div>
          {(shown === "month" || shown === "someday") && (
            <button className="flex min-h-12 w-full shrink-0 items-center justify-center gap-2 border-t border-border text-sm font-semibold text-primary hover:bg-muted"
              onClick={() => { setAddUndated(shown === "someday"); setAdding(true); }}>
              <Plus size={15} /> {shown === "someday" ? "Add something for someday" : `Add to ${MONTHS_LONG[month]}`}
            </button>
          )}
        </section>
      </div>
      <ItemDialog open={adding} editing={null} initialDate={addUndated ? "" : start}
        onClose={() => { setAdding(false); setAddUndated(false); }}
        onSaved={(date) => {
          clear();
          if (!date) return setView("someday");
          const index = Number(date.slice(5, 7)) - 1;
          if (Number(date.slice(0, 4)) === year) select(index);
          else sessionStorage.setItem(scope.slice(0, -4) + date.slice(0, 4), String(index));
        }} />
    </div>
  );
}
