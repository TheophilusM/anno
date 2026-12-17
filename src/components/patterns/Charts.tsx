"use client";

/*
 * Module: Charts
 * Purpose: show the shape of a year, where the tables show its numbers.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-17
 *
 * Built on recharts, the same library and the same shapes the CBZ front ends
 * use: area charts with a gradient under the line, a dashed horizontal grid,
 * no Y axis, and a small rounded tooltip.
 *
 * One deliberate difference. Those apps are light-only and write slate hex
 * values straight into the chart. Anno has a dark theme, so every colour here
 * is a CSS variable instead. SVG resolves var() the same way CSS does, so the
 * charts follow the theme without a redraw or a second palette to maintain.
 *
 * Each chart returns null when there is nothing to draw. An empty chart is
 * worse than no chart: it reads as a loading state that never finishes.
 */

import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import type { MonthRow, KindRow } from "@/lib/review";
import { MONTHS_SHORT, money } from "@/lib/format";
import { KIND_COLOR } from "@/lib/colors";
import { KINDS } from "@/lib/types";

/* The tooltip is the one place the chart has to look like the rest of Anno. */
const TOOLTIP = {
  contentStyle: {
    borderRadius: "8px",
    border: "1px solid var(--border)",
    background: "var(--card)",
    color: "var(--foreground)",
    fontSize: "12px",
    boxShadow: "0 8px 24px rgb(0 0 0 / 0.12)",
  },
  labelStyle: { color: "var(--foreground)", fontWeight: 600, marginBottom: 2 },
  itemStyle: { padding: 0 },
} as const;

const TICK = { fill: "var(--muted-foreground)", fontSize: 11 };

function Grid() {
  return <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />;
}

/** Planned against spent, month by month. The question is where the money sits. */
export function MoneyByMonth({ months }: { months: MonthRow[] }) {
  if (!months.some((m) => m.planned || m.spent)) return null;
  const data = months.map((m) => ({
    label: MONTHS_SHORT[m.month],
    planned: m.planned,
    spent: m.spent,
  }));

  return (
    <div className="px-2 pb-4 pt-1">
      <ResponsiveContainer width="100%" height={200}>
        <AreaChart data={data} margin={{ top: 4, right: 12, left: 8, bottom: 0 }}>
          <defs>
            <linearGradient id="annoPlanned" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.22} />
              <stop offset="95%" stopColor="var(--primary)" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="annoSpent" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--warning)" stopOpacity={0.2} />
              <stop offset="95%" stopColor="var(--warning)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <Grid />
          {/* An area starts hard against the edge, so January needs room or recharts drops the tick. */}
          <XAxis
            dataKey="label" axisLine={false} tickLine={false} tick={TICK}
            padding={{ left: 10, right: 10 }}
          />
          <YAxis hide />
          <Tooltip {...TOOLTIP} formatter={(v: unknown) => money(Number(v) || 0, true)} />
          <Legend
            verticalAlign="top" align="right" height={26} iconType="circle" iconSize={8}
            wrapperStyle={{ fontSize: 11, color: "var(--muted-foreground)" }}
          />
          <Area
            type="monotone" dataKey="planned" name="Planned"
            stroke="var(--primary)" strokeWidth={2} fillOpacity={1} fill="url(#annoPlanned)"
          />
          <Area
            type="monotone" dataKey="spent" name="Spent"
            stroke="var(--warning)" strokeWidth={2} fillOpacity={1} fill="url(#annoSpent)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/*
 * How the year actually went, month by month. Stacked rather than grouped
 * because the three states are parts of one month's plans, not rivals, and
 * the height of the stack is the month's load at a glance.
 */
