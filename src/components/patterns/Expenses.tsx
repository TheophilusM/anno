"use client";

/*
 * Module: Expenses
 * Purpose: record the individual payments behind the amount spent on a plan.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 */

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { newId, type Item } from "@/lib/types";
import { usePlan } from "@/lib/plan-store";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { currencySymbol, day, money } from "@/lib/format";
import { format } from "date-fns";
import { cents, funding, unpaid, paymentLabel, recordExpense, reverseExpense } from "@/lib/payment";
import { forecast, paySchedule } from "@/lib/forecast";
import { Card, CardHead, Input, Button } from "@/components/ui/primitives";

export function Expenses({ item }: { item: Item }) {
  const { patchItem, plan, account, mode } = usePlan();
  const confirm = useConfirm();
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [reserve, setReserve] = useState<string | null>(null);
  const [useSavings, setUseSavings] = useState(false);
  const { saved, needed, percent, surplus } = funding(item);
  const entries = item.expenses ?? [];
  const remaining = unpaid(item);
  // A year file can already have a total before its first named expense.
  const other = Math.round((item.spent - entries.reduce((sum, e) => sum + e.amount, 0)) * 100) / 100;
  const today = format(new Date(), "yyyy-MM-dd");
  const { first, frequency, anchor, confirmed } = paySchedule("anno.pay." + (account?.sub ?? mode), today);
  const [line] = forecast([{ ...plan, items: [item] }], plan.currency ?? "USD", today, first, frequency, undefined, anchor).lines;

  return (
    <Card>
      <CardHead title="Expenses" subtitle={`${money(item.spent)} spent`} />
      <div className="space-y-3 px-5 py-4 text-[13px]">
        {(item.budget > 0 || item.spent > 0 || item.settled || saved > 0) && (
          <div className="space-y-3 rounded-xl border border-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong>{paymentLabel(item)}</strong>
              {!!remaining && <span className="tabular-nums">{money(remaining / 100)} outstanding</span>}
            </div>
            {(remaining > 0 || saved > 0) && (
              <div className="space-y-2 border-y border-border py-3">
                {!!remaining && (
                  <>
                    <div className="flex flex-wrap justify-between gap-1 font-medium">
                      <span>{needed ? money(needed / 100) + " still to fund" : "Fully funded"}</span>
                      <span>{percent}% covered</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-primary" style={{ width: percent + "%" }} />
                    </div>
                  </>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>{money(saved / 100, true)} set aside</span>
                  {reserve === null && <Button size="sm" onClick={() => setReserve(saved ? String(saved / 100) : "")}>
                    {saved ? "Edit savings" : "Set aside"}
                  </Button>}
                </div>
                {surplus > 0 && <p className="text-xs text-muted-foreground">{money(surplus / 100)} is no longer needed. Edit savings to release it.</p>}
                {reserve !== null && (
                  <form className="space-y-2" onSubmit={(e) => {
                    e.preventDefault();
                    void patchItem(item.id, { setAside: cents(Number(reserve)) / 100 });
                    setReserve(null);
                  }}>
                    <label htmlFor="reserve">Total set aside for this plan ({currencySymbol().trim()})</label>
                    <Input id="reserve" autoFocus required type="number" min="0" step="0.01" inputMode="decimal"
                      max={Math.max(saved, remaining) / 100} value={reserve} onChange={(e) => setReserve(e.target.value)} />
                    <div className="flex gap-2">
                      <Button type="submit" variant="primary" size="sm">Save amount</Button>
                      <Button type="button" size="sm" onClick={() => setReserve(null)}>Cancel</Button>
                    </div>
                  </form>
                )}
              </div>
            )}
            {!!remaining && (
              <div className="space-y-1">
                <label htmlFor="payment-date" className="font-medium">Payment due</label>
                <Input id="payment-date" type="date" min="1000-01-01" max="9999-12-31" value={item.paymentDue ?? ""}
                  onChange={(e) => {
                    if (e.target.validity.valid) void patchItem(item.id, { paymentDue: e.target.value || null });
                  }} />
                <p className="text-xs text-muted-foreground">{item.paymentDue ? "Clear to use the plan date." : item.date
                  ? "Using the plan date, " + format(day(item.date), "d MMM yyyy") + "."
                  : "Set a date to include this balance in Forecast."}</p>
              </div>
            )}
            {(item.settled || remaining > 0) && (
              <div className="space-y-1">
                <Button size="sm" onClick={() => void patchItem(item.id, { settled: !item.settled })}>
                  {item.settled ? "Reopen payment" : "Mark settled"}
                </Button>
                <p className="text-xs text-muted-foreground">Settlement closes the balance without changing spending.</p>
              </div>
            )}
          </div>
        )}
        {!!item.estimates?.length && (
          <details className="rounded-lg bg-muted/60 p-3">
            <summary className="cursor-pointer font-semibold">Original estimates</summary>
            {item.estimates.map((row) => (
              <div key={row.id} className="mt-2 flex justify-between gap-3">
                <span className="break-words">{row.label}</span><span>{money(row.amount)}</span>
              </div>
            ))}
          </details>
        )}
        {other > 0 && (
          <div className="flex justify-between text-muted-foreground">
            <span>Other spending</span><span>{money(other)}</span>
          </div>
        )}
        {entries.map((entry) => (
          <div key={entry.id} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 break-words">{entry.label}
              {!!entry.fromSavings && <span className="block text-xs text-muted-foreground">{money(entry.fromSavings)} from savings</span>}
            </span>
            <strong>{money(entry.amount)}</strong>
            <button
              aria-label={`Remove ${entry.label}`}
              className="rounded-lg p-2 text-muted-foreground hover:text-destructive"
              onClick={async () => {
                if (await confirm({
                  title: "Remove this from spending?",
                  body: <><b className="text-foreground">{entry.label}</b>, {money(entry.amount)}. The budget goes back up by the same amount.</>,
                  action: "Remove",
                  danger: true,
                })) {
                  void patchItem(item.id, reverseExpense(item, entry));
                }
              }}
            ><X size={15} /></button>
          </div>
        ))}
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!label.trim() || Number(amount) <= 0) return;
            const entry = { id: newId("e"), label: label.trim(), amount: Number(amount) };
            void patchItem(item.id, recordExpense(item, entry, useSavings));
            setUseSavings(false);
            setLabel("");
            setAmount("");
          }}
        >
          <Input aria-label="Expense" className="min-w-28 flex-1" placeholder="Expense" value={label} onChange={(e) => setLabel(e.target.value)} required />
          <Input aria-label={`Amount (${currencySymbol().trim()})`} className="w-24" type="number" step="0.01" min="0.01" inputMode="decimal"
            value={amount} placeholder={`Amount ${currencySymbol().trim()}`} onChange={(e) => setAmount(e.target.value)} required />
          {saved > 0 && (
            <label className="order-last flex w-full items-center gap-2">
              <input type="checkbox" checked={useSavings} onChange={(e) => setUseSavings(e.target.checked)} />
              Use savings ({money(Math.min(saved, cents(Number(amount) || 0)) / 100, true)} of this payment)
            </label>
          )}
          <Button type="submit" aria-label="Add expense" disabled={!label.trim() || !amount}><Plus size={16} /></Button>
        </form>
        {line && needed > 0 && (
          <p className="text-muted-foreground">
            {!confirmed && "Estimate using an assumed schedule. "}
            {line.count ? `Set aside ${money(line.next / 100)} on ${format(day(first), "d MMM yyyy")} (${frequency} pay).`
              : `${money(line.cents / 100)} needed before the next payday.`} Change pay dates in Money under Forecast.
          </p>
        )}
      </div>
    </Card>
  );
}
