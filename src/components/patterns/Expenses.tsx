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
import { day, money } from "@/lib/format";
import { differenceInCalendarMonths } from "date-fns";
import { Card, CardHead, Input, Button } from "@/components/ui/primitives";

export function Expenses({ item }: { item: Item }) {
  const { patchItem } = usePlan();
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const entries = item.expenses ?? [];
  // A year file can already have a total before its first named expense.
  const other = Math.round((item.spent - entries.reduce((sum, e) => sum + e.amount, 0)) * 100) / 100;
  const left = item.budget - item.spent;
  const months = differenceInCalendarMonths(day(item.date), new Date());

  return (
    <Card>
      <CardHead title="Expenses" subtitle={`${money(item.spent)} spent`} />
      <div className="space-y-3 px-5 py-4 text-[13px]">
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
            <span className="min-w-0 flex-1 break-words">{entry.label}</span>
            <strong>{money(entry.amount)}</strong>
            <button
              aria-label={`Remove ${entry.label}`}
              className="rounded-lg p-2 text-muted-foreground hover:text-destructive"
              onClick={() => {
                if (window.confirm(`Remove ${entry.label} (${money(entry.amount)}) from spending?`)) {
                  void patchItem(item.id, {
                    spent: Math.max(0, Math.round((item.spent - entry.amount) * 100) / 100),
                    expenses: entries.filter((e) => e.id !== entry.id),
                  });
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
            void patchItem(item.id, {
              expenses: [...entries, { id: newId("e"), label: label.trim(), amount: Number(amount) }],
              spent: Math.round((item.spent + Number(amount)) * 100) / 100,
            });
            setLabel("");
            setAmount("");
          }}
        >
          <Input aria-label="Expense" className="min-w-28 flex-1" placeholder="Expense" value={label} onChange={(e) => setLabel(e.target.value)} required />
          <Input aria-label="Amount" className="w-24" type="number" step="0.01" min="0.01" inputMode="decimal"
            value={amount} placeholder="Amount" onChange={(e) => setAmount(e.target.value)} required />
          <Button type="submit" aria-label="Add expense" disabled={!label.trim() || !amount}><Plus size={16} /></Button>
        </form>
        {item.budget > 0 && left > 0 && months > 0 && !item.completedAt && (
          <p className="text-muted-foreground">
            To cover the balance by {day(item.date).toLocaleDateString("en-GB", { month: "long" })}, set aside {money(Math.ceil(left / months * 100) / 100)} a month from now.
          </p>
        )}
      </div>
    </Card>
  );
}