export function ActivityByMonth({ months }: { months: MonthRow[] }) {
  if (!months.some((m) => m.total)) return null;
  const data = months.map((m) => ({
    label: MONTHS_SHORT[m.month],
    done: m.done,
    missed: m.missed,
    open: Math.max(0, m.total - m.done - m.missed),
  }));

  return (
    <div className="px-2 pb-4 pt-1">
      <ResponsiveContainer width="100%" height={180}>
        <BarChart data={data} margin={{ top: 4, right: 12, left: 0, bottom: 0 }} barCategoryGap="22%">
          <Grid />
          <XAxis dataKey="label" axisLine={false} tickLine={false} tick={TICK} />
          <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={TICK} width={28} />
          <Tooltip {...TOOLTIP} cursor={{ fill: "var(--muted)", opacity: 0.5 }} />
          <Legend
            verticalAlign="top" align="right" height={26} iconType="circle" iconSize={8}
            wrapperStyle={{ fontSize: 11, color: "var(--muted-foreground)" }}
          />
          {/* Done first, so the bar grows out of what went right. */}
          <Bar dataKey="done" name="Done" stackId="m" fill="var(--success)" radius={[0, 0, 0, 0]} />
          <Bar dataKey="open" name="Open" stackId="m" fill="var(--muted-foreground)" fillOpacity={0.45} />
          <Bar dataKey="missed" name="Missed" stackId="m" fill="var(--destructive)" radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/*
 * The year split by what sort of thing it was. A ring rather than a pie: the
 * middle carries the total, which is the number people actually want, and the
 * slices answer the follow-up.
 */
export function KindSplit({ kinds }: { kinds: KindRow[] }) {
  const data = kinds.filter((k) => k.total > 0);
  if (data.length < 2) return null;
  const total = data.reduce((sum, k) => sum + k.total, 0);

  return (
    <div className="relative px-2 pb-2 pt-1">
      <ResponsiveContainer width="100%" height={200}>
        <PieChart>
          <Pie
            data={data} dataKey="total" nameKey="kind"
            innerRadius={52} outerRadius={78} paddingAngle={2} stroke="none"
          >
            {data.map((k) => (
              <Cell key={k.kind} fill={KIND_COLOR[k.kind]} />
            ))}
          </Pie>
          <Tooltip
            {...TOOLTIP}
            formatter={(v: unknown, name: unknown) => [
              `${Number(v) || 0} of ${total}`,
              KINDS[name as keyof typeof KINDS]?.label ?? String(name),
            ]}
          />
          <Legend
            verticalAlign="bottom" height={28} iconType="circle" iconSize={8}
            formatter={(name: string) => KINDS[name as keyof typeof KINDS]?.label ?? name}
            wrapperStyle={{ fontSize: 11, color: "var(--muted-foreground)" }}
          />
        </PieChart>
      </ResponsiveContainer>
      {/* The ring is hollow, so the total goes where the eye already is. */}
      <div className="pointer-events-none absolute inset-x-0 top-[78px] text-center">
        <div className="text-[22px] font-bold leading-none tracking-tight text-foreground">{total}</div>
        <div className="mt-1 text-[11px] text-muted-foreground">plans</div>
      </div>
    </div>
  );
}

/*
 * A budget line against what it actually cost. Horizontal, because the labels
 * are words of a length nobody can predict and a vertical axis gives them the
 * room a rotated tick never does.
 *
 * Only the biggest lines are drawn. A budget with thirty lines makes a chart
 * too tall to take in at once, and the table underneath is already the place
 * to read every one of them.
 */
export function BudgetLines({ lines }: { lines: { id: string; label: string; planned: number; actual: number }[] }) {
  const drawn = [...lines]
    .filter((l) => l.planned || l.actual)
    .sort((a, b) => Math.max(b.planned, b.actual) - Math.max(a.planned, a.actual))
    .slice(0, 8);
  if (drawn.length < 2) return null;

  const data = drawn.map((l) => ({
    label: l.label.length > 18 ? l.label.slice(0, 17) + "..." : l.label,
    planned: l.planned,
    actual: l.actual,
    over: l.actual > l.planned,
  }));

  return (
    <div className="px-2 pb-4 pt-1">
      <ResponsiveContainer width="100%" height={Math.max(150, data.length * 34 + 40)}>
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }} barGap={2}>
          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--border)" />
          <XAxis type="number" axisLine={false} tickLine={false} tick={TICK} />
          <YAxis
            type="category" dataKey="label" width={104}
            axisLine={false} tickLine={false} tick={TICK}
          />
          <Tooltip {...TOOLTIP} cursor={{ fill: "var(--muted)", opacity: 0.5 }} formatter={(v: unknown) => money(Number(v) || 0, true)} />
          <Legend
            verticalAlign="top" align="right" height={26} iconType="circle" iconSize={8}
            wrapperStyle={{ fontSize: 11, color: "var(--muted-foreground)" }}
          />
          <Bar dataKey="planned" name="Planned" fill="var(--muted-foreground)" fillOpacity={0.35} radius={[0, 3, 3, 0]} />
          {/* Overspend reads as a warning on the bar itself, not only in the table. */}
          <Bar dataKey="actual" name="Spent" radius={[0, 3, 3, 0]}>
            {data.map((d, i) => (
              <Cell key={i} fill={d.over ? "var(--destructive)" : "var(--primary)"} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      {lines.filter((l) => l.planned || l.actual).length > drawn.length && (
        <p className="px-3 pt-1 text-[11px] text-muted-foreground">
          The {drawn.length} biggest lines. Every line is in the table below.
        </p>
      )}
    </div>
  );
}
