"use client";

/*
 * Module: Money page
 * Purpose: budgets for the year and for a month, and what actually happened.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * A line that points at an item is deliberately not editable here. The item
 * owns its money and this only reports it, so there is one place to change a
 * figure and no chance of the two disagreeing.
 */

import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { PlanLink, useViewState } from "@/components/layout/PlanNavigation";
import Link from "next/link";
import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  CalendarDays,
  Link2,
  Pencil,
  PiggyBank,
  Plus,
  Trash2,
  TrendingDown,
  Wallet,
  X,
} from "lucide-react";
import { funding, paymentLabel, unpaid } from "@/lib/payment";
import { planCosts } from "@/lib/year-view";
import { usePlan } from "@/lib/plan-store";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { BudgetLines } from "@/components/patterns/Charts";
import {
  budgetLabel,
  lineFromItem,
  newIncome,
  newLine,
  offerable,
  periodLabel,
  resolveLine,
  totals,
} from "@/lib/budget";
import { currencySymbol, MONTHS_LONG, money, whenLabel } from "@/lib/format";
import { Button, Card, CardHead, Input } from "@/components/ui/primitives";
import { Select } from "@/components/ui/Select";
import { PageBanner } from "@/components/patterns/PageBanner";
import { KPICard, KPIRow } from "@/components/patterns/KPICard";
import { Filter, PageActions } from "@/components/patterns/PageActions";
import { EmptyState } from "@/components/patterns/ItemRow";
import { ItemDialog } from "@/components/patterns/ItemDialog";
import { TabNavigation, type Tab } from "@/components/ui/TabNavigation";
import { Forecast } from "@/components/patterns/Forecast";
import { BudgetDialog } from "@/components/patterns/BudgetDialog";
import { Pager, PAGE_SIZE } from "@/components/ui/Pager";

function Figure({ value, tone }: { value: number; tone?: "good" | "bad" }) {
  return (
    <span
      className={
        tone === "bad"
          ? "tabular-nums font-semibold text-[var(--destructive)]"
          : tone === "good"
            ? "tabular-nums font-semibold text-[var(--success)]"
            : "tabular-nums font-semibold text-foreground"
      }
    >
      {money(value, true)}
    </span>
  );
}

export default function MoneyPage() {
  return <Suspense fallback={null}><Money /></Suspense>;
}

