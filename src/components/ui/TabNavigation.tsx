"use client";

/*
 * Module: TabNavigation
 * Purpose: the pill tab bar from the portals.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * Every tab carries an icon because a bar with some icons and some without
 * looks broken. It drives state rather than wrapping panels, so the caller
 * switches on the active id.
 */

import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type Tab = { id: string; label: string; icon: LucideIcon; count?: number };

export function TabNavigation({
  tabs,
  activeTab,
  onTabChange,
  className,
}: {
  tabs: Tab[];
  activeTab: string;
  onTabChange: (id: string) => void;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "no-scrollbar flex gap-1 overflow-x-auto rounded-3xl border border-slate-300 bg-slate-100/50 p-1",
        className,
      )}
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const on = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onTabChange(tab.id)}
            className={cn(
              "flex shrink-0 items-center gap-2 rounded-2xl px-4 py-2 text-[13px] font-semibold transition-all",
              on
                ? "border border-[#1A2E5A]/15 bg-white text-[#1A2E5A] shadow-sm"
                : "border border-transparent text-[#69839B] hover:text-[#1A2E5A]",
            )}
          >
            <Icon size={15} />
            {tab.label}
            {typeof tab.count === "number" && (
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[10px] tabular-nums",
                  on ? "bg-[#1A2E5A]/10 text-[#1A2E5A]" : "bg-slate-200 text-slate-500",
                )}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
