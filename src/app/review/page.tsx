"use client";

/*
 * Module: /review
 * Purpose: what the year was meant to be, against what it turned out to be.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-17
 *
 * Deliberately not a scorecard. A year is not a target you hit or miss, and a
 * page that grades one would be read once and never again. What it answers is
 * narrower and more useful: what did you finish, what went by without you,
 * where did the money actually go, and what moved.
 */

import { PlanLink, useViewState } from "@/components/layout/PlanNavigation";
import { useMemo } from "react";
import Link from "next/link";
import { format } from "date-fns";
import {
  BarChart3, CalendarClock, CalendarRange, CheckCircle2, ChevronRight, MoveRight, PieChart,
  TriangleAlert, Wallet,
} from "lucide-react";
import { usePlan } from "@/lib/plan-store";
import { acrossYears } from "@/lib/year-view";
import { review } from "@/lib/review";
import { adviseYear } from "@/lib/advice";
import { KINDS } from "@/lib/types";
import { day, money, MONTHS_LONG, MONTHS_SHORT } from "@/lib/format";
import { KIND_COLOR } from "@/lib/colors";
import { cn } from "@/lib/utils";
import { Card, CardHead } from "@/components/ui/primitives";
import { ActivityByMonth, KindSplit, MoneyByMonth } from "@/components/patterns/Charts";
import { KPICard, KPIRow } from "@/components/patterns/KPICard";
import { PageBanner } from "@/components/patterns/PageBanner";
import { PAGE_SIZE, Pager } from "@/components/ui/Pager";
import { TabNavigation, type Tab } from "@/components/ui/TabNavigation";

const BANDS = [
  { key: "done", label: "Finished", color: "var(--success)" },
  { key: "ahead", label: "Still ahead", color: "var(--info)" },
  { key: "passed", label: "Went by", color: "var(--muted-foreground)" },
  { key: "missed", label: "Missed", color: "var(--destructive)" },
] as const;

