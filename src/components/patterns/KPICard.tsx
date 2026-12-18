"use client";

/*
 * Module: KPICard
 * Purpose: the figure card, in the house accents.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * Without a variant the palette cycles by index, which is what lets a row of
 * four come out in the house colours without anyone picking them. onClick turns
 * a card into a filter and active rings it.
 *
 * Two to a row on a phone, not four stacked. Stacked, a row of these pushed
 * the first actual plan most of a screen and a half down, so the figures were
 * costing more than they told anybody. Tighter padding, a smaller figure and
 * no icon at that size are what make two fit at 375px.
 */

import { useId, useState } from "react";
import { ChevronDown, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "indigo" | "emerald" | "amber" | "rose" | "fuchsia";

const ACCENT: Record<Variant, { hex: string; wash: string }> = {
  primary: { hex: "var(--primary)", wash: "from-primary/10" },
  indigo: { hex: "var(--info)", wash: "from-[var(--info)]/10" },
  emerald: { hex: "var(--success)", wash: "from-[var(--success)]/10" },
  amber: { hex: "var(--warning)", wash: "from-[var(--warning)]/10" },
  rose: { hex: "var(--destructive)", wash: "from-[var(--destructive)]/10" },
  fuchsia: { hex: "#A855F7", wash: "from-[#A855F7]/10" },
};

const CYCLE: Variant[] = ["primary", "indigo", "emerald", "amber", "rose", "fuchsia"];

export function KPICard({
  index = 0,
  title,
  value,
  subtitle,
  icon: Icon,
  variant,
  trend,
  onClick,
  active,
}: {
  index?: number;
  title: string;
  value: string | number;
  subtitle?: string;
  icon?: LucideIcon;
  variant?: Variant;
  trend?: { value: number; label: string };
  onClick?: () => void;
  active?: boolean;
}) {
  const accent = ACCENT[variant ?? CYCLE[index % CYCLE.length]!];
  const Tag = onClick ? "button" : "div";

  return (
    <Tag
      {...(onClick ? { type: "button" as const, onClick } : {})}
      className={cn(
        "group relative w-full overflow-hidden rounded-[12px] border border-primary/20 bg-card p-2.5 text-left shadow-sm transition-all sm:p-4",
        onClick && "hover:-translate-y-0.5 hover:shadow-md",
        active && "ring-2 ring-offset-1",
      )}
      style={active ? { boxShadow: `0 0 0 2px ${accent.hex}` } : undefined}
    >
      <div
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b to-transparent opacity-70",
          accent.wash,
        )}
      />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {title}
          </div>
          <div className="mt-0.5 break-words text-[20px] font-bold tabular-nums tracking-tight text-foreground sm:mt-2 sm:text-[26px]">
            {value}
          </div>
          {subtitle && (
            <div className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-muted-foreground sm:text-[12px]">
              {subtitle}
            </div>
          )}
          {trend && (
            <div
              className="mt-1.5 text-[12px] font-semibold tabular-nums"
              style={{ color: trend.value >= 0 ? "var(--success)" : "var(--destructive)" }}
            >
              {trend.value >= 0 ? "+" : ""}
              {trend.value}% {trend.label}
            </div>
          )}
        </div>
        {Icon && (
          <div
            className="hidden shrink-0 rounded-xl p-2.5 sm:block"
            style={{ backgroundColor: `color-mix(in srgb, ${accent.hex} 8%, transparent)`, color: accent.hex }}
          >
            <Icon size={18} />
          </div>
        )}
      </div>
    </Tag>
  );
}

export function KPIRow({ children, mobileSummary }: {
  children: React.ReactNode;
  mobileSummary?: [string, string];
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  if (!mobileSummary) return <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">{children}</div>;
  return (
    <div>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}
        className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-primary/20 bg-card px-3 py-2 text-left text-[13px] font-semibold tabular-nums sm:hidden">
        <span className="sr-only">{open ? "Hide summary" : "Show summary"}</span>
        <span className="min-w-0 break-words">{mobileSummary[0]}</span>
        <span className="ml-auto min-w-0 break-words text-right text-muted-foreground">{mobileSummary[1]}</span>
        <ChevronDown aria-hidden size={16} className={cn("shrink-0 text-primary", open && "rotate-180")} />
      </button>
      <div id={id} className={cn("grid-cols-2 gap-2 max-sm:mt-2 max-sm:[&>*]:py-1.5 sm:grid sm:gap-4 lg:grid-cols-4", open ? "grid" : "hidden")}>
        {children}
      </div>
    </div>
  );
}
