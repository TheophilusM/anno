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
 */

import type { LucideIcon } from "lucide-react";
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
        "group relative w-full overflow-hidden rounded-[12px] border border-primary/20 bg-card p-4 text-left shadow-sm transition-all",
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
          <div className="mt-2 text-[26px] font-bold tabular-nums tracking-tight text-foreground">
            {value}
          </div>
          {subtitle && <div className="mt-0.5 text-[12px] text-muted-foreground">{subtitle}</div>}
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
            className="shrink-0 rounded-xl p-2.5"
            style={{ backgroundColor: `${accent.hex}14`, color: accent.hex }}
          >
            <Icon size={18} />
          </div>
        )}
      </div>
    </Tag>
  );
}

export function KPIRow({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{children}</div>;
}
