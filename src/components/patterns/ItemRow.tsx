"use client";

/*
 * Module: ItemRow, ItemTable, KindChip
 * Purpose: one line of the year, used on every list in the app.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 */

import { PlanLink } from "@/components/layout/PlanNavigation";
import { format } from "date-fns";
import { CATEGORIES, WEIGHTS, type Item } from "@/lib/types";
import { KINDS } from "@/lib/types";
import { Repeat as RepeatIcon } from "lucide-react";
import { KIND_COLOR } from "@/lib/colors";
import { day, money, progress, whenLabel, itemStatus } from "@/lib/format";
import { StatusPill } from "@/components/ui/StatusPill";
import { unpaid } from "@/lib/payment";
import type { MonthEntry } from "@/lib/year-view";
import { usePlan } from "@/lib/plan-store";

export function KindChip({ kind }: { kind: Item["kind"] }) {
  const hex = KIND_COLOR[kind]!;
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold"
      style={{ color: hex, backgroundColor: `color-mix(in srgb, ${hex} 6%, transparent)`, borderColor: `color-mix(in srgb, ${hex} 22%, transparent)` }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: hex }} />
      {KINDS[kind].label}
    </span>
  );
}

/**
 * Minor and major are worth seeing at a glance; normal is the bulk of the year
 * and a badge on every row would be noise.
 */
export function WeightMark({ weight }: { weight: Item["weight"] }) {
  if (weight === "normal") return null;
  const major = weight === "major";
  return (
    <span
      className={
        major
          ? "inline-flex items-center rounded-md border border-[var(--warning)]/30 bg-[var(--warning)]/10 px-1.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--warning)]"
          : "hidden sm:inline-flex items-center rounded-md border border-border bg-muted px-1.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground/75"
      }
    >
      {WEIGHTS[weight].label}
    </span>
  );
}

function MonthDetails({ item, entry }: { item: Item; entry: MonthEntry }) {
  const { year } = usePlan();
  return (
    <span className="mt-1.5 block space-y-1 break-words text-xs">
      <span className="block font-semibold text-muted-foreground">
        {entry.activity === "Starts" ? "Starts this month" : entry.activity ?? "Deadline only"}
        {entry.source !== year && ` / Open in ${entry.source}`}
      </span>
      {entry.tasks.map(({ due, text }, index) => (
        <span key={index} className="block">{format(day(due), "d MMM")} - {text}</span>
      ))}
      {entry.payment && <span className="block font-semibold text-primary">
        {money(unpaid(item) / 100, true, entry.currency)} {entry.currency} due {format(day(entry.payment), "d MMM")}
      </span>}
    </span>
  );
}