export default function ReviewPage() {
  const { plan, year, otherYears } = usePlan();
  const [slipPage, setSlipPage] = useViewState("slipPage", 0);
  const [tab, setTab] = useViewState("tab", "months");
  const today = format(new Date(), "yyyy-MM-dd");
  const r = useMemo(() => review(plan, today), [plan, today]);
  // Plans running through this year from the ones either side count too.
  const visiting = useMemo(() => [...acrossYears(plan.year, otherYears).keys()], [plan.year, otherYears]);
  const notes = useMemo(() => adviseYear(plan, today, visiting), [plan, today, visiting]);

  const title = r.upcoming ? `${year} preview` : r.running ? `${year} so far` : `${year} in review`;
  if (!plan.items.length) {
    return (
      <>
        <PageBanner title={title} description="No plans for this year." icon={BarChart3} />
        <Card className="p-6 text-sm text-muted-foreground">
          Add a few plans and this fills in as the year goes. It reads whatever is
          in the year already, so there is nothing to switch on.
        </Card>
      </>
    );
  }

  const bands = r.upcoming ? BANDS.slice(0, 2) : BANDS;
  const finished = r.done + r.late === 0 ? 0 : Math.round((r.done / Math.max(1, r.total)) * 100);
  const slips = r.slips.slice(slipPage * PAGE_SIZE, (slipPage + 1) * PAGE_SIZE);
  const busiest = [...r.months].sort((a, b) => b.total - a.total)[0]!;
  const hasActivity = r.months.some((m) => m.total);
  const hasMoney = r.months.some((m) => m.planned || m.spent);

  const tabs: Tab[] = [
    { id: "months", label: "Month by month", icon: CalendarRange },
    { id: "kinds", label: r.running ? "By kind" : "Where it went", icon: PieChart, count: r.kinds.length },
  ];

  return (
    <>
      <PageBanner
        title={title}
        description={
          r.upcoming ? "What you have lined up and how much you still need to cover." : r.running
            ? "How the year is going so far. It reads the plan as it stands, so it keeps up as you do."
            : "How the year went, read off the plan as you left it."
        }
        icon={BarChart3}
      />

      <KPIRow>
        <KPICard
          index={0}
          title="Finished"
          value={r.done}
          subtitle={`${finished}% of ${r.total} dated plans`}
          icon={CheckCircle2}
          variant="emerald"
        />
        <KPICard
          index={1}
          title={r.upcoming ? "Busiest month" : "Missed"}
          value={r.upcoming ? (busiest.total ? MONTHS_SHORT[busiest.month] : "-") : r.missed}
          subtitle={r.upcoming ? `${busiest.total} dated plans` : r.missed ? "Past, and needed you" : "Nothing went unanswered"}
          icon={r.upcoming ? CalendarClock : TriangleAlert}
          variant={r.upcoming ? "primary" : r.missed ? "rose" : "emerald"}
        />
        <KPICard
          index={2}
          title={r.running ? "Still ahead" : "Went by"}
          value={r.running ? r.ahead : r.passed}
          subtitle={r.running ? "Not yet due" : "Happened without being ticked"}
          icon={CalendarClock}
          variant="indigo"
        />
        <KPICard
          index={3}
          title="Outstanding"
          value={money(r.outstanding, true)}
          subtitle={r.outstanding ? `${money(r.toFund, true)} still to fund` : "Nothing left to pay"}
          icon={Wallet}
          variant={r.outstanding ? "amber" : "emerald"}
        />
      </KPIRow>

      {/* Nothing to say is the common case, and then this is not here at all. */}
      {notes.length > 0 && (
        <Card>
          <CardHead title="What stands out" subtitle="Read off the plan as it stands" />
          <ul className="divide-y divide-border">
            {notes.map((note) => (
              <li key={note.id} className="flex items-start gap-3 px-5 py-3.5">
                <span
                  aria-hidden
                  className={cn("mt-1.5 size-2 shrink-0 rounded-full",
                    note.tone === "warn" ? "bg-destructive" : "bg-[var(--warning)]")}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold tracking-tight text-foreground">{note.title}</p>
                  <p className="mt-0.5 text-[13px] text-muted-foreground">{note.detail}</p>
                  {note.items.length <= 4 && (
                    <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
                      {note.items.map((id) => {
                        const found = plan.items.find((i) => i.id === id);
                        return found ? (
                          <PlanLink key={id} href={`/item?id=${encodeURIComponent(id)}&from=review`}
                            className="text-[12px] font-semibold text-primary hover:underline">
                            {found.title}
                          </PlanLink>
                        ) : null;
                      })}
                    </p>
                  )}
                </div>
                {note.month !== undefined && (
                  <Link href={`/all?month=${note.month}`}
                    className="shrink-0 text-[12px] font-semibold text-muted-foreground hover:text-primary">
                    {MONTHS_SHORT[note.month]}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <CardHead title="Year finances" subtitle="All plans, including those without a date" />
        <dl className="grid grid-cols-2 gap-4 px-5 py-4 sm:grid-cols-3 xl:grid-cols-6">
          {([
            ["Planned", r.planned], ["Spent", r.spent], ["Outstanding", r.outstanding],
            ["Spent on settled plans", r.settledSpend], ["Saved on settled plans", r.savings], ["Over budget", r.overspend],
          ] as const).map(([label, amount]) => (
            <div key={label}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className={cn("mt-1 font-semibold tabular-nums", label === "Over budget" && amount > 0 && "text-destructive")}>
                {money(amount, true)}
              </dd>
            </div>
          ))}
        </dl>
        <p className="px-5 pb-4 text-xs text-muted-foreground">
          Settled spending is part of total spending. Savings count only once a plan is paid or marked settled.
          Money set aside reduces what you need to fund, even while the bill is outstanding.{" "}
          <Link href="/money" className="font-semibold text-primary">View Money</Link>
        </p>
      </Card>

      <div className="grid items-start gap-3 sm:gap-5 lg:grid-cols-2">
        <Card>
          <CardHead
            title={r.upcoming ? "Plans for the year" : r.running ? "Progress so far" : "How it went"}
            subtitle={r.someday ? `${r.someday} more with no date, not counted here` : "Every dated plan in the year"}
          />
          <div className="space-y-4 px-5 py-4">
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
              {bands.map(({ key, label, color }) => {
                const value = r[key];
                if (!value) return null;
                return (
                  <div
                    key={key}
                    title={`${label}: ${value}`}
                    style={{ width: `${(value / r.total) * 100}%`, backgroundColor: color }}
                  />
                );
              })}
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-[13px]">
              {bands.map(({ key, label, color }) => (
                <div key={key} className="flex items-center gap-2">
                  <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                  <dt className="min-w-0 flex-1 truncate text-muted-foreground">{label}</dt>
                  <dd className="font-semibold tabular-nums">{r[key]}</dd>
                </div>
              ))}
            </dl>
            {!!(r.onTime || r.late) && (
              <p className="border-t border-primary/5 pt-3 text-[12.5px] text-muted-foreground">
                Of what you finished, <b className="font-semibold text-foreground">{r.onTime}</b> landed by the
                day it was meant to{r.late > 0 && <> and <b className="font-semibold text-foreground">{r.late}</b> after it</>}.
              </p>
            )}
          </div>
        </Card>

        <Card>
          <CardHead
            title="What moved"
            subtitle={r.slips.length ? `${r.slips.length} plan${r.slips.length === 1 ? "" : "s"} did not stay put` : undefined}
          />
          {r.slips.length ? (
            <>
              <ul className="divide-y divide-primary/5">
                {slips.map(({ item, from, days }) => (
                  <li key={item.id}>
                    <PlanLink
                      href={`/item?id=${encodeURIComponent(item.id)}&from=review`}
                      className="group flex items-center gap-3 px-5 py-3 hover:bg-muted"
                    >
                      <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: KIND_COLOR[item.kind] }} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold group-hover:text-primary">{item.title}</span>
                        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          {format(day(from), "d MMM")}
                          <MoveRight size={12} />
                          {format(day(item.date), "d MMM")}
                        </span>
                      </span>
                      <span className={cn("shrink-0 text-xs font-semibold tabular-nums", days > 0 ? "text-[var(--warning)]" : "text-[var(--info)]")}>
                        {days > 0 ? "+" : ""}{days}d
                      </span>
                      <ChevronRight size={14} className="shrink-0 text-muted-foreground" />
                    </PlanLink>
                  </li>
                ))}
              </ul>
              <div className="px-5">
                <Pager page={slipPage} total={r.slips.length} onPage={setSlipPage} noun="plans" />
              </div>
            </>
          ) : (
            <p className="px-5 py-6 text-sm text-muted-foreground">
              Nothing has been rescheduled. Anno starts keeping a plan&apos;s original date the
              first time you move it, so anything shifted before that is not listed here.
            </p>
          )}
        </Card>
      </div>

      <TabNavigation tabs={tabs} activeTab={tab} onTabChange={setTab} />

      {tab === "months" ? (
        <>
          {/*
            * Two readings of the same twelve months, so they belong side by side
            * on a screen with the width for it rather than stacked a scroll apart.
            */}
          <div className="grid gap-3 sm:gap-5 lg:grid-cols-2">
            {hasActivity && (
              <Card>
                <CardHead
                  title="Plans each month"
                  subtitle={busiest.total > 1 ? `${MONTHS_LONG[busiest.month]} ${r.running ? "is" : "was"} the fullest, with ${busiest.total}` : "Done, open and missed, across the year"}
                />
                <ActivityByMonth months={r.months} />
              </Card>
            )}
            {hasMoney && (
              <Card>
                <CardHead title="Planned against spent" subtitle="Costs count in the month the plan starts" />
                <MoneyByMonth months={r.months} />
              </Card>
            )}
          </div>

          <Card>
            <CardHead title="Month by month" subtitle="Every month, including the empty ones" />
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="border-b border-primary/5 text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-5 py-2.5 text-left font-semibold">Month</th>
                <th className="px-3 py-2.5 text-right font-semibold">Plans</th>
                <th className="px-3 py-2.5 text-right font-semibold">Done</th>
                {!r.upcoming && <th className="px-3 py-2.5 text-right font-semibold">Missed</th>}
                <th className="px-3 py-2.5 text-right font-semibold">Planned</th>
                <th className="px-5 py-2.5 text-right font-semibold">Spent</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-primary/5">
              {r.months.map((m) => (
                <tr key={m.key} className={cn(!m.total && "text-muted-foreground")}>
                  <td className="px-5 py-2.5 font-medium">
                    <span className="sm:hidden">{MONTHS_SHORT[m.month]}</span>
                    <span className="hidden sm:inline">{MONTHS_LONG[m.month]}</span>
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{m.total || "-"}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{m.done || "-"}</td>
                  {!r.upcoming && <td className={cn("px-3 py-2.5 text-right tabular-nums", m.missed && "font-semibold text-destructive")}>
                    {m.missed || "-"}
                  </td>}
                  <td className="px-3 py-2.5 text-right tabular-nums">{money(m.planned)}</td>
                  <td className={cn("px-5 py-2.5 text-right tabular-nums", m.spent > m.planned && "font-semibold text-[var(--warning)]")}>
                    {money(m.spent)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
          </Card>
        </>
      ) : (
        <Card>
          <CardHead title={r.running ? "Plans by kind" : "Where the year went"} subtitle="By what sort of thing it was" />
        <KindSplit kinds={r.kinds} />
        <ul className="divide-y divide-primary/5">
          {r.kinds.map(({ kind, total, done, planned, spent }) => (
            <li key={kind} className="flex items-center gap-3 px-5 py-3">
              <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: KIND_COLOR[kind] }} />
              <span className="min-w-0 flex-1 text-[13px] font-semibold">{KINDS[kind].label}</span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {done} of {total} done
              </span>
              {!!(planned || spent) && (
                <span className="w-28 shrink-0 text-right text-xs tabular-nums text-muted-foreground sm:w-40">
                  {money(spent, true)} of {money(planned, true)}
                </span>
              )}
            </li>
          ))}
        </ul>
        </Card>
      )}

    </>
  );
}