function Money() {
  const {
    plan,
    year,
    budgets,
    addBudget,
    patchBudget,
    patchItem,
    removeBudget,
    addLine,
    patchLine,
    removeLine,
    addIncome,
    patchIncome,
    removeIncome,
  } = usePlan();
  const confirm = useConfirm();

  const [chosen, setChosen] = useViewState<string | null>("chosen", null);
  /* Switching budgets resets the pages, or you land on page 4 of a budget
   * that has two lines and see nothing. */
  const [linePage, setLinePage] = useViewState("linePage", 0);
  const [incomePage, setIncomePage] = useViewState("incomePage", 0);
  const [planPage, setPlanPage] = useViewState("planPage", 0);
  const [editId, setEditId] = useState<string | null>(null);
  const [pullQuery, setPullQuery] = useState("");
  const params = useSearchParams();
  const tab = params.get("view") ?? "plans";
  function setTab(next: string) {
    const query = new URLSearchParams(params);
    if (next === "plans") query.delete("view");
    else query.set("view", next);
    window.history.replaceState(null, "", query.size ? "/money?" + query : "/money");
  }
  const [newMonth, setNewMonth] = useViewState("newMonth", "year");
  const [picking, setPicking] = useState(false);
  const [starting, setStarting] = useState(false);
  const month = newMonth === "year" ? null : Number(newMonth);
  const plans = useMemo(() =>
    offerable({ month, lines: [] }, plan.items, year).sort((a, b) => a.date.localeCompare(b.date)),
    [month, plan.items, year],
  );
  const { budget: planned, spent } = planCosts(plans);
  const reserved = plans.reduce((sum, i) => sum + funding(i).saved, 0);
  const needed = plans.reduce((sum, i) => sum + funding(i).needed, 0);
  const showPlans = tab === "plans" || !budgets.length;
  const period = month ? `${MONTHS_LONG[month - 1]} ${year}` : `All of ${year}`;

  const budget = useMemo(
    () => budgets.find((b) => b.id === chosen) ?? budgets[0] ?? null,
    [budgets, chosen],
  );

  const sums = useMemo(
    () => (budget ? totals(budget, plan.items) : null),
    [budget, plan.items],
  );

  useEffect(() => {
    setPicking(false);
    setPullQuery("");
  }, [budget?.id]);

  useEffect(() => {
    setLinePage(page => Math.min(page, Math.max(0, Math.ceil((budget?.lines.length ?? 0) / PAGE_SIZE) - 1)));
    setIncomePage(page => Math.min(page, Math.max(0, Math.ceil((budget?.income.length ?? 0) / PAGE_SIZE) - 1)));
  }, [budget, setIncomePage, setLinePage]);

  useEffect(() => {
    setPlanPage((page) => Math.min(page, Math.max(0, Math.ceil(plans.length / PAGE_SIZE) - 1)));
  }, [plans.length, setPlanPage]);

  const lines = useMemo(
    () => (budget ? budget.lines.map((l) => resolveLine(l, plan.items)) : []),
    [budget, plan.items],
  );

  const canPull = useMemo(
    () => (budget ? offerable(budget, plan.items, year) : []),
    [budget, plan.items, year],
  );
  const pullShown = useMemo(() => {
    const q = pullQuery.trim().toLowerCase();
    return q ? canPull.filter((i) => i.title.toLowerCase().includes(q)) : canPull;
  }, [canPull, pullQuery]);

  const tabs: Tab[] = [
    { id: "plans", label: "Plans", icon: CalendarDays, count: plans.length },
    { id: "forecast", label: "Forecast", icon: PiggyBank },
    { id: "out", label: "Expenses", icon: ArrowDownRight, count: budget?.lines.length ?? 0 },
    { id: "in", label: "Income", icon: ArrowUpRight, count: budget?.income.length ?? 0 },
  ];

  const navigation = <TabNavigation tabs={budget ? tabs : tabs.slice(0, 2)} activeTab={tab === "forecast" ? tab : showPlans ? "plans" : tab} onTabChange={setTab} />;

  /* The period the dialog asks about is its own, not the Plans filter's. */
  const plansFor = useCallback(
    (m: number | null) =>
      offerable({ month: m, lines: [] }, plan.items, year).sort((a, b) =>
        a.date.localeCompare(b.date),
      ),
    [plan.items, year],
  );

  function create(m: number | null, seed: boolean) {
    const from = plansFor(m);
    const made = addBudget(m);
    if (seed && from.length) patchBudget(made.id, { lines: from.map(lineFromItem) });
    setChosen(made.id);
    setStarting(false);
    setTab("out");
  }

  if (tab === "forecast") return (
    <>
      <PageBanner title="Money" description="See how much to put aside each payday." icon={Wallet} />
      <Forecast key={year} tabs={navigation} />
    </>
  );

  return (
    <>
      <PageBanner
        title="Money"
        description={showPlans ? "See what your plans cost. Start a budget to add income and everyday expenses." : budgetLabel(budget!, year)}
        icon={Wallet}
      />

      {showPlans ? (
        <KPIRow mobileSummary={[`${money(planned, true)} planned`, `${money(needed / 100, true)} to fund`]}>
          <KPICard index={0} title="Plans with costs" value={plans.length} subtitle={period} icon={CalendarDays} />
          <KPICard index={1} title="Planned" value={money(planned, true)} subtitle="Across these plans" icon={Wallet} />
          <KPICard index={2} title="Spent" value={money(spent, true)} subtitle="Recorded on plans" icon={Banknote} />
          <KPICard
            index={3}
            title="Still to fund"
            value={money(needed / 100, true)}
            subtitle={money(reserved / 100, true) + " set aside"}
            icon={TrendingDown}
          />
        </KPIRow>
      ) : (
        <KPIRow mobileSummary={[`${money(sums?.inHand, true)} left`, `${sums?.outstanding ?? 0} to settle`]}>
          <KPICard
            index={0}
            title="Coming in"
            value={money(sums?.expected, true)}
            subtitle={`${money(sums?.received, true)} received`}
            icon={ArrowUpRight}
          />
          <KPICard
            index={1}
            title="Planned out"
            value={money(sums?.planned, true)}
            subtitle={`${budget?.lines.length ?? 0} lines`}
            icon={ArrowDownRight}
          />
          <KPICard
            index={2}
            title="Actually spent"
            value={money(sums?.actual, true)}
            subtitle={
              sums && sums.overspend > 0 ? `${money(sums.overspend)} over on some lines` : "within plan"
            }
            icon={TrendingDown}
          />
          <KPICard
            index={3}
            title="Left in hand"
            value={money(sums?.inHand, true)}
            subtitle={sums ? `${sums.outstanding} still to settle` : "no budget yet"}
            icon={Banknote}
          />
        </KPIRow>
      )}

      <PageActions className={showPlans
        ? "max-sm:p-2 max-sm:[&>div:last-child]:grid max-sm:[&>div:last-child]:grid-cols-[minmax(0,1fr)_auto] max-sm:[&>div:last-child]:gap-2 max-sm:[&_label]:sr-only max-sm:[&_button]:px-2"
        : "max-sm:p-2 max-sm:[&>div:last-child]:grid max-sm:[&>div:last-child]:grid-cols-2 max-sm:[&>div:last-child]:gap-2 max-sm:[&>div:last-child>div]:col-span-full max-sm:[&_button]:px-2"}>
        {showPlans ? (
          <>
            <Filter label="Showing" htmlFor="m-new" active={newMonth !== "year"}>
              <Select
                id="m-new"
                value={newMonth}
                onChange={m => { setNewMonth(m); setPlanPage(0); }}
                className="w-full sm:w-44"
                options={[
                  { value: "year", label: `All of ${year}` },
                  ...MONTHS_LONG.map((m, i) => ({ value: String(i + 1), label: `${m} ${year}` })),
                ]}
              />
            </Filter>
            <Button variant="primary" onClick={() => setStarting(true)}>
              <Plus size={15} /> Start a budget
            </Button>
          </>
        ) : (
          <>
            <Filter label="Budget" htmlFor="m-budget">
              <Select
                id="m-budget"
                value={budget?.id ?? ""}
                onChange={id => { setChosen(id); setLinePage(0); setIncomePage(0); }}
                className="w-full sm:w-56"
                options={budgets.map((b) => ({ value: b.id, label: budgetLabel(b, year) }))}
              />
            </Filter>
            {tab === "out" ? (
              <>
                <Button onClick={() => { setPicking(!picking); setPullQuery(""); }} disabled={!canPull.length}>
                  <Link2 size={14} /> From the year
                </Button>
                <Button variant="primary" onClick={() => {
                  setLinePage(Math.floor(lines.length / PAGE_SIZE));
                  addLine(budget!.id, newLine());
                }}>
                  <Plus size={14} /> Add expense
                </Button>
              </>
            ) : (
              <Button variant="primary" className="max-sm:col-span-full" onClick={() => {
                setIncomePage(Math.floor(budget!.income.length / PAGE_SIZE));
                addIncome(budget!.id, newIncome());
              }}>
                <Plus size={14} /> Add income
              </Button>
            )}
          </>
        )}
      </PageActions>

      <BudgetDialog
        open={starting}
        year={year}
        plansFor={plansFor}
        onClose={() => setStarting(false)}
        onCreate={create}
      />

      {navigation}

      {showPlans || !budget ? (
        <Card>
          <CardHead title={period} subtitle="Costs count once, in the month the plan starts." />
          {/* The same chart the budget uses: a plan's budget is a line like any other. */}
          <BudgetLines lines={plans.map((i) => ({ id: i.id, label: i.title, planned: i.budget, actual: i.spent }))} />
          {!plans.length && (
            <EmptyState
              title="No costs in this period"
              body="Add a budget or spending to a plan, or create a budget here for everyday expenses."
              action={<Link href="/" className="text-sm font-semibold text-primary">View the year</Link>}
            />
          )}
          {plans.slice(planPage * PAGE_SIZE, (planPage + 1) * PAGE_SIZE).map((i) => (
            <div key={i.id} className="grid grid-cols-[1fr_auto] items-center gap-3 border-b border-border px-4 py-3 last:border-0 sm:grid-cols-[1fr_1.5fr_auto] sm:px-5">
              <PlanLink href={`/item?id=${i.id}&from=money`} className="min-w-0 hover:text-primary">
                <div className="truncate text-sm font-semibold">{i.title}</div>
                <div className="text-xs text-muted-foreground">{whenLabel(i)} / {paymentLabel(i)}{i.setAside ? " / " + money(i.setAside) + " saved" : ""}{unpaid(i) && i.paymentDue ? " / Due " + i.paymentDue : ""}</div>
              </PlanLink>
              <div className="col-span-2 row-start-2 grid grid-cols-3 gap-2 text-right text-[13px] sm:col-span-1 sm:row-start-auto">
                <div><span className="block text-xs text-muted-foreground">Planned</span><Figure value={i.budget} /></div>
                <div><span className="block text-xs text-muted-foreground">Spent</span><Figure value={i.spent} /></div>
                <div><span className="block text-xs text-muted-foreground">Outstanding</span><Figure value={unpaid(i) / 100} tone={i.spent > i.budget ? "bad" : undefined} /></div>
              </div>
              <Button size="icon" variant="ghost" aria-label={`Edit ${i.title}`} onClick={() => setEditId(i.id)}>
                <Pencil size={15} />
              </Button>
            </div>
          ))}
          <Pager page={planPage} total={plans.length} onPage={setPlanPage} noun="plans" />
          <ItemDialog open={!!editId} editing={plans.find((i) => i.id === editId) ?? null} onClose={() => setEditId(null)} />
        </Card>
      ) : tab === "out" ? (
        <Card>
          <CardHead
            title={periodLabel(budget, year)}
            subtitle={`${sums!.settled} of ${budget.lines.length} settled. Tick a linked line to settle its plan across all budgets. Open the plan to record payments.`}
          />

          {picking && (
            <div className="border-b border-primary/10 bg-muted/60 px-5 py-4">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Items in {periodLabel(budget, year).toLowerCase()} with money on them
                </span>
                <button
                  type="button"
                  onClick={() => setPicking(false)}
                  aria-label="Close"
                  className="rounded p-1 text-muted-foreground/75 hover:text-foreground/85"
                >
                  <X size={15} />
                </button>
              </div>
              {canPull.length > 8 && (
                <Input
                  value={pullQuery}
                  onChange={(e) => setPullQuery(e.target.value)}
                  placeholder="Narrow it down"
                  aria-label="Search the year"
                  autoFocus
                  className="mb-2.5"
                />
              )}
              <div className="flex flex-wrap gap-2">
                {pullShown.map((i) => (
                  <button
                    key={i.id}
                    type="button"
                    onClick={() => {
                      setLinePage(Math.floor(lines.length / PAGE_SIZE));
                      addLine(budget.id, lineFromItem(i));
                      setPicking(false);
                    }}
                    className="rounded-lg border border-primary/20 bg-card px-3 py-1.5 text-[12.5px] font-semibold text-foreground/85 transition-colors hover:border-primary/40 hover:bg-muted"
                  >
                    {i.title} <span className="tabular-nums text-muted-foreground">{whenLabel(i)} / {money(i.budget, true)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {budget.lines.length === 0 ? (
            <EmptyState
              title="Nothing budgeted"
              body="Add rent, airtime, whatever the month is made of. Or pull in something from the year that already has a figure on it."
            />
          ) : (
            <>
              <BudgetLines lines={budget.lines} />
              <div className="hidden border-b border-primary/10 px-5 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground sm:grid sm:grid-cols-[32px_1fr_100px_100px_84px_32px] sm:gap-3">
                <span>Paid</span>
                <span>Line</span>
                <span className="text-right">Planned ({currencySymbol().trim()})</span>
                <span className="text-right">Actual ({currencySymbol().trim()})</span>
                <span className="text-right">Left</span>
                <span />
              </div>

              {lines.slice(linePage * PAGE_SIZE, (linePage + 1) * PAGE_SIZE).map((l) => {
                const left = l.planned - l.actual;
                const linked = Boolean(l.item);
                return (
                  <div
                    key={l.id}
                    className="grid grid-cols-[32px_1fr_32px] items-center gap-2 border-b border-primary/5 px-4 py-3 last:border-b-0 sm:grid-cols-[32px_1fr_100px_100px_84px_32px] sm:gap-3 sm:px-5"
                  >
                    <label className="flex flex-col items-center gap-0.5">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-primary"
                        checked={l.done}
                        disabled={!!l.item && !l.item.settled && l.item.spent >= l.item.budget}
                        onChange={(e) => l.item
                          ? void patchItem(l.item.id, { settled: e.target.checked })
                          : patchLine(budget.id, l.id, { done: e.target.checked })}
                        aria-label={`Settled: ${l.label}`}
                      />
                      <span className="text-[11px] text-muted-foreground sm:hidden">Paid</span>
                    </label>

                    {linked ? (
                      <PlanLink
                        href={`/item?id=${l.itemId}&from=money`}
                        className="truncate text-[13.5px] font-semibold text-primary hover:underline"
                      >
                        {l.label} {l.item?.repeat && l.item.repeat !== "none" ? whenLabel(l.item) : ""}
                        <span className="ml-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/75">
                          linked
                        </span>
                      </PlanLink>
                    ) : (
                      <Input
                        value={l.label}
                        aria-label="Expense name"
                        placeholder="What is it"
                        onChange={(e) => patchLine(budget.id, l.id, { label: e.target.value })}
                        className="h-9 border-transparent bg-transparent px-1 text-[13.5px] font-semibold hover:border-primary/15 focus:border-primary/30"
                      />
                    )}

                    <div className="col-span-3 row-start-2 grid grid-cols-3 items-center gap-2 text-right sm:contents">
                      <div>
                        <span className="block pb-1 text-xs text-muted-foreground sm:hidden">Planned ({currencySymbol().trim()})</span>
                        {linked ? (
                          <div className="text-right text-[13px]">
                            <Figure value={l.planned} />
                          </div>
                        ) : (
                          <Input
                            type="number"
                            inputMode="decimal"
                            aria-label={`Planned for ${l.label || "expense"}`}
                            step="0.01"
                            value={l.planned || ""}
                            placeholder="0"
                            onChange={(e) =>
                              patchLine(budget.id, l.id, { planned: Number(e.target.value) || 0 })
                            }
                            className="h-9 px-2 text-right text-[13px] tabular-nums"
                          />
                        )}
                      </div>
                      <div>
                        <span className="block pb-1 text-xs text-muted-foreground sm:hidden">Actual ({currencySymbol().trim()})</span>
                        {linked ? (
                          <div className="text-right text-[13px]">
                            <Figure value={l.actual} />
                          </div>
                        ) : (
                          <Input
                            type="number"
                            inputMode="decimal"
                            aria-label={`Spent on ${l.label || "expense"}`}
                            step="0.01"
                            value={l.actual || ""}
                            placeholder="0"
                            onChange={(e) =>
                              patchLine(budget.id, l.id, { actual: Number(e.target.value) || 0 })
                            }
                            className="h-9 px-2 text-right text-[13px] tabular-nums"
                          />
                        )}
                      </div>

                      <div className="ml-auto text-right text-[13px]">
                        <span className="block pb-1 text-xs text-muted-foreground sm:hidden">Left</span>
                        <Figure value={left} tone={left < 0 ? "bad" : left > 0 ? "good" : undefined} />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (linePage && lines.length === linePage * PAGE_SIZE + 1) setLinePage(linePage - 1);
                        removeLine(budget.id, l.id);
                      }}
                      aria-label={`Remove ${l.label}`}
                      className="rounded p-1.5 text-muted-foreground/50 hover:bg-destructive/10 hover:text-destructive sm:col-start-6"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                );
              })}

              <Pager page={linePage} total={lines.length} onPage={setLinePage} noun="lines" />

              {/* Totals are of the whole budget, never of the page on screen. */}
              <div className="grid grid-cols-3 gap-2 border-t border-primary/15 bg-muted/60 px-4 py-3 text-[13px] sm:grid-cols-[32px_1fr_100px_100px_84px_32px] sm:gap-3 sm:px-5">
                <span className="hidden sm:block" />
                <span className="col-span-3 font-bold text-foreground/85 sm:col-span-1">Total</span>
                <span className="text-right">
                  <span className="block text-xs text-muted-foreground sm:hidden">Planned</span>
                  <Figure value={sums!.planned} />
                </span>
                <span className="text-right">
                  <span className="block text-xs text-muted-foreground sm:hidden">Actual</span>
                  <Figure value={sums!.actual} />
                </span>
                <span className="text-right">
                  <span className="block text-xs text-muted-foreground sm:hidden">Left</span>
                  <Figure
                    value={sums!.planned - sums!.actual}
                    tone={sums!.planned - sums!.actual < 0 ? "bad" : undefined}
                  />
                </span>
                <span className="hidden sm:block" />
              </div>
            </>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-primary/10 px-5 py-3">
            <Input
              value={budget.name}
              onChange={(e) => patchBudget(budget.id, { name: e.target.value })}
              className="h-9 max-w-[280px] text-[13px]"
              aria-label="Budget name"
            />
            <Button
              variant="danger"
              size="sm"
              onClick={async () => {
                if (!(await confirm({
                  title: "Delete this budget?",
                  body: <><b className="text-foreground">{budgetLabel(budget, year)}</b> and its lines go. Your plans stay in the year.</>,
                  action: "Delete budget",
                  danger: true,
                }))) return;
                removeBudget(budget.id);
                setChosen(null);
                if (budgets.length === 1) setTab("plans");
              }}
            >
              <Trash2 size={14} /> Delete this budget
            </Button>
          </div>
        </Card>
      ) : (
        <Card>
          <CardHead
            title="What comes in"
            subtitle={`${money(sums!.received, true)} of ${money(sums!.expected, true)} received`}
          />
          {budget.income.length === 0 ? (
            <EmptyState
              title="Nothing coming in yet"
              body="Salary, a side job, something somebody owes you. Put the expected figure in now and the received figure in when it lands."
            />
          ) : (
            <>
              <div className="hidden border-b border-primary/10 px-5 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground sm:grid sm:grid-cols-[1fr_120px_120px_32px] sm:gap-3">
                <span>Source</span>
                <span className="text-right">Expected ({currencySymbol().trim()})</span>
                <span className="text-right">Received ({currencySymbol().trim()})</span>
                <span />
              </div>
              {budget.income
                .slice(incomePage * PAGE_SIZE, (incomePage + 1) * PAGE_SIZE)
                .map((l) => (
                <div
                  key={l.id}
                  className="grid grid-cols-1 items-center gap-2 border-b border-primary/5 px-5 py-2.5 last:border-b-0 sm:grid-cols-[1fr_120px_120px_32px] sm:gap-3"
                >
                  <Input
                    value={l.label}
                    aria-label="Source of income"
                    placeholder="Where from"
                    onChange={(e) => patchIncome(budget.id, l.id, { label: e.target.value })}
                    className="h-9 border-transparent bg-transparent px-1 text-[13.5px] font-semibold hover:border-primary/15 focus:border-primary/30"
                  />
                  <div className="grid grid-cols-[1fr_1fr_32px] items-end gap-2 sm:contents">
                    <label>
                      <span className="block pb-1 text-xs text-muted-foreground sm:hidden">Expected ({currencySymbol().trim()})</span>
                      <Input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        aria-label={`Expected from ${l.label || "income"}`}
                        value={l.expected || ""}
                        placeholder="0"
                        onChange={(e) =>
                          patchIncome(budget.id, l.id, { expected: Number(e.target.value) || 0 })
                        }
                        className="h-9 px-2 text-right text-[13px] tabular-nums"
                      />
                    </label>
                    <label>
                      <span className="block pb-1 text-xs text-muted-foreground sm:hidden">Received ({currencySymbol().trim()})</span>
                      <Input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        aria-label={`Received from ${l.label || "income"}`}
                        value={l.received || ""}
                        placeholder="0"
                        onChange={(e) =>
                          patchIncome(budget.id, l.id, { received: Number(e.target.value) || 0 })
                        }
                        className="h-9 px-2 text-right text-[13px] tabular-nums"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        if (incomePage && budget.income.length === incomePage * PAGE_SIZE + 1) setIncomePage(incomePage - 1);
                        removeIncome(budget.id, l.id);
                      }}
                      aria-label={`Remove ${l.label}`}
                      className="rounded p-1.5 text-muted-foreground/50 hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}

              <Pager
                page={incomePage}
                total={budget.income.length}
                onPage={setIncomePage}
                noun="entries"
              />

              <div className="border-t border-primary/15 bg-muted/60 px-5 py-3 text-[13px]">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-foreground/85">
                    {sums!.headroom >= 0 ? "Left over if it all comes in" : "Short by"}
                  </span>
                  <Figure
                    value={Math.abs(sums!.headroom)}
                    tone={sums!.headroom < 0 ? "bad" : "good"}
                  />
                </div>
              </div>
            </>
          )}
        </Card>
      )}
    </>
  );
}