export function ItemRow({ item, entry }: { item: Item; entry?: MonthEntry }) {
  const start = item.date ? day(item.date) : null;
  const p = progress(item);
  const hex = KIND_COLOR[item.kind]!;

  return (
    <PlanLink
      sourceYear={entry?.source}
      href={`/item?id=${encodeURIComponent(item.id)}&from=all`}
      className="flex items-start gap-3.5 border-b border-primary/5 px-4 py-3.5 transition-colors last:border-b-0 hover:bg-muted sm:px-5"
    >
      <div
        className="w-[52px] shrink-0 rounded-lg border py-1.5 text-center"
        style={{ borderColor: `color-mix(in srgb, ${hex} 22%, transparent)`, backgroundColor: `color-mix(in srgb, ${hex} 4%, transparent)` }}
      >
        <div className="text-[17px] font-bold leading-none tabular-nums text-foreground">
          {start ? format(start, "d") : "-"}
        </div>
        <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          {start ? format(start, "MMM") : "TBD"}
        </div>
      </div>

      <div className="min-w-0 flex-1">
        <div className="break-words text-[14px] font-semibold tracking-tight text-foreground">
          {item.title}
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[12px] text-muted-foreground">
          <KindChip kind={item.kind} />
          <span className="font-semibold text-muted-foreground">{CATEGORIES[item.category].label}</span>
          <WeightMark weight={item.weight} />
          {item.repeat && item.repeat !== "none" && (
            <span
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground"
              title={item.repeat === "yearly" ? "Every year" : "Every month"}
            >
              <RepeatIcon size={11} />
              {item.repeat === "yearly" ? "Yearly" : "Monthly"}
            </span>
          )}
          {item.where && <span className="truncate">{item.where}</span>}
          {(item.end || item.time) && <span className="tabular-nums">{whenLabel(item)}</span>}
          {p && (
            <span className="tabular-nums">
              {p.done} of {p.total} done
            </span>
          )}
          {item.people.length > 0 && <span className="hidden sm:inline">{item.people.join(", ")}</span>}
        </div>
        {entry && <MonthDetails item={item} entry={entry} />}
      </div>

      <div className="shrink-0 text-right">
        <div className="text-[13px] font-bold tabular-nums text-foreground">
          {money(item.budget, false, entry?.currency)}
        </div>
        <div className="mt-1.5 hidden sm:block">
          <StatusPill status={itemStatus(item)} />
        </div>
      </div>
    </PlanLink>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="px-6 py-14 text-center">
      <div className="text-[14px] font-semibold text-foreground/85">{title}</div>
      <p className="mx-auto mt-1.5 max-w-[44ch] text-[13px] leading-relaxed text-muted-foreground">
        {body}
      </p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}


/*
 * The same plans as columns. A card per row reads well on a phone, where
 * there is one column to work with, but on a wide screen it leaves most of
 * the width empty and the eye cannot run down a single field to compare.
 * Both render the same list; the page picks one by width.
 */
export function ItemTable({ items, entries }: { items: Item[]; entries?: Map<Item, MonthEntry> }) {
  const head = "px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground";
  return (
    <table className="w-full border-collapse text-[13px]">
      <thead>
        <tr className="border-b border-border">
          <th scope="col" className={head}>{entries ? "Plan date" : "Date"}</th>
          <th scope="col" className={head}>Plan</th>
          <th scope="col" className={head}>Kind</th>
          <th scope="col" className={head}>Category</th>
          <th scope="col" className={head}>Size</th>
          <th scope="col" className={head + " text-right"}>Budget</th>
          <th scope="col" className={head + " text-right"}>Status</th>
        </tr>
      </thead>
      <tbody>
        {items.map((item) => {
          const entry = entries?.get(item);
          const start = item.date ? day(item.date) : null;
          const p = progress(item);
          return (
            <tr key={entry ? entry.source + ":" + item.id : item.id} className="border-b border-primary/5 transition-colors last:border-b-0 hover:bg-muted">
              <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted-foreground">
                {start ? format(start, "d MMM") : "TBD"}
                {(item.end || item.time) && (
                  <span className="block text-[11px] text-muted-foreground/80">{whenLabel(item)}</span>
                )}
              </td>
              <td className="px-4 py-3">
                <PlanLink
                  sourceYear={entry?.source}
                  href={`/item?id=${encodeURIComponent(item.id)}&from=all`}
                  className="font-semibold tracking-tight text-foreground hover:text-primary"
                >
                  {item.title}
                  {entry && <MonthDetails item={item} entry={entry} />}
                </PlanLink>
                <span className="block text-[12px] text-muted-foreground">
                  {[item.where, item.people.join(", "), p ? `${p.done} of ${p.total} done` : ""]
                    .filter(Boolean)
                    .join(" / ")}
                </span>
              </td>
              <td className="px-4 py-3">
                <KindChip kind={item.kind} />
                {item.repeat && item.repeat !== "none" && (
                  <span className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-muted-foreground">
                    <RepeatIcon size={11} />
                    {item.repeat === "yearly" ? "Yearly" : "Monthly"}
                  </span>
                )}
              </td>
              <td className="px-4 py-3 text-muted-foreground">{CATEGORIES[item.category].label}</td>
              <td className="px-4 py-3"><WeightMark weight={item.weight} /></td>
              <td className="px-4 py-3 text-right font-bold tabular-nums text-foreground">{money(item.budget, false, entry?.currency)}</td>
              <td className="px-4 py-3 text-right"><StatusPill status={itemStatus(item)} /></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
