"use client";

/*
 * Module: PageBanner, PageHero
 * Purpose: the navy header the portals open every page with.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * Banner is for a page that loads something and so earns a refresh button.
 * Hero is the same gradient for a page with nothing to re-fetch. No other
 * buttons belong up here - actions live in the toolbar below.
 */

import type { LucideIcon } from "lucide-react";
import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

function Waves() {
  return (
    <svg
      aria-hidden
      className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.13]"
      preserveAspectRatio="none"
      viewBox="0 0 800 200"
    >
      <path d="M0 140 C 160 90, 240 190, 400 140 S 640 90, 800 140 V200 H0Z" fill="#fff" />
      <path d="M0 165 C 180 120, 260 205, 420 165 S 660 125, 800 165 V200 H0Z" fill="#fff" opacity="0.6" />
    </svg>
  );
}

const SHELL =
  "relative overflow-hidden rounded-[12px] bg-gradient-to-br from-[#1A2E5A] via-[#1F3668] to-[#142448] px-6 py-6 text-white shadow-sm sm:px-8 sm:py-7";

export function PageBanner({
  title,
  description,
  icon: Icon,
  stats,
  onRefresh,
  isSyncing,
  className,
}: {
  title: string;
  description?: string;
  icon?: LucideIcon;
  stats?: { label: string; value: string };
  onRefresh?: () => void;
  isSyncing?: boolean;
  className?: string;
}) {
  return (
    <div className={cn(SHELL, className)}>
      <Waves />
      <div className="relative flex items-start gap-5">
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] font-bold tracking-tight sm:text-[26px]">{title}</h1>
          {description && (
            <p className="mt-1.5 max-w-[62ch] text-[13px] leading-relaxed text-white/70">
              {description}
            </p>
          )}
        </div>

        {stats && (
          <div className="hidden shrink-0 text-right sm:block">
            <div className="text-[11px] font-semibold uppercase tracking-widest text-white/55">
              {stats.label}
            </div>
            <div className="mt-1 text-[26px] font-bold tabular-nums">{stats.value}</div>
          </div>
        )}

        {Icon && (
          <div className="hidden shrink-0 rounded-2xl bg-white/10 p-3.5 transition-transform duration-300 hover:-rotate-6 sm:block">
            <Icon size={26} className="text-white/85" />
          </div>
        )}

        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            aria-label="Refresh"
            className="shrink-0 rounded-full bg-white/10 p-2.5 transition-colors hover:bg-white/20"
          >
            <RefreshCw size={16} className={cn(isSyncing && "animate-spin")} />
          </button>
        )}
      </div>
    </div>
  );
}

export function PageHero({
  title,
  description,
  icon: Icon,
  children,
  className,
}: {
  title: string;
  description?: string;
  icon?: LucideIcon;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn(SHELL, className)}>
      <Waves />
      <div className="relative flex items-start gap-5">
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] font-bold tracking-tight sm:text-[26px]">{title}</h1>
          {description && (
            <p className="mt-1.5 max-w-[62ch] text-[13px] leading-relaxed text-white/70">
              {description}
            </p>
          )}
          {children}
        </div>
        {Icon && (
          <div className="hidden shrink-0 rounded-2xl bg-white/10 p-3.5 sm:block">
            <Icon size={26} className="text-white/85" />
          </div>
        )}
      </div>
    </div>
  );
}
