"use client";

import { useState } from "react";
import { useOpenPlan, useViewState } from "@/components/layout/PlanNavigation";
import { format, parseISO } from "date-fns";
import { Banknote, CalendarDays, PiggyBank, Wallet } from "lucide-react";
import { usePlan } from "@/lib/plan-store";
import { forecast, forecastHorizons, forecastThrough, paySchedule, saveSchedule, type Frequency } from "@/lib/forecast";
import { money } from "@/lib/format";
import { Button, Card, CardHead, Input } from "@/components/ui/primitives";
import { Select } from "@/components/ui/Select";
import { Pager, PAGE_SIZE } from "@/components/ui/Pager";
import { Filter, PageActions } from "./PageActions";
import { KPICard, KPIRow } from "./KPICard";

const label = (date: string) => format(parseISO(date), "d MMM yyyy");
const amount = (cents: number) => money(cents / 100, true);

export function usePaySchedule(onChange?: () => void) {
  const { plan, year, otherYears, mode, account } = usePlan();
  const today = format(new Date(), "yyyy-MM-dd");
  const scope = "anno.pay." + (account?.sub ?? mode);
  const [saved, setSaved] = useState(() => paySchedule(scope, today));
  const [first, setFirst] = useState(saved.first);
  const [frequency, setFrequency] = useState<Frequency>(saved.frequency);
  const years = [plan, ...otherYears];
  const horizons = forecastHorizons(years, year);
  const [until, setThrough] = useState(() => forecastThrough(scope, year, horizons));
  const through = horizons.includes(until) ? until : year;
  const valid = first.length === 10 && first >= today && Number.isFinite(parseISO(first).getTime());
  const unchanged = first === saved.first && frequency === saved.frequency;
  const anchor = unchanged ? saved.anchor : first;
  const confirmed = unchanged && saved.confirmed;
  const confirmation = !confirmed && (
    <Button variant="primary" disabled={!valid} onClick={() => {
      saveSchedule(scope, anchor, frequency);
      setSaved({ anchor, frequency, first, confirmed: true });
    }}>Confirm schedule</Button>
  );
  const fields = [
    <Filter key="Next payday" label="Next payday" htmlFor="pay-start">
      <Input id="pay-start" type="date" value={first} min={today} max="9999-12-31"
        onChange={(e) => {
          setFirst(e.target.value);
          onChange?.();
        }} />
    </Filter>,
    <Filter key="Paid" label="Pay frequency" htmlFor="pay-frequency">
      <Select id="pay-frequency" value={frequency} className="w-full sm:w-44"
        options={[{ value: "monthly", label: "Monthly" }, { value: "fortnightly", label: "Every two weeks" }, { value: "weekly", label: "Weekly" }]}
        onChange={(v) => {
          setFrequency(v as Frequency);
          onChange?.();
        }} />
    </Filter>,
    <Filter key="Through" label="Forecast through" htmlFor="pay-year">
      <Select id="pay-year" value={String(through)} className="w-full sm:w-32"
        options={horizons.map((y) => ({ value: String(y), label: String(y) }))}
        onChange={(v) => { setThrough(Number(v)); localStorage.setItem(scope + ".through." + year, v); onChange?.(); }} />
    </Filter>,
  ];
  return { fields, today, first, frequency, anchor, through, valid, confirmed, confirmation, saved };
}

