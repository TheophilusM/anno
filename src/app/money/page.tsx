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

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  Link2,
  Plus,
  Trash2,
  TrendingDown,
  Wallet,
  X,
} from "lucide-react";
import { usePlan } from "@/lib/plan-store";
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
import { MONTHS_LONG, money } from "@/lib/format";
import { Button, Card, CardHead, Input } from "@/components/ui/primitives";
import { Select } from "@/components/ui/Select";
import { PageBanner } from "@/components/patterns/PageBanner";
import { KPICard, KPIRow } from "@/components/patterns/KPICard";
import { Filter, PageActions } from "@/components/patterns/PageActions";
import { EmptyState } from "@/components/patterns/ItemRow";
import { TabNavigation, type Tab } from "@/components/ui/TabNavigation";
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
      {money(value)}
    </span>
  );
}

export default function MoneyPage() {
  const {
    plan,
    year,
    budgets,
    addBudget,
    patchBudget,
    removeBudget,
    addLine,
    patchLine,
    removeLine,
    addIncome,
    patchIncome,
    removeIncome,
    refresh,
    sync,
  } = usePlan();

  const [chosen, setChosen] = useState<string | null>(null);
  /* Switching budgets resets the pages, or you land on page 4 of a budget
   * that has two lines and see nothing. */
  const [linePage, setLinePage] = useState(0);
  const [incomePage, setIncomePage] = useState(0);
  const [pullQuery, setPullQuery] = useState("");
  const [tab, setTab] = useState("out");
  const [newMonth, setNewMonth] = useState("year");
  const [picking, setPicking] = useState(false);

  const budget = useMemo(
    () => budgets.find((b) => b.id === chosen) ?? budgets[0] ?? null,
    [budgets, chosen],
  );

  const sums = useMemo(
    () => (budget ? totals(budget, plan.items) : null),
    [budget, plan.items],
  );

  useEffect(() => {
    setLinePage(0);
    setIncomePage(0);
  }, [budget?.id]);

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
    { id: "out", label: "What goes out", icon: ArrowDownRight, count: budget?.lines.length ?? 0 },
    { id: "in", label: "What comes in", icon: ArrowUpRight, count: budget?.income.length ?? 0 },
  ];

  function create() {
    const month = newMonth === "year" ? null : Number(newMonth);
    const made = addBudget(month);
    setChosen(made.id);
  }

  return (
    <>
      <PageBanner
        title="Money"
        description="A budget for the whole year, or one for a month at a time. Lines you type yourself, and lines pulled from the year that keep their own figures up to date."
        icon={Wallet}
        onRefresh={() => void refresh()}
        isSyncing={sync === "saving"}
      />

      <KPIRow>
        <KPICard
          index={0}
          title="Coming in"
          value={money(sums?.expected ?? 0)}
          subtitle={`${money(sums?.received ?? 0)} received`}
          icon={ArrowUpRight}
        />
        <KPICard
          index={1}
          title="Planned out"
          value={money(sums?.planned ?? 0)}
          subtitle={`${budget?.lines.length ?? 0} lines`}
          icon={ArrowDownRight}
        />
        <KPICard
          index={2}
          title="Actually spent"
          value={money(sums?.actual ?? 0)}
          subtitle={
            sums && sums.overspend > 0 ? `${money(sums.overspend)} over on some lines` : "within plan"
          }
          icon={TrendingDown}
        />
        <KPICard
          index={3}
          title="Left in hand"
          value={money(sums?.inHand ?? 0)}
          subtitle={sums ? `${sums.outstanding} still to settle` : "no budget yet"}
          icon={Banknote}
        />
      </KPIRow>

      <PageActions>
        {budgets.length > 0 && (
          <Filter label="Budget" htmlFor="m-budget">
            <Select
              id="m-budget"
              value={budget?.id ?? ""}
              onChange={setChosen}
              className="w-48"
              options={budgets.map((b) => ({ value: b.id, label: budgetLabel(b, year) }))}
            />
          </Filter>
        )}
        <Filter label="New budget for" htmlFor="m-new">
          <Select
            id="m-new"
            value={newMonth}
            onChange={setNewMonth}
            className="w-44"
            options={[
              { value: "year", label: `All of ${year}` },
              ...MONTHS_LONG.map((m, i) => ({ value: String(i + 1), label: `${m} ${year}` })),
            ]}
          />
        </Filter>
        <Button variant="primary" onClick={create}>
          <Plus size={15} /> Create it
        </Button>
      </PageActions>

      <TabNavigation tabs={tabs} activeTab={tab} onTabChange={setTab} />

      {!budget ? (
        <Card>
          <EmptyState
            title="No budget yet"
            body="Start with the year if you want the whole shape of it, or with a single month if what you actually need is to know whether this month works."
          />
        </Card>
      ) : tab === "out" ? (
        <Card>
          <CardHead
            title={periodLabel(budget, year)}
            subtitle={`${sums!.settled} of ${budget.lines.length} settled`}
            right={
              <div className="flex items-center gap-2">
                <Button size="sm" onClick={() => setPicking(!picking)} disabled={canPull.length === 0}>
                  <Link2 size={14} /> From the year
                </Button>
                <Button size="sm" onClick={() => addLine(budget.id, newLine())}>
                  <Plus size={14} /> Line
                </Button>
              </div>
            }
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
                      addLine(budget.id, lineFromItem(i));
                      setPicking(false);
                    }}
                    className="rounded-lg border border-primary/20 bg-card px-3 py-1.5 text-[12.5px] font-semibold text-foreground/85 transition-colors hover:border-primary/40 hover:bg-muted"
                  >
                    {i.title} <span className="tabular-nums text-muted-foreground/75">{money(i.budget)}</span>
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
              <div className="hidden border-b border-primary/10 px-5 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground sm:grid sm:grid-cols-[28px_1fr_120px_120px_90px_32px] sm:gap-3">
                <span />
                <span>Line</span>
                <span className="text-right">Planned</span>
                <span className="text-right">Actual</span>
                <span className="text-right">Left</span>
                <span />
              </div>

              {lines.slice(linePage * PAGE_SIZE, (linePage + 1) * PAGE_SIZE).map((l) => {
                const left = l.planned - l.actual;
                const linked = Boolean(l.itemId);
                return (
                  <div
                    key={l.id}
                    className="grid grid-cols-[28px_1fr] items-center gap-3 border-b border-primary/5 px-5 py-2.5 last:border-b-0 sm:grid-cols-[28px_1fr_120px_120px_90px_32px]"
                  >
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-[var(--primary)]"
                      checked={l.done}
                      disabled={linked && (l.item?.checklist.length ?? 0) > 0}
                      onChange={(e) => patchLine(budget.id, l.id, { done: e.target.checked })}
                      aria-label={`Settled: ${l.label}`}
                    />

                    {linked ? (
                      <Link
                        href={`/item?id=${l.itemId}`}
                        className="truncate text-[13.5px] font-semibold text-primary hover:underline"
                      >
                        {l.label}
                        <span className="ml-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/75">
                          linked
                        </span>
                      </Link>
                    ) : (
                      <Input
                        value={l.label}
                        placeholder="What is it"
                        onChange={(e) => patchLine(budget.id, l.id, { label: e.target.value })}
                        className="h-9 border-transparent bg-transparent px-1 text-[13.5px] font-semibold hover:border-primary/15 focus:border-primary/30"
                      />
                    )}

                    <div className="col-span-2 flex items-center gap-2 sm:col-span-1 sm:contents">
                      {linked ? (
                        <div className="text-right text-[13px] sm:col-start-3">
                          <Figure value={l.planned} />
                        </div>
                      ) : (
                        <Input
                          type="number"
                          inputMode="decimal"
                          value={l.planned || ""}
                          placeholder="0"
                          onChange={(e) =>
                            patchLine(budget.id, l.id, { planned: Number(e.target.value) || 0 })
                          }
                          className="h-9 px-2 text-right text-[13px] tabular-nums"
                        />
                      )}

                      {linked ? (
                        <div className="text-right text-[13px] sm:col-start-4">
                          <Figure value={l.actual} />
                        </div>
                      ) : (
                        <Input
                          type="number"
                          inputMode="decimal"
                          value={l.actual || ""}
                          placeholder="0"
                          onChange={(e) =>
                            patchLine(budget.id, l.id, { actual: Number(e.target.value) || 0 })
                          }
                          className="h-9 px-2 text-right text-[13px] tabular-nums"
                        />
                      )}

                      <div className="ml-auto text-right text-[13px] sm:col-start-5">
                        <Figure value={left} tone={left < 0 ? "bad" : left > 0 ? "good" : undefined} />
                      </div>

                      <button
                        type="button"
                        onClick={() => removeLine(budget.id, l.id)}
                        aria-label={`Remove ${l.label}`}
                        className="rounded p-1.5 text-muted-foreground/50 hover:bg-destructive/10 hover:text-destructive sm:col-start-6"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}

              <Pager page={linePage} total={lines.length} onPage={setLinePage} noun="lines" />

              {/* Totals are of the whole budget, never of the page on screen. */}
              <div className="grid grid-cols-[28px_1fr_120px_120px_90px_32px] gap-3 border-t border-primary/15 bg-muted/60 px-5 py-3 text-[13px]">
                <span />
                <span className="font-bold text-foreground/85">Total</span>
                <span className="text-right">
                  <Figure value={sums!.planned} />
                </span>
                <span className="text-right">
                  <Figure value={sums!.actual} />
                </span>
                <span className="text-right">
                  <Figure
                    value={sums!.planned - sums!.actual}
                    tone={sums!.planned - sums!.actual < 0 ? "bad" : undefined}
                  />
                </span>
                <span />
              </div>
            </>
          )}

          <div className="flex items-center justify-between gap-3 border-t border-primary/10 px-5 py-3">
            <Input
              value={budget.name}
              onChange={(e) => patchBudget(budget.id, { name: e.target.value })}
              className="h-9 max-w-[280px] text-[13px]"
              aria-label="Budget name"
            />
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                removeBudget(budget.id);
                setChosen(null);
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
            subtitle={`${money(sums!.received)} of ${money(sums!.expected)} received`}
            right={
              <Button size="sm" onClick={() => addIncome(budget.id, newIncome())}>
                <Plus size={14} /> Income
              </Button>
            }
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
                <span className="text-right">Expected</span>
                <span className="text-right">Received</span>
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
                    placeholder="Where from"
                    onChange={(e) => patchIncome(budget.id, l.id, { label: e.target.value })}
                    className="h-9 border-transparent bg-transparent px-1 text-[13.5px] font-semibold hover:border-primary/15 focus:border-primary/30"
                  />
                  <div className="flex items-center gap-2 sm:contents">
                    <Input
                      type="number"
                      inputMode="decimal"
                      value={l.expected || ""}
                      placeholder="0"
                      onChange={(e) =>
                        patchIncome(budget.id, l.id, { expected: Number(e.target.value) || 0 })
                      }
                      className="h-9 px-2 text-right text-[13px] tabular-nums"
                    />
                    <Input
                      type="number"
                      inputMode="decimal"
                      value={l.received || ""}
                      placeholder="0"
                      onChange={(e) =>
                        patchIncome(budget.id, l.id, { received: Number(e.target.value) || 0 })
                      }
                      className="h-9 px-2 text-right text-[13px] tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => removeIncome(budget.id, l.id)}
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