export function Forecast({ tabs }: { tabs: React.ReactNode }) {
  const { plan, year, otherYears, incomplete } = usePlan();
  const openPlan = useOpenPlan();
  const years = [plan, ...otherYears];
  const [page, setPage] = useViewState("forecastPage", 0);
  const [period, setPeriod] = useViewState("period", 0);
  const currency = plan.currency ?? "USD";
  const { fields, today, first, frequency, anchor, through, valid, confirmed, confirmation, saved } = usePaySchedule(() => { setPeriod(0); setPage(0); });
  const result = forecast(years, currency, today, first, frequency, through, anchor);
  const { lines, paydays, total, now } = result;
  const next = paydays[0]?.cents ?? 0;
  const previous = valid && !confirmed && saved.confirmed
    ? forecast(years, currency, today, saved.first, saved.frequency, through, saved.anchor) : null;
  const change = previous ? next - (previous.paydays[0]?.cents ?? 0) : 0;
  const early = lines.filter(line => line.due < first);
  const cadence = frequency === "fortnightly" ? "Every two weeks" : frequency === "monthly" ? "Monthly" : "Weekly";
  const offset = Math.min(page, Math.max(0, Math.ceil(lines.length / PAGE_SIZE) - 1));
  const index = Math.min(period, Math.max(0, Math.ceil(paydays.length / PAGE_SIZE) - 1));
  return (
    <>
      {!confirmed && <p role="status" className="rounded-xl border border-primary/30 bg-primary-soft p-3 text-sm">
        <b>Forecast preview.</b> {saved.confirmed ? "Confirm your changes to use them across Anno." : "Check your next payday and frequency. Until confirmed, these figures use an assumed schedule."}
        {change !== 0 && <> The new schedule puts {amount(Math.abs(change))} {change > 0 ? "more" : "less"} on the next payday.
          {previous && now !== previous.now && <> The amount needed before payday changes from {amount(previous.now)} to {amount(now)}.</>}</>}
      </p>}
      <KPIRow mobileSummary={valid ? [`${amount(next)} on ${label(first)}`, `${cadence} / ${amount(now)} needed now`] : ["Choose a payday", `${amount(total)} to fund`]}>
        <KPICard index={0} icon={PiggyBank} title="Next payday" value={valid ? amount(next) : "-"} subtitle={valid ? label(first) + " / " + cadence : "Choose a payday"} />
        <KPICard index={1} icon={Banknote} title="Needed now" value={valid ? amount(now) : "-"} subtitle="Due before payday" />
        <KPICard index={2} icon={Wallet} title="Still to fund" value={amount(total)} subtitle={amount(lines.reduce((n, row) => n + row.unpaid, 0)) + " unpaid in " + currency} />
        <KPICard index={3} icon={CalendarDays} title="Paydays" value={valid ? paydays.length : "-"} subtitle="Through the last deadline" />
      </KPIRow>
      <PageActions key={saved.first + saved.frequency + saved.confirmed} initiallyOpen={!confirmed} filterLabel="Pay schedule">{fields}{confirmation}</PageActions>
      {tabs}
      <div className="space-y-1 text-[13px] text-muted-foreground">
        {confirmed && <p>Schedule saved in this browser. The next payday advances automatically.</p>}
        {valid && early.length > 0 && <p className="rounded-lg border border-[var(--warning)] px-3 py-2 font-semibold text-foreground">
          {early.length} {early.length === 1 ? "payment" : "payments"} due before {label(first)}. {now ? amount(now) + " still to fund." : "Covered by savings."} First due {label(early[0]!.due)}.
        </p>}
        <p>Payments due through {through}, including older unpaid balances. After savings, each balance is split over paydays up to its payment date or the plan start. Undated balances and separate budget lines are excluded.</p>
        {result.excluded > 0 && <p>{result.excluded} in other currencies excluded. Open the original year to forecast those costs.</p>}
        {incomplete && <p role="alert">Some years were unavailable. Refresh before relying on these totals.</p>}
      </div>
      {!valid ? <p role="alert">Choose today or a future payday.</p> : !lines.length ?
        <p className="text-sm">No dated plans with unpaid balances in this period.</p> :
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <Card>
            <CardHead title="What to set aside" subtitle="Select a plan to check its cost or record a payment." />
            {lines.slice(offset * PAGE_SIZE, (offset + 1) * PAGE_SIZE).map(({ item, year: source, count, next, cents, due, unpaid }) => (
              <button key={source + item.id} className="flex w-full items-center justify-between gap-3 border-t border-border px-4 py-3 text-left text-sm hover:bg-muted"
                onClick={() => void openPlan("/item?from=forecast&id=" + encodeURIComponent(item.id), source)}>
                <span className="min-w-0 break-words font-semibold">{item.title}
                  <span className="block text-xs font-normal text-muted-foreground">{amount(unpaid)} unpaid / Due {label(due)}{due < first && " / Before payday"}{item.completedAt ? " / Activity done" : ""}</span>
                </span>
                <span className="shrink-0 text-right font-semibold tabular-nums">{cents ? amount(count ? next : cents) : "Funded"}
                  <span className="block text-xs font-normal text-muted-foreground">{!cents ? "Payment pending" : count ? "Next payday" : "Needed now"}</span>
                </span>
              </button>
            ))}
            <Pager page={offset} onPage={setPage} total={lines.length} noun="plans" />
          </Card>
          <Card>
            <CardHead title="Payday schedule" subtitle="Combined amounts after rounding to cents." />
            {!paydays.length && <p className="p-4 text-sm">{total ? "All remaining savings are needed before payday." : "All payments are covered by savings."}</p>}
            {paydays.slice(index * PAGE_SIZE, (index + 1) * PAGE_SIZE).map(({ date, cents }, i) => {
              const position = index * PAGE_SIZE + i;
              const drop = position ? paydays[position - 1]!.cents - cents : 0;
              const finished = drop > 0 ? lines.filter(l => l.count === position && l.cents >= l.count) : [];
              return (
              <div key={date} className="border-t border-border px-4 py-3 text-sm">
                <div className="mb-2 flex justify-between gap-2"><span>{label(date)}</span><b className="tabular-nums">{amount(cents)}</b></div>
                <div className="h-1.5 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: 100 * cents / next + "%" }} /></div>
                {finished.length > 0 && <p className="mt-1 text-xs text-muted-foreground">{amount(drop)} less than last payday. Saving ends before this payday for {finished.map(l => l.item.title).join(", ")}.</p>}
              </div>
              );
            })}
            <Pager page={index} onPage={setPeriod} total={paydays.length} noun="paydays" />
          </Card>
        </div>}
    </>
  );
}
